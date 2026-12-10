"""Choose and delete only the data a native installation has proven it manages.

A purge lists every path it will delete, says the deletion is irreversible,
and waits for the word PURGE on an interactive terminal before the caller
changes the installation. Projects, external configuration, credentials,
Docker, Percival and shared MCP resources stay. A protected item, an unsafe
link, or ownership that cannot be confirmed keeps that path and explains
how to resolve it.

MCP servers that are still activated, and MCP executions that are still
present, are reconciled through `positronic mcp server` before their state
is deleted. That interface does not remove Docker images or shared data.
"""
import errno
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys
import time

from positronic_native_activation import sync_directory
from positronic_native_diagnostics import DiagnosticError


IRREVERSIBLE = "This deletion is irreversible."
TERMINAL = "Purge requires an interactive terminal"
PRESERVE_SHARED = "Docker, Percival and shared MCP resources are preserved."
ID_PATTERN = re.compile(r"[a-z0-9][a-z0-9_-]{0,62}")


def unsafe_message(path):
    return (
        f"Unsafe link or redirect: {path}. It was preserved. "
        "Replace it with a regular file or directory that you own, on the same filesystem, "
        "with no extra hard link, and rerun the verified uninstaller with the same purge option."
    )


def ownership_message(path):
    return (
        f"Ownership cannot be confirmed: {path}. It was preserved. "
        "Confirm that this account owns the path and remove group or world write permission, "
        "then rerun the verified uninstaller with the same purge option."
    )


def protected_message(path):
    return (
        f"Protected data is inside the selected directory: {path}. It was preserved. "
        "Move the project, external configuration, credential, Docker, Percival, or shared MCP resource "
        "out of the managed directory, then rerun the verified uninstaller with the same purge option. "
        "The uninstaller does not delete that protected path."
    )


def replaced_message(path):
    return (
        f"Managed directory was replaced: {path}. It was preserved. "
        "Restore the recorded directory or remove it manually after confirming ownership, "
        "then rerun the verified uninstaller with the same purge option."
    )


def unclaimed_message(path):
    return (
        f"State directory was not recorded as empty at initial installation: {path}. It was preserved. "
        "Use the manual removal procedure in the installation guide for a HOME this installation does not claim. "
        "Keep any path whose ownership you cannot confirm."
    )


def mcp_message(path):
    return (
        f"MCP resources still depend on the state being deleted: {path}. It was preserved. "
        "Run `positronic mcp server list`, then `positronic mcp server deactivate <id> <revision>` "
        "for each activated server, and `positronic mcp server recover-runs` while an execution remains. "
        "Those commands keep Docker images, Percival, and shared MCP data. "
        "Then rerun the verified uninstaller with the same purge option."
    )


class Plan:
    def __init__(self):
        self.lines = []
        self.directories = []
        self.files = []
        self.kept = []
        self.refusals = []
        self.prune_roots = []
        self.protected = []

    def touches(self, path):
        for directory, _identity in self.directories:
            if path == directory or path.is_relative_to(directory):
                return True
        return any(candidate == path or candidate.is_relative_to(path) for candidate in self.files)

    def cleared(self):
        remaining = [path for path, _identity in self.directories if os.path.lexists(path)]
        remaining += [path for path in self.files if os.path.lexists(path)]
        return not self.kept and not remaining


def confirm_purge(log, *, resuming):
    """Ask for PURGE. Return false when the operator cancels.

    Either result is reached before the caller changes the installation.
    No terminal raises, also before those changes.
    """
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        if not resuming:
            log.state = "No files were removed."
        log.next_action = "Run the verified uninstaller in an interactive terminal and type PURGE to delete managed data."
        raise DiagnosticError(TERMINAL)
    # Stay on this line, as the guided prompts do. After a newline, Windows
    # ConPTY submitted the word drawn in the prompt instead of the typed text.
    print("Type PURGE to confirm: ", file=sys.stderr, end="", flush=True)
    if sys.stdin.readline().strip() != "PURGE":
        if not resuming:
            log.state = "No files were removed."
        log.emit("CANCELLED", f"Purge cancelled. {log.state}")
        return False
    return True


