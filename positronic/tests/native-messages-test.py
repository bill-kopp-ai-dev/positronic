#!/usr/bin/env python3
"""Shared terminal messages for install, upgrade, and uninstall."""

from io import StringIO
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from positronic_native_diagnostics import (  # noqa: E402
    PRESERVED_INSTALL, REMOVED_INSTALL, DiagnosticError, Diagnostics, install_service, public_failure,
    removal_messages,
)


class NativeMessagesTest(unittest.TestCase):
    def capture(self, log, action):
        stream = StringIO()
        original = sys.stderr
        sys.stderr = stream
        try:
            action(log)
        finally:
            sys.stderr = original
        text = stream.getvalue()
        self.assertNotIn("\x1b", text)
        self.assertNotRegex(text, r"\x1b\[[0-9;]*m")
        return text

    def test_opening_names_operation_platform_and_version_without_color(self):
        text = self.capture(None, lambda _log: Diagnostics("Install", "linux-x86_64", version="0.1.1", persist=False))
        self.assertIn("[Install] [Preflight] START Install on linux-x86_64. Applicable version: 0.1.1.", text)

    def test_upgrade_shows_both_versions_and_the_account_effect(self):
        def show(_item):
            item = Diagnostics("Install", "linux-x86_64", version="0.1.1", persist=False)
            item.operation = "Upgrade"
            item.identify("0.1.1")
            item.compare_versions("0.1.0", "0.1.1")
            item.account_effect(
                "/tmp/state", "/tmp/projects", PRESERVED_INSTALL, REMOVED_INSTALL,
                install_service(starts=False, login=False, linger=False))
        text = self.capture(None, show)
        self.assertIn("[Upgrade] [Preflight] INFO Operation: Upgrade. Platform: linux-x86_64. Applicable version: 0.1.1.", text)
        self.assertIn("Installed version: 0.1.0. Requested version: 0.1.1.", text)
        self.assertIn(f"State: /tmp/state. Projects directory: {Path('/tmp/projects') / 'Projects'}.", text)
        self.assertIn(f"Preserved: {PRESERVED_INSTALL}", text)
        self.assertIn(f"Removed: {REMOVED_INSTALL}", text)
        self.assertIn("Service: The service must already be stopped. Service start is deferred. "
                      "Login startup is disabled. Lingering is disabled.", text)

    def test_recorded_startup_is_not_described_as_disabled(self):
        preserved = install_service(starts=True, login=False, linger=False, preserve_startup=True)
        self.assertIn("The service will start after installation.", preserved)
        self.assertIn("Login startup and lingering stay as recorded.", preserved)
        self.assertNotIn("disabled", preserved)
        portable = install_service(starts=False, login=False, preserve_startup=True)
        self.assertIn("Login startup stays as recorded.", portable)
        self.assertNotIn("Lingering", portable)
        enabled = install_service(starts=False, login=True, linger=True)
        self.assertIn("Login startup will be enabled. Lingering will be enabled.", enabled)

    def test_reexecution_uses_the_live_linux_policy_and_the_extractor_floor(self):
        root = Path(__file__).resolve().parents[1] / "scripts"
        installer = (root / "positronic-native-install.py").read_text()
        self.assertIn('args.enable or (previous and boot == "enabled")', installer)
        self.assertIn('args.linger or (previous and linger == "yes")', installer)
        self.assertIn("boot=recorded_boot, linger=recorded_linger", installer)
        self.assertNotIn('boot="enabled" if args.enable else boot', installer)
        guided = (root / "positronic_native_guided.py").read_text()
        self.assertIn("version_info < (3, 11, 4)", guided)
        self.assertNotIn("version_info < (3, 11))", guided)
        self.assertIn("UnitFileState", guided)
        self.assertIn('previous.get("login")', guided)
        portable = (root / "positronic-native-portable.py").read_text()
        self.assertIn("OpenProcess.argtypes", portable)
        self.assertIn("c_uint32", portable)

    def test_launcher_failure_keeps_authored_text_and_hides_os_errors(self):
        self.assertEqual(public_failure(DiagnosticError("Server port is still in use")),
                         "Positronic native: Server port is still in use")
        leaked = public_failure(OSError(13, "Permission denied: /home/account/secret"))
        self.assertEqual(leaked, "Positronic native: a system or network operation failed.")
        self.assertNotIn("secret", leaked)

    def test_statuses_distinguish_completion_warning_and_error(self):
        def show(_item):
            item = Diagnostics("Uninstall", "windows-x64", persist=False)
            item.identify("0.1.1")
            preserved, removed, service = removal_messages(False)
            item.account_effect("/tmp/state", "/tmp/projects", preserved, removed, service)
            item.begin("Removal", "Removing the registered service.")
            item.done("Registration removed.")
            item.emit("WARNING", "Resuming a recorded removal.")
            item.fail(DiagnosticError("The state directory is still in use."))
        text = self.capture(None, show)
        self.assertIn("[Uninstall] [Preflight] INFO Operation: Uninstall. Platform: windows-x64. Applicable version: 0.1.1.", text)
        self.assertIn("[Uninstall] [Removal] OK Registration removed.", text)
        self.assertIn("[Uninstall] [Removal] WARNING Resuming a recorded removal.", text)
        self.assertIn("[Uninstall] [Removal] ERROR The state directory is still in use.", text)
        self.assertNotIn("[Uninstall] [Removal] OK The state directory is still in use.", text)

    def test_three_operations_and_both_modes_use_the_same_helpers(self):
        root = Path(__file__).resolve().parents[1] / "scripts"
        for name in ("positronic-native-install.py", "positronic-native-portable.py", "positronic-native-uninstall.py"):
            text = (root / name).read_text()
            self.assertIn(".identify(", text, name)
            self.assertIn(".account_effect(", text, name)
        for name in ("positronic-native-install.py", "positronic-native-portable.py", "positronic_native_guided.py"):
            self.assertIn(".compare_versions(", (root / name).read_text(), name)
        guided = (root / "positronic_native_guided.py").read_text()
        bootstrap = (root / "positronic_native_bootstrap.py").read_text()
        self.assertIn(".account_effect(", guided)
        self.assertIn('version=release_identity["version"]', bootstrap)
        self.assertIn("preflight(", bootstrap)


if __name__ == "__main__":
    unittest.main()
