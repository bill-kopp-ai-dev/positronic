"""Remove registered Linux native components and optionally delete managed data."""
import json
import os
from pathlib import Path
import pwd
import re
import runpy
import signal
import sqlite3
import stat
import subprocess
import sys

sys.dont_write_bytecode = True

from positronic_native_activation import (
    ACTIVATION_NEXT, ACTIVATION_REMAINS, observe_activation, read_activation, release_active_activation,
    removed_installation,
)
from positronic_native_diagnostics import (
    ALREADY_REMOVED, ALREADY_REMOVED_SERVICE, PRESERVED_REMOVAL,
    DiagnosticError, DiagnosticParser, Diagnostics, removal_messages,
)
from positronic_native_inventory import PRESERVE, account_owner, confirm_entry, require_inventory, scope_lines
from positronic_native_lock import lifecycle_lock, owner_is_dead
from positronic_native_purge import (
    IRREVERSIBLE, apply_purge, confirm_purge, delete_managed_tree, mcp_message, plan_purge, reconcile_mcp,
)
from positronic_native_quiesce import OUTSTANDING, require_quiescent
from positronic_native_package import verify


def check_tree(path, identity, installer):
    if installer["directory_identity"](path) != identity:
        raise DiagnosticError(f"Managed directory was replaced: {path}")
    mounts = [
        Path(re.sub(r"\\([0-7]{3})", lambda match: chr(int(match[1], 8)), line.split()[4]))
        for line in Path("/proc/self/mountinfo").read_text().splitlines()
    ]
    if any(mount.is_relative_to(path) for mount in mounts):
        raise DiagnosticError(f"Managed directory contains a mount: {path}")
    for entry in path.rglob("*"):
        info = entry.lstat()
        if (info.st_uid != os.getuid() or info.st_dev != identity[0] or
                not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode) and info.st_nlink == 1)):
            raise DiagnosticError(f"Unsafe entry in managed directory: {entry}")


def load_inventory(settings, paths, root, unit_name, remove_components, resuming, log):
    if not resuming:
        log.state = "No files were removed."
    log.next_action = PRESERVE
    owner = account_owner()
    service = {"kind": "systemd-user", "id": unit_name, "owner": owner}
    try:
        inventory = require_inventory(settings.get("installationInventory"), service)
    except DiagnosticError as error:
        reason = "No installation inventory." if str(error) == "No installation inventory." else "Installation inventory is inconsistent."
        raise DiagnosticError(reason) from None
    recorded = inventory["components"]
    files = {path: entry for path, entry in recorded.items() if entry["role"] != "release"}
    releases = [item for item in recorded.items() if item[1]["role"] == "release"]
    data = inventory["data"]
    state = {path: entry["identity"] for path, entry in data.items() if entry["role"] == "state"}
    backups = {path: entry["identity"] for path, entry in data.items() if entry["role"] == "backup"}
    credentials = {path: entry["sha256"] for path, entry in data.items() if entry["role"] == "credential"}
    managed_home = settings.get("managedHome")
    expected_state = {} if managed_home is None else {str(Path(settings["home"])): managed_home}
    components_match = True
    if remove_components:
        package = settings.get("package", "")
        release_value = settings.get("release")
        components_match = (
            isinstance(package, str) and re.fullmatch(r"[0-9a-f]{64}", package) is not None and
            isinstance(release_value, str) and Path(release_value) == root / package and
            set(files) == {str(path) for path in paths} and
            settings.get("managedComponents") == {path: entry["sha256"] for path, entry in files.items()} and
            len(releases) == 1 and Path(releases[0][0]) == root / package)
    if (inventory["version"] != settings.get("version") or not components_match or
            state != expected_state or backups != settings.get("managedBackups", {}) or
            credentials != settings.get("managedCredentials", {})):
        raise DiagnosticError("Installation inventory is inconsistent.")
    return inventory


def account_linger(run):
    linger = run("loginctl", "show-user", pwd.getpwuid(os.getuid()).pw_name, "-p", "Linger", "--value")
    if linger not in ("yes", "no"):
        raise DiagnosticError("Cannot read the account linger policy")
    return linger


def startup_file(unit, suffix):
    return unit.with_suffix(suffix)


def login_wants(unit):
    return unit.parent / "default.target.wants" / unit.name


