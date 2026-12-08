#!/usr/bin/env python3
"""The Windows purge handoff runs the packaged entry in-process."""
from contextlib import redirect_stderr
import io
import sys
import tempfile
import types
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parents[1] / "scripts"))
from positronic_native_bootstrap import run_packaged_console
from positronic_native_diagnostics import DiagnosticError


class ConsolePackagedEntry(unittest.TestCase):
    def test_payload_module_status_and_restoration(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "positronic_native_marker.py").write_text("VALUE = 2\n", encoding="utf-8")
            (root / "tool.py").write_text(
                "import sys\nimport positronic_native_marker\n"
                "sys.exit(positronic_native_marker.VALUE)\n",
                encoding="utf-8")
            fake = types.ModuleType("positronic_native_marker")
            fake.VALUE = 9
            sys.modules["positronic_native_marker"] = fake
            diagnostics = sys.modules["positronic_native_diagnostics"]
            try:
                status = run_packaged_console([root / "tool.py"], [])
                self.assertEqual(status, 2)
                self.assertIs(sys.modules["positronic_native_marker"], fake)
                self.assertIs(sys.modules["positronic_native_diagnostics"], diagnostics)
                self.assertIs(DiagnosticError, diagnostics.DiagnosticError)
            finally:
                sys.modules.pop("positronic_native_marker", None)

    def test_success_and_text_exit(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            done = root / "done.py"
            done.write_text("VALUE = 'finished'\n", encoding="utf-8")
            self.assertEqual(run_packaged_console([done], ["uninstall"]), 0)
            message = root / "message.py"
            message.write_text("import sys\nsys.exit('packaged operation failed')\n", encoding="utf-8")
            with redirect_stderr(io.StringIO()) as captured:
                status = run_packaged_console([message], [])
            self.assertEqual(status, 1)
            self.assertIn("packaged operation failed", captured.getvalue())


if __name__ == "__main__":
    unittest.main()
