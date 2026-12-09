#!/usr/bin/env python3
"""Ownership, scope, and agreement checks for the native installation inventory."""
import hashlib
import importlib.util
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from positronic_native_diagnostics import DiagnosticError
from positronic_native_inventory import (
    PRESERVE, account_owner, confirm_entry, directory_entry, file_entry, make_inventory, require_inventory, scope_lines,
)


def load_portable():
    path = Path(__file__).resolve().parents[1] / "scripts/positronic-native-portable.py"
    spec = importlib.util.spec_from_file_location("positronic_native_portable", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Log:
    def __init__(self):
        self.state = ""
        self.next_action = ""


def load_script(name):
    path = Path(__file__).resolve().parents[1] / "scripts" / name
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class InventoryRecordTest(unittest.TestCase):
    def test_schema_service_and_scope(self):
        service = {"kind": "systemd-user", "id": "positronic-broker-native.service", "owner": os.getuid()}
        with self.assertRaises(DiagnosticError) as missing:
            require_inventory(None, service)
        self.assertEqual(str(missing.exception), "No installation inventory.")
        with self.assertRaises(DiagnosticError) as raised:
            require_inventory({"schema": 1}, service)
        self.assertIn("inconsistent", str(raised.exception))
        inventory = make_inventory("0.1.2", service, {}, {})
        inventory["extra"] = True
        with self.assertRaises(DiagnosticError) as raised:
            require_inventory(inventory, service)
        self.assertIn("inconsistent", str(raised.exception))
        lines = scope_lines(make_inventory("0.1.2", service, {
            "/tmp/positronic-launcher": file_entry("launcher", os.getuid(), "a" * 64),
        }, {"/tmp/positronic-state": directory_entry("state", os.getuid(), [1, 2])}), remove_components=True, purge=False)
        self.assertIn("Installed version: 0.1.2. Service: systemd-user positronic-broker-native.service.", lines)
        self.assertIn("Removal scope:", lines)
        self.assertIn("component launcher: /tmp/positronic-launcher", lines)
        self.assertIn("managed data state (preserve): /tmp/positronic-state", lines)
        hidden = scope_lines(make_inventory("0.1.2", service, {
            "/tmp/positronic-launcher": file_entry("launcher", os.getuid(), "a" * 64),
        }, {}), remove_components=False, purge=True)
        self.assertFalse(any(line.startswith("component ") or line == "Removal scope:" for line in hidden))
        self.assertIn("managed data: none recorded", hidden)

    def test_confirm_file_directory_and_refusal_preserves_the_path(self):
        owner = account_owner()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            payload = root / "launcher"
            payload.write_bytes(b"#!/bin/sh\nexit 0\n")
            payload.chmod(0o755)
            digest = hashlib.sha256(payload.read_bytes()).hexdigest()
            self.assertTrue(confirm_entry(payload, file_entry("launcher", owner, digest)))
            modified = payload.read_bytes()
            with self.assertRaises(DiagnosticError) as raised:
                confirm_entry(payload, file_entry("launcher", owner, "b" * 64))
            self.assertIn("was modified", str(raised.exception))
            self.assertEqual(payload.read_bytes(), modified)
            with self.assertRaises(DiagnosticError) as raised:
                confirm_entry(payload, file_entry("launcher", owner + 1, digest))
            self.assertIn("ownership cannot be confirmed", str(raised.exception))
            self.assertTrue(payload.is_file())
            link = root / "linked"
            os.link(payload, link)
            with self.assertRaises(DiagnosticError) as raised:
                confirm_entry(payload, file_entry("launcher", owner, digest))
            self.assertIn("ownership cannot be confirmed", str(raised.exception))
            link.unlink()
            payload.chmod(0o775)
            with self.assertRaises(DiagnosticError) as raised:
                confirm_entry(payload, file_entry("launcher", owner, digest))
            self.assertIn("ownership cannot be confirmed", str(raised.exception))
            self.assertTrue(payload.exists())
            redirected = root / "redirected"
            redirected.symlink_to(payload)
            with self.assertRaises(DiagnosticError) as raised:
                confirm_entry(redirected, file_entry("launcher", owner, digest))
            self.assertIn("ownership cannot be confirmed", str(raised.exception))
            self.assertTrue(redirected.is_symlink())
            state = root / "state"
            state.mkdir(mode=0o700)
            identity = [state.stat().st_dev, state.stat().st_ino]
            self.assertTrue(confirm_entry(state, directory_entry("state", owner, identity), kind="data"))
            with self.assertRaises(DiagnosticError) as raised:
                confirm_entry(state, directory_entry("state", owner, [identity[0], identity[1] + 1]), kind="data")
            self.assertIn("ownership cannot be confirmed", str(raised.exception))
            self.assertTrue(state.is_dir())
            self.assertFalse(confirm_entry(root / "absent", file_entry("launcher", owner, digest), missing_ok=True))
            with self.assertRaises(DiagnosticError) as raised:
                confirm_entry(root / "absent", file_entry("launcher", owner, digest))
            self.assertIn("is missing", str(raised.exception))

    def test_unclaimed_home_is_not_recorded_as_deletable_data(self):
        install = load_script("positronic-native-install.py")
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            home = root / "home"
            release = root / "release"
            home.mkdir(mode=0o700)
            release.mkdir(mode=0o700)
            launcher, cli, unit = root / "positronic", root / "cli", root / "unit"
            files = {path: ("#!/bin/sh\n", 0o755) for path in (launcher, cli, unit)}
            identity = [release.stat().st_dev, release.stat().st_ino]
            settings = {"version": "0.1.2", "managedBackups": {}, "managedCredentials": {}}
            install.record_installation_inventory(settings, files, launcher, cli, unit, release, identity, home, None)
            self.assertNotIn(str(home), settings["installationInventory"]["data"])
            claimed = [home.stat().st_dev, home.stat().st_ino]
            install.record_installation_inventory(settings, files, launcher, cli, unit, release, identity, home, claimed)
            self.assertEqual(settings["installationInventory"]["data"][str(home)]["role"], "state")
            self.assertEqual(settings["installationInventory"]["data"][str(home)]["identity"], claimed)
            self.assertEqual(settings["installationInventory"]["components"][str(release)]["role"], "release")
            self.assertNotIn(str(release), settings["installationInventory"]["data"])

    def test_portable_agreement_and_legacy_record(self):
        portable = load_portable()
        owner = account_owner()
        digest = "c" * 64
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            home = root / "state"
            release = root / "releases" / digest
            home.mkdir(mode=0o700)
            release.mkdir(parents=True, mode=0o700)
            supervisor = portable.Supervisor(root, root.parent, False)
            settings = {
                "home": str(home), "homeIdentity": portable.identity(home), "version": "0.1.2",
                "release": str(release), "package": digest, "launcher": "d" * 64, "supervisor": "e" * 64,
                "login": False, "account": str(root.parent),
            }
            previous = dict(settings)
            portable.record_portable_inventory(settings, supervisor, root, release)
            self.assertNotIn("installationInventory", previous)
            self.assertTrue(portable.inventory_matches(settings, supervisor, root))
            log = Log()
            loaded = portable.load_portable_inventory(settings, supervisor, root, False, log)
            self.assertEqual(loaded["service"]["id"], supervisor.name)
            self.assertEqual(loaded["service"]["owner"], owner)
            self.assertEqual(log.state, "No files were removed.")
            self.assertEqual(log.next_action, PRESERVE)
            legacy = dict(settings)
            legacy.pop("installationInventory")
            with self.assertRaises(DiagnosticError) as raised:
                portable.load_portable_inventory(legacy, supervisor, root, False, log)
            self.assertEqual(str(raised.exception), "No installation inventory.")
            self.assertFalse(portable.inventory_matches(legacy, supervisor, root))
            legacy.pop("homeIdentity")
            self.assertFalse(portable.inventory_matches(legacy, supervisor, root))
            changed = dict(settings)
            changed["launcher"] = "f" * 64
            self.assertFalse(portable.inventory_matches(changed, supervisor, root))
            removed = dict(settings, removed=True)
            removed.pop("supervisor")
            retained = portable.load_portable_inventory(removed, supervisor, root, False, log)
            self.assertEqual(retained["data"][str(home)]["role"], "state")
            removed["homeIdentity"] = [1, 2]
            with self.assertRaises(DiagnosticError) as raised:
                portable.load_portable_inventory(removed, supervisor, root, False, log)
            self.assertIn("inconsistent", str(raised.exception))


if __name__ == "__main__":
    unittest.main()