def owned_login_wants(unit):
    path = login_wants(unit)
    if not os.path.lexists(path):
        return None
    if not path.is_symlink():
        raise DiagnosticError(f"On-demand startup entry requires manual reconciliation: {path}")
    target = Path(os.readlink(path))
    if target != Path("..") / unit.name and target != unit:
        raise DiagnosticError(f"On-demand startup entry requires manual reconciliation: {path}")
    return path


def reject_foreign_startup(unit):
    for suffix in (".socket", ".path"):
        path = startup_file(unit, suffix)
        if os.path.lexists(path):
            raise DiagnosticError(f"On-demand startup entry requires manual reconciliation: {path}")
    owned_login_wants(unit)


def authority_live(home):
    lock = home / "runtime/serve.lock"
    if not os.path.lexists(lock):
        return False
    owner = lock / "owner.json"
    if lock.is_symlink() or not owner.is_file() or owner.is_symlink():
        return True
    return not owner_is_dead(owner)


RELEASE_REFERENCE = ("binary", "release", "package", "sha256", "managedComponents", "cli")


def note_activation(log, resuming, pending_written=False):
    if not resuming and not pending_written:
        log.state = "No files were removed."
    log.next_action = ACTIVATION_NEXT


def note_work(log, error, resuming, pending_written=False):
    if not resuming and not pending_written:
        log.state = "No files were removed."
    log.next_action = (
        "Finish or cancel sessions, pending inputs and jobs, then rerun the verified uninstaller."
        if str(error) == OUTSTANDING else
        "Inspect the authority and rerun the verified uninstaller after its work is idle.")


def quiesce_active_service(settings, home, run, systemctl, resuming, log, pending_written=False):
    placement = settings.get("placement") or {}
    certificate = placement.get("tls-server") if isinstance(placement, dict) else None
    try:
        require_quiescent(
            home, Path(settings["database"]) if settings.get("database") else None, Path(settings["projects"]),
            settings.get("port"), Path(settings["passwordFile"]), Path(certificate) if certificate else None)
    except DiagnosticError as error:
        note_work(log, error, resuming, pending_written=pending_written)
        raise


def quiesce_stopped_service(settings, home, resuming, log, pending_written=False):
    """Read durable work when the unit is already inactive.

    HTTP readiness is not available. Pending inputs, schedule rows and shell
    receipts still have to be idle before managed data can be deleted.
    """
    try:
        require_quiescent(
            home, Path(settings["database"]) if settings.get("database") else None,
            Path(settings["projects"]), http=False)
    except DiagnosticError as error:
        note_work(log, error, resuming, pending_written=pending_written)
        raise


def inspect_identified_service(settings, home, unit, unit_name, run, systemctl, resuming, log):
    """Read this installation's unit and its work without stopping or disabling it.

    Socket and path units are not part of the registered service and stay in
    place. A refusal here is before the pending-removal record is written.
    """
    linger = account_linger(run)
    active = run(*systemctl, "show", unit_name, "-p", "ActiveState", "--value")
    fragment = run(*systemctl, "show", unit_name, "-p", "FragmentPath", "--value")
    dropins = run(*systemctl, "show", unit_name, "-p", "DropInPaths", "--value")
    if fragment not in ("", str(unit)) or dropins:
        raise DiagnosticError("The effective unit or its drop-ins require manual reconciliation")
    boot = run(*systemctl, "show", unit_name, "-p", "UnitFileState", "--value")
    if boot not in ("", "disabled", "enabled"):
        raise DiagnosticError("The native unit has an unexpected startup policy")
    reject_foreign_startup(unit)
    if active not in ("inactive", "failed"):
        quiesce_active_service(settings, home, run, systemctl, resuming, log)
    else:
        quiesce_stopped_service(settings, home, resuming, log)
    return active, boot, linger


def stop_identified_service(settings, home, unit_name, run, systemctl, active, linger, resuming, log):
    """Stop the unit after the pending removal record exists."""
    if active not in ("inactive", "failed"):
        quiesce_active_service(settings, home, run, systemctl, resuming, log, pending_written=True)
        run(*systemctl, "stop", unit_name)
        if (run(*systemctl, "show", unit_name, "-p", "ActiveState", "--value") not in ("inactive", "failed") or
                run(*systemctl, "show", unit_name, "-p", "MainPID", "--value") not in ("", "0")):
            raise DiagnosticError("The identified service did not release the state directory.")
    else:
        quiesce_stopped_service(settings, home, resuming, log, pending_written=True)
    if authority_live(home):
        raise DiagnosticError("The state directory is still in use. The installation was preserved.")
    if account_linger(run) != linger:
        raise DiagnosticError("Account linger policy changed during removal.")


