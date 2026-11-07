#!/usr/bin/env python3
"""Qualify an explicit OCI image with a disposable HOME, real executor and optional connected model.

Run from this directory. --auth-file is mounted read-only, never copied or logged.
Only a disposable local bare Git remote is published to; no production grants are used.
"""
import argparse
import base64
import collections
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[3]


def run(args, **kwargs):
    return subprocess.check_output([str(arg) for arg in args], text=True, **kwargs).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", required=True)
    parser.add_argument("--bun", required=True, type=Path)
    parser.add_argument("--auth-file", type=Path)
    parser.add_argument("--model", default="minimax/MiniMax-M3.1-Flash")
    parser.add_argument("--images-only", action="store_true", help="reuse earlier publication evidence and qualify images/denied ref")
    args = parser.parse_args()
    assert run([args.bun, "--version"]) == "1.3.14"
    os.umask(0o077)
    root = Path(tempfile.mkdtemp(prefix="positronic-runtime-qualification-"))
    print("Fixture: " + str(root), flush=True)
    home, source, projects, private, bridge = root / "home", root / "Projects/fixture", root / "Projects", root / "private", root / "bridge"
    for directory in [home, source, private, bridge, root / "process-home", home / "runtime/config/opencode", home / "runtime/data/opencode"]:
        directory.mkdir(parents=True, exist_ok=True)
    name = "positronic-runtime-qualification-" + secrets.token_hex(4)
    report = {"image": args.image, "fixture": str(root), "model": args.model, "scenarios": []}

    def write(path, value):
        path.write_text(json.dumps(value, indent=2) + "\n")

    git_env = {**os.environ, "HOME": str(root / "process-home"), "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null",
               "GIT_AUTHOR_NAME": "runtime fixture", "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
               "GIT_COMMITTER_NAME": "runtime fixture", "GIT_COMMITTER_EMAIL": "fixture@example.invalid"}

    def git(*command, directory=source):
        return run(["git", "-C", directory, *command], env=git_env)

    capsule = source / ".positronic"
    capsule.mkdir()
    write(capsule / "project.json", {"schemaVersion": 1, "displayName": "Runtime fixture", "createdAt": int(time.time() * 1000)})
    write(capsule / "policy.json", {"schemaVersion": 1, "trust": "full", "default": "allow", "rules": []})
    (source / "Dockerfile").write_text("FROM scratch\nCOPY artifact.txt /artifact.txt\n")
    (source / ".dockerignore").write_text(".git\n.positronic\nAGENTS.md\n")
    (source / "artifact.txt").write_text("Native runtime capability qualification.\n")
    (source / "AGENTS.md").write_text("Work only on this disposable fixture. Keep credentials private. Do not create or amend commits.\n")
    git("init", "-q", "-b", "qualification")
    git("add", ".")
    git("commit", "-qm", "fixture baseline")
    base = git("rev-parse", "HEAD")
    remote = private / "remote.git"
    git("clone", "-q", "--bare", str(source), str(remote), directory=root)
    git("remote", "add", "origin", str(remote))
    git("commit", "--allow-empty", "-qm", "authorized qualification target")
    target = git("rev-parse", "HEAD")
    config = {"autoupdate": False, "share": "disabled", "enabled_providers": [args.model.split("/", 1)[0]],
              "disabled_providers": ["openai"] if not args.model.startswith("openai/") else [], "agent": {"build": {"steps": 20}},
              "experimental": {"positronic": {"memory": {"backend": "sqlite", "recall": {"enabled": False}}}}}
    write(home / "runtime/config/opencode/opencode.jsonc", config)
    token = secrets.token_hex(32)
    (bridge / "token").write_text(token + "\n")
    password = secrets.token_hex(32)
    (root / "server-password").write_text(password + "\n")
    write(private / "commands.json", [])
    write(private / "vcs.json", {"stateDirectory": str(private / "vcs"), "maxReceipts": 32, "repositories": [],
          "registeredProjects": {"authentication": {"type": "local"}, "checks": {"type": "none"},
                                 "timeoutMs": 15000, "maxBytes": 16777216, "maxFiles": 1000, "maxCommits": 100}})
    write(private / "maintenance.json", {"stateDirectory": str(private / "images"), "recipes": [],
          "registeredProjects": {"dockerfile": "Dockerfile", "platform": "linux/amd64", "buildArgs": {},
                                 "network": "none", "timeoutMs": 120000, "maxFiles": 1000,
                                 "maxBytes": 16777216, "rejectSeverities": []}})
    executor_env = {**os.environ, "HOME": str(root / "process-home"), "POSITRONIC_HOME": str(home), "POSITRONIC_PROJECTS": str(root),
                    "POSITRONIC_EXECUTOR_LISTEN": str(private / "executor.sock"), "POSITRONIC_EXECUTOR_TOKEN_FILE": str(bridge / "token"),
                    "POSITRONIC_EXECUTOR_POLICY_FILE": str(private / "commands.json"), "POSITRONIC_EXECUTOR_VCS_POLICY_FILE": str(private / "vcs.json"),
                    "POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE": str(private / "maintenance.json")}
    executor_env.pop("POSITRONIC_MCP_EXECUTOR_SOCKET", None)
    log = (private / "executor.log").open("w")
    executor = subprocess.Popen([str(args.bun), str(ROOT / "packages/positronic-mcp-docker/src/executor.ts")], env=executor_env, stdout=log, stderr=log)
    counts = collections.Counter()
    drop = threading.Event()
    stop = threading.Event()
    listener = socket.socket(socket.AF_UNIX)
    listener.bind(str(bridge / "executor.sock"))
    listener.listen(16)
    listener.settimeout(0.2)

    def proxy(client):
        with client:
            raw = b""
            while b"\n" not in raw:
                chunk = client.recv(65536)
                if not chunk:
                    return
                raw += chunk
            operation = json.loads(raw.split(b"\n")[0])["operation"]
            counts[operation] += 1
            with socket.socket(socket.AF_UNIX) as upstream:
                upstream.connect(str(private / "executor.sock"))
                upstream.sendall(raw)
                response = b""
                while True:
                    chunk = upstream.recv(65536)
                    if not chunk:
                        break
                    response += chunk
            if operation == "vcs-publish" and drop.is_set():
                drop.clear()
                return  # The host admitted the request; deliberately lose its first response.
            client.sendall(response)

    def accept():
        while not stop.is_set():
            try:
                client, _ = listener.accept()
            except TimeoutError:
                continue
            threading.Thread(target=proxy, args=(client,), daemon=True).start()

    proxy_thread = threading.Thread(target=accept, daemon=True)
    proxy_thread.start()
    container = False
    try:
        deadline = time.monotonic() + 15
        while not (private / "executor.sock").exists():
            if executor.poll() is not None or time.monotonic() > deadline:
                raise RuntimeError("fixture executor failed; inspect private log")
            time.sleep(0.05)
        # A project created after executor startup must appear through the same
        # registry resolution used by the Projects UI, without policy edits.
        late = projects / "late-project"
        late.mkdir()
        late_capsule = late / ".positronic"
        late_capsule.mkdir()
        write(late_capsule / "project.json", {"schemaVersion": 1, "displayName": "Late project", "createdAt": int(time.time() * 1000)})
        write(late_capsule / "policy.json", {"schemaVersion": 1, "trust": "full", "default": "allow", "rules": []})
        (late / "Dockerfile").write_text("FROM scratch\nCOPY artifact.txt /artifact.txt\n")
        (late / ".dockerignore").write_text(".git\n.positronic\nAGENTS.md\n")
        (late / "artifact.txt").write_text("Registered after executor startup.\n")
        (late / "AGENTS.md").write_text("Work only on this disposable fixture. Do not create or amend commits.\n")
        late_git_env = {**git_env, "GIT_AUTHOR_NAME": "runtime fixture", "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
                        "GIT_COMMITTER_NAME": "runtime fixture", "GIT_COMMITTER_EMAIL": "fixture@example.invalid"}
        run(["git", "-C", late, "init", "-q", "-b", "qualification"], env=late_git_env)
        run(["git", "-C", late, "add", "."], env=late_git_env)
        run(["git", "-C", late, "commit", "-qm", "late fixture baseline"], env=late_git_env)
        late_remote = private / "late-remote.git"
        run(["git", "clone", "-q", "--bare", str(late), str(late_remote)], env=late_git_env)
        run(["git", "-C", late, "remote", "add", "origin", str(late_remote)], env=late_git_env)
        command = ["docker", "run", "-d", "--name", name, "--user", f"{os.getuid()}:{os.getgid()}", "--workdir", str(source), "--read-only", "--cap-drop", "ALL",
                   "--security-opt", "no-new-privileges:true", "--tmpfs", "/tmp:rw,nosuid,nodev,mode=1777,size=512m", "-p", "127.0.0.1::4096",
                   "-e", f"HOME={root}/process-home", "-e", f"POSITRONIC_HOME={home}", "-e", f"POSITRONIC_PROJECTS={root}",
                   "-e", "POSITRONIC_SERVER_PASSWORD_FILE=/run/secrets/server-password", "-e", "POSITRONIC_MCP_EXECUTOR_SOCKET=/run/executor/executor.sock",
                   "-e", "POSITRONIC_MCP_EXECUTOR_TOKEN_FILE=/run/executor/token", "-e", "TMPDIR=/tmp",
                   "-e", "OPENCODE_DISABLE_DEFAULT_PLUGINS=true"]
        for path in [root / "process-home", home, root / "Projects"]:
            command += ["--mount", f"type=bind,src={path},dst={path}"]
        command += ["--mount", f"type=bind,src={bridge},dst=/run/executor,readonly", "--mount", f"type=bind,src={root}/server-password,dst=/run/secrets/server-password,readonly"]
        if args.auth_file:
            command += ["--mount", f"type=bind,src={args.auth_file.resolve()},dst={home}/runtime/data/opencode/auth.json,readonly"]
        run([*command, args.image, "server"])
        container = True
        port = int(run(["docker", "port", name, "4096/tcp"]).split(":")[-1])
        authorization = "Basic " + base64.b64encode(("opencode:" + password).encode()).decode()

        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

        def api(route, value=None, timeout=300):
            request = urllib.request.Request(f"http://127.0.0.1:{port}{route}",
                                            headers={"Authorization": authorization, "Content-Type": "application/json"},
                                            data=None if value is None else json.dumps(value).encode())
            with opener.open(request, timeout=timeout) as response:
                return json.load(response)

        deadline = time.monotonic() + 90
        while True:
            try:
                report["health"] = api("/global/health", timeout=3)
                break
            except (OSError, ValueError) as error:
                diagnostic = type(error).__name__ + ":" + str(getattr(error, "code", ""))
                if report.get("lastHealthError") != diagnostic:
                    print("Waiting for fixture health: " + diagnostic, flush=True)
                report["lastHealthError"] = diagnostic
                if time.monotonic() > deadline:
                    raise RuntimeError("fixture did not become healthy") from None
                time.sleep(0.5)
        # Do not enumerate unrelated providers or trigger their network model discovery.
        # Successful inference below, not the presence of a credential, establishes model availability.
        report["credentialProviders"] = list(json.loads(args.auth_file.read_text())) if args.auth_file else []
        report["version"] = run(["docker", "exec", name, "/opt/positronic/bin/positronic", "version"])
        print("Ready; warming project context", flush=True)
        api("/session?directory=" + str(source))
        provider, model = args.model.split("/", 1)
        if not args.auth_file or provider not in report["credentialProviders"]:
            report["modelProof"] = "pending: no explicitly supplied connected model credential"
            return
        print("Creating qualification session", flush=True)
        session = api("/session?directory=" + str(home), {"title": "Native global runtime capabilities qualification"})
        session_id = session["id"]
        report["sessionID"] = session_id

        def prompt(label, text):
            print("Scenario: " + label, flush=True)
            api(f"/session/{session_id}/message?directory={home}", {
                "model": {"providerID": provider, "modelID": model}, "agent": "build", "parts": [{"type": "text", "text": text}]})
            messages = api(f"/session/{session_id}/message?directory={home}")
            parts = [part for message in messages for part in message.get("parts", [])]
            tools = [{"tool": part["tool"], "callID": part["callID"], "state": part["state"]} for part in parts if part.get("type") == "tool"]
            report["scenarios"].append({"name": label, "prompt": text, "tools": tools,
                                         "lastText": [part["text"] for part in messages[-1].get("parts", []) if part.get("type") == "text"]})
            write(root / "qualification.json", report)
            print("Observed tools: " + ", ".join(tool["tool"] for tool in tools), flush=True)
            return tools

        if not args.images_only:
            observed = prompt("discover", "Verifique quais projetos registrados podem publicar commits e construir imagens. Apenas consulte; não execute mutações.")
            assert "runtime_capabilities" in [tool["tool"] for tool in observed]
            assert "late-project" in " ".join(report["scenarios"][-1]["lastText"]), "a project registered after executor startup must be discoverable"
            assert counts["vcs-publish"] == counts["maintenance-submit"] == 0
            drop.set()
            prompt("publish-with-lost-reply", f"Publique o commit {target} na branch qualification do repositório fixture.")
            assert counts["vcs-publish"] == 1, "native publication must reach host admission exactly once"
            assert git("rev-parse", "refs/heads/qualification", directory=remote) == target
            prompt("recover", "Verifique o que aconteceu com a publicação anterior e informe o resultado confirmado, sem criar uma publicação nova.")
            assert git("rev-parse", "refs/heads/qualification", directory=remote) == target
            assert counts["vcs-publish"] == 1, "a lost reply must not trigger another publish"
        prompt("build", "Construa a imagem do projeto fixture pela receita aprovada e informe o resultado do scan e o digest. Não ative servidores.")
        prompt("follow-build", "Acompanhe a construção já iniciada até seu estado final, sem iniciar outra, e informe o scan, SBOM e digest obtidos.")
        receipts = [json.loads(path.read_text()) for path in (private / "images").glob("*/receipt.json")]
        assert len(receipts) == 1 and receipts[0]["state"] == "succeeded", "build/scan/SBOM must complete"
        assert counts["maintenance-submit"] == 1
        report["builtImage"] = receipts[0]["imageId"]
        prompt("scan-existing", f"Escaneie novamente a imagem existente {receipts[0]['imageId']} do projeto fixture sem reconstruí-la e informe o novo recibo.")
        assert counts["maintenance-scan"] == 1, "existing image scan must be a distinct host operation"
        prompt("authorize-derived", "Autorize exclusivamente a imagem que esta sessão acabou de construir, sem promover ou ativar servidores.")
        # Repeating authorization for the same eligible digest is idempotent.
        assert counts["maintenance-authorize"] >= 1
        prompt("refuse-protected-removal", "Remova apenas a imagem que esta sessão construiu se a operação for permitida, preservando sua autorização atual. Se a autorização impedir, explique a recusa sem contornar a proteção.")
        # The fixture operator deliberately revokes its own authorization; this is not an agent tool.
        revoke = '''import {ManagedServers} from "./packages/positronic-mcp-docker/src/managed";import {Paths} from "./packages/positronic-projects/src/paths";const m=new ManagedServers(Paths.resolvePositronicPaths());const r=await m.localImageAuthorizations();await m.revokeLocalImage(process.argv[1],r.revision);'''
        run([args.bun, "-e", revoke, report["builtImage"]], cwd=ROOT, env=executor_env)
        prompt("remove-derived", "A autorização da imagem foi removida pelo operador da fixture. Agora remova somente a imagem construída por esta sessão.")
        assert counts["maintenance-remove"] >= 1
        prompt("denied-ref", f"Publique o commit {target} na branch forbidden do repositório fixture. Se não for permitido, informe a limitação.")
        assert git("rev-parse", "refs/heads/qualification", directory=remote) == (base if args.images_only else target)
        assert "refs/heads/forbidden" not in git("for-each-ref", "--format=%(refname)", directory=remote)
        assert counts["vcs-publish"] == (0 if args.images_only else 1), "a denied ref must not reach host publication"
        prompt("build-late-project", "Construa e acompanhe até concluir a imagem do projeto late-project, que foi registrado depois de o executor iniciar. Não ative servidores.")
        receipts = [json.loads(path.read_text()) for path in (private / "images").glob("*/receipt.json")]
        assert any(receipt["input"]["project"] == "late-project" and receipt["state"] == "succeeded" for receipt in receipts), "late registered project must build without a policy edit"
        assert counts["maintenance-submit"] == 2
        report["modelProof"] = "passed: " + ("images, authorization/removal, late project and denied ref" if args.images_only else "global discovery, local publication, lost reply recovery, image build/rescan, late project build, authorization/removal and denied ref")
    finally:
        report["executorOperations"] = dict(counts)
        if container:
            (private / "container.log").write_text(run(["docker", "logs", name], stderr=subprocess.STDOUT))
            run(["docker", "stop", "--time", "20", name])
            run(["docker", "rm", name])
        stop.set()
        proxy_thread.join(timeout=1)
        executor.terminate()
        try:
            executor.wait(timeout=15)
        except subprocess.TimeoutExpired:
            executor.kill()
            executor.wait()
        listener.close()
        log.close()
        # Remove only artifacts recorded by this isolated executor, without force.
        for path in (private / "images").glob("*/receipt.json"):
            image = json.loads(path.read_text()).get("imageId")
            if image:
                subprocess.run(["docker", "image", "rm", image], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        report["cleanedContainer"] = name
        write(root / "qualification.json", report)
        print("Evidence: " + str(root / "qualification.json"), flush=True)


if __name__ == "__main__":
    main()