def plan_purge(settings, inventory, *, account, root, layout):
    """Describe the purge without deleting or stopping anything."""
    if layout not in ("linux", "portable"):
        raise DiagnosticError("Installation inventory is inconsistent.")
    home = Path(settings["home"])
    plan = Plan()
    credentials = _credential_paths(settings)
    plan.protected = _protected_paths(settings, account, credentials)
    recorded_database = _recorded_database(settings, home, layout)
    recorded_config = _recorded_config(settings, home, layout)
    database = _managed_path(recorded_database, _expected_database(home, layout), home, plan, "database")
    config = _managed_path(recorded_config, _expected_config(home, layout), home, plan, "configuration")
    identity = _claimed_identity(settings, inventory, home, layout)
    _preserve_lines(plan, settings, credentials, recorded_database, recorded_config, home)
    if identity is None:
        plan.kept.append(home)
        plan.lines.append(f"state (preserve): {home}")
        plan.refusals.append(unclaimed_message(home))
    elif _unsafe_home(home, account):
        plan.kept.append(home)
        plan.lines.append(f"state (preserve): {home}")
        plan.refusals.append(protected_message(home))
    elif not os.path.lexists(home):
        plan.lines.append(f"state (delete): {home}")
    else:
        _select_tree(plan, home, identity, database, config, category="state", partial=True)
    for path, backup_identity in _backups(settings, inventory, account, root, layout):
        if not os.path.lexists(path):
            continue
        _select_tree(plan, path, backup_identity, None, None, category="backup", partial=False)
    plan.lines.append(PRESERVE_SHARED)
    plan.lines.extend(plan.refusals)
    return plan


def apply_purge(plan):
    """Delete the planned paths after checking them again. Refused paths stay."""
    mounts = _mounts()
    roots = list(plan.prune_roots)
    for path, identity in plan.directories:
        _recheck_directory(path, identity, plan.protected, mounts)
    for path in plan.files:
        _recheck_file(path)
    owned = []
    for path in plan.files:
        match = [(root, identity) for root, identity in roots if _inside(path, root)]
        if len(match) != 1:
            raise DiagnosticError(unsafe_message(path))
        owned.append((path, match[0][0], match[0][1]))
    for root, identity in roots:
        _recheck_root(root, identity, mounts)
    for path, root, identity in owned:
        _unlink_within(root, identity, path, delete=False)
    for path, identity in plan.directories:
        if os.path.lexists(path):
            delete_managed_tree(path, identity)
            if path.parent.exists():
                sync_directory(path.parent)
    for path, root, identity in owned:
        _unlink_within(root, identity, path, delete=True)
        if path.parent.exists():
            sync_directory(path.parent)
    for root, identity in roots:
        if os.path.lexists(root):
            _prune_empty(root, identity, plan.protected, plan.files)


def reconcile_mcp(home, launch):
    """Deactivate MCP servers and recover executions that still use this HOME.

    `launch` receives the `positronic mcp server` arguments and returns stdout.
    It is not called when nothing activated depends on this state. Shared
    Docker images, Percival and project MCP data are not removed here.
    """
    dependency = _mcp_dependency(home)
    if dependency is None:
        return
    activated, pending = dependency
    mcp = home / "mcp"
    if launch is None:
        raise DiagnosticError(mcp_message(mcp))
    try:
        listed = json.loads(launch(["mcp", "server", "list"]))
    except (OSError, UnicodeError, json.JSONDecodeError, TypeError, DiagnosticError):
        raise DiagnosticError(mcp_message(mcp)) from None
    if not isinstance(listed, list):
        raise DiagnosticError(mcp_message(mcp))
    by_id = {}
    for server in listed:
        if not isinstance(server, dict) or not isinstance(server.get("id"), str) or type(server.get("revision")) is not int:
            raise DiagnosticError(mcp_message(mcp))
        if not ID_PATTERN.fullmatch(server["id"]) or server["revision"] < 1:
            raise DiagnosticError(mcp_message(mcp))
        by_id[server["id"]] = server
    for server_id, _revision in activated:
        current = by_id.get(server_id)
        if current is None or current.get("activated") is not True:
            continue
        try:
            launch(["mcp", "server", "deactivate", server_id, str(current["revision"])])
        except (OSError, DiagnosticError):
            raise DiagnosticError(mcp_message(mcp)) from None
    if pending:
        try:
            launch(["mcp", "server", "recover-runs"])
        except (OSError, DiagnosticError):
            raise DiagnosticError(mcp_message(mcp)) from None
        executions = mcp / "executions"
        if os.path.lexists(executions) and any(executions.iterdir()):
            raise DiagnosticError(mcp_message(mcp))
    again = _mcp_dependency(home)
    if again is not None and again[0]:
        raise DiagnosticError(mcp_message(mcp))


