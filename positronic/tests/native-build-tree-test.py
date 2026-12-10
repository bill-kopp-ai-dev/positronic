#!/usr/bin/env python3
"""The release build rejects a worktree whose bytes differ from HEAD."""
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True


def load_build():
    path = Path(__file__).resolve().parents[1] / "scripts/positronic-native-build.py"
    spec = importlib.util.spec_from_file_location("positronic_native_build_tree", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def git(root, *args, check=True):
    result = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True)
    if check and result.returncode:
        raise AssertionError(result.stderr or result.stdout)
    return result


class BuildTreeTest(unittest.TestCase):
    def setUp(self):
        self.build = load_build()
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        git(self.root, "init", "-q")
        git(self.root, "config", "user.email", "builder@example.com")
        git(self.root, "config", "user.name", "Builder")
        (self.root / "note.txt").write_text("line\n")
        link = self.root / "alias"
        link.symlink_to("note.txt")
        git(self.root, "add", "note.txt", "alias")
        git(self.root, "commit", "-q", "-m", "initial")

    def tearDown(self):
        self.temporary.cleanup()

    def test_clean_checkout_matches_head(self):
        self.assertFalse(self.build.worktree_differs(self.root))

    def test_skip_worktree_edit_is_dirty(self):
        git(self.root, "update-index", "--skip-worktree", "note.txt")
        (self.root / "note.txt").write_text("changed\n")
        self.assertEqual(git(self.root, "status", "--porcelain").stdout, "")
        self.assertTrue(self.build.worktree_differs(self.root))

    def test_assume_unchanged_edit_is_dirty(self):
        git(self.root, "update-index", "--assume-unchanged", "note.txt")
        (self.root / "note.txt").write_text("changed\n")
        self.assertEqual(git(self.root, "status", "--porcelain").stdout, "")
        self.assertTrue(self.build.worktree_differs(self.root))

    def test_skip_worktree_symlink_edit_is_dirty(self):
        git(self.root, "update-index", "--skip-worktree", "alias")
        (self.root / "alias").unlink()
        (self.root / "alias").symlink_to("other")
        self.assertEqual(git(self.root, "status", "--porcelain").stdout, "")
        self.assertTrue(self.build.worktree_differs(self.root))


if __name__ == "__main__":
    unittest.main()
