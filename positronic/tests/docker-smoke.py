#!/usr/bin/env python3
"""Local F3.A checks. All state and credentials are synthetic fixtures."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]


def docker(*args, expected=0, timeout=60):
    result = subprocess.run(["docker", *map(str, args)], capture_output=True, text=True, timeout=timeout)
    if expected is not None and result.returncode != expected:
        raise AssertionError(f"Docker {args[0]} returned {result.returncode}: {result.stdout[-2500:]} {result.stderr[-2500:]}")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    fixture = Path(tempfile.mkdtemp(prefix="positronic-f3a-fixture-"))
    name = "positronic-f3a-" + fixture.name.rsplit("-", 1)[-1]
    checks = []
    containers = []

    def passed(check, **details):
        checks.append({"check": check, "result": "pass", **details})
        (args.output / "smoke.json").write_text(json.dumps({"image": args.image, "fixture": str(fixture), "checks": checks}, indent=2) + "\n")
        print(f"PASS {check}", flush=True)

    def execute(*arguments, expected=0, **options):
        return docker("exec", name, *arguments, expected=expected, **options)

    def health(expected):
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            state = json.loads(docker("inspect", "--format", "{{json .State}}", name).stdout)
            if not state["Running"]:
                raise AssertionError(docker("logs", name).stdout + docker("logs", name).stderr)
            if state.get("Health", {}).get("Status") == expected:
                return
            time.sleep(0.5)
        raise AssertionError(f"Health did not reach {expected}")

    def start():
        docker("run", "-d", "--name", name, "--init", "--cap-drop=ALL", "--read-only", "--network", "none",
               "--health-interval=2s", "--health-start-period=3s", "--health-retries=2", "--health-start-interval=1s",
               "-e", "OPENCODE_DISABLE_MODELS_FETCH=true", "--mount", f"type=bind,src={fixture / 'home'},dst=/home/positronic",
               "--mount", f"type=bind,src={fixture / 'server_password'},dst=/run/secrets/server_password,readonly",
               "--mount", f"type=bind,src={fixture / 'inference_api_key'},dst=/run/secrets/inference_api_key,readonly", args.image)
        containers.append(name)
        health("healthy")

    try:
        metadata = json.loads(docker("run", "--rm", "--init", "--read-only", "--cap-drop=ALL", "--network", "none", "-e", "HOME=/unwritable", args.image, "version", "--json").stdout)
        image = json.loads(docker("image", "inspect", args.image).stdout)[0]
        labels = image["Config"]["Labels"]
        assert metadata["name"] == "positronic" and metadata["runtime"] == "bun/1.3.14"
        assert metadata["commit"] == labels["org.opencontainers.image.revision"]
        assert metadata["version"] == labels["org.opencontainers.image.version"]
        assert labels["org.opencontainers.image.licenses"] == "MIT"
        assert image["Config"]["User"] == "10001:10001"
        assert image["Architecture"] == "amd64"
        (args.output / "version.json").write_text(json.dumps(metadata, indent=2) + "\n")
        passed("version without writable HOME and OCI labels", imageId=image["Id"])

        (fixture / "home").mkdir(mode=0o700)
        (fixture / "server_password").write_text("fixture-password-only\n")
        (fixture / "inference_api_key").write_text("fixture-inference-only\n")
        # Ownership preparation is confined to this newly generated fixture.
        docker("run", "--rm", "--network", "none", "--user", "0:0", "--entrypoint", "/bin/sh", "--mount", f"type=bind,src={fixture},dst=/fixture", args.image, "-c",
               "chmod 700 /fixture/home; chmod 400 /fixture/server_password /fixture/inference_api_key; chown 10001:10001 /fixture/home /fixture/server_password /fixture/inference_api_key")
        start()
        assert execute("/opt/positronic/bin/opencode", "--version").stdout.strip() == metadata["version"]
        passed("authenticated Docker healthy, non-TTY server, readonly root and cap-drop ALL")
        assert execute("id", "-u").stdout.strip() == "10001"
        execute("/opt/positronic/bin/positronic-deployment-authority-launch", "--key", "/run/secrets/server_password", "--", "/bin/sh", "-c",
                'test "$POSITRONIC_DEPLOYMENT_AUTHORITY_PID" = "$$" && test -n "$POSITRONIC_DEPLOYMENT_AUTHORITY_FD" && test -z "$POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE" && cmp -s "/proc/$$/fd/$POSITRONIC_DEPLOYMENT_AUTHORITY_FD" /run/secrets/server_password')
        execute("/bin/sh", "-c", "test ! -e /var/run/docker.sock && command -v docker && test ! -d /build && test ! -d /opt/positronic/.git")
        passed("UID 10001, private FD handoff, Docker CLI without socket and no source checkout")
        installed = json.loads(execute("bun", "-e", '''import {lstatSync,readdirSync} from "node:fs"; const root="/home/positronic/.positronic"; const manifest=await Bun.file("/opt/positronic/assets.json").json(); const installed=manifest.filter(x=>x.target); for(const asset of installed){const file=root+"/"+asset.target; const s=lstatSync(file); if(!s.isFile()||s.uid!==10001||s.gid!==10001||(s.mode&0o777)!==0o600)throw new Error("seed file metadata"); const bytes=await Bun.file(file).arrayBuffer(); if(new Bun.CryptoHasher("sha256").update(bytes).digest("hex")!==asset.sha256)throw new Error("seed content")} if(readdirSync(root+"/journals/global").length)throw new Error("seed must not create journal content"); console.log(JSON.stringify({seedFiles:installed.length,uid:10001,gid:10001,fileMode:"0600",journalEmpty:true}));''').stdout)
        passed("seed manifest content, modes and ownership; empty journal", **installed)

        response = execute("bun", "-e", '''const auth="Basic "+Buffer.from("opencode:"+(await Bun.file("/run/secrets/server_password").text()).trim()).toString("base64"); const response=await fetch("http://127.0.0.1:4096/global/upgrade", {method:"POST",headers:{authorization:auth,"content-type":"application/json"},body:JSON.stringify({target:"9.9.9"})}); console.log(JSON.stringify({status:response.status,body:await response.json()}));''')
        assert json.loads(response.stdout)["status"] == 403
        execute("positronic", "upgrade", expected=69)
        docker("exec", "-e", "POSITRONIC_IMMUTABLE_RUNTIME=false", "-e", "OPENCODE_DISABLE_AUTOUPDATE=false", name, "/opt/positronic/bin/opencode", "upgrade", "--method", "curl", "9.9.9", expected=69)
        passed("wrapper, raw CLI, HTTP upgrade refused offline")
        execute("positronic", "skill", "create", "f3a-refused", "--scope", "global", expected=4)
        execute("positronic", "skill", "create", "f3a-refused", "--scope", "local", expected=2)
        execute("positronic", "skill", "list", expected=1)
        passed("CLI statuses 4, 2 and 1 preserved by exec")

        execute("/opt/positronic/bin/positronic-healthcheck")
        docker("exec", "-e", "POSITRONIC_SERVER_PORT=1", name, "/opt/positronic/bin/positronic-healthcheck", expected=1)
        docker("exec", "-e", "POSITRONIC_SERVER_PASSWORD_FILE=", "-e", "OPENCODE_SERVER_PASSWORD=wrong-fixture", name, "/opt/positronic/bin/positronic-healthcheck", expected=1)
        docker("exec", "-e", "OPENCODE_SERVER_PASSWORD=conflict-fixture", name, "positronic", "server", expected=78)
        passed("probe stopped/wrong port, wrong password and startup secret conflict")

        # The server retains its startup password; the probe rereads the secret.
        def change_password(value):
            docker("run", "--rm", "--network", "none", "--user", "0:0", "--entrypoint", "bun", "--mount", f"type=bind,src={fixture},dst=/fixture", args.image,
                   "-e", f'await Bun.write("/fixture/server_password", {json.dumps(value)})')
        change_password("changed-fixture-password\n")
        health("unhealthy")
        change_password("fixture-password-only\n")
        health("healthy")
        passed("real Docker unhealthy on authentication failure and healthy after recovery")

        project = json.loads(execute("positronic", "projects", "create", "f3a-fixture", "--skip-bootstrap", "--git-commit", "--git-author-name", "F3A Fixture", "--git-author-email", "f3a@example.invalid", "--git-branch", "fixture", "--format", "json").stdout)
        assert project["git"] is True
        assert execute("git", "-C", project["projectRoot"], "branch", "--show-current").stdout.strip() == "fixture"
        assert execute("git", "-C", project["projectRoot"], "log", "-1", "--format=%an <%ae>").stdout.strip() == "F3A Fixture <f3a@example.invalid>"
        execute("/bin/sh", "-c", "test -s /home/positronic/Projects/f3a-fixture/AGENTS.md && test -s /home/positronic/Projects/f3a-fixture/.gitignore && test ! -e /home/positronic/.gitconfig && printf local-shell-ok > /home/positronic/shell-proof")
        pty = json.loads(execute("bun", "-e", '''const auth="Basic "+Buffer.from("opencode:"+(await Bun.file("/run/secrets/server_password").text()).trim()).toString("base64"); const r=await fetch("http://127.0.0.1:4096/pty?directory=/home/positronic",{method:"POST",headers:{authorization:auth,"content-type":"application/json"},body:JSON.stringify({command:"/bin/sh",args:["-c","printf runtime-pty-ok > /home/positronic/pty-proof; sleep 600"],title:"f3a"})}); if(r.status!==200) throw new Error(await r.text()); console.log(await r.text())''').stdout)
        assert pty["status"] == "running"
        execute("/bin/sh", "-c", "test -s /home/positronic/pty-proof")
        execute("positronic", "projects", "create", "f3a-nogit", "--skip-bootstrap", "--skip-git", "--format", "json")
        execute("/bin/sh", "-c", "test ! -e /home/positronic/Projects/f3a-nogit/.git")
        bootstrap = execute("positronic", "projects", "create", "--bootstrap-only")
        assert "/project-create" in bootstrap.stdout + bootstrap.stderr
        execute("positronic", "projects", "create", "--bootstrap-only", "--skip-bootstrap", expected=1)
        passed("real scaffold, Git commit/author/branch, runtime native PTY shell, skip-git and bootstrap-only")

        skills = json.loads(execute("positronic", "skill", "list", "--scope", "global", "--format", "json").stdout)
        expected_skills = sorted(path.name for path in (ROOT / "positronic/share/templates/global-skills").iterdir() if path.is_dir())
        assert sorted(skill["name"] for skill in skills) == expected_skills
        passed("installed skill discovery without checkout", skills=expected_skills)
        commands = json.loads(execute("bun", "-e", '''const auth="Basic "+Buffer.from("opencode:"+(await Bun.file("/run/secrets/server_password").text()).trim()).toString("base64"); const r=await fetch("http://127.0.0.1:4096/command?directory=/home/positronic",{headers:{authorization:auth}}); const list=await r.json(); console.log(JSON.stringify(list.filter(x=>["project-create","skill-create"].includes(x.name)).map(x=>({name:x.name,length:x.template.length,bootstrap:x.template.includes("project-bootstrap"),creator:x.template.includes("skill-creator")}))));''').stdout)
        assert len(commands) == 2 and all(command["length"] > 4000 for command in commands)
        assert any(command["bootstrap"] for command in commands) and any(command["creator"] for command in commands)
        passed("real command API loads complete project-bootstrap and skill-creator assets", commands=commands)

        loaded = json.loads(execute("bun", "-e", '''const auth="Basic "+Buffer.from("opencode:"+(await Bun.file("/run/secrets/server_password").text()).trim()).toString("base64"); const r=await fetch("http://127.0.0.1:4096/global/config",{headers:{authorization:auth}}); console.log(await r.text())''').stdout)
        assert loaded["experimental"]["positronic"]["memory"] == {"backend": "graphify", "recall": {"enabled": False}}
        assert loaded["autoupdate"] is False
        passed("real global config reader loads Graphify/recall false and autoupdate false")

        execute("/bin/sh", "-c", "mv /home/positronic/.positronic/AGENTS.md /home/positronic/agents-original; printf untouched > /home/positronic/outside; ln -s /home/positronic/outside /home/positronic/.positronic/AGENTS.md")
        execute("positronic", "projects", "list", expected=73)
        execute("/bin/sh", "-c", "test \"$(cat /home/positronic/outside)\" = untouched; rm /home/positronic/.positronic/AGENTS.md; mv /home/positronic/agents-original /home/positronic/.positronic/AGENTS.md")
        docker("exec", "-e", "HOME=/home/positronic/override-home", "-e", "POSITRONIC_HOME=/home/positronic/override-state", "-e", "POSITRONIC_PROJECTS=/home/positronic/override-projects", name, "positronic", "projects", "create", "override", "--skip-bootstrap", "--skip-git")
        execute("/bin/sh", "-c", "test -s /home/positronic/override-state/runtime/config/opencode/opencode.jsonc && test -s /home/positronic/override-projects/Projects/override/AGENTS.md")
        passed("wrapper rejects symlink, preserves external target and honors absolute HOME/project roots")

        execute("/bin/sh", "-c", "printf '{ invalid' > /home/positronic/.positronic/runtime/config/opencode/opencode.jsonc")
        execute("positronic", "projects", "list", expected=1)
        execute("/bin/sh", "-c", "cp /opt/positronic/share/opencode.jsonc /home/positronic/.positronic/runtime/config/opencode/opencode.jsonc; printf '{}' > /home/positronic/.positronic/runtime/config/opencode/config.json")
        result = execute("positronic", "projects", "list", expected=78)
        assert "explicit consolidation" in result.stderr
        execute("/bin/sh", "-c", "rm /home/positronic/.positronic/runtime/config/opencode/config.json")
        passed("invalid config fails through strict reader; alternate config is preserved and diagnosed")

        (fixture / "corrupt-asset").write_text("corrupt fixture asset")
        # A readable corrupt immutable asset fails before attempting seed/HOME writes.
        (fixture / "corrupt-asset").chmod(0o444)
        result = docker("run", "--rm", "--read-only", "--cap-drop=ALL", "--network", "none", "-e", "HOME=/unwritable",
                        "--mount", f"type=bind,src={fixture / 'corrupt-asset'},dst=/opt/positronic/share/templates/identity/SOUL.md,readonly", args.image, "projects", "list", expected=78)
        assert "checksum mismatch" in result.stderr
        result = docker("exec", "-e", "POSITRONIC_PROJECT_TEMPLATES_DIR=/absent", name, "positronic", "projects", "list", expected=78)
        passed("corrupt product asset and missing project template stop before runtime")

        for provider, variable in {"openai": "OPENAI_API_KEY", "anthropic": "ANTHROPIC_API_KEY", "google": "GOOGLE_GENERATIVE_AI_API_KEY", "groq": "GROQ_API_KEY", "openrouter": "OPENROUTER_API_KEY"}.items():
            result = docker("exec", "-e", f"POSITRONIC_INFERENCE_PROVIDER={provider}", name, "positronic", "providers", "list")
            assert variable in result.stdout and "fixture-inference-only" not in result.stdout + result.stderr
        passed("five explicit secret mappings consumed by real provider CLI; no inference")

        # Personalizations and permission bits must survive the next seed/start.
        execute("/bin/sh", "-c", "printf operator-personalization > /home/positronic/.positronic/identity/SOUL.md; chmod 400 /home/positronic/.positronic/identity/SOUL.md")
        fingerprint = execute("bun", "-e", '''const p="/home/positronic/.positronic/identity/SOUL.md"; const fs=await import("node:fs"); const s=fs.statSync(p); console.log(JSON.stringify({text:fs.readFileSync(p,"utf8"),mode:s.mode,uid:s.uid,gid:s.gid,mtime:s.mtimeMs,ino:s.ino}));''').stdout
        began = time.monotonic()
        docker("stop", "--time", "10", name)
        elapsed = time.monotonic() - began
        state = json.loads(docker("inspect", "--format", "{{json .State}}", name).stdout)
        assert state["ExitCode"] == 0 and elapsed < 10
        (args.output / "server.log").write_text(docker("logs", name).stdout + docker("logs", name).stderr)
        docker("rm", name)
        containers.remove(name)
        start()
        after = execute("bun", "-e", '''const p="/home/positronic/.positronic/identity/SOUL.md"; const fs=await import("node:fs"); const s=fs.statSync(p); console.log(JSON.stringify({text:fs.readFileSync(p,"utf8"),mode:s.mode,uid:s.uid,gid:s.gid,mtime:s.mtimeMs,ino:s.ino}));''').stdout
        assert after == fingerprint
        execute("/bin/sh", "-c", "test -s /home/positronic/shell-proof && test -d /home/positronic/Projects/f3a-fixture/.git")
        integrity = json.loads(execute("bun", "-e", '''import {Database} from "bun:sqlite"; const root="/home/positronic/.positronic/runtime"; const files=await Array.fromAsync(new Bun.Glob("**/*.{db,sqlite}").scan({cwd:root,onlyFiles:true})); for(const file of files){const db=new Database(root+"/"+file,{readonly:true}); const result=db.query("PRAGMA quick_check").all(); db.close(); if(JSON.stringify(result)!==JSON.stringify([{quick_check:"ok"}])) throw new Error("integrity check failed")} console.log(JSON.stringify(files));''').stdout)
        passed("SIGTERM graceful exit 0 and recreation preserves bytes/modes/ownership", stopSeconds=round(elapsed, 3))
        passed("runtime SQLite integrity after stop/recreate", databases=integrity)

        diff = docker("diff", name).stdout
        # Docker adds these mountpoints and --init before the readonly root starts.
        assert all(line.split(" ", 1)[1] in {"/usr", "/usr/sbin", "/usr/sbin/docker-init", "/run", "/run/secrets", "/run/secrets/server_password", "/run/secrets/inference_api_key"} for line in diff.splitlines())
        (args.output / "docker-diff.txt").write_text(diff)
        passed("no product writes outside persistent HOME")

        probe = docker("run", "--rm", "--read-only", "--cap-drop=ALL", "--network", "none", "--entrypoint", "bun", "--mount", f"type=bind,src={ROOT / 'positronic/tests/probe-fixture.ts'},dst=/fixture.ts,readonly", args.image, "/fixture.ts")
        probe_result = json.loads(probe.stdout)
        assert probe_result["passed"] == 8
        passed("probe bounded response, 401, redirect, invalid JSON and timeout", **probe_result)
    finally:
        for container in containers:
            docker("stop", "--time", "10", container, expected=None)
            docker("rm", container, expected=None)


if __name__ == "__main__":
    main()