def _preserve_lines(plan, settings, credentials, database, config, home):
    projects = Path(settings["projects"]) if isinstance(settings.get("projects"), str) else None
    if projects is not None:
        plan.lines.append(f"project (preserve): {projects}")
    for path in credentials:
        plan.lines.append(f"credential (preserve): {path}")
    if config is not None and not _inside(config, home):
        plan.lines.append(f"external configuration (preserve): {config}")
    if database is not None and not _inside(database, home):
        plan.lines.append(f"database (preserve): {database}")
        plan.lines.append(f"history (preserve): {database}")


def _managed_path(recorded, expected, home, plan, category):
    """Return the path purge may delete, or none when the recorded path is external."""
    if recorded is None:
        return None
    if recorded == expected and _inside(recorded, home):
        return recorded
    if recorded.is_absolute() and recorded not in plan.protected:
        plan.protected.append(recorded)
        if category == "database":
            for sidecar in _sidecars(recorded):
                if sidecar not in plan.protected:
                    plan.protected.append(sidecar)
    if _inside(recorded, home):
        label = "external configuration" if category == "configuration" else category
        plan.lines.append(f"{label} (preserve): {recorded}")
        if category == "database":
            plan.lines.append(f"history (preserve): {recorded}")
    return None


def _select_tree(plan, root, identity, database, config, *, category, partial):
    info = root.lstat()
    if [info.st_dev, info.st_ino] != identity:
        plan.kept.append(root)
        plan.refusals.append(replaced_message(root))
        plan.lines.append(f"{category} (preserve): {root}")
        return
    problem = _entry_problem(root, info.st_dev, _mounts(), directory=True)
    if problem:
        plan.kept.append(root)
        plan.refusals.append(_problem_message(root, problem))
        plan.lines.append(f"{category} (preserve): {root}")
        return
    safe, refused = _classify(root, _protections_within(plan.protected, root), info.st_dev)
    if refused and not partial:
        plan.kept.append(root)
        plan.refusals.extend(_problem_message(path, kind) for path, kind in refused)
        plan.lines.append(f"{category} (preserve): {root}")
        return
    if refused:
        plan.kept.append(root)
        plan.refusals.extend(_problem_message(path, kind) for path, kind in refused)
        plan.lines.append(f"{category} (preserve): {root}")
        for path in safe:
            _add_file(plan, path, database, config, category)
        plan.prune_roots.append((root, identity))
        return
    for path in safe:
        _add_line(plan, path, database, config, category)
    plan.lines.append(f"{category} (delete): {root}")
    plan.directories.append((root, identity))


def _add_file(plan, path, database, config, category):
    plan.files.append(path)
    _add_line(plan, path, database, config, category)


def _add_line(plan, path, database, config, category):
    kind = category
    if database is not None and path == database:
        plan.lines.append(f"database (delete): {path}")
        plan.lines.append(f"history (delete): {path}")
        return
    if database is not None and path in _sidecars(database):
        kind = "history"
    elif config is not None and path == config:
        kind = "configuration"
    elif category == "state":
        kind = "state"
    plan.lines.append(f"{kind} (delete): {path}")


def _sidecars(database):
    return [Path(str(database) + suffix) for suffix in ("-wal", "-shm", "-journal")]


def _classify(root, protected, device):
    safe = []
    refused = []
    mounts = _mounts()
    for directory, dirnames, filenames in os.walk(root, followlinks=False):
        current = Path(directory)
        kept = []
        for name in dirnames:
            path = current / name
            if _inside_protected(path, protected):
                refused.append((path, "protected"))
                continue
            problem = _entry_problem(path, device, mounts, directory=True)
            if problem:
                refused.append((path, problem))
                continue
            kept.append(name)
        dirnames[:] = kept
        for name in filenames:
            path = current / name
            if _inside_protected(path, protected):
                refused.append((path, "protected"))
                continue
            problem = _entry_problem(path, device, mounts, directory=False)
            if problem:
                refused.append((path, problem))
                continue
            safe.append(path)
    return safe, refused


