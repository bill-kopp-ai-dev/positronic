#!/usr/bin/env python3
"""Purge lists managed paths, confirms in the terminal, and deletes only those paths."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from positronic_native_activation import removed_installation
from positronic_native_choices import state_path
from positronic_native_diagnostics import DiagnosticError
from positronic_native_inventory import directory_entry, file_entry, make_inventory, scope_lines
import positronic_native_purge as purge
from positronic_native_purge import (
    IRREVERSIBLE, PRESERVE_SHARED, TERMINAL, apply_purge, confirm_purge, delete_managed_tree, plan_purge,
    reconcile_mcp,
)


def load_script(name):
    path = Path(__file__).resolve().parents[1] / "scripts" / name
    spec = importlib.util.spec_from_file_location(name.replace("-", "_").replace(".py", ""), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def settle_database(path):
    path.unlink(missing_ok=True)
    connection = sqlite3.connect(path)
    try:
        connection.execute("CREATE TABLE session (id INTEGER)")
        connection.commit()
    finally:
        connection.close()
    path.chmod(0o600)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inode(path):
    info = path.stat()
    return [info.st_dev, info.st_ino]


class Log:
    def __init__(self):
        self.state = ""
        self.next_action = ""
        self.events = []

    def emit(self, status, message):
        self.events.append((status, message))

    def begin(self, stage, message):
        self.emit("START", message)

    def done(self, message):
        self.emit("OK", message)

    def identify(self, version):
        self.emit("INFO", f"Operation version: {version}")

    def compare_versions(self, installed, requested):
        self.emit("INFO", f"Installed version: {installed}. Requested version: {requested}.")

    def account_effect(self, state, projects, preserved, removed, service, *, profile=None, port=None):
        self.emit("INFO", f"State: {state}. Projects parent: {projects}. Preserved: {preserved}.")


class Terminal:
    def __init__(self, line, tty=True):
        self.line = line
        self.tty = tty
        self.written = ""

    def isatty(self):
        return self.tty

    def readline(self):
        return self.line

    def write(self, text):
        self.written += text

    def flush(self):
        return None


class PurgePlanTest(unittest.TestCase):
    def setUp(self):
        self.saved_umask = os.umask(0o077)
        self.service = {"kind": "systemd-user", "id": "positronic-broker-native.service", "owner": os.getuid()}

    def tearDown(self):
        os.umask(self.saved_umask)

    def inventory(self, home, identity, extra=None):
        data = {str(home): directory_entry("state", os.getuid(), identity)}
        data.update(extra or {})
        return make_inventory("0.1.2", self.service, {}, data)

    def test_confirmation_accepts_only_the_exact_word(self):
        prompt = Terminal("PURGE\n")
        with patch("positronic_native_purge.sys.stdin", prompt), patch("positronic_native_purge.sys.stderr", prompt):
            self.assertTrue(confirm_purge(Log(), resuming=False))
            self.assertEqual(prompt.written, "Type PURGE to confirm: ")
            prompt.line = "PURGE \r\n"
            self.assertTrue(confirm_purge(Log(), resuming=False))
            prompt.line = "cancel\n"
            cancelled = Log()
            cancelled.state = "already set"
            self.assertFalse(confirm_purge(cancelled, resuming=False))
            self.assertEqual(cancelled.state, "No files were removed.")
            self.assertIn(("CANCELLED", "Purge cancelled. No files were removed."), cancelled.events)
            resumed = Log()
            resumed.state = "A previous removal may have applied some changes."
            self.assertFalse(confirm_purge(resumed, resuming=True))
            self.assertEqual(resumed.state, "A previous removal may have applied some changes.")
            prompt.line = "purge\n"
            self.assertFalse(confirm_purge(Log(), resuming=False))
            prompt.tty = False
            with self.assertRaises(DiagnosticError) as raised:
                confirm_purge(Log(), resuming=False)
            self.assertEqual(str(raised.exception), TERMINAL)

    def test_scope_preserves_credentials_while_purging_state(self):
        lines = scope_lines(make_inventory("0.1.2", self.service, {}, {
            "/tmp/positronic-credential": file_entry("credential", os.getuid(), "a" * 64),
            "/tmp/positronic-state": directory_entry("state", os.getuid(), [1, 2]),
        }), remove_components=False, purge=True)
        self.assertIn("managed data credential (preserve): /tmp/positronic-credential", lines)
        self.assertIn("managed data state (delete): /tmp/positronic-state", lines)

    def test_refuses_unsafe_links_permissions_and_protected_children(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory)
            home = account / ".positronic-new"
            home.mkdir(mode=0o700)
            database = home / "runtime/data/opencode/opencode-positronic-oci.db"
            database.parent.mkdir(parents=True, mode=0o700)
            database.write_bytes(b"db")
            database.chmod(0o600)
            config = home / "runtime/config/opencode/opencode.jsonc"
            config.parent.mkdir(parents=True, mode=0o700)
            config.write_text("{}\n")
            config.chmod(0o600)
            safe = home / "safe-state.txt"
            safe.write_text("safe\n")
            safe.chmod(0o600)
            outside = account / "outside.txt"
            outside.write_text("outside\n")
            outside.chmod(0o600)
            linked = home / "linked"
            linked.symlink_to(outside)
            hard = home / "hard"
            hard.write_text("hard\n")
            hard.chmod(0o600)
            os.link(hard, home / "hard-extra")
            exposed = home / "exposed"
            exposed.write_text("exposed\n")
            exposed.chmod(0o666)
            opened = home / "opened"
            opened.mkdir(mode=0o700)
            (opened / "nested.txt").write_text("nested\n")
            opened.chmod(0o707)
            project = home / "Projects" / "demo"
            project.mkdir(parents=True, mode=0o700)
            proof = project / "proof.txt"
            proof.write_text("project\n")
            proof.chmod(0o600)
            password = account / ".config/positronic/server-password"
            password.parent.mkdir(parents=True, mode=0o700)
            password.write_text("secret\n")
            password.chmod(0o600)
            custom = home / "custom.jsonc"
            custom.write_text("custom\n")
            custom.chmod(0o600)
            settings = {
                "home": str(home), "projects": str(home / "Projects"), "database": str(database),
                "opencodeConfig": str(custom), "managedHome": inode(home), "managedBackups": {},
                "passwordFile": str(password),
            }
            plan = plan_purge(settings, self.inventory(home, settings["managedHome"]),
                              account=account, root=account / "root", layout="linux")
            text = "\n".join(plan.lines)
            self.assertIn(f"database (delete): {database}", text)
            self.assertIn(f"history (delete): {database}", text)
            self.assertIn(f"external configuration (preserve): {custom}", text)
            self.assertIn(f"credential (preserve): {password}", text)
            self.assertIn(f"project (preserve): {home / 'Projects'}", text)
            self.assertIn(PRESERVE_SHARED, plan.lines)
            self.assertIn("Unsafe link or redirect:", text)
            self.assertIn("Ownership cannot be confirmed:", text)
            self.assertIn("Protected data is inside the selected directory:", text)
            self.assertIn(str(linked), text)
            self.assertIn(str(exposed), text)
            apply_purge(plan)
            self.assertFalse(database.exists())
            self.assertFalse(safe.exists())
            self.assertFalse(config.exists())
            self.assertTrue(linked.is_symlink())
            self.assertEqual(outside.read_text(), "outside\n")
            self.assertEqual(hard.read_text(), "hard\n")
            self.assertEqual(exposed.read_text(), "exposed\n")
            self.assertEqual((opened / "nested.txt").read_text(), "nested\n")
            self.assertEqual(proof.read_text(), "project\n")
            self.assertEqual(custom.read_text(), "custom\n")
            self.assertEqual(password.read_text(), "secret\n")
            self.assertTrue(home.is_dir())

    def test_external_database_and_unclaimed_home_stay(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory)
            home = account / ".positronic-new"
            home.mkdir(mode=0o700)
            (home / "marker.txt").write_text("state\n")
            external = account / "external.db"
            external.write_bytes(b"external")
            external.chmod(0o600)
            identity = inode(home)
            settings = {
                "home": str(home), "projects": str(account / "Projects"), "database": str(external),
                "opencodeConfig": str(home / "runtime/config/opencode/opencode.jsonc"),
                "managedHome": identity, "managedBackups": {},
            }
            claimed = plan_purge(settings, self.inventory(home, identity),
                                 account=account, root=account / "root", layout="linux")
            self.assertIn(f"database (preserve): {external}", claimed.lines)
            self.assertIn(f"history (preserve): {external}", claimed.lines)
            self.assertIn((home, identity), claimed.directories)
            apply_purge(claimed)
            self.assertFalse(home.exists())
            self.assertTrue(external.is_file())

            home.mkdir(mode=0o700)
            (home / "marker.txt").write_text("state\n")
            unclaimed = plan_purge(
                {"home": str(home), "projects": str(account / "Projects"), "managedBackups": {}},
                make_inventory("0.1.2", self.service, {}, {}),
                account=account, root=account / "root", layout="linux")
            self.assertIn(f"State directory was not recorded as empty at initial installation: {home}", "\n".join(unclaimed.lines))
            apply_purge(unclaimed)
            self.assertEqual((home / "marker.txt").read_text(), "state\n")

            blocked = plan_purge(
                {"home": str(account), "projects": str(account / "Projects"),
                 "managedHome": inode(account), "managedBackups": {}},
                self.inventory(account, inode(account)),
                account=account, root=account / "root", layout="linux")
            self.assertEqual(blocked.directories, [])
            self.assertIn(account, blocked.kept)
            apply_purge(blocked)
            self.assertTrue(home.is_dir())

    def test_reconcile_uses_plan5_commands_and_hides_output(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory) / "home"
            home.mkdir(mode=0o700)
            self.assertIsNone(reconcile_mcp(home, lambda args: (_ for _ in ()).throw(AssertionError(args))))
            mcp = home / "mcp"
            mcp.mkdir(mode=0o700)
            registry = mcp / "registry.json"
            registry.write_text(json.dumps({"servers": [{"id": "alpha", "revision": 2, "activated": True}]}))
            registry.chmod(0o600)
            executions = mcp / "executions"
            executions.mkdir(mode=0o700)
            (executions / "run-1").write_text("run\n")
            calls = []

            def launch(args):
                calls.append(args)
                if args == ["mcp", "server", "list"]:
                    return json.dumps([{"id": "alpha", "revision": 4, "activated": True, "scope": "project"}])
                if args == ["mcp", "server", "deactivate", "alpha", "4"]:
                    registry.write_text(json.dumps({"servers": [{"id": "alpha", "revision": 4, "activated": False}]}))
                    return ""
                if args == ["mcp", "server", "recover-runs"]:
                    for child in executions.iterdir():
                        child.unlink()
                    return ""
                raise AssertionError(args)

            reconcile_mcp(home, launch)
            self.assertEqual(calls, [
                ["mcp", "server", "list"],
                ["mcp", "server", "deactivate", "alpha", "4"],
                ["mcp", "server", "recover-runs"],
            ])
            registry.write_text(json.dumps({"servers": [{"id": "alpha", "revision": 4, "activated": True}]}))
            with self.assertRaises(DiagnosticError) as hidden:
                reconcile_mcp(home, lambda args: "SUPER-SECRET-VALUE")
            self.assertNotIn("SUPER-SECRET-VALUE", str(hidden.exception))
            self.assertIn("positronic mcp server list", str(hidden.exception))
            linked = home / "linked-mcp"
            linked.symlink_to(mcp)
            moved = home / "mcp-real"
            mcp.rename(moved)
            linked.rename(home / "mcp")
            calls.clear()
            with self.assertRaises(DiagnosticError) as unsafe:
                reconcile_mcp(home, lambda args: calls.append(args))
            self.assertEqual(calls, [])
            self.assertIn("Unsafe link or redirect:", str(unsafe.exception))

    def test_portable_state_keeps_its_server_password(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory)
            home = account / "state"
            home.mkdir(mode=0o700)
            database = home / "opencode.db"
            database.write_bytes(b"db")
            database.chmod(0o600)
            config = home / "opencode.jsonc"
            config.write_text("{}\n")
            config.chmod(0o600)
            password = home / "server-password"
            password.write_text("secret\n")
            password.chmod(0o600)
            identity = inode(home)
            settings = {
                "home": str(home), "homeIdentity": identity, "projects": str(account / "Projects"),
                "passwordFile": str(password),
            }
            plan = plan_purge(settings, self.inventory(home, identity),
                              account=account, root=account / "root", layout="portable")
            self.assertIn(database, plan.files)
            self.assertIn(config, plan.files)
            self.assertNotIn(password, plan.files)
            self.assertNotIn(home, [path for path, _identity in plan.directories])
            self.assertIn(f"credential (preserve): {password}", plan.lines)
            self.assertFalse(plan.cleared())
            apply_purge(plan)
            self.assertFalse(database.exists())
            self.assertFalse(config.exists())
            self.assertEqual(password.read_text(), "secret\n")
            self.assertTrue(home.is_dir())

    def test_state_directory_named_projects_is_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory).resolve()
            if Path(account).absolute().resolve() != account:
                self.skipTest("temporary directory is not canonical")
            work = account / "work"
            work.mkdir(mode=0o700)
            for name in ("Projects", "projects", "PROJECTS", ".config", ".Config"):
                with self.assertRaises(DiagnosticError):
                    state_path(account, account / name)
            home = account / ".positronic-new"
            home.mkdir(mode=0o700)
            self.assertEqual(state_path(account, home), home)

    def test_empty_protected_project_directories_stay(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory)
            home = account / ".positronic-new"
            projects = home / "Projects"
            empty = projects / "demo" / "notes"
            empty.mkdir(parents=True, mode=0o700)
            proof = projects / "demo" / "proof.txt"
            proof.write_text("project\n")
            proof.chmod(0o600)
            runtime = home / "runtime"
            runtime.mkdir(mode=0o700)
            note = runtime / "note.txt"
            note.write_text("state\n")
            note.chmod(0o600)
            identity = inode(home)
            settings = {
                "home": str(home), "projects": str(projects), "managedHome": identity, "managedBackups": {},
            }
            plan = plan_purge(settings, self.inventory(home, identity),
                              account=account, root=account / "root", layout="linux")
            apply_purge(plan)
            self.assertFalse(note.exists())
            self.assertFalse(runtime.exists())
            self.assertTrue(empty.is_dir())
            self.assertEqual(proof.read_text(), "project\n")
            self.assertTrue(home.is_dir())

    def test_parent_symlink_cannot_delete_outside_the_managed_tree(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory)
            home = account / ".positronic-new"
            projects = home / "Projects" / "demo"
            projects.mkdir(parents=True, mode=0o700)
            (projects / "proof.txt").write_text("project\n")
            runtime = home / "runtime"
            runtime.mkdir(mode=0o700)
            note = runtime / "note.txt"
            note.write_text("inside\n")
            note.chmod(0o600)
            outside = account / "outside"
            outside.mkdir(mode=0o700)
            victim = outside / "note.txt"
            victim.write_text("keep\n")
            victim.chmod(0o600)
            identity = inode(home)
            settings = {
                "home": str(home), "projects": str(home / "Projects"),
                "managedHome": identity, "managedBackups": {},
            }
            plan = plan_purge(settings, self.inventory(home, identity),
                              account=account, root=account / "root", layout="linux")
            self.assertIn(note, plan.files)
            note.unlink()
            runtime.rmdir()
            runtime.symlink_to(outside)
            with self.assertRaises(DiagnosticError) as raised:
                apply_purge(plan)
            self.assertIn("Unsafe link or redirect", str(raised.exception))
            self.assertEqual(victim.read_text(), "keep\n")
            self.assertTrue((projects / "proof.txt").is_file())


class LinuxPurgeRemovalTest(unittest.TestCase):
    def setUp(self):
        self.saved_umask = os.umask(0o077)
        self.uninstall = load_script("positronic-native-uninstall.py")
        self.install = load_script("positronic-native-install.py")
        self.original_confirm = self.uninstall.confirm_purge
        self.original_verify = self.uninstall.verify
        self.original_quiesce = self.uninstall.require_quiescent

    def tearDown(self):
        self.uninstall.confirm_purge = self.original_confirm
        self.uninstall.verify = self.original_verify
        self.uninstall.require_quiescent = self.original_quiesce
        os.umask(self.saved_umask)

    def installer(self, run):
        return {
            "UNIT": self.install.UNIT,
            "file_path": self.install.file_path,
            "run": run,
            "SYSTEMCTL": self.install.SYSTEMCTL,
            "atomic_file": self.install.atomic_file,
            "sync_directory": self.install.sync_directory,
            "directory_identity": self.install.directory_identity,
            "authority": self.install.authority,
        }

    def supervisor(self, order, active="inactive"):
        phase = {"active": active}

        def run(*argv, env=None, cwd=None, input=None):
            verb = argv[2] if len(argv) > 2 else argv[0]
            order.append(verb)
            if argv[0] == "loginctl":
                return "no"
            if verb == "show":
                if "ActiveState" in argv:
                    return phase["active"]
                if "FragmentPath" in argv or "DropInPaths" in argv:
                    return ""
                if "UnitFileState" in argv:
                    return "disabled"
                if "MainPID" in argv:
                    return "0"
            if verb == "stop":
                phase["active"] = "inactive"
                return ""
            if verb in ("disable", "daemon-reload"):
                return ""
            raise AssertionError(argv)

        return run

    def tree(self, account, *, project_inside=False):
        home = account / ".positronic-new"
        home.mkdir(mode=0o700)
        database = home / "runtime/data/opencode/opencode-positronic-oci.db"
        database.parent.mkdir(parents=True, mode=0o700)
        database.write_bytes(b"db-bytes")
        database.chmod(0o600)
        wal = Path(str(database) + "-wal")
        wal.write_bytes(b"wal")
        wal.chmod(0o600)
        config = home / "runtime/config/opencode/opencode.jsonc"
        config.parent.mkdir(parents=True, mode=0o700)
        config.write_text('{"theme":"fixture"}\n')
        config.chmod(0o600)
        projects = home / "Projects" if project_inside else account / "Projects"
        project = projects / "demo"
        project.mkdir(parents=True, mode=0o700)
        proof = project / "proof.txt"
        proof.write_text("native-search-fixture\n")
        proof.chmod(0o600)
        password = account / ".config/positronic/server-password"
        password.parent.mkdir(parents=True, mode=0o700)
        password.write_text("original-password\n")
        password.chmod(0o600)
        backup = account / ".local/state/positronic/backups/native-fixture"
        backup.mkdir(parents=True, mode=0o700)
        (backup / "database.sqlite").write_bytes(b"backup")
        (backup / "database.sqlite").chmod(0o600)
        root = account / ".local/share/positronic/native"
        root.mkdir(parents=True, mode=0o700)
        return {
            "home": home, "database": database, "wal": wal, "config": config, "projects": projects,
            "proof": proof, "password": password, "backup": backup, "root": root,
        }

    def settings(self, paths, *, active=False):
        password = paths["password"]
        recorded = digest(password)
        password.write_text("changed-password\n")
        password.chmod(0o600)
        body = {
            "version": "0.1.2", "home": str(paths["home"]), "projects": str(paths["projects"]),
            "database": str(paths["database"]), "opencodeConfig": str(paths["config"]),
            "passwordFile": str(password), "port": 4096,
            "managedHome": inode(paths["home"]),
            "managedBackups": {str(paths["backup"]): inode(paths["backup"])},
            "managedCredentials": {str(password): recorded},
        }
        service = {"kind": "systemd-user", "id": self.install.UNIT, "owner": os.getuid()}
        data = {
            str(paths["home"]): directory_entry("state", os.getuid(), body["managedHome"]),
            str(paths["backup"]): directory_entry("backup", os.getuid(), body["managedBackups"][str(paths["backup"])]),
            str(password): file_entry("credential", os.getuid(), recorded),
        }
        components = {}
        if active:
            package = "ab" * 32
            release = paths["root"] / package
            release.mkdir(mode=0o700)
            (release / "marker").write_text("release\n")
            (release / "marker").chmod(0o644)
            launcher = paths["account"] / ".local/bin/positronic"
            launcher.parent.mkdir(mode=0o700)
            launcher.write_text("#!/bin/sh\nexit 0\n")
            launcher.chmod(0o755)
            cli = paths["account"] / ".local/bin/positronic-server-cli"
            cli.write_text("#!/bin/sh\nexit 0\n")
            cli.chmod(0o755)
            unit = paths["account"] / ".config/systemd/user" / self.install.UNIT
            unit.parent.mkdir(parents=True, mode=0o700)
            unit.write_text("[Service]\nExecStart=/bin/true\n")
            unit.chmod(0o644)
            components = {
                str(launcher): file_entry("launcher", os.getuid(), digest(launcher)),
                str(cli): file_entry("cli", os.getuid(), digest(cli)),
                str(unit): file_entry("unit", os.getuid(), digest(unit)),
                str(release): directory_entry("release", os.getuid(), self.install.directory_identity(release)),
            }
            body.update(package=package, release=str(release), managedComponents={
                path: entry["sha256"] for path, entry in components.items() if "sha256" in entry
            })
            paths.update(release=release, launcher=launcher, unit=unit)
        body["installationInventory"] = make_inventory("0.1.2", service, components, data)
        return body

    def write_record(self, path, body):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(body) + "\n")
        path.chmod(0o600)

    def test_removed_record_deletes_only_proven_data(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths = self.tree(account)
            body = self.settings(paths)
            body["removed"] = True
            removed = account / ".config/positronic/native-removed.json"
            self.write_record(removed, body)
            order = []
            self.uninstall.confirm_purge = lambda log, *, resuming: order.append("confirm") or True
            log = Log()
            settle_database(paths["database"])
            paths["wal"].write_bytes(b"wal")
            paths["wal"].chmod(0o600)
            self.uninstall.remove(account, paths["root"], self.installer(self.supervisor(order)), True, log)
            messages = [message for _status, message in log.events]
            self.assertLess(order.index("confirm"), order.index("show"))
            self.assertNotIn("stop", order)
            self.assertIn(IRREVERSIBLE, messages)
            self.assertIn(f"database (delete): {paths['database']}", messages)
            self.assertIn(f"history (delete): {paths['wal']}", messages)
            self.assertIn(f"configuration (delete): {paths['config']}", messages)
            self.assertIn(f"backup (delete): {paths['backup']}", messages)
            self.assertIn(f"credential (preserve): {paths['password']}", messages)
            self.assertFalse(paths["home"].exists())
            self.assertFalse(paths["backup"].exists())
            self.assertFalse(removed.exists())
            self.assertFalse((paths["root"] / ".uninstall-pending").exists())
            self.assertEqual(paths["password"].read_text(), "changed-password\n")
            self.assertEqual(paths["proof"].read_text(), "native-search-fixture\n")

    def test_project_inside_home_is_kept_with_the_removed_record(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths = self.tree(account, project_inside=True)
            body = self.settings(paths)
            body["removed"] = True
            removed = account / ".config/positronic/native-removed.json"
            self.write_record(removed, body)
            self.uninstall.confirm_purge = lambda log, *, resuming: True
            settle_database(paths["database"])
            paths["wal"].write_bytes(b"wal")
            paths["wal"].chmod(0o600)
            self.uninstall.remove(account, paths["root"], self.installer(self.supervisor([])), True, Log())
            self.assertFalse(paths["database"].exists())
            self.assertFalse(paths["backup"].exists())
            self.assertEqual(paths["proof"].read_text(), "native-search-fixture\n")
            self.assertEqual(paths["password"].read_text(), "changed-password\n")
            self.assertTrue(paths["home"].is_dir())
            self.assertTrue(json.loads(removed.read_text())["removed"])

    def test_cancel_and_missing_terminal_leave_an_active_installation(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths = self.tree(account)
            paths["account"] = account
            body = self.settings(paths, active=True)
            config = account / ".config/positronic/native.json"
            self.write_record(config, body)
            package = body["package"]
            order = []
            self.uninstall.verify = lambda release, architecture=None: ({}, package)
            self.uninstall.confirm_purge = lambda log, *, resuming: order.append("confirm") or False
            log = Log()
            self.uninstall.remove(account, paths["root"], self.installer(self.supervisor(order, active="active")), True, log)
            self.assertEqual(order, ["confirm"])
            self.assertFalse((paths["root"] / ".uninstall-pending").exists())
            self.assertEqual(paths["database"].read_bytes(), b"db-bytes")
            self.assertEqual(paths["config"].read_text(), '{"theme":"fixture"}\n')
            self.assertEqual(paths["password"].read_text(), "changed-password\n")
            self.assertTrue(paths["launcher"].is_file())
            self.assertTrue(paths["unit"].is_file())
            self.assertTrue(config.is_file())

            order.clear()
            self.uninstall.confirm_purge = self.original_confirm
            stdin = Terminal("", tty=False)
            stderr = Terminal("", tty=False)
            with patch("positronic_native_purge.sys.stdin", stdin), patch("positronic_native_purge.sys.stderr", stderr):
                with self.assertRaises(DiagnosticError) as raised:
                    self.uninstall.remove(
                        account, paths["root"], self.installer(self.supervisor(order, active="active")), True, Log())
            self.assertEqual(str(raised.exception), TERMINAL)
            self.assertEqual(order, [])
            self.assertTrue(paths["database"].is_file())
            self.assertTrue(paths["launcher"].is_file())
            self.assertFalse((paths["root"] / ".uninstall-pending").exists())

    def test_active_purge_confirms_before_stop(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths = self.tree(account)
            paths["account"] = account
            body = self.settings(paths, active=True)
            self.write_record(account / ".config/positronic/native.json", body)
            package = body["package"]
            order = []
            self.uninstall.verify = lambda release, architecture=None: ({}, package)
            self.uninstall.require_quiescent = lambda *args, **kwargs: None
            self.uninstall.confirm_purge = lambda log, *, resuming: order.append("confirm") or True
            self.uninstall.remove(
                account, paths["root"], self.installer(self.supervisor(order, active="active")), True, Log())
            self.assertLess(order.index("confirm"), order.index("stop"))
            self.assertFalse(paths["home"].exists())
            self.assertFalse(paths["backup"].exists())
            self.assertFalse(paths["launcher"].exists())
            self.assertFalse(paths["unit"].exists())
            self.assertFalse(paths["release"].exists())
            self.assertFalse((account / ".config/positronic/native.json").exists())
            self.assertFalse((account / ".config/positronic/native-removed.json").exists())
            self.assertFalse((paths["root"] / ".uninstall-pending").exists())
            self.assertEqual(paths["password"].read_text(), "changed-password\n")
            self.assertEqual(paths["proof"].read_text(), "native-search-fixture\n")


class PortablePurgeRemovalTest(unittest.TestCase):
    def setUp(self):
        self.saved_umask = os.umask(0o077)
        self.portable = load_script("positronic-native-portable.py")
        self.original_confirm = self.portable.confirm_purge
        self.original_running = self.portable.Supervisor.running

    def tearDown(self):
        self.portable.confirm_purge = self.original_confirm
        self.portable.Supervisor.running = self.original_running
        os.umask(self.saved_umask)

    def removed_installation(self, account, *, projects=None):
        root = account / ".positronic-native"
        home = root / "state"
        projects = account / "Projects" if projects is None else projects
        release = root / "releases" / ("c" * 64)
        home.mkdir(parents=True, mode=0o700)
        projects.mkdir(mode=0o700, exist_ok=True)
        release.mkdir(parents=True, mode=0o700)
        database = home / "opencode.db"
        settle_database(database)
        config = home / "opencode.jsonc"
        config.write_text("{}\n")
        config.chmod(0o600)
        password = home / "server-password"
        password.write_text("secret\n")
        password.chmod(0o600)
        (projects / "demo").mkdir(mode=0o700)
        proof = projects / "demo" / "proof.txt"
        proof.write_text("project\n")
        settings = {
            "account": str(account), "home": str(home), "homeIdentity": self.portable.identity(home),
            "projects": str(projects), "login": False, "port": 4096, "passwordFile": str(password),
            "release": str(release), "package": "c" * 64, "version": "0.1.2", "commit": "a" * 40,
            "target": "macos-arm64", "archiveSha256": "b" * 64, "binarySha256": "d" * 64,
            "launcher": "e" * 64, "supervisor": "f" * 64,
        }
        supervisor = self.portable.Supervisor(root, account, False)
        self.portable.record_portable_inventory(settings, supervisor, root, release)
        retained = removed_installation(
            settings, None, ("release", "package", "binarySha256", "launcher", "supervisor"))
        removed = root / "native-removed.json"
        self.portable.record(removed, retained)
        return root, home, database, config, password, proof, removed

    def test_cancel_leaves_the_removed_installation(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            root, _home, database, _config, password, _proof, removed = self.removed_installation(account)
            original_database = database.read_bytes()
            calls = []
            self.portable.confirm_purge = lambda log, *, resuming: False
            self.portable.Supervisor.running = lambda _self: calls.append("running") or False
            self.portable.uninstall(root, account, root / "native.json", removed, True, Log())
            self.assertEqual(calls, [])
            self.assertEqual(database.read_bytes(), original_database)
            self.assertEqual(password.read_text(), "secret\n")
            self.assertTrue(removed.is_file())

    def test_confirmed_purge_keeps_the_password_and_record(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            root, home, database, config, password, proof, removed = self.removed_installation(account)
            self.portable.confirm_purge = lambda log, *, resuming: True
            self.portable.Supervisor.running = lambda _self: False
            log = Log()
            settle_database(database)
            self.portable.uninstall(root, account, root / "native.json", removed, True, log)
            messages = [message for _status, message in log.events]
            self.assertIn(IRREVERSIBLE, messages)
            self.assertIn(f"database (delete): {database}", messages)
            self.assertIn(f"configuration (delete): {config}", messages)
            self.assertIn(f"credential (preserve): {password}", messages)
            self.assertFalse(database.exists())
            self.assertFalse(config.exists())
            self.assertEqual(password.read_text(), "secret\n")
            self.assertEqual(proof.read_text(), "project\n")
            self.assertTrue(home.is_dir())
            self.assertTrue(json.loads(removed.read_text())["removed"])
            self.assertFalse((root / "uninstall-pending.json").exists())

    def test_account_projects_parent_still_deletes_managed_state(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            root, home, database, config, password, proof, removed = self.removed_installation(
                account, projects=account)
            self.portable.confirm_purge = lambda log, *, resuming: True
            self.portable.Supervisor.running = lambda _self: False
            settle_database(database)
            self.portable.uninstall(root, account, root / "native.json", removed, True, Log())
            self.assertFalse(database.exists())
            self.assertFalse(config.exists())
            self.assertEqual(password.read_text(), "secret\n")
            self.assertEqual(proof.read_text(), "project\n")
            self.assertTrue(home.is_dir())
            self.assertTrue(removed.is_file())

    def test_broken_record_symlink_is_not_treated_as_absent(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            root = account / ".positronic-native"
            root.mkdir(mode=0o700)
            launcher = root / "positronic"
            launcher.write_text("launcher\n")
            launcher.chmod(0o700)
            active = root / "native.json"
            active.symlink_to(root / "missing.json")
            log = Log()
            with self.assertRaises(DiagnosticError) as raised:
                self.portable.uninstall(root, account, active, root / "native-removed.json", False, log)
            self.assertIn("regular file", str(raised.exception))
            self.assertTrue(launcher.is_file())
            self.assertFalse(any("No active" in message for _status, message in log.events))


class WindowsReadonlyUnlinkTest(unittest.TestCase):
    def test_readonly_git_object_is_deleted(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            root.chmod(0o700)
            target = root / "object"
            target.write_bytes(b"blob")
            target.chmod(0o444)
            identity = [root.lstat().st_dev, root.lstat().st_ino]
            original = Path.unlink

            def unlink(self, missing_ok=False):
                if not self.stat().st_mode & stat.S_IWRITE:
                    error = PermissionError(13, "Access is denied")
                    error.winerror = 5
                    raise error
                return original(self, missing_ok=missing_ok)

            with patch.object(Path, "unlink", unlink):
                purge._unlink_within_windows(root, identity, target, Path("object"), True)
            self.assertFalse(target.exists())


class ManagedTreeDeletionTest(unittest.TestCase):
    def test_readonly_tree_is_removed_and_a_symlink_is_not_followed(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            root = base / "managed"
            nested = root / "nested"
            nested.mkdir(parents=True)
            archived = nested / "object"
            archived.write_bytes(b"blob")
            archived.chmod(0o444)
            nested.chmod(0o555)
            outside = base / "outside"
            outside.mkdir()
            victim = outside / "keep.txt"
            victim.write_text("keep\n")
            victim.chmod(0o600)
            link = root / "escape"
            link.symlink_to(outside, target_is_directory=True)
            identity = [root.lstat().st_dev, root.lstat().st_ino]
            with self.assertRaises(DiagnosticError) as raised:
                delete_managed_tree(root, identity)
            self.assertIn("Unsafe link or redirect", str(raised.exception))
            self.assertEqual(victim.read_text(), "keep\n")
            self.assertTrue(link.is_symlink())
            self.assertEqual(list(outside.iterdir()), [victim])
            link.unlink()
            delete_managed_tree(root, identity)
            self.assertFalse(root.exists())
            self.assertEqual(victim.read_text(), "keep\n")

    def test_group_writable_file_stays_unless_release_removal_allows_it(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "managed"
            root.mkdir(mode=0o700)
            shared = root / "shared"
            shared.write_text("temp\n")
            shared.chmod(0o666)
            outside = Path(directory) / "outside"
            outside.mkdir(mode=0o700)
            victim = outside / "keep.txt"
            victim.write_text("keep\n")
            identity = [root.lstat().st_dev, root.lstat().st_ino]
            with self.assertRaises(DiagnosticError) as raised:
                delete_managed_tree(root, identity)
            self.assertIn("Ownership cannot be confirmed", str(raised.exception))
            self.assertEqual(shared.read_text(), "temp\n")
            link = root / "escape"
            link.symlink_to(victim)
            with self.assertRaises(DiagnosticError) as raised:
                delete_managed_tree(root, identity, allow_shared_write=True)
            self.assertIn("Unsafe link or redirect", str(raised.exception))
            self.assertEqual(victim.read_text(), "keep\n")
            link.unlink()
            delete_managed_tree(root, identity, allow_shared_write=True)
            self.assertFalse(root.exists())
            self.assertEqual(victim.read_text(), "keep\n")

    def test_replaced_directory_and_filesystem_root_stay(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "managed"
            root.mkdir(mode=0o700)
            marker = root / "marker"
            marker.write_text("stay\n")
            identity = [root.lstat().st_dev, root.lstat().st_ino]
            with self.assertRaises(DiagnosticError) as raised:
                delete_managed_tree(root, [identity[0], identity[1] + 1])
            self.assertIn("Managed directory was replaced", str(raised.exception))
            self.assertEqual(marker.read_text(), "stay\n")
            with self.assertRaises(DiagnosticError):
                delete_managed_tree(Path(root.anchor), identity)
            self.assertTrue(root.is_dir())
            self.assertEqual(marker.read_text(), "stay\n")


class PurgeImportTest(unittest.TestCase):
    def test_import_does_not_require_posix_directory_flags(self):
        script = """
import os, sys
sys.path.insert(0, sys.argv[1])
for name in ("O_DIRECTORY", "O_NOFOLLOW"):
    if hasattr(os, name):
        delattr(os, name)
import positronic_native_purge
expected = os.O_RDONLY | getattr(os, "O_CLOEXEC", 0)
raise SystemExit(0 if positronic_native_purge._DIR_FLAGS == expected else 1)
"""
        result = subprocess.run(
            [sys.executable, "-c", script, str(Path(__file__).resolve().parents[1] / "scripts")],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
