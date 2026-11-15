#!/usr/bin/env python3
"""Run maintenance commands using the CLI shipped in a Docker deployment."""
import argparse
import json
import os
from pathlib import Path
import re
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--deployment", required=True, type=Path, help="active deployment directory")
    parser.add_argument("action", choices=("capabilities", "submit", "scan", "status", "cancel", "authorize"))
    parser.add_argument("arguments", nargs=argparse.REMAINDER, help="arguments forwarded to OCI maintenance CLI")
    args = parser.parse_args()
    deployment = args.deployment.resolve(strict=True)
    metadata = json.loads((deployment / "deployment.json").read_text())
    compose = deployment / "compose.json"
    stack = json.loads(compose.read_text())
    if not isinstance(metadata, dict) or not isinstance(stack.get("services"), dict):
        raise ValueError("invalid Docker deployment metadata")
    service = "agent-server"
    if service not in stack["services"]:
        raise ValueError("deployment does not define the agent-server service")
    image = stack["services"][service].get("image", "")
    if not re.search(r"@sha256:[a-f0-9]{64}$", image):
        raise ValueError("agent-server image must be selected by immutable digest")
    command = ["docker", "compose", "-f", str(compose), "exec", "-T", service,
               "/opt/positronic/bin/positronic", "cli", "mcp", "maintenance", args.action,
               *args.arguments]
    os.execvp(command[0], command)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
        print(f"positronic-docker-cli: {error}", file=sys.stderr)
        sys.exit(1)