def _entry_problem(path, device, mounts, *, directory):
    try:
        info = path.lstat()
    except OSError:
        return "ownership"
    if _mounted(path, mounts):
        return "mount"
    if _redirected(info) or info.st_dev != device:
        return "unsafe"
    if directory:
        if not stat.S_ISDIR(info.st_mode):
            return "unsafe"
    elif not stat.S_ISREG(info.st_mode) or (os.name != "nt" and info.st_nlink != 1):
        return "unsafe"
    if os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o022):
        return "ownership"
    return None


def _problem_message(path, kind):
    if kind == "protected":
        return protected_message(path)
    if kind == "ownership":
        return ownership_message(path)
    if kind == "mount":
        return (
            f"Unsafe link or redirect: {path}. It was preserved. "
            "Unmount it, or replace the path with a regular directory that you own on the same filesystem, "
            "and rerun the verified uninstaller with the same purge option."
        )
    return unsafe_message(path)


def _recheck_directory(path, identity, protected, mounts):
    if not os.path.lexists(path):
        return
    info = path.lstat()
    if [info.st_dev, info.st_ino] != identity:
        raise DiagnosticError(replaced_message(path))
    problem = _entry_problem(path, info.st_dev, mounts, directory=True)
    if problem:
        raise DiagnosticError(_problem_message(path, problem))
    _safe, refused = _classify(path, _protections_within(protected, path), info.st_dev)
    if refused:
        raise DiagnosticError(_problem_message(*refused[0]))


def _recheck_root(path, identity, mounts):
    if not os.path.lexists(path):
        raise DiagnosticError(replaced_message(path))
    info = path.lstat()
    if [info.st_dev, info.st_ino] != identity:
        raise DiagnosticError(replaced_message(path))
    problem = _entry_problem(path, info.st_dev, mounts, directory=True)
    if problem:
        raise DiagnosticError(_problem_message(path, problem))


def _unlink_within(root, identity, path, *, delete):
    """Delete one planned file without following a symlink planted above it.

    Path lookup follows intermediate symlinks, so checking only the final
    component would delete a file in the symlink target. Walk from the recorded
    root with O_NOFOLLOW and unlink through that directory handle.
    """
    # A missing final component has nothing to delete. A parent symlink that still
    # resolves to a file stays visible to lexists and is refused by the walk below.
    if not os.path.lexists(path):
        return
    if not _inside(path, root):
        raise DiagnosticError(unsafe_message(path))
    relative = path.relative_to(root)
    if any(part in ("", ".", "..") for part in relative.parts):
        raise DiagnosticError(unsafe_message(path))
    if os.name == "nt":
        _unlink_within_windows(root, identity, path, relative, delete)
        return
    directory = _open_tree(root, identity, relative.parts[:-1])
    try:
        name = relative.parts[-1]
        try:
            # lstat through the directory handle does not follow a final symlink
            # and does not require read permission on the file itself.
            info = os.lstat(name, dir_fd=directory)
        except OSError:
            raise DiagnosticError(unsafe_message(path)) from None
        problem = _file_problem(info, identity[0])
        if problem == "ownership":
            raise DiagnosticError(ownership_message(path))
        if problem:
            raise DiagnosticError(unsafe_message(path))
        if not delete:
            return
        try:
            os.unlink(name, dir_fd=directory)
        except OSError:
            raise DiagnosticError(f"Cannot delete managed data: {path}") from None
    finally:
        os.close(directory)


# Windows imports this module and has neither O_DIRECTORY nor O_NOFOLLOW.
_DIR_FLAGS = (os.O_RDONLY | getattr(os, "O_DIRECTORY", 0) | getattr(os, "O_NOFOLLOW", 0) |
              getattr(os, "O_CLOEXEC", 0))


