#!/usr/bin/env python3
"""Check host-owned update and authority bindings in the Compose renderer."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "positronic/scripts/positronic-docker-access.py"

with tempfile.TemporaryDirectory(prefix="positronic-docker-access-config-") as temporary:
    root = Path(temporary)
    shared = root / "tmp"
    barrier = root / "barrier"
    shared.mkdir(mode=0o700)
    barrier.mkdir(mode=0o700)
    compose = root / "source.json"
    output = root / "rendered.json"
    key = root / "deployment-private.pem"
    key.write_text("fixture-private-key\n")
    key.chmod(0o600)
    placement = root / "placement"
    placement.mkdir(mode=0o700)
    subprocess.run(["openssl", "genpkey", "-algorithm", "ED25519", "-out", str(placement / "placement-private.pem")], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(["openssl", "pkey", "-in", str(placement / "placement-private.pem"), "-pubout", "-out", str(placement / "placement-public.pem")], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for name in ("placement-private.pem", "placement-public.pem"):
        (placement / name).chmod(0o600)
    subprocess.run(["openssl", "req", "-x509", "-new", "-nodes", "-subj", "/CN=placement-ca", "-days", "1", "-keyout", str(placement / "ca-key.pem"), "-out", str(placement / "tls-ca.pem")], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(["openssl", "req", "-new", "-nodes", "-subj", "/CN=agent-server", "-addext", "subjectAltName=DNS:agent-server", "-keyout", str(placement / "tls-server-key.pem"), "-out", str(placement / "server.csr")], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(["openssl", "x509", "-req", "-days", "1", "-CA", str(placement / "tls-ca.pem"), "-CAkey", str(placement / "ca-key.pem"), "-CAcreateserial", "-in", str(placement / "server.csr"), "-out", str(placement / "tls-server.pem"), "-extfile", "/dev/stdin"], input="subjectAltName=DNS:agent-server\n", text=True, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for name in ("tls-ca.pem", "tls-server.pem", "tls-server-key.pem"):
        (placement / name).chmod(0o600)
    socket_path = root / "docker.sock"
    listener = socket.socket(socket.AF_UNIX)
    listener.bind(str(socket_path))
    socket_path.chmod(0o660)
    compose.write_text(json.dumps({"name": "fixture", "services": {
        "agent-server": {"image": "positronic:test", "environment": {}, "ports": ["127.0.0.1:4196:4096"], "healthcheck": {"test": ["CMD", "server-health"]}, "volumes": [
            {"type": "bind", "source": str(socket_path), "target": "/var/run/docker.sock"},
            {"type": "bind", "source": str(shared), "target": str(shared)},
        ]},
        "mcp-reconciler": {"image": "positronic:test", "environment": {"POSITRONIC_AGENT_URL": "http://agent-server:4096"}, "volumes": []},
    }}))
    command = ["python3", str(SCRIPT), "--socket", str(socket_path), "--compose", str(compose), "--temp", str(shared),
               "--output", str(output), "--update-barrier", str(barrier), "--authority-key", str(key), "--placement-directory", str(placement)]
    environment = {key: value for key, value in os.environ.items() if key not in ("DOCKER_CONTEXT", "DOCKER_HOST")}
    rendered_result = subprocess.run([*command, "render"], env=environment, capture_output=True, text=True)
    if rendered_result.returncode:
        raise RuntimeError(rendered_result.stderr)
    rendered = json.loads(output.read_text())
    assert rendered["services"]["agent-server"]["environment"]["POSITRONIC_UPDATE_BARRIER_DIR"] == str(barrier)
    assert rendered["services"]["mcp-reconciler"]["environment"]["POSITRONIC_UPDATE_BARRIER_DIR"] == str(barrier)
    for name in ("agent-server", "mcp-reconciler"):
        assert any(volume["source"] == str(barrier) and volume["target"] == str(barrier)
                   for volume in rendered["services"][name]["volumes"])
        assert rendered["services"][name]["environment"]["DOCKER_HOST"] == "unix:///var/run/docker.sock"
        assert rendered["services"][name]["environment"]["POSITRONIC_MCP_DOCKER_BACKEND"] == "direct"
        assert any(volume["source"] == str(socket_path) and volume["target"] == "/var/run/docker.sock"
                   and volume["bind"]["create_host_path"] is False for volume in rendered["services"][name]["volumes"])
        assert any(volume["source"] == str(shared) and volume["target"] == str(shared)
                   for volume in rendered["services"][name]["volumes"])
    mounts = rendered["services"]["agent-server"]["volumes"]
    assert rendered["services"]["agent-server"]["environment"]["POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE"] == "/run/secrets/deployment_authority"
    assert any(volume["source"] == str(key) and volume["target"] == "/run/secrets/deployment_authority"
               and volume["read_only"] is True for volume in mounts)
    assert "tui" in rendered["services"]
    assert rendered["services"]["tui"]["profiles"] == ["interactive"]
    assert rendered["services"]["tui"]["healthcheck"] == {"disable": True}
    assert "ports" not in rendered["services"]["tui"]
    assert rendered["services"]["tui"]["command"] == ["attach", "https://agent-server:4096"]
    assert rendered["services"]["mcp-reconciler"]["environment"]["POSITRONIC_AGENT_URL"] == "https://agent-server:4096"
    assert rendered["services"]["mcp-reconciler"]["environment"]["NODE_EXTRA_CA_CERTS"] == "/run/positronic-placement/ca.pem"
    assert len({volume["target"] for volume in rendered["services"]["tui"]["volumes"]}) == len(rendered["services"]["tui"]["volumes"])
    assert rendered["services"]["agent-server"]["environment"]["POSITRONIC_TLS_CERT_FILE"] == "/run/positronic-placement/server.pem"
    assert rendered["services"]["tui"]["environment"]["POSITRONIC_PLACEMENT_PRIVATE_KEY_FILE"] == "/run/positronic-placement/private.pem"
    assert not any(volume["target"] == "/run/positronic-placement/private.pem" for volume in mounts)
    assert any(volume["target"] == "/run/positronic-placement/private.pem" for volume in rendered["services"]["tui"]["volumes"])
    tui_environment = rendered["services"]["tui"]["environment"]
    assert "DOCKER_HOST" not in tui_environment
    assert tui_environment["TMPDIR"] == "/tmp"
    assert rendered["services"]["tui"]["tmpfs"] == ["/tmp:rw,exec,nosuid,nodev,size=256m,mode=1777"]
    assert "POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE" not in tui_environment
    tui_targets = {volume["target"] for volume in rendered["services"]["tui"]["volumes"]}
    assert "/var/run/docker.sock" not in tui_targets
    assert "/run/secrets/deployment_authority" not in tui_targets
    assert "/run/positronic-placement/server-key.pem" not in tui_targets
    unit = subprocess.run([*command, "unit"], check=True, text=True, capture_output=True, env=environment).stdout
    assert "positronic-docker-access.py" in unit and "run" in unit
    assert "--socket" in unit and str(socket_path) in unit
    assert "up -d --wait --wait-timeout 180" in unit and "stop --timeout 60" in unit
    subprocess.run([*command, "--policy-authority-delivery", "render"], check=True, env=environment)
    policy_stack = json.loads(output.read_text())
    policy_server = policy_stack["services"]["agent-server"]
    assert policy_server["stdin_open"] is True and policy_server["tty"] is False
    assert policy_server["environment"]["POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD"] == "0"
    assert policy_server["labels"]["io.positronic.policy-authority"] == "ed25519-fd-v1"
    assert policy_stack["x-positronic-policy-authority"] == {
        "service": "agent-server",
        "container": "fixture-agent-server-1",
        "delivery": "host-executor-attach-once",
        "privateKeyMount": False,
    }
    assert not any(volume.get("target") in ("/run/secrets/runtime_policy_authority", "/run/secrets/policy_authority")
                   for volume in policy_server["volumes"])
    policy_tui = policy_stack["services"]["tui"]
    assert "POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD" not in policy_tui["environment"]
    assert "io.positronic.policy-authority" not in policy_tui.get("labels", {})
    policy_unit = subprocess.run([*command, "--policy-authority-delivery", "unit"], check=True, text=True,
                                 capture_output=True, env=environment).stdout
    assert "--policy-authority-delivery" in policy_unit
    subprocess.run([*command, "render"], check=True, env=environment)
    external_context = subprocess.run([*command, "render"], env={**environment, "DOCKER_CONTEXT": "desktop-linux"}, capture_output=True, text=True)
    assert external_context.returncode != 0 and "Conflicting Docker endpoint or context" in external_context.stderr
    subprocess.run([*command, "--placement-only", "render"], check=True, env=environment)
    bridge = json.loads(output.read_text())
    assert "POSITRONIC_MCP_DOCKER_BACKEND" not in bridge["services"]["agent-server"]["environment"]
    subprocess.run([*command, "--placement-only", "unit"], check=True, capture_output=True, env=environment)
    legacy = root / "legacy-compose.json"
    legacy.write_text(json.dumps({"name": "legacy", "services": {
        "agent-server": {"image": "positronic:test", "environment": {"POSITRONIC_PROJECTS": str(root)},
                         "ports": ["127.0.0.1:4196:4096"], "volumes": []},
        "mcp-reconciler": {"image": "positronic:test", "environment": {"POSITRONIC_AGENT_URL": "http://agent-server:4096"}, "volumes": []},
    }}))
    legacy_output = root / "legacy-rendered.json"
    legacy_command = ["python3", str(SCRIPT), "--socket", str(socket_path), "--compose", str(legacy), "--temp", str(shared),
                      "--output", str(legacy_output), "--placement-directory", str(placement), "--placement-only"]
    subprocess.run([*legacy_command, "render"], check=True, env=environment)
    upgraded = json.loads(legacy_output.read_text())
    assert "tui" in upgraded["services"]
    assert "POSITRONIC_MCP_DOCKER_BACKEND" not in upgraded["services"]["agent-server"]["environment"]
    assert not any(volume.get("target") == "/var/run/docker.sock" for volume in upgraded["services"]["agent-server"]["volumes"])
    assert upgraded["services"]["tui"]["command"] == ["attach", "https://agent-server:4096"]
    subprocess.run([*legacy_command, "unit"], check=True, capture_output=True, env=environment)
    subprocess.run([*command, "render"], check=True, env=environment)
    invalid = json.loads(compose.read_text())
    invalid["services"]["mcp-reconciler"]["environment"] = {"DOCKER_CONTEXT": "desktop-linux"}
    compose.write_text(json.dumps(invalid))
    conflict = subprocess.run([*command, "render"], env=environment, capture_output=True, text=True)
    assert conflict.returncode != 0 and "Conflicting Docker endpoint or context in service mcp-reconciler" in conflict.stderr
    compose.write_text(json.dumps({"name": "fixture", "services": {
        "agent-server": {"image": "positronic:test", "environment": {}, "ports": ["127.0.0.1:4196:4096"], "healthcheck": {"test": ["CMD", "server-health"]}, "volumes": [
            {"type": "bind", "source": str(socket_path), "target": "/var/run/docker.sock"},
            {"type": "bind", "source": str(shared), "target": str(shared)},
        ]},
        "mcp-reconciler": {"image": "positronic:test", "environment": {"POSITRONIC_AGENT_URL": "http://agent-server:4096"}, "volumes": []},
    }}))
    subprocess.run([*command, "render"], check=True, env=environment)
    replacement = placement / "tls-server.replacement.pem"
    replacement.write_bytes((placement / "tls-server.pem").read_bytes())
    replacement.chmod(0o600)
    os.replace(replacement, placement / "tls-server.pem")
    changed = subprocess.run([*command, "unit"], env=environment, capture_output=True, text=True)
    assert changed.returncode != 0 and "Placement material changed" in changed.stderr
    key.chmod(0o644)
    denied = subprocess.run([*command, "render"], env=environment, capture_output=True, text=True)
    assert denied.returncode != 0 and "private owner-controlled" in denied.stderr
    key.chmod(0o600)
    docker_bin = root / "bin"
    docker_bin.mkdir()
    fake_docker = docker_bin / "docker"
    fake_docker.write_text("#!/usr/bin/python3\nimport os, sys\nassert sys.argv[1:] == ['--host', 'unix://" + str(socket_path) + "', 'info', '--format', '{{.ID}}']\nprint(os.environ['FIXTURE_ENGINE_ID'])\n")
    fake_docker.chmod(0o700)
    engine_command = [*command, "--expected-engine-id", "engine-fixture-1"]
    engine_environment = {**environment, "PATH": str(docker_bin) + os.pathsep + environment["PATH"], "FIXTURE_ENGINE_ID": "engine-fixture-1"}
    subprocess.run([*engine_command, "render"], check=True, env=engine_environment)
    engine_unit = subprocess.run([*engine_command, "unit"], check=True, text=True, capture_output=True, env=engine_environment).stdout
    assert "--expected-engine-id" in engine_unit and "engine-fixture-1" in engine_unit
    mismatch = subprocess.run([*engine_command, "unit"], env={**engine_environment, "FIXTURE_ENGINE_ID": "another-engine"}, capture_output=True, text=True)
    assert mismatch.returncode != 0 and "Docker Engine ID changed" in mismatch.stderr
    listener.close()
    print("PASS shared barrier bindings, read-only authority mount, launch identity and unsafe-key rejection")
