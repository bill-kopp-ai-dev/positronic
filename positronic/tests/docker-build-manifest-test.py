#!/usr/bin/env python3
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "positronic-docker-build.py"
sys.dont_write_bytecode = True
SPEC = importlib.util.spec_from_file_location("positronic_docker_build", SCRIPT)
build = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(build)


class ManifestTest(unittest.TestCase):
    def test_manifest_binds_exact_build_record_and_image(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            record = {
                "arguments": {"POSITRONIC_VERSION": "v1"},
                "imageId": "sha256:" + "a" * 64,
                "commit": "commit",
                "sourceTree": "tree",
            }
            data = json.dumps(record, indent=2) + "\n"
            (directory / "build-record.json").write_text(data)
            build.write_release(directory, record)
            manifest = json.loads((directory / "release.json").read_text())
            self.assertEqual(manifest["buildRecord"], "sha256:" + hashlib.sha256(data.encode()).hexdigest())
            self.assertEqual(manifest["imageId"], record["imageId"])
            self.assertEqual(manifest["version"], "v1")
            self.assertEqual(manifest["sourceTree"], "tree")

    def test_unpinned_image_never_writes_manifest(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            with self.assertRaises(ValueError):
                build.write_release(directory, {"imageId": "latest"})
            self.assertFalse((directory / "release.json").exists())


if __name__ == "__main__":
    unittest.main()