def _open_tree(root, identity, parts):
    directory = os.open(root, _DIR_FLAGS)
    try:
        info = os.fstat(directory)
        if [info.st_dev, info.st_ino] != identity or not stat.S_ISDIR(info.st_mode):
            raise DiagnosticError(replaced_message(root))
        if info.st_uid != os.getuid() or info.st_mode & 0o022:
            raise DiagnosticError(ownership_message(root))
        for part in parts:
            try:
                nxt = os.open(part, _DIR_FLAGS, dir_fd=directory)
            except OSError:
                raise DiagnosticError(unsafe_message(root.joinpath(*parts))) from None
            os.close(directory)
            directory = nxt
            info = os.fstat(directory)
            if info.st_dev != identity[0] or not stat.S_ISDIR(info.st_mode):
                raise DiagnosticError(unsafe_message(root.joinpath(*parts)))
            if info.st_uid != os.getuid() or info.st_mode & 0o022:
                raise DiagnosticError(ownership_message(root.joinpath(*parts)))
        opened = directory
        directory = None
        return opened
    finally:
        if directory is not None:
            os.close(directory)


def _unlink_within_windows(root, identity, path, relative, delete):
    current = root
    try:
        info = current.lstat()
    except OSError:
        raise DiagnosticError(replaced_message(root)) from None
    if _redirected(info) or [info.st_dev, info.st_ino] != identity:
        raise DiagnosticError(replaced_message(root))
    for part in relative.parts[:-1]:
        current = current / part
        try:
            info = current.lstat()
        except OSError:
            raise DiagnosticError(unsafe_message(current)) from None
        if _redirected(info) or not stat.S_ISDIR(info.st_mode) or info.st_dev != identity[0]:
            raise DiagnosticError(unsafe_message(current))
    target = current / relative.parts[-1]
    try:
        info = target.lstat()
    except OSError:
        if not delete:
            return
        raise DiagnosticError(unsafe_message(target)) from None
    if _redirected(info):
        raise DiagnosticError(unsafe_message(target))
    problem = _file_problem(info, identity[0])
    if problem == "ownership":
        raise DiagnosticError(ownership_message(target))
    if problem:
        raise DiagnosticError(unsafe_message(target))
    if not delete:
        return
    _unlink_windows_file(target)


def _unlink_windows_file(target):
    """Delete one managed file, including a read-only Git object.

    Git writes snapshot objects without the write bit. Windows refuses
    ``unlink`` until that bit is cleared, and a scanner can still hold the
    file for a moment afterwards.
    """
    deadline = time.monotonic() + 15
    while True:
        try:
            os.chmod(target, stat.S_IWRITE | stat.S_IREAD)
        except OSError:
            pass
        try:
            target.unlink()
            return
        except OSError as error:
            if getattr(error, "winerror", None) not in (5, 32, 33) or time.monotonic() >= deadline:
                raise DiagnosticError(f"Cannot delete managed data: {target}") from None
            time.sleep(0.25)


def _file_problem(info, device):
    if not stat.S_ISREG(info.st_mode) or info.st_dev != device:
        return "unsafe"
    if os.name != "nt" and info.st_nlink != 1:
        return "unsafe"
    if os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o022):
        return "ownership"
    return None


def _recheck_file(path):
    if not os.path.lexists(path):
        return
    info = path.lstat()
    if _redirected(info) or not stat.S_ISREG(info.st_mode) or (os.name != "nt" and info.st_nlink != 1):
        raise DiagnosticError(unsafe_message(path))
    if os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o022):
        raise DiagnosticError(ownership_message(path))


def delete_managed_tree(path, identity, *, allow_shared_write=False):
    """Delete one managed directory without following a link planted inside it.

    ``identity`` is the ``[device, inode]`` of the directory that was checked.
    A symlink, another filesystem, a hard link, or an owner that cannot be
    confirmed stops the walk. Purge leaves group-writable and world-writable
    entries in place. Release removal sets ``allow_shared_write`` because those
    files are already part of the tree being retired; the walk still does not
    follow a symlink substituted for one of them.

    Windows keeps the read-only retry. The sharing-lock race is not
    reproducible on this host.
    """
    path = Path(path)
    if path == Path(path.anchor):
        raise DiagnosticError(unsafe_message(path))
    if os.name == "nt":
        _remove_tree_windows(path)
        return
    if (not isinstance(identity, (list, tuple)) or len(identity) != 2 or
            isinstance(identity[0], bool) or isinstance(identity[1], bool) or
            not isinstance(identity[0], int) or not isinstance(identity[1], int)):
        raise DiagnosticError(replaced_message(path))
    expected = [identity[0], identity[1]]
    try:
        directory = os.open(path, _DIR_FLAGS)
    except OSError:
        raise DiagnosticError(unsafe_message(path)) from None
    try:
        info = os.fstat(directory)
        if [info.st_dev, info.st_ino] != expected or not stat.S_ISDIR(info.st_mode):
            raise DiagnosticError(replaced_message(path))
        _require_owner(info, path, allow_shared_write)
        _delete_children(directory, info.st_dev, path, allow_shared_write)
    finally:
        os.close(directory)
    _rmdir_matching(path, expected, allow_shared_write)


