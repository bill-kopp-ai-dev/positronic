#!/usr/bin/env python3
"""Check host maintenance dispatch uses the CLI in the selected OCI deployment."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "positronic/scripts/positronic-docker-cli.py"

with tempfile.TemporaryDirectory(prefix="positronic-docker-cli-") as temporary:
    root = Path(temporary)
    deployment = root / "release"
    deployment.mkdir()
    (deployment / "deployment.json").write_text(json.dumps({"version": "fixture"}))
    (deployment / "compose.json").write_text(json.dumps({"services": {"agent-server": {"image": "positronic@sha256:" + "a" * 64}}}))
    capture = root / "docker-argv.json"
    binary = root / "bin"
    binary.mkdir()
    docker = binary / "docker"
    docker.write_text("#!/usr/bin/env python3\nimport json, os, sys\nfrom pathlib import Path\nPath(os.environ['CAPTURE']).write_text(json.dumps(sys.argv[1:]))\n")
    docker.chmod(0o755)
    environment = {**os.environ, "PATH": str(binary) + os.pathsep + os.environ["PATH"], "CAPTURE": str(capture)}
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--deployment", str(deployment), "scan", "--project", "fixture",
         "--recipe", "canonical", "--image-id", "sha256:" + "b" * 64, "--session", "ses_fixture",
         "--request-id", "c" * 64],
        env=environment,
        check=True,
    )
    argv = json.loads(capture.read_text())
    assert argv == [
        "compose", "-f", str(deployment / "compose.json"), "exec", "-T", "agent-server",
        "/opt/positronic/bin/positronic", "cli", "mcp", "maintenance", "scan", "--project", "fixture",
        "--recipe", "canonical", "--image-id", "sha256:" + "b" * 64, "--session", "ses_fixture",
        "--request-id", "c" * 64,
    ], argv
    print("PASS maintenance CLI dispatch stays in the selected OCI release and preserves caller identity")
