#!/usr/bin/env python3
"""Pending removal is recorded before the first change and checked again on resume."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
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
            pending = root / "uninstall-pending.json"

            def interrupted(plan):
                self.assertTrue(pending.is_file())
                recorded = json.loads(pending.read_text())
                self.assertIn("installationInventory", recorded["settings"])
                self.assertEqual(database.read_bytes(), b"db")
                raise DiagnosticError("interrupted before deletion")

            self.portable.apply_purge = interrupted
            self.portable.confirm_purge = lambda log, *, resuming: True
            self.portable.Supervisor.running = lambda _self: False
            with self.assertRaises(DiagnosticError) as raised:
                self.portable.uninstall(root, account, root / "native.json", removed, True, self.purge.Log())
            self.assertEqual(str(raised.exception), "interrupted before deletion")
            self.assertTrue(pending.is_file())
            self.assertEqual(database.read_bytes(), b"db")
            self.assertEqual(password.read_text(), "secret\n")

    def test_resume_checks_the_supervisor_before_the_new_confirmation(self):
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account"
            account.mkdir(mode=0o700)
            holder = self.purge.PortablePurgeRemovalTest()
            holder.portable = self.portable
            root, _home, database, _config, password, proof, removed = holder.removed_installation(account)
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
            self.assertEqual(database.read_bytes(), b"db")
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
            removed_bytes = removed.read_bytes()
            calls = []
            self.portable.Supervisor.running = lambda _self: calls.append("running") or False
            log = self.purge.Log()
            self.portable.uninstall(root, account, root / "native.json", removed, False, log)
            self.assertEqual(calls, [])
            self.assertEqual(removed.read_bytes(), removed_bytes)
            self.assertEqual(database.read_bytes(), b"db")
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

            def unregister(_self, _expected, missing_ok=False):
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


if __name__ == "__main__":
    unittest.main()