def _require_owner(info, path, allow_shared_write):
    if info.st_uid != os.getuid() or (not allow_shared_write and info.st_mode & 0o022):
        raise DiagnosticError(ownership_message(path))


def _grant_owner_access(directory, path, allow_shared_write):
    info = os.fstat(directory)
    _require_owner(info, path, allow_shared_write)
    needed = stat.S_IRUSR | stat.S_IWUSR | stat.S_IXUSR
    if (info.st_mode & needed) != needed:
        try:
            os.fchmod(directory, info.st_mode | needed)
        except OSError:
            raise DiagnosticError(ownership_message(path)) from None


def _delete_children(directory, device, path, allow_shared_write):
    _grant_owner_access(directory, path, allow_shared_write)
    try:
        names = os.listdir(directory)
    except OSError:
        raise DiagnosticError(f"Cannot delete managed data: {path}") from None
    for name in names:
        if name in (".", "..") or "/" in name or "\0" in name:
            raise DiagnosticError(unsafe_message(path))
        child = path / name
        try:
            info = os.lstat(name, dir_fd=directory)
        except OSError:
            raise DiagnosticError(unsafe_message(child)) from None
        if _redirected(info) or info.st_dev != device:
            raise DiagnosticError(unsafe_message(child))
        if stat.S_ISDIR(info.st_mode):
            _require_owner(info, child, allow_shared_write)
            try:
                nested = os.open(name, _DIR_FLAGS, dir_fd=directory)
            except OSError:
                raise DiagnosticError(unsafe_message(child)) from None
            try:
                opened = os.fstat(nested)
                if (not stat.S_ISDIR(opened.st_mode) or opened.st_dev != device or
                        opened.st_ino != info.st_ino):
                    raise DiagnosticError(unsafe_message(child))
                _require_owner(opened, child, allow_shared_write)
                _delete_children(nested, device, child, allow_shared_write)
            finally:
                os.close(nested)
            _remove_name(directory, name, child, allow_shared_write, directory_entry=True)
        elif stat.S_ISREG(info.st_mode):
            if os.name != "nt" and info.st_nlink != 1:
                raise DiagnosticError(unsafe_message(child))
            _require_owner(info, child, allow_shared_write)
            _remove_name(directory, name, child, allow_shared_write, directory_entry=False)
        else:
            raise DiagnosticError(unsafe_message(child))


def _remove_name(directory, name, path, allow_shared_write, *, directory_entry):
    operation = os.rmdir if directory_entry else os.unlink
    try:
        operation(name, dir_fd=directory)
        return
    except OSError as error:
        if error.errno not in (errno.EACCES, errno.EPERM):
            raise DiagnosticError(f"Cannot delete managed data: {path}") from None
    _grant_owner_access(directory, path.parent, allow_shared_write)
    try:
        operation(name, dir_fd=directory)
    except OSError:
        raise DiagnosticError(f"Cannot delete managed data: {path}") from None


def _rmdir_matching(path, identity, allow_shared_write):
    parent = path.parent
    try:
        parent_fd = os.open(parent, _DIR_FLAGS)
    except OSError:
        raise DiagnosticError(unsafe_message(path)) from None
    try:
        try:
            confirm = os.open(path.name, _DIR_FLAGS, dir_fd=parent_fd)
        except OSError:
            raise DiagnosticError(unsafe_message(path)) from None
        try:
            info = os.fstat(confirm)
            if [info.st_dev, info.st_ino] != identity or not stat.S_ISDIR(info.st_mode):
                raise DiagnosticError(replaced_message(path))
            _require_owner(info, path, allow_shared_write)
            try:
                remaining = [name for name in os.listdir(confirm) if name not in (".", "..")]
            except OSError:
                raise DiagnosticError(f"Cannot delete managed data: {path}") from None
            if remaining:
                raise DiagnosticError(f"Cannot delete managed data: {path}")
        finally:
            os.close(confirm)
        _remove_name(parent_fd, path.name, path, allow_shared_write, directory_entry=True)
    finally:
        os.close(parent_fd)


