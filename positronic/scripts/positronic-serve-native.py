#!/usr/bin/env python3
"""Launch and check the pinned native opencode authority or attach a host TUI."""
import argparse
import base64
from contextlib import nullcontext
import errno
import hashlib
import http.client
import json
import os
from pathlib import Path
import pwd
import socket
import ssl
import stat
import subprocess
import sys
import time

# Release directories are immutable and may not allow writing bytecode.
sys.dont_write_bytecode = True
from positronic_native_diagnostics import DiagnosticError
from positronic_native_activation import activation, sync_directory, write_activation
from positronic_native_lock import lifecycle_lock, owner_is_dead, supervisor_admission
from positronic_native_docker import DockerError, check_engine, docker_environment, require_no_mcp_state


def private_file(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor) as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_size > 16384:
            raise ValueError("expected a private file owned by the service UID")
        return stream.read()


def attach_arguments(arguments, home):
    # Resolve before the shared chdir: the native bridge connects to a local
    # server. Remote paths remain available through the unmodified cli action.
    result = list(arguments)
    options = result[:result.index("--")] if "--" in result else result
    directories = [index for index, value in enumerate(options) if value == "--dir" or value.startswith("--dir=")]
    if len(directories) > 1 or any(value == "--no-dir" or value.startswith(("--no-dir=", "--dir.")) for value in options):
        raise ValueError("ambiguous attach directory")
    if not directories:
        return ["--dir", str(home), *result]
    index = directories[0]
    value = options[index].partition("=")[2] if options[index].startswith("--dir=") else (
        options[index + 1] if index + 1 < len(options) else ""
    )
    if not value or (options[index] == "--dir" and value.startswith("-")):
        raise ValueError("attach directory requires a value")
    directory = Path(value).resolve(strict=True)
    if not directory.is_dir():
        raise ValueError("attach directory must exist")
    if options[index].startswith("--dir="):
        result[index] = "--dir=" + str(directory)
    else:
        result[index + 1] = str(directory)
    return result


class PreflightError(Exception):
    def __init__(self, diagnostic, status=78):
        super().__init__(diagnostic)
        self.status = status