def credentials_remain(inventory):
    for path, entry in inventory["data"].items():
        if entry["role"] != "credential":
            continue
        candidate = Path(path)
        if not candidate.is_absolute() or not os.path.lexists(candidate) or candidate.is_symlink():
            return False
    return True


def data_preserved(inventory):
    """Return whether preserved managed data still matches the resume inventory."""
    if not credentials_remain(inventory):
        return False
    for path, entry in inventory["data"].items():
        if entry["role"] == "credential":
            continue
        try:
            confirm_entry(path, entry, kind="data")
        except DiagnosticError:
            return False
    return True


def deletions_done(plan):
    if any(os.path.lexists(path) for path in plan.files):
        return False
    return all(not os.path.lexists(path) for path, _identity in plan.directories)


def supervisor_clear(unit, unit_name, run, systemctl):
    active = run(*systemctl, "show", unit_name, "-p", "ActiveState", "--value")
    fragment = run(*systemctl, "show", unit_name, "-p", "FragmentPath", "--value")
    if active not in ("inactive", "failed") or fragment not in ("", str(unit)):
        return False
    if run(*systemctl, "show", unit_name, "-p", "UnitFileState", "--value") == "enabled":
        return False
    if os.path.lexists(login_wants(unit)):
        return False
    return all(not os.path.lexists(startup_file(unit, suffix)) for suffix in (".socket", ".path"))


def removal_complete(inventory, purge, plan, remove_components, paths, release, retiring,
                     config, removed, lock, unit, unit_name, run, systemctl):
    """Return whether this removal has nothing left to apply."""
    if remove_components:
        watched = (*paths, release, retiring, config, lock)
        if any(path is not None and os.path.lexists(path) for path in watched):
            return False
        if not supervisor_clear(unit, unit_name, run, systemctl):
            return False
    elif os.path.lexists(config) or os.path.lexists(lock):
        return False
    if not credentials_remain(inventory):
        return False
    if not purge:
        return os.path.lexists(removed) and data_preserved(inventory)
    if plan is None or not deletions_done(plan):
        return False
    if plan.cleared():
        return not os.path.lexists(removed)
    return os.path.lexists(removed)


def finish_pending(pending, file_path, inventory):
    """Re-read the resume inventory, then clear the marker after that check."""
    body = json.loads(file_path(pending, private=True).read_text())
    if (not isinstance(body, dict) or body.get("schema") != 1 or not isinstance(body.get("settings"), dict) or
            body["settings"].get("installationInventory") != inventory):
        raise DiagnosticError("Installation inventory is inconsistent.")
    pending.unlink()


def removal_summary(purge, plan, removed, home, projects, *, already):
    if purge and plan is not None and plan.cleared():
        return (f"Removed the registered native deployment and managed data. Projects remain under {projects}. "
                "Use the verified installer for the selected release to reinstall.")
    if purge:
        return (f"Removed registered components when they were still installed. "
                f"Preserved paths remain, including projects under {projects}. "
                f"Removed installation record: {removed}. "
                "Resolve the preserved paths, then rerun the verified uninstaller with the same purge option.")
    if already:
        return ("The registered deployment is already removed. Its data is preserved. "
                f"Removed installation record: {removed}. "
                "Use the verified installer to reinstall, or download and verify the removed release's "
                "uninstall script and rerun it with --purge to delete managed data.")
    return (f"Removed the native unit, launchers and active release. Data remains at {home}. "
            f"Removed installation record: {removed}. "
            "History, configuration, backups and projects remain. "
            "To delete managed data later, download and verify the removed release's uninstall script, "
            "then rerun it with --purge. "
            "Use the verified installer for the selected release to reinstall.")


