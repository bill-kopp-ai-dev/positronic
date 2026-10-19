#!/usr/bin/env python3
"""Read Memory's real global config using the OCI artifact in a native process."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image")
    parser.add_argument("--bun", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    assert subprocess.check_output([str(args.bun), "--version"], text=True).strip() == "1.3.14"
    args.output.mkdir(parents=True, exist_ok=True)
    fixture = Path(tempfile.mkdtemp(prefix="positronic-f3a-native-"))
    product = fixture / "product"
    container = subprocess.check_output(["docker", "create", "--entrypoint", "/bin/true", args.image], text=True).strip()
    try:
        subprocess.run(["docker", "cp", container + ":/opt/positronic", str(product)], check=True)
    finally:
        subprocess.run(["docker", "rm", container], check=True, stdout=subprocess.DEVNULL)
    checks = []
    for backend in ["graphify", "sqlite"]:
        home = fixture / backend
        home.mkdir(mode=0o700)
        config = home / ".positronic/runtime/config/opencode/opencode.jsonc"
        config.parent.mkdir(mode=0o700, parents=True)
        # All parents belong to this new fixture; never repair an operator HOME.
        for parent in [home / ".positronic", home / ".positronic/runtime", home / ".positronic/runtime/config"]:
            parent.chmod(0o700)
        config.write_text(json.dumps({"autoupdate": False, "experimental": {"positronic": {"memory": {"backend": backend, "recall": {"enabled": False}}}}}))
        config.chmod(0o600)
        environment = {"HOME": str(home), "PATH": f"{args.bun.parent}:/usr/bin:/bin", "OPENCODE_DISABLE_MODELS_FETCH": "true"}
        command = [str(args.bun), str(product / "runtime/entrypoint.ts"), "memory", "status"]
        result = subprocess.run(command, env=environment, capture_output=True, text=True, timeout=45)
        if result.returncode:
            raise AssertionError(result.stderr)
        status = json.loads(result.stdout)
        assert status["backend"] == backend and status["recallEnabled"] is False and status["dreamEnabled"] is False
        assert "diagnostic" not in status
        checks.append({"backend": backend, "status": status, "result": "pass"})
    (args.output / "native-config.json").write_text(json.dumps({"image": args.image, "fixture": str(fixture), "runtime": "bun/1.3.14", "checks": checks}, indent=2) + "\n")
    print("PASS real native global config: Graphify and SQLite; recall/Dream disabled; no migration")


if __name__ == "__main__":
    main()
