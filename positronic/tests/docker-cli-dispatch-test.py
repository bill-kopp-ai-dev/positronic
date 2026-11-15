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
    actions = {
        "capabilities": ["--project", "fixture"],
        "submit": ["--project", "fixture", "--recipe", "canonical", "--session", "ses_fixture", "--request-id", "c" * 64],
        "scan": ["--project", "fixture", "--recipe", "canonical", "--image-id", "sha256:" + "b" * 64, "--session", "ses_fixture", "--request-id", "c" * 64],
        "status": ["job_fixture"],
        "cancel": ["job_fixture"],
        "authorize": ["job_fixture"],
    }
    for action, forwarded in actions.items():
        subprocess.run([sys.executable, str(SCRIPT), "--deployment", str(deployment), action, *forwarded], env=environment, check=True)
        argv = json.loads(capture.read_text())
        assert argv == [
            "compose", "-f", str(deployment / "compose.json"), "exec", "-T", "agent-server",
            "/opt/positronic/bin/positronic", "cli", "mcp", "maintenance", action, *forwarded,
        ], argv
    help_result = subprocess.run([sys.executable, str(SCRIPT), "--help"], env=environment, capture_output=True, text=True)
    assert help_result.returncode == 0 and "authorize" in help_result.stdout
    missing = subprocess.run([sys.executable, str(SCRIPT), "--deployment", str(root / "missing"), "status", "job_fixture"], env=environment, capture_output=True, text=True)
    assert missing.returncode != 0 and "positronic-docker-cli:" in missing.stderr
    mutable = json.loads((deployment / "compose.json").read_text())
    mutable["services"]["agent-server"]["image"] = "positronic:latest"
    (deployment / "compose.json").write_text(json.dumps(mutable))
    mutable_result = subprocess.run([sys.executable, str(SCRIPT), "--deployment", str(deployment), "status", "job_fixture"], env=environment, capture_output=True, text=True)
    assert mutable_result.returncode != 0 and "immutable digest" in mutable_result.stderr
    print("PASS OCI maintenance CLI dispatches every supported action, preserves caller arguments and rejects invalid deployment identity")