def verify_service_removed(unit, unit_name, run, systemctl, installer, home, linger):
    if (run(*systemctl, "show", unit_name, "-p", "FragmentPath", "--value") or
            run(*systemctl, "show", unit_name, "-p", "MainPID", "--value") not in ("", "0")):
        raise DiagnosticError("A service with the same name remains. Reconcile the supervisor.")
    if run(*systemctl, "show", unit_name, "-p", "UnitFileState", "--value") == "enabled" or os.path.lexists(login_wants(unit)):
        raise DiagnosticError("The managed process or its on-demand startup entry is still registered.")
    for suffix in (".socket", ".path"):
        if os.path.lexists(startup_file(unit, suffix)):
            raise DiagnosticError("The managed process or its on-demand startup entry is still registered.")
    installer["authority"](home)
    if account_linger(run) != linger:
        raise DiagnosticError("Account linger policy changed during removal.")


def launch_mcp(run, binary, home, projects, account, args):
    """Run `positronic mcp server` without putting the server password in the environment."""
    if not binary.is_file() or binary.is_symlink():
        raise DiagnosticError(mcp_message(home / "mcp"))
    env = {"HOME": str(account), "POSITRONIC_HOME": str(home), "POSITRONIC_PROJECTS": str(projects)}
    try:
        return run(str(binary), *args, env=env)
    except DiagnosticError:
        raise DiagnosticError(mcp_message(home / "mcp")) from None


