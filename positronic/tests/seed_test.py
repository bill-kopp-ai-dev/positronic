"""Exercise the actual Linux seed helper, including interrupted publication."""
import os
import fcntl
from pathlib import Path
import signal
import subprocess
import tempfile
import threading
import unittest


class SeedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.build = tempfile.TemporaryDirectory(prefix="positronic-seed-build-")
        cls.binary = Path(cls.build.name) / "seed"
        subprocess.run(["cc", "-std=c11", "-Wall", "-Wextra", "-Werror", "-O2", "-o", str(cls.binary), str(Path(__file__).resolve().parents[1] / "runtime/seed.c"), "-lcrypto"], check=True)

    @classmethod
    def tearDownClass(cls):
        cls.build.cleanup()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="positronic-seed-")
        self.home = Path(self.temp.name)
        self.root = self.home / ".positronic"

    def tearDown(self):
        self.temp.cleanup()

    def command(self, target="identity/SOUL.md", root=None):
        return [str(self.binary), str(self.home), str(root or self.root), target]

    def seed(self, content=b"complete\n", target="identity/SOUL.md", root=None):
        return subprocess.run(self.command(target, root), input=content, capture_output=True)

    def test_create_and_preserve_customization(self):
        self.assertEqual(self.seed().returncode, 0)
        file = self.root / "identity/SOUL.md"
        self.assertEqual(file.read_bytes(), b"complete\n")
        self.assertEqual(file.stat().st_mode & 0o777, 0o600)
        file.write_bytes(b"operator\n")
        file.chmod(0o400)
        before = file.stat()
        self.assertEqual(self.seed().stdout.strip(), b"skipped")
        self.assertEqual(file.read_bytes(), b"operator\n")
        self.assertEqual(file.stat(), before)

    def test_distributed_vcs_skills_seed_and_preserve_existing_files(self):
        templates = Path(__file__).resolve().parents[1] / "share/templates/global-skills"
        for name in ("vcs-publication", "runtime-policy-management"):
            with self.subTest(skill=name):
                target = f"global-skills/{name}/SKILL.md"
                content = (templates / name / "SKILL.md").read_bytes()
                result = self.seed(content, target)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual((self.root / target).read_bytes(), content)
                (self.root / target).write_bytes(b"customized\n")
                self.assertEqual(self.seed(content, target).stdout.strip(), b"skipped")
                self.assertEqual((self.root / target).read_bytes(), b"customized\n")

    def test_concurrent_creators_publish_whole_files(self):
        payloads = [bytes([letter]) * 131072 for letter in range(65, 81)]
        processes = [subprocess.Popen(self.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE) for _ in payloads]
        results = [None] * len(processes)
        def finish(index):
            results[index] = processes[index].communicate(payloads[index])
        threads = [threading.Thread(target=finish, args=(index,)) for index in range(len(processes))]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertTrue(all(process.returncode == 0 for process in processes), results)
        self.assertIn((self.root / "identity/SOUL.md").read_bytes(), payloads)
        self.assertEqual(sum(result[0].strip() == b"created" for result in results), 1)

    def test_symlinks_and_dangling_links_refused(self):
        outside = self.home / "outside"
        outside.write_bytes(b"untouched")
        self.seed()
        leaf = self.root / "identity/SOUL.md"
        leaf.unlink()
        for destination in [outside, self.home / "absent"]:
            leaf.symlink_to(destination)
            self.assertEqual(self.seed().returncode, 73)
            self.assertTrue(leaf.is_symlink())
            leaf.unlink()
        self.assertEqual(outside.read_bytes(), b"untouched")
        self.assertFalse((self.home / "absent").exists())

    def test_ancestor_symlink_refused(self):
        for index, level in enumerate(["home", "root", "identity"]):
            with self.subTest(level=level):
                base = self.home / str(index)
                base.mkdir(mode=0o700)
                home = base / "home"
                root = home / ".positronic"
                outside = base / "outside"
                outside.mkdir(mode=0o700)
                ancestor = {"home": home, "root": root, "identity": root / "identity"}[level]
                ancestor.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                ancestor.symlink_to(outside, target_is_directory=True)
                result = subprocess.run([str(self.binary), str(home), str(root), "identity/SOUL.md"], input=b"refused", capture_output=True)
                self.assertEqual(result.returncode, 73)
                self.assertEqual(list(outside.iterdir()), [])

    def test_ancestor_replacement_cannot_redirect_publication(self):
        process = subprocess.Popen(self.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        process.stdin.write(b"partial")
        process.stdin.flush()
        parent = self.root / "identity"
        # A separate process blocks on stdin after opening the full parent chain.
        for _ in range(100000):
            if parent.exists() and list(parent.glob(".positronic-seed-*")):
                break
        self.assertTrue(parent.exists())
        moved = self.root / "moved"
        parent.rename(moved)
        parent.mkdir(mode=0o700)
        output, error = process.communicate(b"rest")
        self.assertEqual(process.returncode, 73, (output, error))
        self.assertFalse((parent / "SOUL.md").exists())
        self.assertFalse((moved / "SOUL.md").exists())

    def test_interrupted_seed_never_exposes_partial_destination(self):
        process = subprocess.Popen(self.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        process.stdin.write(b"partial")
        process.stdin.flush()
        for _ in range(100000):
            if list(self.root.glob("identity/.positronic-seed-*")):
                break
        process.send_signal(signal.SIGKILL)
        process.communicate()
        self.assertFalse((self.root / "identity/SOUL.md").exists())
        self.assertEqual(self.seed().returncode, 0)
        self.assertEqual((self.root / "identity/SOUL.md").read_bytes(), b"complete\n")

    def test_unsafe_parent_and_special_destination(self):
        self.root.mkdir(mode=0o777)
        self.root.chmod(0o777)
        self.assertEqual(self.seed().returncode, 73)
        self.root.chmod(0o700)
        (self.root / "identity").mkdir(mode=0o700)
        os.mkfifo(self.root / "identity/SOUL.md", mode=0o600)
        self.assertEqual(self.seed().returncode, 73)

    def test_interruption_after_publication_preserves_complete_file(self):
        # A full stdout pipe prevents a fast successful child from exiting
        # before the parent observes publication. No production test hooks.
        reader, writer = os.pipe()
        os.write(writer, b"x" * fcntl.fcntl(writer, fcntl.F_GETPIPE_SZ))
        process = subprocess.Popen(self.command(), stdin=subprocess.PIPE, stdout=writer, stderr=subprocess.PIPE)
        process.stdin.write(b"published-complete\n")
        process.stdin.close()
        leaf = self.root / "identity/SOUL.md"
        for _ in range(100000):
            if leaf.exists():
                break
        self.assertTrue(leaf.exists())
        process.kill()
        process.wait(timeout=5)
        process.stderr.close()
        os.close(reader)
        os.close(writer)
        self.assertEqual(leaf.read_bytes(), b"published-complete\n")
        self.assertEqual(self.seed().stdout.strip(), b"skipped")
        self.assertEqual(leaf.read_bytes(), b"published-complete\n")

    def test_absolute_override_and_traversal(self):
        override = self.home / "other"
        self.assertEqual(self.seed(root=override).returncode, 0)
        self.assertTrue((override / "identity/SOUL.md").is_file())
        self.assertEqual(self.seed(target="../escape").returncode, 73)
        self.assertFalse((self.home / "escape").exists())


if __name__ == "__main__":
    unittest.main()
