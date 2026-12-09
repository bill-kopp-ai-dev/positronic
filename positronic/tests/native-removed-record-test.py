#!/usr/bin/env python3
"""Removed-installation record: preserved state and last healthy activation."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from positronic_native_activation import (
    ACTIVATION_CHANGED, ACTIVATION_INCONSISTENT, ACTIVATION_MISMATCH, observe_activation, read_activation,
    release_active_activation, removed_installation,
)
from positronic_native_diagnostics import DiagnosticError
from positronic_native_inventory import directory_entry, make_inventory


def load_script(name):
    path = Path(__file__).resolve().parents[1] / "scripts" / name
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def receipt():
    return {
        "version": "0.1.2", "commit": "a" * 40, "target": "linux-x86_64",
        "os": "linux", "architecture": "x86_64", "archiveSha256": "b" * 64,
    }


class Log:
    def __init__(self):
        self.state = ""
        self.next_action = ""


class RemovedInstallationTest(unittest.TestCase):
    def write_lock(self, path, value):
        path.write_text(json.dumps(value) + "\n")
        path.chmod(0o600)

    def test_activation_file_and_removed_record(self):
        body = receipt()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            lock = root / "deployment.lock"
            self.assertIsNone(read_activation(lock))
            self.write_lock(lock, body)
            self.assertEqual(read_activation(lock), body)
            self.assertEqual(observe_activation(lock), body)
            self.assertEqual(observe_activation(lock, body, saved_known=True), body)
            self.assertEqual(observe_activation(lock, body, saved_known=True), body)
            release_active_activation(lock, body)
            self.assertFalse(lock.exists())
            release_active_activation(lock, body)

            self.write_lock(lock, body)
            with self.assertRaises(DiagnosticError) as changed:
                observe_activation(lock, None, saved_known=True)
            self.assertEqual(str(changed.exception), ACTIVATION_CHANGED)
            self.assertTrue(lock.is_file())
            with self.assertRaises(DiagnosticError) as mismatch:
                release_active_activation(lock, None)
            self.assertEqual(str(mismatch.exception), ACTIVATION_MISMATCH)
            self.assertEqual(json.loads(lock.read_text()), body)

            link = root / "linked.lock"
            link.symlink_to(lock)
            with self.assertRaises(DiagnosticError) as linked:
                read_activation(link)
            self.assertEqual(str(linked.exception), ACTIVATION_INCONSISTENT)
            self.assertTrue(link.is_symlink())

            lock.chmod(0o644)
            with self.assertRaises(DiagnosticError) as exposed:
                read_activation(lock)
            self.assertEqual(str(exposed.exception), ACTIVATION_INCONSISTENT)
            self.assertTrue(lock.is_file())

        settings = {
            "home": "/state", "database": "/state/opencode.db", "projects": "/work",
            "opencodeConfig": "/state/opencode.jsonc", "managedBackups": {"/backups/native-1": [1, 2]},
            "version": "0.1.2", "commit": "a" * 40, "archiveSha256": "b" * 64,
            "release": "/release", "package": "c" * 64, "binary": "/release/opencode",
            "sha256": "d" * 64, "managedComponents": {"/launcher": "e" * 64}, "cli": "/cli",
            "installationInventory": {"schema": 1}, "removed": False, "activation": {"stale": True},
        }
        retained = removed_installation(settings, body, ("binary", "release", "package", "sha256", "managedComponents", "cli"))
        self.assertTrue(retained["removed"])
        self.assertEqual(retained["activation"], body)
        self.assertEqual(retained["home"], "/state")
        self.assertEqual(retained["database"], "/state/opencode.db")
        self.assertEqual(retained["projects"], "/work")
        self.assertEqual(retained["managedBackups"], {"/backups/native-1": [1, 2]})
        self.assertEqual(retained["installationInventory"], {"schema": 1})
        for key in ("binary", "release", "package", "sha256", "managedComponents", "cli"):
            self.assertNotIn(key, retained)
        plain = removed_installation(settings, None, ("release",))
        self.assertTrue(plain["removed"])
        self.assertNotIn("activation", plain)

    def test_linux_and_portable_readers_treat_activation_as_removed(self):
        uninstall = load_script("positronic-native-uninstall.py")
        service = {"kind": "systemd-user", "id": "positronic-broker-native.service", "owner": os.getuid()}
        inventory = make_inventory("0.1.2", service, {
            "/tmp/positronic-release": directory_entry("release", os.getuid(), [1, 2]),
        }, {})
        settings = {
            "version": "0.1.2", "home": "/tmp/positronic-home", "projects": "/tmp/positronic-projects",
            "database": "/tmp/positronic-home/opencode.db", "managedBackups": {}, "managedCredentials": {},
            "removed": True, "activation": receipt(), "installationInventory": inventory,
        }
        loaded = uninstall.load_inventory(settings, (), Path("/tmp"), service["id"], False, False, Log())
        self.assertEqual(loaded["version"], "0.1.2")
        with self.assertRaises(DiagnosticError) as inconsistent:
            uninstall.load_inventory(settings, (), Path("/tmp"), service["id"], True, False, Log())
        self.assertIn("inconsistent", str(inconsistent.exception))

        portable = load_script("positronic-native-portable.py")
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            home = root / "state"
            release = root / "releases" / ("c" * 64)
            home.mkdir()
            release.mkdir(parents=True)
            home.chmod(0o700)
            release.chmod(0o700)
            supervisor = portable.Supervisor(root, root.parent, False)
            active = {
                "home": str(home), "homeIdentity": portable.identity(home), "version": "0.1.2",
                "release": str(release), "package": "c" * 64, "launcher": "d" * 64,
                "supervisor": "e" * 64, "login": False, "account": str(root.parent),
            }
            portable.record_portable_inventory(active, supervisor, root, release)
            removed = removed_installation(
                active, receipt(), ("release", "package", "binarySha256", "launcher", "supervisor"))
            retained = portable.load_portable_inventory(removed, supervisor, root, False, Log())
            self.assertEqual(retained["data"][str(home)]["role"], "state")
            self.assertTrue(removed["removed"])
            self.assertEqual(removed["activation"], receipt())
            self.assertNotIn("release", removed)


if __name__ == "__main__":
    unittest.main()