def remove(account, root, installer, purge, log):
    config = account / ".config/positronic/native.json"
    removed = config.with_name("native-removed.json")
    pending = root / ".uninstall-pending"
    unit_name = installer["UNIT"]
    unit = account / ".config/systemd/user" / unit_name
    paths = (account / ".local/bin/positronic", account / ".local/bin/positronic-server-cli", unit)
    file_path = installer["file_path"]
    run = installer["run"]
    systemctl = installer["SYSTEMCTL"]
    atomic_file = installer["atomic_file"]
    sync = installer["sync_directory"]

    resuming = os.path.lexists(pending)
    active_record = os.path.lexists(config)
    if not resuming and not active_record and not purge:
        if os.path.lexists(removed):
            retained = json.loads(file_path(removed, private=True).read_text())
            if not isinstance(retained, dict):
                raise DiagnosticError("The removed installation record is inconsistent.")
            log.identify(retained.get("version"))
            log.account_effect(
                retained.get("home", "none recorded"), retained.get("projects", "none recorded"),
                PRESERVED_REMOVAL, ALREADY_REMOVED, ALREADY_REMOVED_SERVICE)
            try:
                release_active_activation(root / "deployment.lock", retained.get("activation"))
            except DiagnosticError:
                note_activation(log, resuming)
                raise
            log.done("The registered deployment is already removed. Its data is preserved. "
                     f"Removed installation record: {removed}. "
                     "Use the verified installer to reinstall, or download and verify the removed release's "
                     "uninstall script and rerun it with --purge to delete managed data.")
            return
        log.identify("none recorded")
        raise DiagnosticError("No native deployment record. Follow the manual removal guide.")
    if resuming:
        log.state = "A previous removal may have applied some changes."
        log.next_action = f"Inspect {pending} and rerun the verified uninstaller with the original purge option."
        log.emit("WARNING", "Resuming a recorded removal.")
        transaction = json.loads(file_path(pending, private=True).read_text())
        if not isinstance(transaction, dict) or transaction.get("schema") != 1:
            raise DiagnosticError("Reconcile the previous removal record before continuing")
        if transaction["purge"] != purge:
            raise DiagnosticError("Resume with the same purge option as the interrupted removal")
        settings = transaction["settings"]
    else:
        record = config if active_record else removed
        if not os.path.lexists(record):
            log.identify("none recorded")
            log.done("No retained deployment data is registered.")
            return
        settings = json.loads(file_path(record, private=True).read_text())
        transaction = dict(schema=1, settings=settings, purge=purge, removeComponents=active_record)
    remove_components = transaction["removeComponents"]
    if active_record and settings != json.loads(file_path(config, private=True).read_text()):
        raise DiagnosticError("Deployment configuration changed during removal")
    if os.path.lexists(removed):
        file_path(removed, private=True)
    inventory = load_inventory(settings, paths, root, unit_name, remove_components, resuming, log)
    for line in scope_lines(inventory, remove_components=remove_components, purge=purge):
        log.emit("INFO", line)
    release = retiring = None
    if remove_components:
        for path in paths:
            confirm_entry(path, inventory["components"][str(path)], missing_ok=resuming)
        package = settings["package"]
        release = root / package
        retiring = root / (".retiring-" + package)
        if os.path.lexists(release):
            confirm_entry(release, inventory["components"][str(release)])
            if os.path.lexists(retiring) or verify(release, architecture="linux-x86_64")[1] != package:
                raise DiagnosticError("Installed release inventory differs")
            identity = installer["directory_identity"](release)
            if resuming and identity != transaction["releaseIdentity"]:
                raise DiagnosticError("Installed release directory was replaced")
            transaction["releaseIdentity"] = identity
            check_tree(release, identity, installer)
        elif not resuming:
            raise DiagnosticError("Installed release is missing")
        elif os.path.lexists(retiring):
            check_tree(retiring, transaction["releaseIdentity"], installer)
    home = Path(settings["home"])
    if (not home.is_absolute() or home.resolve() != home or
            (home.exists() and (home.stat().st_uid != os.getuid() or home.stat().st_mode & 0o077)) or
            (not home.exists() and not (resuming and purge))):
        raise DiagnosticError("Recorded state directory identity is unsafe")
    preserved, removed_text, service = removal_messages(purge)
    log.identify(settings.get("version"))
    log.account_effect(home, settings["projects"], preserved, removed_text, service)
    activation_receipt = None
    if remove_components:
        try:
            if resuming and "activation" in transaction:
                activation_receipt = observe_activation(
                    root / "deployment.lock", transaction["activation"], saved_known=True)
            else:
                activation_receipt = observe_activation(root / "deployment.lock")
        except DiagnosticError:
            note_activation(log, resuming)
            raise
        transaction["activation"] = activation_receipt
    else:
        try:
            live_activation = read_activation(root / "deployment.lock")
        except DiagnosticError:
            note_activation(log, resuming)
            raise
        if live_activation is not None:
            note_activation(log, resuming)
            log.next_action = "Rerun the verified uninstaller without --purge so it can record the activation."
            raise DiagnosticError(ACTIVATION_REMAINS)
    plan = None
    if purge:
        plan = plan_purge(settings, inventory, account=account, root=root, layout="linux")
        for line in plan.lines:
            log.emit("INFO", line)
        log.emit("WARNING", IRREVERSIBLE)
        # A fresh purge confirms before any supervisor query or pending record.
        if not resuming and not confirm_purge(log, resuming=False):
            return
    if remove_components:
        active, boot, linger = inspect_identified_service(
            settings, home, unit, unit_name, run, systemctl, resuming, log)
        if active in ("inactive", "failed") and authority_live(home):
            raise DiagnosticError("The state directory is still in use. The installation was preserved.")
    else:
        active = boot = linger = None
        installer["authority"](home)
        active_state = run(*systemctl, "show", unit_name, "-p", "ActiveState", "--value")
        fragment = run(*systemctl, "show", unit_name, "-p", "FragmentPath", "--value")
        dropins = run(*systemctl, "show", unit_name, "-p", "DropInPaths", "--value")
        if active_state not in ("inactive", "failed") or fragment or dropins:
            raise DiagnosticError("The effective unit or its drop-ins require manual reconciliation")
        quiesce_stopped_service(settings, home, resuming, log)
    log.done("The supervisor, component inventory and selected data were checked.")
    lock = root / "deployment.lock"
    if resuming and removal_complete(
            inventory, purge, plan, remove_components, paths, release, retiring,
            config, removed, lock, unit, unit_name, run, systemctl):
        finish_pending(pending, file_path, inventory)
        sync(root)
        log.done(removal_summary(purge, plan, removed, home, settings["projects"], already=True))
        return
    # Resuming a purge asks again, after the record, supervisor and paths were checked.
    if resuming and purge and not confirm_purge(log, resuming=True):
        return
    log.begin("Removal", "Removing registered service files, launchers and the active release as applicable.")
    if not resuming:
        atomic_file(pending, json.dumps(transaction).encode(), 0o600)
    log.state = "Removal may be partial. Service registration, release files or selected data may still be present."
    log.next_action = f"Inspect {pending}, stop the user service if running, and rerun the verified uninstaller with the same options."
    if purge:
        try:
            if plan.touches(home / "mcp"):
                reconcile_mcp(home, lambda args: launch_mcp(
                    run, account / ".local/bin/positronic", home, settings["projects"], account, args))
        except DiagnosticError:
            log.state = "Removal may be partial. MCP activation may have changed."
            log.next_action = (
                "Reconcile MCP servers with positronic mcp server, then rerun the verified uninstaller "
                "with the same purge option.")
            raise
    if remove_components:
        stop_identified_service(settings, home, unit_name, run, systemctl, active, linger, resuming, log)
        # Disable only after confirmation, so a cancelled purge keeps login startup.
        if boot == "enabled":
            run(*systemctl, "disable", unit_name)
        wants = owned_login_wants(unit)
        if wants is not None:
            wants.unlink()
        if (run(*systemctl, "show", unit_name, "-p", "ActiveState", "--value") not in ("inactive", "failed") or
                authority_live(home)):
            raise DiagnosticError("The service became active. Stop it before resuming removal.")
        try:
            observe_activation(root / "deployment.lock", activation_receipt, saved_known=True)
        except DiagnosticError:
            note_activation(log, resuming, pending_written=True)
            raise
        for path in paths:
            path.unlink(missing_ok=True)
            sync(path.parent)
        run(*systemctl, "daemon-reload")
        verify_service_removed(unit, unit_name, run, systemctl, installer, home, linger)
        if os.path.lexists(release):
            release.rename(retiring)
            sync(root)
        if os.path.lexists(retiring):
            check_tree(retiring, transaction["releaseIdentity"], installer)
            delete_managed_tree(retiring, transaction["releaseIdentity"], allow_shared_write=True)
            sync(root)
        retained = removed_installation(settings, activation_receipt, RELEASE_REFERENCE)
        if not purge:
            atomic_file(removed, (json.dumps(retained, indent=2) + "\n").encode(), 0o600)
            sync(removed.parent)
        config.unlink(missing_ok=True)
        sync(config.parent)
        if purge:
            (root / "deployment.lock").unlink(missing_ok=True)
            sync(root)
        else:
            try:
                release_active_activation(root / "deployment.lock", retained.get("activation"))
            except DiagnosticError:
                note_activation(log, resuming, pending_written=True)
                raise
    if purge:
        log.begin("Data removal", "Deleting the verified managed database, history, configuration, state and backups.")
        apply_purge(plan)
        if plan.cleared():
            removed.unlink(missing_ok=True)
            sync(removed.parent)
        elif remove_components:
            atomic_file(removed, (json.dumps(retained, indent=2) + "\n").encode(), 0o600)
            sync(removed.parent)
    if not removal_complete(
            inventory, purge, plan, remove_components, paths, release, retiring,
            config, removed, lock, unit, unit_name, run, systemctl):
        raise DiagnosticError("Removal is incomplete. Rerun the verified uninstaller with the same options.")
    finish_pending(pending, file_path, inventory)
    sync(root)
    log.begin("Summary", "Removal complete.")
    log.done(removal_summary(purge, plan, removed, home, settings["projects"], already=False))


