"""Resolve a native Unix Engine once, then verify its identity without Docker contexts."""
import json
import os
import shutil
from pathlib import Path
import stat
import subprocess
import time

from positronic_native_diagnostics import DiagnosticError


class DockerError(DiagnosticError):
    def __init__(self, message, status=78):
        super().__init__(message)
        self.status = status


def docker_environment(environment, endpoint):
    if (not isinstance(endpoint, str) or not endpoint.startswith("unix:///") or
            str(Path(endpoint[7:])) != endpoint[7:] or ".." in Path(endpoint[7:]).parts
            or endpoint[7:] == "/" or any(char.isspace() for char in endpoint)):
        raise DockerError("Docker endpoint must be an absolute Unix socket URL")
    if (environment.get("DOCKER_HOST") not in (None, "", endpoint) or
            any(environment.get(key) for key in ("DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH")) or
            environment.get("POSITRONIC_MCP_DOCKER_BACKEND") not in (None, "", "direct")):
        raise DockerError("Docker context, endpoint, TLS or backend conflicts with the native deployment")
    return dict(environment, DOCKER_HOST=endpoint, POSITRONIC_MCP_DOCKER_BACKEND="direct")


def check_engine(docker, environment, expected=None, wait=0):
    deadline = time.monotonic() + wait
    while True:
        try:
            info = os.stat(environment["DOCKER_HOST"][7:])
            if not stat.S_ISSOCK(info.st_mode):
                raise DockerError("pinned Docker endpoint is not a Unix socket")
            result = subprocess.run([docker, "info", "--format", "{{.ID}}"], env=environment,
                                    capture_output=True, text=True, timeout=5)
            if result.returncode == 0 and (identity := result.stdout.strip()):
                if expected is not None and identity != expected:
                    raise DockerError("pinned Docker Engine identity mismatch")
                return identity
        except (FileNotFoundError, PermissionError, subprocess.TimeoutExpired):
            pass
        if time.monotonic() >= deadline:
            raise DockerError("Pinned Docker Engine unavailable. Start it and check socket access", 75)
        time.sleep(1)


def require_no_mcp_state(home):
    mcp = home / "mcp"
    if os.path.lexists(mcp) and (mcp.is_symlink() or not mcp.is_dir() or any(mcp.iterdir())):
        raise DiagnosticError("Standalone requires HOME without Docker MCP state")


def docker_query(docker, *args, environment):
    result = subprocess.run([docker, *args], env=environment, capture_output=True, text=True, timeout=5)
    if result.returncode:
        raise DockerError("Docker preflight failed. Check the selected context and start the Engine")
    return result.stdout.strip()


def resolve_engine(args, previous):
    docker = previous.get("docker") or shutil.which("docker")
    if not docker:
        raise DiagnosticError("Install the Docker CLI or select the standalone profile")
    docker = str(Path(docker).resolve(strict=True))
    context = args.docker_context or (None if previous.get("dockerHost") else previous.get("dockerContext"))
    if args.docker_context and args.docker_host:
        raise DiagnosticError("Select a Docker context or a Unix endpoint")
    endpoint = args.docker_host or previous.get("dockerHost")
    if context or not endpoint:
        env = docker_environment(os.environ, os.environ.get("DOCKER_HOST") or "unix:///var/run/docker.sock")
        context = context or (None if os.environ.get("DOCKER_HOST") else
                              docker_query(docker, "context", "show", environment=os.environ))
        if context:
            details = json.loads(docker_query(docker, "context", "inspect", context, environment=env))[0]
            endpoint = details["Endpoints"]["docker"]["Host"]
            if details.get("TLSMaterial") or details["Endpoints"]["docker"].get("SkipTLSVerify"):
                raise DiagnosticError("Docker TLS context conflicts with native Unix deployment")
        else:
            endpoint = env["DOCKER_HOST"]
    if previous.get("engine") and args.docker_engine not in (None, previous["engine"]):
        raise DiagnosticError("Docker Engine identity conflicts with installed deployment")
    engine = check_engine(docker, docker_environment(os.environ, endpoint),
                          previous.get("engine") or args.docker_engine)
    if docker_query(docker, "info", "--format", "{{.OSType}}",
                    environment=docker_environment(os.environ, endpoint)) != "linux":
        raise DockerError("Select a Docker Engine running Linux containers")
    return docker, endpoint, engine