def _remove_tree_windows(path):
    try:
        def retry(function, target, _error):
            try:
                os.chmod(target, stat.S_IWRITE | stat.S_IREAD)
            except OSError:
                pass
            function(target)
        if sys.version_info >= (3, 12):
            shutil.rmtree(path, onexc=retry)
        else:
            shutil.rmtree(path, onerror=lambda function, target, _error: retry(function, target, _error))
    except OSError:
        raise DiagnosticError(f"Cannot delete managed data: {path}") from None


def _prune_empty(root, identity, protected, deleted_files):
    info = root.lstat()
    if _redirected(info) or [info.st_dev, info.st_ino] != identity:
        raise DiagnosticError(replaced_message(root))
    ancestors = set()
    for candidate in deleted_files:
        if not _inside(candidate, root):
            continue
        parent = candidate.parent
        while parent != root and _inside(parent, root):
            ancestors.add(parent)
            parent = parent.parent
    for directory, _dirnames, _filenames in os.walk(root, topdown=False, followlinks=False):
        path = Path(directory)
        if path == root or path not in ancestors or _prune_blocked(path, _protections_within(protected, root)):
            continue
        try:
            info = path.lstat()
            if _redirected(info) or not stat.S_ISDIR(info.st_mode) or info.st_dev != identity[0]:
                continue
            if any(path.iterdir()):
                continue
            path.rmdir()
            sync_directory(path.parent)
        except OSError:
            return


def _prune_blocked(path, protected):
    return any(path == item or _inside(path, item) or _inside(item, path) for item in protected)


def _claimed_identity(settings, inventory, home, layout):
    entry = inventory.get("data", {}).get(str(home)) if isinstance(inventory.get("data"), dict) else None
    identity = settings.get("managedHome") if layout == "linux" else settings.get("homeIdentity")
    if identity is None or entry is None or entry.get("role") != "state":
        return None
    if entry.get("identity") != identity:
        raise DiagnosticError("Installation inventory is inconsistent.")
    return identity


def _expected_database(home, layout):
    if layout == "portable":
        return home / "opencode.db"
    return home / "runtime/data/opencode/opencode-positronic-oci.db"


def _expected_config(home, layout):
    if layout == "portable":
        return home / "opencode.jsonc"
    return home / "runtime/config/opencode/opencode.jsonc"


def _recorded_database(settings, home, layout):
    if layout == "portable":
        return _expected_database(home, layout)
    recorded = settings.get("database")
    if not isinstance(recorded, str):
        return None
    return Path(recorded)


def _recorded_config(settings, home, layout):
    if layout == "portable":
        return _expected_config(home, layout)
    recorded = settings.get("opencodeConfig")
    if not isinstance(recorded, str):
        return None
    return Path(recorded)


def _backups(settings, inventory, account, root, layout):
    data = inventory.get("data", {}) if isinstance(inventory.get("data"), dict) else {}
    if layout == "linux":
        backup_root = account / ".local/state/positronic/backups"
        recorded = settings.get("managedBackups", {})
    else:
        backup_root = root / "backups"
        recorded = {str(backup_root): settings["backupIdentity"]} if settings.get("backupIdentity") else {}
    if not isinstance(recorded, dict):
        raise DiagnosticError("Installation inventory is inconsistent.")
    found = []
    for path, identity in recorded.items():
        entry = data.get(path)
        candidate = Path(path)
        if (entry is None or entry.get("role") != "backup" or entry.get("identity") != identity or
                not candidate.is_absolute()):
            raise DiagnosticError("Installation inventory is inconsistent.")
        if layout == "linux" and (candidate.parent != backup_root or not candidate.name.startswith("native-")):
            raise DiagnosticError("Installation inventory is inconsistent.")
        if layout == "portable" and candidate != backup_root:
            raise DiagnosticError("Installation inventory is inconsistent.")
        found.append((candidate, identity))
    return found


