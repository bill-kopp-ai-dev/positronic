#!/usr/bin/env python3
"""Quiesce checks and the identified-supervisor stop used before removal."""
import importlib.util
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from positronic_native_diagnostics import DiagnosticError
from positronic_native_quiesce import OUTSTANDING, UNCONFIRMED
import positronic_native_quiesce as quiesce


def load_portable():
    path = Path(__file__).resolve().parents[1] / "scripts/positronic-native-portable.py"
    spec = importlib.util.spec_from_file_location("positronic_native_portable_quiesce", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def dead_pid():
    process = subprocess.Popen(["/bin/sleep", "60"])
    pid = process.pid
    process.kill()
    process.wait(timeout=5)
    return pid


class Log:
    def __init__(self):
        self.state = ""
        self.next_action = ""


class FakeSupervisor:
    def __init__(self, running):
        self._running = running
        self.stops = 0

    def running(self):
        return self._running

    def stop(self, home=None):
        self.stops += 1
        self._running = False


class QuietHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/api/session/active":
            payload = {"data": self.server.active}
        elif self.path == "/session/status":
            payload = self.server.status
        else:
            self.send_response(404)
            self.end_headers()
            return
        body = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        return


class QuiesceTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.home = self.root / "home"
        self.projects = self.root / "projects"
        self.home.mkdir(mode=0o700)
        self.projects.mkdir(mode=0o700)
        self.shared = self.root / "temp"
        self.shared.mkdir(mode=0o700)
        self.original_temp = quiesce.tempfile.gettempdir
        quiesce.tempfile.gettempdir = lambda: str(self.shared)

    def tearDown(self):
        quiesce.tempfile.gettempdir = self.original_temp
        self.temporary.cleanup()

    def write_job(self, directory, name, receipt):
        directory.mkdir(parents=True, exist_ok=True)
        (directory / f"{name}.json").write_text(json.dumps(receipt))
        (directory / f"{name}.command").write_text("true\n")

    def password_file(self):
        path = self.root / "password"
        path.write_text("fixture-secret\n")
        path.chmod(0o600)
        return path

    def assert_outstanding(self, call):
        with self.assertRaises(DiagnosticError) as raised:
            call()
        self.assertEqual(str(raised.exception), OUTSTANDING)

    def assert_unconfirmed(self, call):
        with self.assertRaises(DiagnosticError) as raised:
            call()
        self.assertEqual(str(raised.exception), UNCONFIRMED)

    def test_shell_jobs_legacy_activity_and_durable_rows(self):
        private = self.home / "runtime/tmp/opencode/shell-jobs"
        self.write_job(private, "done", {"state": "completed", "pid": os.getpid()})
        quiesce.inspect_jobs(self.home, self.projects)
        self.write_job(private, "live", {"state": "running", "pid": os.getpid()})
        self.assert_outstanding(lambda: quiesce.inspect_jobs(self.home, self.projects))
        (private / "live.json").unlink()
        (private / "live.command").unlink()
        stale = dead_pid()
        self.assertIs(quiesce.pid_alive(stale), False)
        self.write_job(private, "stale", {"state": "running", "pid": stale})
        self.write_job(private, "reserved", {"state": "reserved", "pid": stale})
        quiesce.inspect_jobs(self.home, self.projects)
        self.write_job(private, "uncertain", {"state": "uncertain", "pid": stale})
        self.assert_outstanding(lambda: quiesce.inspect_jobs(self.home, self.projects))
        for name in ("uncertain",):
            (private / f"{name}.json").unlink()
            (private / f"{name}.command").unlink()
        scheduled = self.home / "shell-jobs"
        self.write_job(scheduled, "scheduled", {"state": "running", "pid": os.getpid(), "location": str(self.home)})
        self.assert_outstanding(lambda: quiesce.inspect_jobs(self.home, self.projects))
        (scheduled / "scheduled.json").unlink()
        (scheduled / "scheduled.command").unlink()
        shared = self.shared / "opencode/shell-jobs"
        self.write_job(shared, "foreign", {"state": "running", "pid": os.getpid(), "location": "/usr"})
        quiesce.inspect_jobs(self.home, self.projects)
        self.write_job(shared, "owned", {
            "state": "running", "pid": os.getpid(), "location": str(self.projects / "demo"),
        })
        self.assert_outstanding(lambda: quiesce.inspect_jobs(self.home, self.projects))
        (shared / "owned.json").unlink()
        (shared / "owned.command").unlink()
        self.write_job(shared, "other-account", {
            "state": "running", "pid": os.getpid(), "location": str(self.home),
        })
        original_uid = quiesce.os.getuid
        quiesce.os.getuid = lambda: original_uid() + 1
        try:
            quiesce.inspect_jobs(self.home, self.projects)
        finally:
            quiesce.os.getuid = original_uid
        private_other = self.home / "runtime/tmp/opencode/shell-jobs"
        self.write_job(private_other, "private-other", {"state": "running", "pid": os.getpid()})
        quiesce.os.getuid = lambda: original_uid() + 1
        try:
            self.assert_outstanding(lambda: quiesce.inspect_jobs(self.home, self.projects))
        finally:
            quiesce.os.getuid = original_uid
        jobs = self.home / "runtime/tmp/opencode/shell-jobs"
        linked = self.root / "linked-jobs"
        linked.mkdir()
        for path in jobs.iterdir():
            path.unlink()
        jobs.rmdir()
        jobs.symlink_to(linked)
        self.assert_unconfirmed(lambda: quiesce.inspect_jobs(self.home, self.projects))
        jobs.unlink()

        activity = self.home / "dream/activity"
        activity.mkdir(parents=True)
        (activity / "bad.json").write_text("{")
        self.assert_unconfirmed(lambda: quiesce.inspect_legacy(self.home))
        (activity / "bad.json").unlink()
        (activity / "dead.json").write_text(json.dumps({"pid": stale}))
        quiesce.inspect_legacy(self.home)
        (activity / "live.json").write_text(json.dumps({"pid": os.getpid()}))
        self.assert_outstanding(lambda: quiesce.inspect_legacy(self.home))

        database = self.root / "opencode.db"
        quiesce.inspect_durable(self.root / "absent.db")
        db = sqlite3.connect(database)
        try:
            db.execute("CREATE TABLE session_input (promoted_seq INTEGER, disposition TEXT)")
            db.execute("INSERT INTO session_input VALUES (NULL, NULL)")
            db.commit()
            self.assert_outstanding(lambda: quiesce.inspect_durable(database))
            db.execute("UPDATE session_input SET promoted_seq = 1")
            db.commit()
            quiesce.inspect_durable(database)
            db.execute("UPDATE session_input SET promoted_seq = NULL, disposition = 'dropped'")
            db.commit()
            quiesce.inspect_durable(database)
            db.execute("CREATE TABLE session_delegation (state TEXT)")
            db.execute("INSERT INTO session_delegation VALUES ('started')")
            db.commit()
            self.assert_outstanding(lambda: quiesce.inspect_durable(database))
            db.execute("UPDATE session_delegation SET state = 'terminal'")
            db.commit()
            quiesce.inspect_durable(database)
            db.execute("CREATE TABLE schedule_runs (status TEXT)")
            db.execute("INSERT INTO schedule_runs VALUES ('running')")
            db.commit()
            quiesce.inspect_durable(database)
        finally:
            db.close()

        schedule = self.home / "schedules" / "schedules.sqlite"
        schedule.parent.mkdir(mode=0o700)
        store = sqlite3.connect(schedule)
        try:
            store.execute("CREATE TABLE schedule_runs (status TEXT)")
            store.execute("INSERT INTO schedule_runs VALUES ('running')")
            store.commit()
            self.assert_outstanding(lambda: quiesce.inspect_durable(database, self.home))
            store.execute("UPDATE schedule_runs SET status = 'uncertain'")
            store.commit()
            self.assert_outstanding(lambda: quiesce.inspect_durable(None, self.home))
            store.execute("UPDATE schedule_runs SET status = 'succeeded'")
            store.commit()
            quiesce.inspect_durable(database, self.home)
        finally:
            store.close()
        schedule.unlink()
        schedule.symlink_to(self.root / "outside.sqlite")
        self.assert_unconfirmed(lambda: quiesce.inspect_durable(None, self.home))
        schedule.unlink()

    def test_http_idle_busy_and_unreadable_password(self):
        password = self.password_file()
        server = HTTPServer(("127.0.0.1", 0), QuietHandler)
        server.active = {}
        server.status = {}
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        port = server.server_address[1]
        try:
            quiesce.require_quiescent(self.home, self.home / "missing.db", self.projects, port, password)
            server.active = {"ses": {"type": "busy"}}
            self.assert_outstanding(lambda: quiesce.require_quiescent(
                self.home, None, self.projects, port, password))
            server.active = {}
            server.status = {"ses": {"type": "busy"}}
            self.assert_outstanding(lambda: quiesce.require_quiescent(
                self.home, None, self.projects, port, password))
            password.chmod(0o644)
            self.assert_unconfirmed(lambda: quiesce.require_quiescent(
                self.home, None, self.projects, port, password))
        finally:
            server.shutdown()
            thread.join(timeout=5)
            server.server_close()

    def test_stop_identified_supervisor(self):
        portable = load_portable()
        log = Log()
        private = self.home / "runtime/tmp/opencode/shell-jobs"
        self.write_job(private, "live", {"state": "running", "pid": os.getpid(), "location": str(self.home)})
        settings = {
            "home": str(self.home),
            "projects": str(self.projects),
            "port": 9,
            "passwordFile": str(self.root / "missing-password"),
        }
        running = FakeSupervisor(True)
        log.state = "A previous removal may have applied some changes."
        with self.assertRaises(DiagnosticError) as raised:
            portable.stop_identified_supervisor(running, settings, self.home, log, True)
        self.assertEqual(str(raised.exception), OUTSTANDING)
        self.assertEqual(running.stops, 0)
        self.assertEqual(log.state, "A previous removal may have applied some changes.")
        self.assertIn("Finish or cancel", log.next_action)
        with self.assertRaises(DiagnosticError):
            portable.stop_identified_supervisor(running, settings, self.home, log, False)
        self.assertEqual(log.state, "No files were removed.")
        self.assertEqual(running.stops, 0)
        for path in private.iterdir():
            path.unlink()

        lock = self.home / "runtime/serve.lock"
        lock.mkdir(parents=True)
        (lock / "owner.json").write_text(json.dumps({"pid": os.getpid(), "host": socket.gethostname()}))
        stopped = FakeSupervisor(False)
        with self.assertRaises(DiagnosticError) as raised:
            portable.stop_identified_supervisor(stopped, settings, self.home, log, False)
        self.assertIn("still in use", str(raised.exception))
        self.assertEqual(stopped.stops, 0)
        for path in lock.iterdir():
            path.unlink()
        lock.rmdir()

        schedule = self.home / "schedules" / "schedules.sqlite"
        schedule.parent.mkdir(mode=0o700)
        store = sqlite3.connect(schedule)
        store.execute("CREATE TABLE schedule_runs (status TEXT)")
        store.execute("INSERT INTO schedule_runs VALUES ('running')")
        store.commit()
        store.close()
        log.state = ""
        with self.assertRaises(DiagnosticError) as raised:
            portable.stop_identified_supervisor(FakeSupervisor(False), settings, self.home, log, False)
        self.assertEqual(str(raised.exception), OUTSTANDING)
        self.assertEqual(log.state, "No files were removed.")
        schedule.unlink()

        password = self.password_file()
        settings["passwordFile"] = str(password)
        server = HTTPServer(("127.0.0.1", 0), QuietHandler)
        server.active = {}
        server.status = {}
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        settings["port"] = server.server_address[1]
        idle = FakeSupervisor(True)
        try:
            portable.stop_identified_supervisor(idle, settings, self.home, log, False)
        finally:
            server.shutdown()
            thread.join(timeout=5)
            server.server_close()
        self.assertEqual(idle.stops, 1)
        self.assertFalse(idle.running())
        released = FakeSupervisor(False)
        portable.stop_identified_supervisor(released, settings, self.home, log, False)
        self.assertEqual(released.stops, 0)


class WindowsLockReleaseTest(unittest.TestCase):
    """The logon task can leave Running while another process rewrites the lock.

    unregister used to call stop, see a task that was not Running, and remove
    the task without waiting for that process. No Windows VM is required.
    """

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name) / "root"
        self.home = Path(self.temporary.name) / "home"
        self.root.mkdir(mode=0o700)
        self.home.mkdir(mode=0o700)
        self.portable = load_portable()
        self.original_windows = self.portable.WINDOWS
        self.original_powershell = self.portable.powershell
        self.original_authority = self.portable.authority_released
        self.portable.WINDOWS = True

    def tearDown(self):
        self.portable.WINDOWS = self.original_windows
        self.portable.powershell = self.original_powershell
        self.portable.authority_released = self.original_authority
        self.temporary.cleanup()

    def supervisor(self):
        supervisor = self.portable.Supervisor.__new__(self.portable.Supervisor)
        supervisor.root = self.root
        supervisor.query = "$task = 'present'; "
        supervisor.registered = lambda: self.identity
        return supervisor

    def test_stop_waits_for_the_lock_when_the_task_is_not_running(self):
        observations = {"authority": 0, "scripts": []}

        def authority(_home):
            observations["authority"] += 1
            return observations["authority"] >= 2

        def powershell(script):
            if "Unregister-ScheduledTask" in script:
                self.assertGreaterEqual(observations["authority"], 2)
                self.assertTrue(authority(self.home))
                self.identity = None
            observations["scripts"].append(script)
            return b""

        self.identity = "expected"
        self.portable.authority_released = authority
        self.portable.powershell = powershell
        supervisor = self.supervisor()
        supervisor.running = lambda pid=None: False
        supervisor.unregister("expected", home=self.home)
        joined = "\n".join(observations["scripts"])
        self.assertLess(joined.index("Disable-ScheduledTask"), joined.index("Unregister-ScheduledTask"))
        self.assertIsNone(self.identity)

    def test_stop_requests_again_when_the_task_restarts_and_rewrites_the_lock(self):
        instance = self.root / "server-instance.json"
        self.portable.record(instance, {"pid": 111, "token": "first"})
        # 0: task running. 1: task left Running while the successor holds the lock.
        # 2: the task is Running again. 3: stopped and the lock is free.
        phase = {"n": 0}
        requested = []
        scripts = []

        def running(pid=None):
            return phase["n"] in (0, 2)

        def authority(_home):
            if phase["n"] == 1:
                phase["n"] = 2
                return False
            return phase["n"] >= 3

        def powershell(script):
            if "Unregister-ScheduledTask" in script:
                self.assertFalse((self.root / "stop-request.json").exists())
                self.assertEqual(requested, [111, 222])
                self.assertGreaterEqual(phase["n"], 3)
                self.identity = None
            scripts.append(script)
            return b""

        self.identity = "expected"
        self.portable.authority_released = authority
        self.portable.powershell = powershell
        original_record = self.portable.record

        def record(path, value):
            original_record(path, value)
            if path.name != "stop-request.json":
                return
            requested.append(value["pid"])
            if value["pid"] == 111:
                phase["n"] = 1
                original_record(instance, {"pid": 222, "token": "second"})
            elif value["pid"] == 222:
                phase["n"] = 3

        self.portable.record = record
        try:
            supervisor = self.supervisor()
            supervisor.running = running
            supervisor.unregister("expected", home=self.home)
        finally:
            self.portable.record = original_record
        self.assertEqual(requested, [111, 222])
        self.assertIn("Disable-ScheduledTask", scripts[0])
        self.assertIn("Unregister-ScheduledTask", scripts[-1])
        self.assertIsNone(self.identity)
        self.assertFalse((self.root / "stop-request.json").exists())


if __name__ == "__main__":
    unittest.main()
