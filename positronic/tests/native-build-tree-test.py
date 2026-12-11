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
SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))


def load_build():
    path = SCRIPTS / "positronic-native-build.py"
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
        self.assertIsNone(self.build.worktree_difference(self.root))

    def test_skip_worktree_edit_is_dirty(self):
        git(self.root, "update-index", "--skip-worktree", "note.txt")
        (self.root / "note.txt").write_text("changed\n")
        self.assertEqual(git(self.root, "status", "--porcelain").stdout, "")
        self.assertIn("'note.txt'", self.build.worktree_difference(self.root))

    def test_assume_unchanged_edit_is_dirty(self):
        git(self.root, "update-index", "--assume-unchanged", "note.txt")
        (self.root / "note.txt").write_text("changed\n")
        self.assertEqual(git(self.root, "status", "--porcelain").stdout, "")
        self.assertIn("'note.txt'", self.build.worktree_difference(self.root))

    def test_skip_worktree_symlink_edit_is_dirty(self):
        git(self.root, "update-index", "--skip-worktree", "alias")
        (self.root / "alias").unlink()
        (self.root / "alias").symlink_to("other")
        self.assertEqual(git(self.root, "status", "--porcelain").stdout, "")
        self.assertIn("'alias'", self.build.worktree_difference(self.root))

    def test_git_symlink_surrogate_must_match_blob(self):
        checkout = self.root / "without-symlinks"
        git(self.root, "clone", "-q", "-c", "core.symlinks=false", ".", str(checkout))
        alias = checkout / "alias"
        self.assertFalse(alias.is_symlink())
        self.assertEqual(alias.read_bytes(), b"note.txt")
        self.assertIsNone(self.build.worktree_difference(checkout))

        git(checkout, "update-index", "--skip-worktree", "alias")
        alias.write_bytes(b"other")
        self.assertEqual(git(checkout, "status", "--porcelain").stdout, "")
        self.assertIn("'alias'", self.build.worktree_difference(checkout))


if __name__ == "__main__":
    unittest.main()