def _credential_paths(settings):
    paths = []
    for key in ("passwordFile", "policyAuthorityKey"):
        if isinstance(settings.get(key), str):
            paths.append(Path(settings[key]))
    for key in ("placement", "bridge"):
        value = settings.get(key) or {}
        if isinstance(value, dict):
            paths.extend(Path(item) for item in value.values() if isinstance(item, str))
    credentials = settings.get("managedCredentials") or {}
    if isinstance(credentials, dict):
        paths.extend(Path(item) for item in credentials)
    return _absolute_unique(paths)


def _protected_paths(settings, account, credentials):
    paths = [account / ".percival", account / ".ssh", *credentials]
    projects = settings.get("projects")
    if isinstance(projects, str):
        paths.append(Path(projects))
        paths.append(Path(projects) / "Projects")
    endpoint = settings.get("dockerHost")
    if isinstance(endpoint, str) and endpoint.startswith("unix:///"):
        paths.append(Path(endpoint[7:]))
    return _absolute_unique(paths)


def _absolute_unique(paths):
    absolute = []
    for path in paths:
        if path.is_absolute() and path not in absolute:
            absolute.append(path)
    return absolute


def _unsafe_home(home, account):
    if not home.is_absolute() or home == account:
        return True
    barriers = [account / ".config", account / ".local", account / ".ssh", account / ".percival"]
    return any(_inside(home, barrier) or _inside(barrier, home) for barrier in barriers)


def _inside(path, parent):
    try:
        return path == parent or path.is_relative_to(parent)
    except ValueError:
        return False


def _protections_within(protected, root):
    """Return protections that apply inside a managed root.

    The projects parent defaults to the account, and the managed home lives
    inside that account. The ancestor must not shield the files selected for
    deletion. A credential or Projects directory inside the home still does.
    """
    return [path for path in protected if path != root and not _inside(root, path)]


def _inside_protected(path, protected):
    return any(_inside(path, item) for item in protected)


def _redirected(info):
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def _mounts():
    mountinfo = Path("/proc/self/mountinfo")
    if not mountinfo.is_file():
        return []
    points = []
    for line in mountinfo.read_text().splitlines():
        fields = line.split()
        if len(fields) >= 5:
            points.append(Path(re.sub(r"\\([0-7]{3})", lambda match: chr(int(match[1], 8)), fields[4])))
    return points


def _mounted(path, mounts):
    return any(mount == path or _inside(mount, path) for mount in mounts)


def _mcp_dependency(home):
    mcp = home / "mcp"
    if not os.path.lexists(mcp):
        return None
    info = mcp.lstat()
    if _redirected(info) or not stat.S_ISDIR(info.st_mode):
        raise DiagnosticError(unsafe_message(mcp))
    if os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o022):
        raise DiagnosticError(ownership_message(mcp))
    registry = mcp / "registry.json"
    activated = []
    if os.path.lexists(registry):
        registry_info = registry.lstat()
        if _redirected(registry_info) or not stat.S_ISREG(registry_info.st_mode):
            raise DiagnosticError(unsafe_message(registry))
        try:
            payload = json.loads(registry.read_text())
        except (OSError, UnicodeError, json.JSONDecodeError):
            raise DiagnosticError(mcp_message(mcp)) from None
        servers = payload.get("servers") if isinstance(payload, dict) else None
        if not isinstance(servers, list):
            raise DiagnosticError(mcp_message(mcp))
        for server in servers:
            if not isinstance(server, dict) or server.get("activated") is not True:
                continue
            server_id = server.get("id")
            revision = server.get("revision")
            if not isinstance(server_id, str) or type(revision) is not int or not ID_PATTERN.fullmatch(server_id) or revision < 1:
                raise DiagnosticError(mcp_message(mcp))
            activated.append((server_id, revision))
    executions = mcp / "executions"
    if os.path.lexists(executions):
        execution_info = executions.lstat()
        if _redirected(execution_info) or not stat.S_ISDIR(execution_info.st_mode):
            raise DiagnosticError(unsafe_message(executions))
    pending = os.path.lexists(executions) and any(executions.iterdir())
    if not activated and not pending:
        return None
    return activated, pending
