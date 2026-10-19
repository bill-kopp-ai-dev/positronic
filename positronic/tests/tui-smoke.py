#!/usr/bin/env python3
"""Open Docker's interactive TUI and its local Agent Harness without a model."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import pty
import select
import struct
import subprocess
import tempfile
import termios
import time


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    home = Path(tempfile.mkdtemp(prefix="positronic-f3a-tui-"))
    name = home.name
    subprocess.run(["docker", "run", "--rm", "--network", "none", "--user", "0:0", "--entrypoint", "/bin/sh", "--mount", f"type=bind,src={home},dst=/fixture", args.image, "-c", "chmod 700 /fixture; chown 10001:10001 /fixture"], check=True)
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 30, 120, 0, 0))
    process = subprocess.Popen(["docker", "run", "--rm", "-it", "--name", name, "--init", "--read-only", "--network", "none", "--cap-drop=ALL", "--no-healthcheck", "-e", "TERM=xterm-256color", "-e", "OPENCODE_DISABLE_MODELS_FETCH=true", "--mount", f"type=bind,src={home},dst=/home/positronic", args.image, "run"], stdin=slave, stdout=slave, stderr=slave)
    os.close(slave)
    transcript = bytearray()

    def wait_for(text):
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if text.encode() in transcript:
                return
            if process.poll() is not None:
                raise AssertionError(f"TUI exited before {text}: {transcript[-2500:]!r}")
            if select.select([master], [], [], 0.25)[0]:
                transcript.extend(os.read(master, 65536))
        raise AssertionError(f"TUI did not render {text}")

    try:
        wait_for("Ask anything")
        os.write(master, b"/agent-harness\r")
        wait_for("Open Agent Harness")
        os.write(master, b"\r")
        wait_for("Positronic Global Rules")
        os.write(master, b"\x03\x03")
        process.wait(timeout=10)
        assert process.returncode == 0
        (args.output / "tui.ansi").write_bytes(transcript)
        (args.output / "tui.json").write_text(json.dumps({"image": args.image, "result": "pass", "rendered": ["Ask anything", "Agent Harness", "Positronic Global Rules"], "exitCode": process.returncode, "providerCalls": 0}, indent=2) + "\n")
        print("PASS Docker -it TUI and Agent Harness render installed global rules; exit 0")
    finally:
        os.close(master)
        if process.poll() is None:
            subprocess.run(["docker", "stop", "--time", "10", name], capture_output=True)
            process.wait(timeout=15)


if __name__ == "__main__":
    main()