def main(log):
    parser = DiagnosticParser(description=__doc__)
    parser.add_argument("--purge", action="store_true", help="permanently delete verified managed data")
    args = parser.parse_args()
    os.umask(0o077)
    installer = runpy.run_path(str(Path(__file__).resolve().with_name("positronic-native-install.py")))
    account = Path.home()
    uid = os.getuid()
    if account.resolve(strict=True) != account or account.stat().st_uid != uid:
        raise DiagnosticError("Account HOME must be canonical and owned by the current UID")
    root = account / ".local/share/positronic/native"
    for path in (root, *root.parents):
        if path == account:
            break
        installer["directory_identity"](path)
    with lifecycle_lock(root / ".install.lock"):
        if os.path.lexists(root / ".install-pending"):
            raise DiagnosticError("An interrupted installation must be reconciled before removal")
        for location in (account / ".config/positronic", account / ".local/bin", account / ".config/systemd/user"):
            for path in (location, *location.parents):
                if path == account:
                    break
                if os.path.lexists(path):
                    installer["directory_identity"](path)
        signal.signal(signal.SIGTERM, installer["interrupt"])
        remove(account, root, installer, args.purge, log)


if __name__ == "__main__":
    log = Diagnostics("Uninstall", "linux-x86_64", persist=not any(flag in sys.argv for flag in ("-h", "--help")))
    try:
        main(log)
    except (OSError, ValueError, KeyError, sqlite3.Error, subprocess.SubprocessError, KeyboardInterrupt) as error:
        sys.exit(log.fail(error))