def executor_socket(path, wait):
    # The native unit and the executor start together at boot. The socket
    # exists only after the executor binds it. A missing socket can appear; a
    # socket that is not private is a configuration error.
    deadline = time.monotonic() + wait
    while True:
        try:
            info = os.lstat(path)
        except FileNotFoundError:
            info = None
        else:
            if stat.S_ISSOCK(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077:
                return
            raise PreflightError("executor requires a private Unix socket owned by the service UID")
        if time.monotonic() >= deadline:
            raise PreflightError("executor socket is not ready", 75 if wait else 78)
        time.sleep(.2)


def listener_owner(home, binary, port):
    lock = home / "runtime/serve.lock"
    owner = json.loads(private_file(lock / "owner.json"))
    pid = owner["pid"]
    if (lock.is_symlink() or type(pid) is not int or pid <= 0 or
            owner.get("host") != socket.gethostname() or
            owner.get("boot") != Path("/proc/sys/kernel/random/boot_id").read_text().strip()):
        raise PreflightError("unexpected HOME lock identity")
    proc = Path(f"/proc/{pid}")
    start = (proc / "stat").read_text().rsplit(")", 1)[1].split()[19]
    if owner.get("start") != start or proc.stat().st_uid != os.getuid() or not (proc / "exe").samefile(binary):
        raise PreflightError("HOME lock does not identify the selected runtime")
    address = f"0100007F:{port:04X}"
    inodes = {fields[9] for row in Path("/proc/net/tcp").read_text().splitlines()[1:]
              if (fields := row.split())[1] == address and fields[3] == "0A"}
    descriptors = set()
    for fd in (proc / "fd").iterdir():
        try:
            descriptors.add(os.readlink(fd))
        except FileNotFoundError:
            continue
    if len(inodes) != 1 or not any(f"socket:[{inode}]" in descriptors for inode in inodes):
        raise PreflightError("loopback listener does not belong to the HOME authority")
    return pid


def readiness(home, binary, port, version, username, password, tls, pin, wait):
    deadline = time.monotonic() + (30 if wait else 0)
    authorization = "Basic " + base64.b64encode(f"{username}:{password}".encode()).decode()
    while True:
        connection = (http.client.HTTPSConnection("127.0.0.1", port, timeout=2, context=tls) if tls else
                      http.client.HTTPConnection("127.0.0.1", port, timeout=2))
        try:
            connection.connect()
            if tls and hashlib.sha256(connection.sock.getpeercert(binary_form=True)).hexdigest() != pin:
                raise PreflightError("server TLS certificate pin mismatch")
            connection.request("GET", "/global/health", headers={"Authorization": authorization})
            response = connection.getresponse()
            if response.status in (401, 403):
                raise PreflightError("server authentication rejected")
            if response.status != 200:
                raise PreflightError("server returned unexpected health status")
            result = json.loads(response.read(16385))
            if not isinstance(result, dict) or result.get("healthy") is not True or result.get("version") != version:
                raise PreflightError("server health or version differs from the configured release")
            pid = listener_owner(home, binary, port)
            return {"healthy": True, "version": version, "pid": pid}
        except ConnectionRefusedError:
            diagnostic = "loopback connection refused"
        except TimeoutError:
            diagnostic = "loopback health timed out"
        except ssl.SSLError:
            raise PreflightError("server TLS verification failed") from None
        except (http.client.HTTPException, ValueError, KeyError, IndexError, OSError):
            raise PreflightError("invalid server health response or missing HOME authority") from None
        finally:
            connection.close()
        if time.monotonic() >= deadline:
            raise PreflightError(diagnostic)
        time.sleep(.5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("action", choices=["serve", "attach", "health", "wait-health", "reconcile-activation",
                                          "mcp-reconcile", "mcp-readiness", "recover", "cli", "executor"])
    parser.add_argument("arguments", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    account = Path.home()
    admission = nullcontext()
    managed = (args.action in ("serve", "wait-health", "reconcile-activation") and
               args.config == account / ".config/positronic/native.json")
    if args.action == "reconcile-activation" and not managed:
        raise DiagnosticError("Activation reconciliation requires the registered account configuration")
    if managed:
        root = account / ".local/share/positronic/native"
        info = root.lstat()
        if (root.resolve() != root or not stat.S_ISDIR(info.st_mode) or
                info.st_uid != os.getuid() or info.st_mode & 0o022):
            raise PreflightError("Unsafe native deployment directory")
        pending = root / ".install-pending"
        removal = root / ".uninstall-pending"
        if args.action == "reconcile-activation":
            admission = lifecycle_lock(root / ".install.lock")
        elif args.action == "serve":
            admission = supervisor_admission(root / ".install.lock", pending, removal)
    with admission:
        config_bytes = private_file(args.config)
        config = json.loads(config_bytes)
        reconciling = managed and args.action == "reconcile-activation"
        if reconciling:
            if os.path.lexists(removal):
                raise DiagnosticError("Resume the interrupted removal first")
            if not activation(config):
                raise DiagnosticError("The registered release has no verified archive identity")
            if os.path.lexists(pending):
                verify_activation_intent(account, pending, config_bytes, config)
        launch = prepare(args, managed, config)
        if isinstance(launch, dict):
            if reconciling:
                if str(launch["pid"]) != unit_property("MainPID"):
                    raise DiagnosticError("Healthy authority does not match the native unit")
                write_activation(root, config)
                pending.unlink(missing_ok=True)
                sync_directory(root)
            if managed and args.action == "wait-health" and activation(config):
                # ExecStart and ExecStartPost can overlap. Readiness proves
                # that ExecStart already released the admission lock.
                with supervisor_admission(root / ".install.lock", pending, removal):
                    if not os.path.lexists(pending):
                        if private_file(args.config) != config_bytes or str(launch["pid"]) != unit_property("MainPID"):
                            raise DiagnosticError("Healthy authority does not match the registered native unit")
                        write_activation(root, config)
            print(json.dumps(launch))
            return
    if launch:
        command, environment = launch
        os.execve(command[0], command, environment)


def unit_property(name):
    return subprocess.run(["systemctl", "--user", "show", "positronic-broker-native.service", "-p", name, "--value"],
                          capture_output=True, check=True, text=True, timeout=10).stdout.strip()


def verify_activation_intent(account, pending, config_bytes, config):
    backup = Path(private_file(pending).strip())
    if (backup.parent != account / ".local/state/positronic/backups" or backup.resolve(strict=True) != backup or
            not backup.is_dir() or backup.stat().st_uid != os.getuid() or backup.stat().st_mode & 0o077):
        raise DiagnosticError("Unsafe installation backup")
    intent = backup / "activation.json"
    if not os.path.lexists(intent):
        raise DiagnosticError("Installation did not reach activation. Reconcile the deployment against its backup")
    expected = json.loads(private_file(intent))
    if (expected["configurationSha256"] != hashlib.sha256(config_bytes.encode()).hexdigest() or
            expected["boot"] != unit_property("UnitFileState") or unit_property("ActiveState") != "active"):
        raise DiagnosticError("Candidate configuration or supervisor differs from the installation journal")
    user = pwd.getpwuid(os.getuid()).pw_name
    linger = subprocess.run(["loginctl", "show-user", user, "-p", "Linger", "--value"],
                            capture_output=True, check=True, text=True, timeout=10).stdout.strip()
    if linger != expected["linger"]:
        raise DiagnosticError("Candidate linger policy differs from the installation journal")
    for path, digest in config["managedComponents"].items():
        if hashlib.sha256(Path(path).read_bytes()).hexdigest() != digest:
            raise DiagnosticError("A managed activation component changed during installation")


def prepare(args, managed, config):
    if not isinstance(config, dict) or config.get("profile", "docker") not in ("docker", "standalone"):
        raise PreflightError("invalid native deployment configuration")
    if managed and Path(__file__).resolve().parent != Path(config["release"]):
        raise PreflightError("Supervisor is pointing to an obsolete release")
    standalone = config.get("profile") == "standalone"
    if args.action == "recover" and (standalone or os.environ.get("EXIT_STATUS") == "78"):
        return
    for name in ["home", "projects", "binary", "release", "passwordFile", "opencodeConfig", "cli", *([] if standalone else ["docker"])]:
        if not Path(config[name]).is_absolute():
            raise ValueError(f"{name} must be absolute")
    home = Path(config["home"]).resolve(strict=True)
    if not home.is_dir() or home.stat().st_uid != os.getuid() or home.stat().st_mode & 0o077:
        raise ValueError("HOME must already exist, private and owned by the service UID")
    binary = Path(config["binary"]).resolve(strict=True)
    with binary.open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    if actual != config["sha256"]:
        raise ValueError("native runtime checksum mismatch")
    password = private_file(config["passwordFile"]).removesuffix("\n")
    if not password or any(char in password for char in "\r\n\0"):
        raise ValueError("invalid password file")
    port = config.get("port", 4096)
    if type(port) is not int or not 0 < port < 65536:
        raise ValueError("invalid port")
    environment = dict(os.environ)
    environment.update(config.get("environment", {}))
    environment["OPENCODE_SERVER_USERNAME"] = config.get("environment", {}).get("OPENCODE_SERVER_USERNAME", "opencode")
    environment.update({
        "POSITRONIC_HOME": str(home), "POSITRONIC_PROJECTS": config["projects"],
        "EXPERIMENTAL_POSITRONIC": "true", "OPENCODE_CONFIG": config["opencodeConfig"],
        "OPENCODE_SERVER_PASSWORD": password,
        "OPENCODE_DISABLE_AUTOUPDATE": "true", "POSITRONIC_IMMUTABLE_RUNTIME": "true",
        "POSITRONIC_PROJECT_TEMPLATES_DIR": str(Path(config["release"]) / "share/templates/project"),
        "POSITRONIC_SKILL_ASSETS_DIR": str(Path(config["release"]) / "share/templates/global-skills"),
        "POSITRONIC_CLI": config["cli"],

    })
    for key in ("POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD", "POSITRONIC_RUNTIME_POLICY_AUTHORITY_PID",
                "POSITRONIC_MCP_EXECUTOR_SOCKET", "POSITRONIC_MCP_EXECUTOR_TOKEN_FILE"):
        environment.pop(key, None)
    docker_action = args.action in ("serve", "recover", "executor", "mcp-reconcile", "cli")
    if standalone:
        if args.action in ("serve", "attach"):
            require_no_mcp_state(home)
        if args.action in ("mcp-readiness", "mcp-reconcile"):
            print(json.dumps({"status": "not-configured"}))
            return
        if args.action == "executor":
            raise PreflightError("executor requires the Docker profile")
    elif docker_action:
        if not config.get("engine"):
            raise PreflightError("Docker Engine identity must be pinned")
        # The host CLI, direct backend and executor resolve the same Unix socket.
        environment = docker_environment(environment, config["dockerHost"])
        environment["PATH"] = str(Path(config["docker"]).parent) + ":" + environment.get("PATH", "/usr/bin:/bin")
        check_engine(config["docker"], environment, config["engine"], wait=25 if args.action == "serve" else 0)
    bridge = config.get("bridge")
    if args.action == "executor" and bridge:
        for key, value in (("POSITRONIC_EXECUTOR_LISTEN", bridge["socket"]),
                           ("POSITRONIC_EXECUTOR_TOKEN_FILE", bridge["tokenFile"])):
            if environment.get(key) not in (None, value):
                raise PreflightError("executor socket or token conflicts with native deployment")
            environment[key] = value
        private_file(bridge["tokenFile"])
    if not standalone and bridge and args.action in ("serve", "cli"):
        executor_socket(bridge["socket"], 25 if args.action == "serve" else 0)
        private_file(bridge["tokenFile"])
        environment.update(POSITRONIC_MCP_EXECUTOR_SOCKET=bridge["socket"],
                           POSITRONIC_MCP_EXECUTOR_TOKEN_FILE=bridge["tokenFile"])
    if config.get("database"):
        database = Path(config["database"])
        if not database.is_absolute() or database.resolve() != database:
            raise ValueError("invalid database path")
        if config.get("requireDatabase") and not database.is_file():
            raise ValueError("existing database missing")
        environment["OPENCODE_DB"] = str(database)
    helper = Path(config["release"]) / "positronic-seed"
    if helper.is_file():
        environment["POSITRONIC_SEED_HELPER"] = str(helper)
    for kind in ["data", "config", "state", "cache"]:
        environment[f"XDG_{kind.upper()}_HOME"] = str(home / "runtime" / kind)
    environment["TMPDIR"] = str(home / "runtime/tmp")
    arguments = attach_arguments(args.arguments, home) if args.action == "attach" else args.arguments
    os.umask(0o077)
    os.chdir(Path.home())
    placement = config.get("placement")
    tls = pin = None
    for name in tuple(environment):
        if name.startswith(("POSITRONIC_TLS_", "POSITRONIC_PLACEMENT_")):
            del environment[name]
    url = f"http://127.0.0.1:{port}"
    if placement and args.action not in ("cli", "recover"):
        cert = placement["tls-server"]
        pem = private_file(cert)
        pin = hashlib.sha256(ssl.PEM_cert_to_DER_cert(pem)).hexdigest()
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        tls.load_verify_locations(cadata=pem)
        url = f"https://127.0.0.1:{port}"
        if args.action == "serve":
            key = placement["tls-server-key"]
            private_file(key)
            public = placement["placement-public"]
            private_file(public)
            tls.load_cert_chain(cert, key)
            environment.update(POSITRONIC_TLS_CERT_FILE=cert, POSITRONIC_TLS_KEY_FILE=key,
                               POSITRONIC_TLS_CA_FILE=cert, POSITRONIC_PLACEMENT_PUBLIC_KEY_FILE=public)
        if args.action == "attach":
            environment.pop("NODE_TLS_REJECT_UNAUTHORIZED", None)
            private = placement["placement-private"]
            private_file(private)
            environment.update(POSITRONIC_TLS_CA_FILE=cert, POSITRONIC_TLS_SERVER_CERT_FILE=cert,
                               POSITRONIC_TLS_SERVER_NAME="127.0.0.1", POSITRONIC_TLS_SERVER_CERT_SHA256=pin,
                               POSITRONIC_PLACEMENT_PRIVATE_KEY_FILE=private, NODE_EXTRA_CA_CERTS=cert)
    if args.action in ("health", "wait-health", "reconcile-activation", "mcp-readiness", "mcp-reconcile") or (args.action == "attach" and placement):
        result = readiness(home, binary, port, config["version"], environment.get("OPENCODE_SERVER_USERNAME", "opencode"),
                           password, tls, pin, args.action == "wait-health")
        if args.action in ("mcp-readiness", "mcp-reconcile"):
            companion = str(Path(config["release"]) / "positronic-mcp-reconcile")
            environment.update(POSITRONIC_AGENT_URL=url,
                               POSITRONIC_MCP_RECONCILE_MODE="observe" if args.action == "mcp-readiness" else "boot")
            if placement:
                environment["NODE_EXTRA_CA_CERTS"] = cert
                environment.pop("NODE_TLS_REJECT_UNAUTHORIZED", None)
            os.execve(companion, [companion], environment)
        if args.action != "attach":
            return result
    if args.action in ("serve", "recover"):
        lock = home / "runtime/serve.lock"
        if lock.is_symlink() or (lock.exists() and not owner_is_dead(lock / "owner.json")):
            raise PreflightError("HOME already owned or its lock identity cannot be verified")
        for key in ["XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME", "TMPDIR"]:
            Path(environment[key]).mkdir(parents=True, exist_ok=True, mode=0o700)
        if args.action == "recover":
            os.execve(binary, [str(binary), "mcp", "server", "recover-runs"], environment)
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                probe.bind(("127.0.0.1", port))
            except OSError as error:
                if error.errno != errno.EADDRINUSE:
                    raise
                raise PreflightError("configured loopback port already occupied") from None
        command = [str(binary), "serve", "--hostname", "127.0.0.1", "--port", str(port)]
        if config.get("policyAuthorityKey"):
            launcher = str(Path(config["release"]) / "positronic-policy-authority-launch.py")
            command = [sys.executable, launcher, "--key", config["policyAuthorityKey"], "--", *command]
    elif args.action == "executor":
        if not args.arguments or not Path(args.arguments[0]).is_absolute():
            raise PreflightError("executor requires an absolute command")
        command = args.arguments
    elif args.action == "attach":
        command = [str(binary), "attach", url, *arguments]
    else:
        command = [str(binary), *args.arguments]
    return command, environment


if __name__ == "__main__":
    try:
        main()
    except (PreflightError, DockerError) as error:
        print(f"positronic native: {error}", file=sys.stderr)
        sys.exit(error.status)
    except DiagnosticError as error:
        print(f"positronic native: {error}", file=sys.stderr)
        sys.exit(78)
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        print("positronic native: preflight failed; check private config, runtime hash, ownership, attach directory, Engine and port", file=sys.stderr)
        sys.exit(78)
