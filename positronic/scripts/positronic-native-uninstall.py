"""Remove registered Linux native components and optionally delete managed data."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import signal
import sqlite3
import stat
import subprocess
import sys

sys.dont_write_bytecode = True

from positronic_native_diagnostics import DiagnosticError, DiagnosticParser, Diagnostics
from positronic_native_docker import require_no_mcp_state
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


def purge_paths(settings, account, root):
    home = Path(settings["home"])
    if (not settings.get("managedHome") or home == account or not home.is_relative_to(account)):
        raise DiagnosticError("Data removal requires a HOME recorded as empty at initial installation")
    protected = [root, account / ".config", account / ".local", account / ".ssh",
                 account / ".percival", Path(settings["projects"]) / "Projects"]
    for key in ("passwordFile", "policyAuthorityKey"):
        if settings.get(key):
            protected.append(Path(settings[key]))
    protected.extend(Path(value) for value in (settings.get("bridge") or {}).values())
    protected.extend(Path(value) for value in (settings.get("placement") or {}).values())
    backups = settings.get("managedBackups", {})
    backup_root = account / ".local/state/positronic/backups"
    if any(Path(path).parent != backup_root or not Path(path).name.startswith("native-") for path in backups):
        raise DiagnosticError("Managed backup inventory is invalid")
    if any(home.is_relative_to(path) or path.is_relative_to(home) for path in protected):
        raise DiagnosticError("The managed HOME overlaps a protected directory, project, or credential")
    for key, expected in (("opencodeConfig", home / "runtime/config/opencode/opencode.jsonc"),
                          ("database", home / "runtime/data/opencode/opencode-positronic-oci.db")):
        path = Path(settings[key])
        if path.is_relative_to(home) and path != expected:
            raise DiagnosticError(f"Reconcile externally selected data within the managed HOME: {path}")
    return {str(home): settings["managedHome"], **backups}


def check_credentials(credentials, settings, config, installer, missing_ok):
    allowed = {str(config.with_name(name)) for name in (
        "server-password", "native-placement-private.pem", "native-placement-public.pem",
        "native-tls-server.pem", "native-tls-server-key.pem",
    )}
    placement = set((settings.get("placement") or {}).values())
    if not placement <= credentials.keys() or not credentials.keys() <= allowed:
        raise DiagnosticError("Reconcile the recorded installation credentials before purging")
    for name, digest in credentials.items():
        path = Path(name)
        if not os.path.lexists(path) and missing_ok:
            continue
        if hashlib.sha256(installer["file_path"](path, private=True).read_bytes()).hexdigest() != digest:
            raise DiagnosticError(f"Managed credential changed: {path}")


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
            file_path(removed, private=True)
            log.done("The registered deployment is already removed. Its data is preserved. "
                     "Use the verified installer to reinstall or the verified uninstaller with --purge to delete managed data.")
            return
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
            log.done("No retained deployment data is registered.")
            return
        settings = json.loads(file_path(record, private=True).read_text())
        transaction = dict(schema=1, settings=settings, purge=purge, removeComponents=active_record)
    components = settings.get("managedComponents")
    remove_components = transaction["removeComponents"]
    if active_record and settings != json.loads(file_path(config, private=True).read_text()):
        raise DiagnosticError("Deployment configuration changed during removal")
    if os.path.lexists(removed):
        file_path(removed, private=True)
    if remove_components:
        if not isinstance(components, dict) or set(components) != {str(path) for path in paths}:
            raise DiagnosticError("No matching component inventory. Follow the manual removal guide.")
        for path in paths:
            if resuming and not os.path.lexists(path):
                continue
            info = file_path(path).stat()
            if info.st_uid != os.getuid() or info.st_mode & 0o022:
                raise DiagnosticError(f"Unsafe installed component: {path}")
            if hashlib.sha256(path.read_bytes()).hexdigest() != components[str(path)]:
                raise DiagnosticError(f"Installed component was modified: {path}")

        package = settings["package"]
        if not re.fullmatch(r"[0-9a-f]{64}", package) or Path(settings["release"]) != root / package:
            raise DiagnosticError("Recorded release is outside the managed release location")
        release = root / package
        retiring = root / (".retiring-" + package)
        if os.path.lexists(release):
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
    log.emit("INFO", f"Installed version: {settings.get('version', 'unknown')}. "
             f"State: {home}. Projects parent: {settings['projects']}.")
    log.emit("INFO", "The service must already be stopped. Its registration, launchers and active release will be removed. "
             + ("Managed data will be deleted after confirmation. Projects are preserved." if purge else
                "State, configuration, backups and projects are preserved."))
    if not resuming:
        log.next_action = f"Reconcile sessions and jobs, run systemctl --user stop {unit_name}, then retry."
    installer["authority"](home)
    active = run(*systemctl, "show", unit_name, "-p", "ActiveState", "--value")
    if active not in ("inactive", "failed"):
        raise DiagnosticError("Reconcile sessions, pending inputs and jobs, then stop the native service")
    fragment = run(*systemctl, "show", unit_name, "-p", "FragmentPath", "--value")
    dropins = run(*systemctl, "show", unit_name, "-p", "DropInPaths", "--value")
    if fragment not in (("", str(unit)) if remove_components else ("",)) or dropins:
        raise DiagnosticError("The effective unit or its drop-ins require manual reconciliation")
    boot = run(*systemctl, "show", unit_name, "-p", "UnitFileState", "--value")
    if boot not in ("", "disabled", "enabled"):
        raise DiagnosticError("The native unit has an unexpected startup policy")

    data = purge_paths(settings, account, root) if purge else {}
    credentials = settings.get("managedCredentials", {})
    if purge:
        # Even a standalone deployment can have been switched to Docker outside the installer.
        require_no_mcp_state(home)
        for name, identity in data.items():
            path = Path(name)
            if not os.path.lexists(path) and resuming:
                continue
            check_tree(path, identity, installer)
        check_credentials(credentials, settings, config, installer, resuming)
        if not sys.stdin.isatty() or not sys.stderr.isatty():
            raise DiagnosticError("Purge requires an interactive terminal")
        log.emit("WARNING", "This permanently deletes the managed state, history, configuration, backups and credentials below.")
        for path in (*data, *credentials):
            log.emit("INFO", str(path))
        log.emit("INFO", "Type PURGE to confirm:")
        if sys.stdin.readline().rstrip("\r\n") != "PURGE":
            log.emit("CANCELLED", f"Purge cancelled. {log.state}")
            return

    log.done("The supervisor, component inventory and selected data were checked.")
    log.begin("Removal", "Removing registered service files, launchers and the active release as applicable.")
    if not resuming:
        atomic_file(pending, json.dumps(transaction).encode(), 0o600)
    log.state = "Removal may be partial. Service registration, release files or selected data may still be present."
    log.next_action = f"Inspect {pending}, stop the user service if running, and rerun the verified uninstaller with the same options."
    if remove_components:
        if boot == "enabled":
            run(*systemctl, "disable", unit_name)
        if run(*systemctl, "show", unit_name, "-p", "ActiveState", "--value") not in ("inactive", "failed"):
            raise DiagnosticError("The service became active. Stop it before resuming removal.")
        installer["authority"](home)
        for path in paths:
            path.unlink(missing_ok=True)
            sync(path.parent)
        run(*systemctl, "daemon-reload")
        if (run(*systemctl, "show", unit_name, "-p", "FragmentPath", "--value") or
                run(*systemctl, "show", unit_name, "-p", "MainPID", "--value") not in ("", "0")):
            raise DiagnosticError("A service with the same name remains. Reconcile the supervisor.")
        installer["authority"](home)
        if os.path.lexists(release):
            release.rename(retiring)
            sync(root)
        if os.path.lexists(retiring):
            check_tree(retiring, transaction["releaseIdentity"], installer)
            shutil.rmtree(retiring)
            sync(root)
        retained = {key: value for key, value in settings.items() if key not in
                    ("binary", "release", "package", "sha256", "managedComponents", "cli")}
        if not purge:
            atomic_file(removed, (json.dumps(retained, indent=2) + "\n").encode(), 0o600)
        config.unlink(missing_ok=True)
        sync(config.parent)
    if purge:
        log.begin("Data removal", "Deleting the verified managed paths and local service credentials.")
        for name, identity in data.items():
            path = Path(name)
            if os.path.lexists(path):
                check_tree(path, identity, installer)
                shutil.rmtree(path)
                sync(path.parent)
        check_credentials(credentials, settings, config, installer, resuming)
        for name in credentials:
            Path(name).unlink(missing_ok=resuming)
        removed.unlink(missing_ok=True)
        sync(removed.parent)
    pending.unlink()
    sync(root)
    log.begin("Summary", "Removal complete.")
    log.done((f"Removed the registered native deployment and managed data. Projects remain under {settings['projects']}."
              if purge else f"Removed the native unit, launchers and active release. Data remains at {home}. "
              "Use the verified uninstaller with --purge to delete managed data.")
             + " Use the verified installer for the selected release to reinstall.")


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
    for location in (root, account / ".config/positronic", account / ".local/bin",
                     account / ".config/systemd/user"):
        for path in (location, *location.parents):
            if path == account:
                break
            if (path.is_symlink() or not path.is_dir() or path.stat().st_uid != uid or
                    path.stat().st_mode & 0o022):
                raise DiagnosticError(f"Unsafe or missing deployment directory: {path}")
    fd = os.open(root / ".install.lock", os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as lock:
        info = os.fstat(lock.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != uid or info.st_mode & 0o077:
            raise DiagnosticError("Unsafe installer lock")
        fcntl.flock(lock, fcntl.LOCK_EX)
        if os.path.lexists(root / ".install-pending"):
            raise DiagnosticError("An interrupted installation must be reconciled before removal")
        signal.signal(signal.SIGTERM, installer["interrupt"])
        remove(account, root, installer, args.purge, log)


if __name__ == "__main__":
    log = Diagnostics("Uninstall", "linux-x86_64", persist=not any(flag in sys.argv for flag in ("-h", "--help")))
    try:
        main(log)
    except (OSError, ValueError, KeyError, sqlite3.Error, subprocess.SubprocessError, KeyboardInterrupt) as error:
        sys.exit(log.fail(error))
