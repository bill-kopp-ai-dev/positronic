#!/usr/bin/env python3
"""Pending removal is recorded before the first change and checked again on resume."""
import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
import os
from pathlib import Path
import socket
import sys
import tempfile
import threading
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from positronic_native_diagnostics import DiagnosticError
from positronic_native_quiesce import OUTSTANDING


def load_module(name):
    path = Path(__file__).resolve().parent / name
    spec = importlib.util.spec_from_file_location(name.replace("-", "_").replace(".py", ""), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class LinuxResumeTest(load_module("native-purge-test.py").LinuxPurgeRemovalTest):
    def active_install(self, account):
        paths = self.tree(account)
        paths["account"] = account
        body = self.settings(paths, active=True)
        self.write_record(account / ".config/positronic/native.json", body)
        self.uninstall.verify = lambda release, architecture=None: ({}, body["package"])
        self.uninstall.require_quiescent = lambda *args, **kwargs: None
        return paths, body

    def test_pending_record_precedes_stop_and_keeps_the_inventory(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths, body = self.active_install(account)
            pending = paths["root"] / ".uninstall-pending"
            order = []
            base = self.supervisor(order, active="active")

            def run(*argv, env=None, cwd=None, input=None):
                verb = argv[2] if len(argv) > 2 else argv[0]
                if verb == "stop":
                    recorded = json.loads(pending.read_text())
                    self.assertEqual(recorded["schema"], 1)
                    self.assertTrue(recorded["purge"])
                    self.assertEqual(
                        recorded["settings"]["installationInventory"], body["installationInventory"])
                    self.assertTrue(paths["database"].is_file())
                    self.assertTrue(paths["launcher"].is_file())
                    self.assertTrue(paths["unit"].is_file())
                    self.assertNotIn("disable", order)
                    raise DiagnosticError("stop failed")
                return base(*argv, env=env, cwd=cwd, input=input)

            self.uninstall.confirm_purge = lambda log, *, resuming: order.append("confirm") or True
            with self.assertRaises(DiagnosticError) as raised:
                self.uninstall.remove(account, paths["root"], self.installer(run), True, self.Log())
            self.assertEqual(str(raised.exception), "stop failed")
            self.assertLess(order.index("confirm"), order.index("show"))
            self.assertTrue(pending.is_file())
            self.assertFalse((account / ".config/positronic/native-removed.json").exists())
            self.assertEqual(paths["database"].read_bytes(), b"db-bytes")

    def test_resume_checks_the_supervisor_and_asks_again_before_deletion(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths, _body = self.active_install(account)
            pending = paths["root"] / ".uninstall-pending"
            self.install_pending_via_stop_failure(account, paths, pending)

            order = []
            asked = []

            def confirm(log, *, resuming):
                asked.append(resuming)
                self.assertIn("show", order)
                self.assertNotIn("stop", order)
                return False

            self.uninstall.confirm_purge = confirm
            log = self.Log()
            log.state = ""
            self.uninstall.remove(
                account, paths["root"], self.installer(self.supervisor(order, active="active")), True, log)
            self.assertEqual(asked, [True])
            self.assertEqual(log.state, "A previous removal may have applied some changes.")
            self.assertTrue(pending.is_file())
            self.assertEqual(paths["database"].read_bytes(), b"db-bytes")
            self.assertTrue(paths["launcher"].is_file())
            self.assertEqual(paths["password"].read_text(), "changed-password\n")

            order.clear()
            self.uninstall.confirm_purge = lambda _log, *, resuming: order.append("confirm") or True
            self.uninstall.remove(
                account, paths["root"], self.installer(self.supervisor(order, active="active")), True, self.Log())
            self.assertLess(order.index("show"), order.index("confirm"))
            self.assertLess(order.index("confirm"), order.index("stop"))
            self.assertFalse(paths["database"].exists())
            self.assertFalse(paths["home"].exists())
            self.assertFalse(paths["launcher"].exists())
            self.assertFalse(pending.exists())
            self.assertEqual(paths["password"].read_text(), "changed-password\n")
            self.assertEqual(paths["proof"].read_text(), "native-search-fixture\n")

    def test_resume_refuses_a_foreign_unit_before_deletion(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths, _body = self.active_install(account)
            pending = paths["root"] / ".uninstall-pending"
            self.install_pending_via_stop_failure(account, paths, pending)
            order = []
            base = self.supervisor(order, active="inactive")

            def run(*argv, env=None, cwd=None, input=None):
                if "FragmentPath" in argv:
                    order.append("show")
                    return "/tmp/foreign-unit"
                return base(*argv, env=env, cwd=cwd, input=input)

            self.uninstall.confirm_purge = lambda *_args, **_kwargs: self.fail("confirmation before supervisor check")
            with self.assertRaises(DiagnosticError) as raised:
                self.uninstall.remove(account, paths["root"], self.installer(run), True, self.Log())
            self.assertIn("drop-ins", str(raised.exception))
            self.assertTrue(pending.is_file())
            self.assertEqual(paths["database"].read_bytes(), b"db-bytes")
            self.assertTrue(paths["launcher"].is_file())

    def test_resume_with_open_work_does_not_stop_or_delete(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths, _body = self.active_install(account)
            pending = paths["root"] / ".uninstall-pending"
            self.install_pending_via_stop_failure(account, paths, pending)

            def busy(*_args, **_kwargs):
                raise DiagnosticError(OUTSTANDING)

            self.uninstall.require_quiescent = busy
            self.uninstall.confirm_purge = lambda *_args, **_kwargs: self.fail("confirmation before the work check")
            order = []
            log = self.Log()
            with self.assertRaises(DiagnosticError) as raised:
                self.uninstall.remove(
                    account, paths["root"], self.installer(self.supervisor(order, active="active")), True, log)
            self.assertEqual(str(raised.exception), OUTSTANDING)
            self.assertEqual(log.state, "A previous removal may have applied some changes.")
            self.assertNotIn("stop", order)
            self.assertTrue(pending.is_file())
            self.assertEqual(paths["database"].read_bytes(), b"db-bytes")

    def test_resume_rejects_a_different_purge_option(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths, _body = self.active_install(account)
            pending = paths["root"] / ".uninstall-pending"
            self.install_pending_via_stop_failure(account, paths, pending)
            with self.assertRaises(DiagnosticError) as raised:
                self.uninstall.remove(
                    account, paths["root"], self.installer(self.supervisor([])), False, self.Log())
            self.assertIn("same purge option", str(raised.exception))
            self.assertTrue(pending.is_file())
            self.assertTrue(paths["launcher"].is_file())
            self.assertEqual(paths["database"].read_bytes(), b"db-bytes")

    def test_completed_removal_reports_the_current_state(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths, body = self.active_install(account)
            saved = json.loads(json.dumps(body))
            order = []
            self.uninstall.confirm_purge = lambda *_args, **_kwargs: self.fail("purge confirmation")
            self.uninstall.remove(account, paths["root"], self.installer(self.supervisor(order)), False, self.Log())
            removed = account / ".config/positronic/native-removed.json"
            removed_bytes = removed.read_bytes()
            database = paths["database"].read_bytes()
            password = paths["password"].read_text()
            config = paths["config"].read_text()
            order.clear()
            log = self.Log()
            self.uninstall.remove(account, paths["root"], self.installer(self.supervisor(order)), False, log)
            messages = [message for _status, message in log.events]
            self.assertTrue(any("already removed" in message for message in messages))
            self.assertEqual(removed.read_bytes(), removed_bytes)
            self.assertEqual(paths["database"].read_bytes(), database)
            self.assertEqual(paths["config"].read_text(), config)
            self.assertEqual(paths["password"].read_text(), password)
            self.assertEqual(paths["proof"].read_text(), "native-search-fixture\n")
            self.assertFalse(any(verb in order for verb in ("stop", "disable", "daemon-reload")))
            self.assertFalse((paths["root"] / ".uninstall-pending").exists())

            pending = paths["root"] / ".uninstall-pending"
            pending.write_text(json.dumps({
                "schema": 1, "settings": saved, "purge": False, "removeComponents": True,
            }))
            pending.chmod(0o600)
            order.clear()
            again = self.Log()
            self.uninstall.remove(account, paths["root"], self.installer(self.supervisor(order)), False, again)
            self.assertTrue(any("already removed" in message for _status, message in again.events))
            self.assertEqual(removed.read_bytes(), removed_bytes)
            self.assertEqual(paths["database"].read_bytes(), database)
            self.assertFalse(pending.exists())
            self.assertFalse(any(verb in order for verb in ("stop", "disable", "daemon-reload")))

    def test_last_check_keeps_the_pending_record_when_the_inventory_is_gone(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            paths, _body = self.active_install(account)
            pending = paths["root"] / ".uninstall-pending"
            real = self.uninstall.apply_purge

            def wrapped(plan):
                recorded = json.loads(pending.read_text())
                self.assertIn("components", recorded["settings"]["installationInventory"])
                self.assertIn("data", recorded["settings"]["installationInventory"])
                real(plan)
                recorded["settings"].pop("installationInventory")
                pending.write_text(json.dumps(recorded))
                pending.chmod(0o600)

            self.uninstall.apply_purge = wrapped
            self.uninstall.confirm_purge = lambda log, *, resuming: True
            with self.assertRaises(DiagnosticError) as raised:
                self.uninstall.remove(
                    account, paths["root"], self.installer(self.supervisor([], active="inactive")), True, self.Log())
            self.assertEqual(str(raised.exception), "Installation inventory is inconsistent.")
            self.assertTrue(pending.is_file())
            self.assertNotIn("installationInventory", json.loads(pending.read_text())["settings"])

    def install_pending_via_stop_failure(self, account, paths, pending):
        order = []
        base = self.supervisor(order, active="active")

        def run(*argv, env=None, cwd=None, input=None):
            verb = argv[2] if len(argv) > 2 else argv[0]
            if verb == "stop":
                raise DiagnosticError("stop failed")
            return base(*argv, env=env, cwd=cwd, input=input)

        self.uninstall.confirm_purge = lambda log, *, resuming: True
        with self.assertRaises(DiagnosticError):
            self.uninstall.remove(account, paths["root"], self.installer(run), True, self.Log())
        self.assertTrue(pending.is_file())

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


class PortableResumeTest(unittest.TestCase):
    def setUp(self):
        self.saved_umask = os.umask(0o077)
        self.purge = load_module("native-purge-test.py")
        self.portable = self.purge.load_script("positronic-native-portable.py")
        self.original_apply = self.portable.apply_purge
        self.original_running = self.portable.Supervisor.running

    def tearDown(self):
        self.portable.apply_purge = self.original_apply
        self.portable.Supervisor.running = self.original_running
        os.umask(self.saved_umask)

    def test_pending_record_precedes_data_deletion(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            holder = self.purge.PortablePurgeRemovalTest()
            holder.portable = self.portable
            root, _home, database, _config, password, _proof, removed = holder.removed_installation(account)
            original_database = database.read_bytes()
            pending = root / "uninstall-pending.json"

            def interrupted(plan):
                self.assertTrue(pending.is_file())
                recorded = json.loads(pending.read_text())
                self.assertIn("installationInventory", recorded["settings"])
                self.assertEqual(database.read_bytes(), original_database)
                raise DiagnosticError("interrupted before deletion")

            self.portable.apply_purge = interrupted
            self.portable.confirm_purge = lambda log, *, resuming: True
            self.portable.Supervisor.running = lambda _self: False
            with self.assertRaises(DiagnosticError) as raised:
                self.portable.uninstall(root, account, root / "native.json", removed, True, self.purge.Log())
            self.assertEqual(str(raised.exception), "interrupted before deletion")
            self.assertTrue(pending.is_file())
            self.assertEqual(database.read_bytes(), original_database)
            self.assertEqual(password.read_text(), "secret\n")

    def test_resume_checks_the_supervisor_before_the_new_confirmation(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            holder = self.purge.PortablePurgeRemovalTest()
            holder.portable = self.portable
            root, _home, database, _config, password, proof, removed = holder.removed_installation(account)
            original_database = database.read_bytes()
            retained = json.loads(removed.read_text())
            removed_bytes = removed.read_bytes()
            pending = root / "uninstall-pending.json"
            self.portable.record(pending, {
                "settings": retained, "purge": True, "releaseIdentity": None, "activation": None,
            })
            calls = []

            def running(_self):
                calls.append("running")
                return False

            def confirm(log, *, resuming):
                self.assertEqual(calls, ["running"])
                self.assertTrue(resuming)
                self.assertEqual(log.state, "A previous removal may have applied some changes.")
                return False

            self.portable.Supervisor.running = running
            self.portable.confirm_purge = confirm
            self.portable.uninstall(root, account, root / "native.json", removed, True, self.purge.Log())
            self.assertEqual(database.read_bytes(), original_database)
            self.assertEqual(password.read_text(), "secret\n")
            self.assertEqual(proof.read_text(), "project\n")
            self.assertEqual(removed.read_bytes(), removed_bytes)
            self.assertTrue(pending.is_file())

            self.portable.confirm_purge = lambda log, *, resuming: True
            self.portable.uninstall(root, account, root / "native.json", removed, True, self.purge.Log())
            self.assertFalse(database.exists())
            self.assertEqual(password.read_text(), "secret\n")
            self.assertEqual(proof.read_text(), "project\n")
            self.assertFalse(pending.exists())

    def test_completed_removal_reports_without_reapplying(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            holder = self.purge.PortablePurgeRemovalTest()
            holder.portable = self.portable
            root, _home, database, _config, _password, _proof, removed = holder.removed_installation(account)
            original_database = database.read_bytes()
            removed_bytes = removed.read_bytes()
            calls = []
            self.portable.Supervisor.running = lambda _self: calls.append("running") or False
            log = self.purge.Log()
            self.portable.uninstall(root, account, root / "native.json", removed, False, log)
            self.assertEqual(calls, [])
            self.assertEqual(removed.read_bytes(), removed_bytes)
            self.assertEqual(database.read_bytes(), original_database)
            self.assertTrue(any("already removed" in message for _status, message in log.events))
            self.assertFalse((root / "uninstall-pending.json").exists())

    def test_rollback_keeps_the_activation_marker_when_unregister_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            root = account / ".positronic-native"
            home = root / "state"
            home.mkdir(parents=True, mode=0o700)
            pending = root / "install-pending.json"
            candidate = {
                "home": str(home), "homeIdentity": self.portable.identity(home),
                "login": False, "supervisor": "f" * 64, "account": str(account),
            }
            self.portable.record(pending, {
                "previous": None, "candidate": candidate, "previousActive": False,
                "databaseBackup": None, "activationPending": True,
            })
            original_registered = self.portable.Supervisor.registered
            original_unregister = self.portable.Supervisor.unregister
            self.portable.Supervisor.registered = lambda _self: "f" * 64

            def unregister(_self, _expected, missing_ok=False, home=None):
                raise DiagnosticError("stop failed")

            self.portable.Supervisor.unregister = unregister
            try:
                with self.assertRaises(DiagnosticError) as raised:
                    self.portable.rollback_install(
                        root, account, root / "native.json", root / "native-removed.json",
                        json.loads(pending.read_text()))
                self.assertEqual(str(raised.exception), "stop failed")
                self.assertTrue(json.loads(pending.read_text())["activationPending"])
                self.assertTrue(home.is_dir())
            finally:
                self.portable.Supervisor.registered = original_registered
                self.portable.Supervisor.unregister = original_unregister

    def test_rollback_of_an_unmarked_journal_removes_the_fresh_candidate(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            root = account / ".positronic-native"
            home = root / "state"
            home.mkdir(parents=True, mode=0o700)
            (home / "opencode.jsonc").write_text("{}\n")
            launcher = root / "positronic"
            launcher.write_text("launcher\n")
            active = root / "native.json"
            active.write_text("{}\n")
            pending = root / "install-pending.json"
            journal = {
                "previous": None,
                "candidate": {"home": str(home), "homeIdentity": self.portable.identity(home), "login": False},
                "previousActive": False, "databaseBackup": None,
            }
            self.portable.record(pending, journal)
            self.portable.rollback_install(root, account, active, root / "native-removed.json", journal)
            self.assertFalse(pending.exists())
            self.assertFalse(active.exists())
            self.assertFalse(launcher.exists())
            self.assertFalse(home.exists())


class _QuietHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.seen.append(self.headers.get("Authorization"))
        if self.server.redirect:
            self.send_response(302)
            self.send_header("Location", self.server.redirect)
            self.end_headers()
            return
        body = json.dumps({"healthy": True, "version": "0.1.2"}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, _format, *_args):
        return


class PortableRepairTest(unittest.TestCase):
    def setUp(self):
        self.portable = load_module("native-purge-test.py").load_script("positronic-native-portable.py")

    def serve(self, redirect=None):
        server = ThreadingHTTPServer(("127.0.0.1", 0), _QuietHandler)
        server.seen = []
        server.redirect = redirect
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        return server, thread

    def test_health_stays_on_loopback_when_the_server_redirects(self):
        bait, bait_thread = self.serve()
        trap, trap_thread = self.serve()
        bait.redirect = f"http://127.0.0.1:{trap.server_address[1]}/steal"
        try:
            with tempfile.TemporaryDirectory() as directory:
                home = Path(directory) / "state"
                lock = home / "runtime/serve.lock"
                lock.mkdir(parents=True)
                (lock / "owner.json").write_text(json.dumps(
                    {"pid": os.getpid(), "host": socket.gethostname()}))
                settings = {"home": str(home), "port": bait.server_address[1],
                            "password": "secret", "version": "0.1.2"}

                class Supervisor:
                    def running(self, pid=None):
                        return pid == os.getpid()

                self.assertFalse(self.portable.health(settings, Supervisor()))
                bait.redirect = None
                self.assertTrue(self.portable.health(settings, Supervisor()))
        finally:
            bait.shutdown()
            trap.shutdown()
            bait_thread.join(timeout=5)
            trap_thread.join(timeout=5)
            bait.server_close()
            trap.server_close()
        self.assertEqual(trap.seen, [])
        self.assertTrue(bait.seen)
        self.assertNotIn("secret", "".join(item or "" for item in trap.seen))
        expected = "Basic " + base64.b64encode(b"opencode:secret").decode()
        self.assertIn(expected, bait.seen)

    def test_failed_restore_puts_the_wal_back(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            home.chmod(0o700)
            database = home / "opencode.db"
            wal = Path(str(database) + "-wal")
            database.write_bytes(b"old-db")
            wal.write_bytes(b"old-wal")
            backup = home / "backup.sqlite"
            backup.write_bytes(b"backup-db")
            original = self.portable.file_operation
            calls = {"n": 0}

            def fail_final_replace(operation, *args, **kwargs):
                if getattr(operation, "__name__", "") == "replace":
                    calls["n"] += 1
                    if calls["n"] == 3:
                        raise OSError("sharing violation")
                return original(operation, *args, **kwargs)

            self.portable.file_operation = fail_final_replace
            try:
                with self.assertRaises(OSError):
                    self.portable.restore_database(home, backup)
            finally:
                self.portable.file_operation = original
            self.assertEqual(database.read_bytes(), b"old-db")
            self.assertEqual(wal.read_bytes(), b"old-wal")
            self.assertEqual(backup.read_bytes(), b"backup-db")
            self.assertFalse(any(path.name.startswith((".aside-", ".restore-")) for path in home.iterdir()))
            self.portable.restore_database(home, backup)
            self.assertEqual(database.read_bytes(), b"backup-db")
            self.assertFalse(wal.exists())
            database.write_bytes(b"old-db")
            wal.write_bytes(b"old-wal")
            calls["n"] = 0

            def fail_cleanup(operation, *args, **kwargs):
                if getattr(operation, "__name__", "") == "unlink":
                    raise OSError("sharing violation")
                return original(operation, *args, **kwargs)

            self.portable.file_operation = fail_cleanup
            try:
                with self.assertRaises(OSError):
                    self.portable.restore_database(home, backup)
            finally:
                self.portable.file_operation = original
            self.assertEqual(database.read_bytes(), b"backup-db")
            self.assertFalse(wal.exists())
            link = home / "linked-backup"
            link.symlink_to(backup)
            database.write_bytes(b"keep")
            with self.assertRaises(DiagnosticError):
                self.portable.restore_database(home, link)
            self.assertEqual(database.read_bytes(), b"keep")


class LinuxDatabaseRestoreTest(unittest.TestCase):
    def setUp(self):
        self.install = load_module("native-purge-test.py").load_script("positronic-native-install.py")

    def test_failed_replace_keeps_the_wal_and_a_link_is_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            home.chmod(0o700)
            database = home / "opencode.db"
            wal = Path(str(database) + "-wal")
            database.write_bytes(b"old-db")
            wal.write_bytes(b"old-wal")
            backup = home / "database.sqlite"
            backup.write_bytes(b"backup-db")
            backup.chmod(0o600)
            original = self.install.os.replace
            calls = {"n": 0}

            def fail_final_replace(source, target):
                calls["n"] += 1
                if calls["n"] == 3:
                    raise OSError("busy")
                return original(source, target)

            self.install.os.replace = fail_final_replace
            try:
                with self.assertRaises(OSError):
                    self.install.restore_database(database, backup)
            finally:
                self.install.os.replace = original
            self.assertEqual(database.read_bytes(), b"old-db")
            self.assertEqual(wal.read_bytes(), b"old-wal")
            self.assertEqual(backup.read_bytes(), b"backup-db")
            self.assertFalse(any(path.name.startswith((".aside-", ".restore-")) for path in home.iterdir()))
            self.install.restore_database(database, backup)
            self.assertEqual(database.read_bytes(), b"backup-db")
            self.assertFalse(wal.exists())
            database.write_bytes(b"keep")
            link = home / "linked-backup"
            link.symlink_to(backup)
            with self.assertRaises(DiagnosticError):
                self.install.restore_database(database, link)
            self.assertEqual(database.read_bytes(), b"keep")


if __name__ == "__main__":
    unittest.main()
