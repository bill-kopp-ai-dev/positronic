import { afterAll, expect } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { Effect } from "effect"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { Database } from "@opencode-ai/core/database/database"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { EventV2Bridge } from "../src/event-v2-bridge"
import { Agent } from "../src/agent/agent"
import { Session } from "../src/session/session"
import { Truncate } from "../src/tool/truncate"
import { testEffect } from "./lib/effect"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeContracts } from "../src/positronic/runtime/contracts"
import { startExecutor } from "@positronic/mcp-docker/executor"
import { DeploymentAuthorization } from "@positronic/mcp-docker/deployment-authorization"
import { DeploymentSnapshot } from "@positronic/mcp-docker/deployment-snapshot"
import { UpdateHostSystemd } from "@positronic/mcp-docker/update-host-systemd"
import { DeploymentRelease } from "@positronic/mcp-docker/deployment-release"
import { DeploymentTransport } from "@positronic/mcp-docker/deployment-transport"
import { UpdateLedger } from "@positronic/mcp-docker/update-ledger"
import { UpdateBarrier } from "@positronic/mcp-docker/update-barrier"
import { UpdateHostLayout } from "@positronic/mcp-docker/update-host-layout"
import { UpdateHostRuntime } from "@positronic/mcp-docker/update-host-runtime"

const sessionDirectory = mkdtempSync(join(tmpdir(), "positronic-p6-session-db-"))
const sessionDatabase = join(sessionDirectory, "session.sqlite")
afterAll(() => rmSync(sessionDirectory, { recursive: true, force: true }))
const fixture = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([Session.node, SessionProjector.node, EventV2Bridge.node, Agent.node, Truncate.node]),
    [[Database.node, Database.layerFromPath(sessionDatabase)]],
  ),
)
const integration =
  process.env.POSITRONIC_TEST_DOCKER_BARRIER === "1" && process.env.POSITRONIC_TEST_SYSTEMD_FIXTURE === "1"
    ? fixture.instance
    : fixture.instance.skip

integration(
  "authorized host controller restores the retained previous Compose release when candidate health fails",
  Effect.gen(function* () {
    yield* Effect.promise(async () => {
      const root = await mkdtemp(join(tmpdir(), "positronic-host-rollback-"))
      const previousDir = await mkdtemp(join(root, "previous-")),
        candidateDir = process.env.POSITRONIC_P6_CANDIDATE_DIRECTORY ?? await mkdtemp(join(root, "candidate-"))
      const snapshot = await mkdtemp(join(root, "snapshot-")),
        locks = await mkdtemp(join(root, "locks-"))
      const barrier = await mkdtemp(join(root, "barrier-")),
        ledger = await mkdtemp(join(root, "ledger-"))
      const id = crypto.randomUUID().replaceAll("-", ""),
        project = `p6rollback${id}`
      const unit = `positronic-p6-rollback-${id}.service`,
        controllerUnit = `positronic-p6-controller-${id}.service`
      const executorUnit = `positronic-p6-host-executor-${id}.service`
      const executorUnitFile = join(root, executorUnit)
      const dropInDirectory = join(
        process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid!()}`,
        "systemd/user",
        `${executorUnit}.d`,
      )
      const dropIn = join(dropInDirectory, "10-settings.conf")
      const retained = `positronic-update-retained/fixture:${id}`
      const tags = [`p6-rollback:${id}-old`, `p6-rollback:${id}-bad`]
      const docker = Bun.which("docker")!,
        composeFile = join(root, "compose.json"),
        unitFile = join(root, unit)
      const executorSocket = join(root, "executor.sock"),
        tokenFile = join(root, "executor.token"),
        token = crypto.randomUUID()
      const run = async (args: string[]) => {
        const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" })
        const [exit, output, error] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ])
        if (exit !== 0) throw new Error(`rollback fixture failed: ${error}`)
        return output.trim()
      }
      const dockerRun = (args: string[]) => run([docker, ...args])
      const composeArgs = ["--project-directory", root, "--file", composeFile]
      const keys = generateKeyPairSync("ed25519")
      const publicKeyPath = join(root, "public.pem")
      const controllerConfigPath = join(root, "controller.json"),
        controllerUnitPath = join(root, controllerUnit)
      const controllerMain = resolve(import.meta.dir, "../../positronic-mcp-docker/src/update-controller-main.ts")
      const settings = join(root, "settings.json"),
        executable = join(root, "host-executable")
      const interruptSwitch = process.env.POSITRONIC_TEST_P6_INTERRUPT_SWITCH === "1"
      const interruptRestore = process.env.POSITRONIC_TEST_P6_INTERRUPT_RESTORE === "1"
      const rejectPreflight = process.env.POSITRONIC_TEST_P6_REJECT_PREFLIGHT === "1" || process.env.POSITRONIC_TEST_P6_FAILPOINT === "before-transition-cancelled"
      const wrongTarget = process.env.POSITRONIC_TEST_P6_WRONG_TARGET === "1"
      // The failpoint boundary the independent controller must stop at. The
      // controller runs in its own unit, so the boundary travels with the
      // unit environment rather than with the process that submits.
      const failpoint = process.env.POSITRONIC_TEST_P6_FAILPOINT
      const marker = join(root, "failpoint-reached")
      const successfulCandidate = failpoint === "before-transition-finalizing-success" || failpoint === "before-transition-succeeded"
      const realCandidate = !!process.env.POSITRONIC_P6_CANDIDATE_DIRECTORY
      const containerSession = process.env.POSITRONIC_TEST_P6_CONTAINER_SESSION === "1"
      const realExecutor = process.env.POSITRONIC_TEST_P6_REAL_EXECUTOR === "1"
      const systemctl = interruptSwitch || interruptRestore ? join(root, "systemctl-fixture") : "/usr/bin/systemctl"
      const switchGate = join(root, "interrupt-switch")
      const switchStopped = join(root, "switch-stopped")
      let previousImage = "",
        candidateImage = "",
        linked = false
      let controllerLinked = false
      let executorLinked = false
      let executorPID = ""
      let executor: Awaited<ReturnType<typeof startExecutor>> | undefined
      let runner: ReturnType<typeof Bun.spawn> | undefined
      const oldSocket = process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
      const oldTokenFile = process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
      try {
        for (const [index, tag] of tags.entries()) {
          const health = index === 0 || successfulCandidate ? "process.exit(0)" : "process.exit(1)"
          await writeFile(
            join(root, "Dockerfile"),
            `FROM oven/bun:1.3.14-debian\nLABEL org.opencontainers.image.version="v${index}" org.opencontainers.image.revision="fixture" io.positronic.source-tree="tree${index}"\nHEALTHCHECK --start-period=0s --interval=1s --timeout=1s --retries=1 CMD ["bun","-e","${health}"]\nCMD ["bun","-e","setInterval(() => {}, 1000)"]\n`,
          )
          await dockerRun(["build", "--network", "none", "--pull=false", "-t", tag, root])
        }
        previousImage = await dockerRun(["image", "inspect", "--format", "{{.Id}}", tags[0]!])
        candidateImage = realCandidate
          ? (await DeploymentRelease.verifiedCandidate(candidateDir)).imageId
          : await dockerRun(["image", "inspect", "--format", "{{.Id}}", tags[1]!])
        for (const [index, directory] of (realCandidate ? [previousDir] : [previousDir, candidateDir]).entries()) {
          const record = JSON.stringify({
            imageId: index === 0 ? previousImage : candidateImage,
            commit: "fixture",
            sourceTree: `tree${index}`,
            arguments: { POSITRONIC_VERSION: `v${index}` },
          })
          await writeFile(join(directory, "build-record.json"), record)
          await writeFile(
            join(directory, "release.json"),
            JSON.stringify(DeploymentRelease.manifestFromBuildRecord(Buffer.from(record))),
          )
        }
        await writeFile(
          composeFile,
          JSON.stringify({
            name: project,
            services: Object.fromEntries(
              ["agent", "executor"].map((name) => [
                name,
                {
                  image: previousImage,
                  environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier, ...(containerSession && realCandidate ? {
                    HOME: root, TMPDIR: root, XDG_DATA_HOME: join(root, "xdg-data"), XDG_CONFIG_HOME: join(root, "xdg-config"),
                    XDG_STATE_HOME: join(root, "xdg-state"), XDG_CACHE_HOME: join(root, "xdg-cache"),
                  } : {}) },
                  volumes: [
                    { type: "bind", source: containerSession ? root : barrier, target: containerSession ? root : barrier },
                    ...(containerSession && name === "agent" ? [
                      { type: "bind", source: resolve(import.meta.dir, "../../.."), target: resolve(import.meta.dir, "../../.."), read_only: true },
                      { type: "bind", source: process.execPath, target: "/usr/local/bin/bun", read_only: true },
                    ] : []),
                  ],
                  ...(containerSession ? { user: `${process.getuid!()}:${process.getgid!()}` } : {}),
                  ...(realCandidate ? {
                    entrypoint: ["bun", "-e", `if (await Bun.file('/opt/positronic/bin/opencode').exists()) { const p = Bun.spawn(['/opt/positronic/bin/opencode', 'serve', '--hostname', '127.0.0.1', '--port', '4096'], { stdout: 'inherit', stderr: 'inherit' }); process.exit(await p.exited) } else setInterval(() => {}, 1000)`],
                    healthcheck: { test: ["CMD", "bun", "-e", `if (await Bun.file('/opt/positronic/bin/opencode').exists()) { const r = await fetch('http://127.0.0.1:4096/global/health'); if (!r.ok || !(await r.json()).healthy) process.exit(1) }`], interval: "2s", timeout: "3s", start_period: "30s", retries: 30 },
                  } : {}),
                },
              ]),
            ),
          }),
        )
        const originalCompose = await readFile(composeFile, "utf8")
        await writeFile(settings, "previous settings\n")
        await writeFile(tokenFile, token, { mode: 0o600 })
        const executorPolicy = join(root, "executor-policy.json")
        await writeFile(executorPolicy, "[]", { mode: 0o600 })
        await writeFile(executable, realExecutor ? `#!/bin/sh\nunset POSITRONIC_MCP_EXECUTOR_SOCKET\nexport POSITRONIC_HOME='${root}' POSITRONIC_PROJECTS='${root}' POSITRONIC_EXECUTOR_LISTEN='${executorSocket}' POSITRONIC_EXECUTOR_TOKEN_FILE='${tokenFile}' POSITRONIC_EXECUTOR_POLICY_FILE='${executorPolicy}' POSITRONIC_DEPLOYMENT_LEDGER_DIR='${ledger}' POSITRONIC_DEPLOYMENT_PUBLIC_KEY_FILE='${publicKeyPath}' POSITRONIC_DEPLOYMENT_CONTROLLER_UNIT='${controllerUnit}'\nexec '${process.execPath}' '${resolve(import.meta.dir, "../../positronic-mcp-docker/src/executor.ts")}'\n` : "#!/bin/sh\nexec /usr/bin/sleep infinity\n", { mode: 0o700 })
        if (interruptSwitch || interruptRestore) await writeFile(systemctl, `#!/bin/sh\n/usr/bin/systemctl "$@" || exit $?\nif [ "$2" = stop ] && [ "$3" = '${unit}' ] && [ -f '${switchGate}' ] ${interruptRestore ? `&& /usr/bin/grep -Fq '${candidateImage}' '${composeFile}'` : ""}; then\n  touch '${switchStopped}'\n  exec /usr/bin/sleep infinity\nfi\n`, { mode: 0o700 })
        await mkdir(dropInDirectory)
        await writeFile(dropIn, `[Service]\nEnvironment=POSITRONIC_FIXTURE_SETTINGS=${settings}\n`)
        await writeFile(
          executorUnitFile,
          `[Unit]\nDescription=P6 host executor fixture\n[Service]\nExecStart=${executable}\n`,
        )
        await writeFile(publicKeyPath, keys.publicKey.export({ type: "spki", format: "pem" }), { mode: 0o600 })
        await writeFile(
          unitFile,
          `[Unit]\nDescription=P6 rollback fixture\nRequires=${executorUnit}\nAfter=${executorUnit}\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=${docker} compose ${composeArgs.join(" ")} up -d\nExecStop=${docker} compose ${composeArgs.join(" ")} down --remove-orphans\n`,
        )
        const hostConfig = {
          schemaVersion: 2,
          ledgerDirectory: ledger,
          publicKeyPath,
          candidateDirectory: candidateDir,
          snapshotDirectory: snapshot,
          docker,
          socket: "/var/run/docker.sock",
          retainedImage: retained,
          lockDirectory: locks,
          composeFile,
          projectDirectory: root,
          barrierDirectory: barrier,
          services: ["agent", "executor"],
          releaseServices: ["agent"],
          systemctl,
          targetUnit: unit,
          target: "agent",
          controllerUnit,
          previousSources: {
            "release.json": join(previousDir, "release.json"),
            "build-record.json": join(previousDir, "build-record.json"),
          },
          units: [
            {
              name: executorUnit,
              fragment: "executor.unit",
              dropIns: ["executor-settings.conf"],
              executables: ["host-executable"],
              configuration: ["settings.json"],
            },
            { name: unit, fragment: "service.unit", dropIns: [], executables: [], configuration: ["compose.json"] },
          ],
          restoreTargets: {
            "compose.json": composeFile,
            "settings.json": settings,
            "service.unit": unitFile,
            "host-executable": executable,
            "executor.unit": executorUnitFile,
            "executor-settings.conf": dropIn,
          },
        }
        await writeFile(controllerConfigPath, JSON.stringify(hostConfig), { mode: 0o600 })
        await writeFile(
          controllerUnitPath,
          `[Unit]\nDescription=P6 independent controller fixture\n[Service]\nType=oneshot\nEnvironment=POSITRONIC_UPDATE_CONTROLLER_CONFIG=${controllerConfigPath}\n${
             failpoint ? `Environment=NODE_ENV=test\nEnvironment=POSITRONIC_UPDATE_FAILPOINT=${failpoint}\nEnvironment=POSITRONIC_UPDATE_FAILPOINT_MARKER=${marker}\n` : ""
           }ExecStart=${process.execPath} ${controllerMain}\n`,
        )
        await run(["/usr/bin/systemd-analyze", "--user", "verify", unitFile, controllerUnitPath])
        await run(["/usr/bin/systemctl", "--user", "link", "--runtime", executorUnitFile])
        executorLinked = true
        await run(["/usr/bin/systemctl", "--user", "link", "--runtime", unitFile])
        linked = true
        await run(["/usr/bin/systemctl", "--user", "link", "--runtime", controllerUnitPath])
        controllerLinked = true
        await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
        await run(["/usr/bin/systemctl", "--user", "start", unit])
        const layout = new UpdateHostLayout.Compose({
          docker,
          socket: "/var/run/docker.sock",
          file: composeFile,
          projectDirectory: root,
          barrierDirectory: barrier,
          services: ["agent", "executor"],
        })
        const extraDropIn = join(dropInDirectory, "99-unlisted.conf")
        await writeFile(extraDropIn, "[Service]\nEnvironment=UNLISTED=1\n")
        await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
        await expect((await UpdateHostRuntime.create(controllerConfigPath)).resolvePrevious()).rejects.toThrow(
          "drop-in inventory",
        )
        await rm(extraDropIn)
        await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
        const interruptedSnapshot = await mkdtemp(join(root, "interrupted-"))
        const interruptedPrevious = await DeploymentSnapshot.capture(interruptedSnapshot, {
          ...hostConfig.previousSources,
          ...hostConfig.restoreTargets,
        })
        const interruptedRequest = {
          id: "interrupted-fixture",
          sessionID: "fixture-session",
          target: "agent" as const,
          candidate: await DeploymentRelease.verifiedCandidate(candidateDir),
          previous: interruptedPrevious,
        }
        const lifecycle = new UpdateHostSystemd.Restore({
          systemctl: "/usr/bin/systemctl",
          unit,
          target: "agent",
          controllerUnit,
          units: hostConfig.units,
          files: hostConfig.restoreTargets,
        })
        const interruptionBarrier = new UpdateBarrier.Barrier(barrier)
        await interruptionBarrier.install(interruptedRequest.id)
        await writeFile(settings, "interrupted candidate settings\n")
        await expect(
          lifecycle.restore(interruptedRequest, () =>
            DeploymentSnapshot.restore(
              interruptedSnapshot,
              interruptedPrevious,
              hostConfig.restoreTargets,
              async () => {
                throw new Error("restore interrupted at durable checkpoint")
              },
            ),
          ),
        ).rejects.toThrow("durable checkpoint")
        expect(await run(["/usr/bin/systemctl", "--user", "show", unit, "--property=ActiveState", "--value"])).toBe(
          "inactive",
        )
        expect(
          await run(["/usr/bin/systemctl", "--user", "show", executorUnit, "--property=ActiveState", "--value"]),
        ).toBe("inactive")
        expect(await interruptionBarrier.isClosed()).toBe(true)
        expect(await readFile(settings, "utf8")).toBe("interrupted candidate settings\n")
        // Explicit recovery after inspection; the controller never retries an uncertain restore.
        await lifecycle.restore(interruptedRequest, () =>
          DeploymentSnapshot.restore(interruptedSnapshot, interruptedPrevious, hostConfig.restoreTargets),
        )
        expect(await readFile(settings, "utf8")).toBe("previous settings\n")
        const previous = await (await UpdateHostRuntime.create(controllerConfigPath)).resolvePrevious()
        expect((await DeploymentSnapshot.verify(snapshot, previous)).hostInventory).toMatchObject({
          units: hostConfig.units,
        })
        await interruptionBarrier.release(interruptedRequest.id)
        let running = await layout.observe(["agent"])
        for (
          let attempt = 0;
          attempt < 30 && !running[0]?.states.some((state) => state.health === "healthy");
          attempt++
        ) {
          await Bun.sleep(500)
          running = await layout.observe(["agent"])
        }
        expect(running[0]?.imageIds).toContain(previousImage)
        expect(running[0]?.states.some((state) => state.health === "healthy")).toBe(true)
        const candidate = await DeploymentRelease.verifiedCandidate(candidateDir)
        const input = { target: wrongTarget ? "executor" as const : "agent" as const, candidate, previous }
        if (rejectPreflight) await writeFile(settings, "changed after snapshot\n")
        await writeFile(tokenFile, token, { mode: 0o600 })
        if (!realExecutor) executor = await startExecutor({
          socket: executorSocket,
          token,
          commands: [],
          paths: { home: root, projects: root, source: { home: "env", projects: "env" } },
          deployment: new DeploymentTransport.Service(ledger, keys.publicKey, async () => {
            await run(["/usr/bin/systemctl", "--user", "start", "--no-block", controllerUnit])
          }),
        })
        if (realExecutor) {
          const deadline = Date.now() + 15_000
          const socketExists = () => lstat(executorSocket).then((info) => info.isSocket()).catch(() => false)
          while (!(await socketExists()) && Date.now() < deadline) await Bun.sleep(100)
          if (!(await socketExists())) throw new Error(`fixture executor did not start: ${await run(["/usr/bin/journalctl", "--user", "-u", executorUnit, "-n", "30", "--no-pager"])}`)
          executorPID = await run(["/usr/bin/systemctl", "--user", "show", executorUnit, "--property=MainPID", "--value"])
          expect(Number(executorPID)).toBeGreaterThan(0)
        }
        process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = executorSocket
        process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = tokenFile
        const runtime = RuntimeAccess.make(
          () => Effect.succeed({ action: "allow", scope: "session", trust: "full" }),
          () => Effect.succeed(root),
          undefined,
          (action, payload, context) => DeploymentAuthorization.issue(keys.privateKey, action, payload, context),
        )
        const runnerConfig = join(root, "runner.json")
        const runnerKey = join(root, "runner-key.pem")
        const runnerDatabase = join(root, "runner.sqlite")
        const runnerReady = join(root, "runner-ready.json")
        const runnerBlocked = join(root, "runner-blocked")
        const runnerStop = join(root, "runner-stop")
        const runnerDone = join(root, "runner-done")
        const runnerStatus = join(root, "runner-status.json")
        const v2Config = join(root, "v2-config.json")
        const exerciseV2 = !failpoint && !interruptSwitch && !interruptRestore && !rejectPreflight && !wrongTarget && !realCandidate
        const runV2 = async (stage: string) => {
          await writeFile(v2Config, JSON.stringify({ barrier, database: join(root, "v2.sqlite"), idFile: join(root, "v2-id"), stage }))
          const child = Bun.spawn([Bun.which("bun")!, "test", "test/p6-v2-session.test.ts"], {
            cwd: resolve(import.meta.dir, ".."), env: { ...process.env, POSITRONIC_P6_V2_CONFIG: v2Config }, stdout: "pipe", stderr: "pipe",
          })
          const [exit, output, error] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
          if (exit !== 0) throw new Error(`V2 fixture ${stage} failed: ${output} ${error}`)
        }
        if (exerciseV2) await runV2("create")
        await writeFile(runnerKey, keys.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 })
        const runnerSettings = { barrier, input, database: runnerDatabase, privateKey: runnerKey, ready: runnerReady, blocked: runnerBlocked, stop: runnerStop, done: runnerDone, status: runnerStatus }
        await writeFile(runnerConfig, JSON.stringify(runnerSettings), { mode: 0o600 })
        const child = Bun.spawn(containerSession ? [
          docker, "compose", ...composeArgs, "exec", "-T", "-w", resolve(import.meta.dir, ".."),
          "-e", `HOME=${root}`, "-e", `POSITRONIC_P6_RUNNER_CONFIG=${runnerConfig}`,
          "-e", `POSITRONIC_MCP_EXECUTOR_SOCKET=${executorSocket}`, "-e", `POSITRONIC_MCP_EXECUTOR_TOKEN_FILE=${tokenFile}`,
          "agent", "/usr/local/bin/bun", "test", "test/session/prompt.test.ts", "-t", "P6 host fixture session runner",
        ] : [process.execPath, "test", "test/session/prompt.test.ts", "-t", "P6 host fixture session runner"], {
          cwd: resolve(import.meta.dir, ".."),
          env: { ...process.env, POSITRONIC_P6_RUNNER_CONFIG: runnerConfig },
          stdout: "pipe", stderr: "pipe",
        })
        runner = child
        const runnerOutput = new Response(child.stdout).text()
        const runnerError = new Response(child.stderr).text()
        const readyDeadline = Date.now() + 45_000
        while (!(await Bun.file(runnerReady).exists()) && Date.now() < readyDeadline && runner.exitCode === null) await Bun.sleep(50)
        if (!(await Bun.file(runnerReady).exists())) {
          runner.kill()
          await runner.exited
          throw new Error(`session runner failed before submission: ${await runnerOutput} ${await runnerError}`)
        }
        const call = JSON.parse(await readFile(runnerReady, "utf8")) as { sessionID: string, messageID: string, callID: string, requestId: string }
        const requestId = call.requestId
        expect(requestId).toBe(RuntimeContracts.requestId(call.sessionID, call))
        const { Database } = await import("bun:sqlite")
        const sqlite = new Database(runnerDatabase, { readonly: true })
        try {
          const row = sqlite.query<{ data: string }, [string]>("select data from part where message_id = ? and json_extract(data, '$.type') = 'tool'").get(call.messageID)
          expect(row && JSON.parse(row.data)).toMatchObject({ tool: "deployment_submit", callID: call.callID, state: { status: "completed", input } })
        } finally { sqlite.close() }
        const actor: RuntimeAccess.Actor = {
          sessionID: call.sessionID, directory: root, rules: [], messageID: call.messageID, callID: call.callID,
          calls: [{ messageID: call.messageID, callID: call.callID, name: "deployment_submit", input, completed: true }],
        }
        const resumeAfterFailpoint = async () => {
          const deadline = Date.now() + 120_000
          while (!(await Bun.file(marker).exists()) && Date.now() < deadline) await Bun.sleep(100)
          if (!(await Bun.file(marker).exists())) throw new Error(`controller did not reach failpoint ${failpoint}: ${JSON.stringify(await new UpdateLedger.Store(ledger).status(requestId))}`)
          expect(await Bun.file(marker).text()).toBe(failpoint!)
          const expectedStates: Record<string, UpdateLedger.State> = {
            "before-preflight": "awaiting-barrier", "after-preflight": "awaiting-barrier",
            "before-transition-admitted": "awaiting-barrier", "after-transition-admitted": "admitted",
            "before-transition-releasing": "admitted", "after-transition-releasing": "releasing",
            "before-transition-drained": "releasing", "after-transition-drained": "drained",
            "before-intent-switch": "drained", "after-intent-switch": "drained",
            "after-transition-switching": "switching", "before-transition-verifying": "switching",
            "before-transition-finalizing-success": "verifying", "before-intent-restore": "verifying",
            "after-intent-restore": "verifying", "after-transition-rolling-back": "rolling-back",
            "before-transition-finalizing-rollback": "rolling-back", "before-finalize": "finalizing-rollback",
            "before-transition-succeeded": "finalizing-success", "before-transition-rolled-back": "finalizing-rollback",
            "before-transition-cancelled": "finalizing-cancellation",
          }
          expect((await new UpdateLedger.Store(ledger).status(requestId))?.state).toBe(expectedStates[failpoint!])
          const released = ["before-preflight", "after-preflight", "before-transition-succeeded", "before-transition-rolled-back", "before-transition-cancelled"]
          expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(!released.includes(failpoint!))
          const intents = await new UpdateLedger.Store(ledger).intents(requestId)
          expect(intents.filter((intent) => intent.effect === "switch").length).toBeLessThanOrEqual(1)
          expect(intents.filter((intent) => intent.effect === "restore").length).toBeLessThanOrEqual(1)
          await run(["/usr/bin/systemctl", "--user", "stop", controllerUnit])
          await writeFile(controllerUnitPath, `[Unit]\nDescription=P6 independent controller fixture\n[Service]\nType=oneshot\nEnvironment=NODE_ENV=test\nEnvironment=POSITRONIC_UPDATE_CONTROLLER_CONFIG=${controllerConfigPath}\nExecStart=${process.execPath} ${controllerMain}\n`)
          await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
          await run(["/usr/bin/systemctl", "--user", "start", "--no-block", controllerUnit])
        }
        const earlyFailpoint = !!failpoint && ["before-preflight", "after-preflight", "before-transition-admitted", "after-transition-admitted", "before-transition-cancelled"].includes(failpoint)
        if (earlyFailpoint) await resumeAfterFailpoint()
        if (earlyFailpoint && !rejectPreflight) {
          const deadline = Date.now() + 30_000
          while ((await new UpdateLedger.Store(ledger).status(requestId))?.state !== "admitted" && Date.now() < deadline) await Bun.sleep(100)
          expect((await new UpdateLedger.Store(ledger).status(requestId))?.state).toBe("admitted")
        }
        if (rejectPreflight || wrongTarget) {
          let status = await new UpdateLedger.Store(ledger).status(requestId)
          for (let attempt = 0; attempt < 120 && status?.state !== "cancelled"; attempt++) {
            await Bun.sleep(250)
            status = await new UpdateLedger.Store(ledger).status(requestId)
          }
          expect(status?.state).toBe("cancelled")
          expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
          expect(await new UpdateLedger.Store(ledger).intents(requestId)).toEqual([])
          expect(await readFile(composeFile, "utf8")).toContain(previousImage)
          expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(previousImage)
          expect(await Effect.runPromise(runtime.deploymentStatus(actor, requestId, "status"))).toMatchObject({ state: "cancelled" })
          return
        }
        const barrierDeadline = Date.now() + 30_000
        while (!(await new UpdateBarrier.Barrier(barrier).isClosed()) && Date.now() < barrierDeadline) {
          const entry = await new UpdateLedger.Store(ledger).status(requestId)
          if (entry && ["cancelled", "needs-manual-recovery"].includes(entry.state))
            throw new Error(`controller stopped before barrier admission: ${JSON.stringify(entry)}`)
          await Bun.sleep(50)
        }
        expect(await readFile(composeFile, "utf8")).toContain(previousImage)
        expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
        if (exerciseV2) await runV2("blocked")
        const blockedDeadline = Date.now() + 15_000
        while (!(await Bun.file(runnerBlocked).exists()) && Date.now() < blockedDeadline && runner.exitCode === null) await Bun.sleep(50)
        if (!(await Bun.file(runnerBlocked).exists())) {
          runner.kill()
          await runner.exited
          throw new Error(`session barrier checks failed: ${await runnerOutput} ${await runnerError}`)
        }
        const firstRequest = (await new UpdateLedger.Store(ledger).status(requestId))!.request
        await expect(new UpdateLedger.Store(ledger).submit({ ...firstRequest, id: "concurrent-request" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
        const competitors = await Promise.allSettled(["competitor-a", "competitor-b"].map((callID) =>
          Effect.runPromise(runtime.deploymentSubmit({ ...actor, callID, calls: [{ ...actor.calls![0]!, callID }] }, input)),
        ))
        expect(competitors.every((result) => result.status === "rejected")).toBe(true)
        // Independent sessions compete for the same deployment. Each carries its
        // own durable request identity, so the exclusion is the deployment's,
        // not a session's.
        const independent = ["independent-a", "independent-b"].map((suffix) => ({
          sessionID: `ses_${suffix}_${id}`,
          messageID: `msg_${suffix}`,
          callID: `call_${suffix}`,
        }))
        const independentRequestIDs = independent.map((entry) =>
          RuntimeContracts.requestId(entry.sessionID, { messageID: entry.messageID, callID: entry.callID }),
        )
        expect(new Set(independentRequestIDs).size).toBe(2)
        expect(independentRequestIDs).not.toContain(requestId)
        const independentResults = await Promise.allSettled(
          independent.map((entry) =>
            Effect.runPromise(
              runtime.deploymentSubmit(
                {
                  ...actor,
                  sessionID: entry.sessionID,
                  messageID: entry.messageID,
                  callID: entry.callID,
                  calls: [{ ...actor.calls![0]!, messageID: entry.messageID, callID: entry.callID }],
                },
                input,
              ),
            ),
          ),
        )
        expect(independentResults.every((result) => result.status === "rejected")).toBe(true)
        for (const result of independentResults) {
          if (result.status === "rejected") expect(result.reason.code).toBe("deployment-conflict")
        }
        // The independent requests never became durable entries.
        const entries = await new UpdateLedger.Store(ledger).status(requestId)
        expect(entries?.request.id).toBe(requestId)
        expect((await new UpdateLedger.Store(ledger).active())?.request.id).toBe(requestId)
        for (const entry of independent) {
          const own = RuntimeContracts.requestId(entry.sessionID, {
            messageID: entry.messageID,
            callID: entry.callID,
          })
          expect(await new UpdateLedger.Store(ledger).status(own)).toBeUndefined()
        }
        await run(["/usr/bin/systemctl", "--user", "stop", controllerUnit])
        expect((await new UpdateLedger.Store(ledger).status(requestId))?.state).toBe("admitted")
        expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
        if (failpoint) await run(["/usr/bin/systemctl", "--user", "start", "--no-block", controllerUnit])
        expect(await Effect.runPromise(runtime.deploymentStatus(actor, requestId, "reconcile"))).toMatchObject({ requestId, state: "admitted" })
        expect(await Effect.runPromise(runtime.deploymentSubmit(actor, input))).toMatchObject({ requestId, state: "admitted" })
        expect(await readFile(composeFile, "utf8")).toContain(previousImage)
        if (interruptSwitch || interruptRestore) await writeFile(switchGate, "armed")
        await writeFile(runnerStop, "stop")
        const runnerExit = await runner.exited
        if (runnerExit !== 0) throw new Error(`session runner failed: ${await runnerOutput} ${await runnerError}`)
        expect(await Bun.file(runnerDone).text()).toBe("released")
        runner = undefined
        if (failpoint && !earlyFailpoint) await resumeAfterFailpoint()
        const reconnect = async (expected: string) => {
          if (realExecutor) {
            const currentPID = await run(["/usr/bin/systemctl", "--user", "show", executorUnit, "--property=MainPID", "--value"])
            expect(Number(currentPID)).toBeGreaterThan(0)
            expect(currentPID).not.toBe(executorPID)
          }
          await writeFile(runnerConfig, JSON.stringify({ ...runnerSettings, expected }), { mode: 0o600 })
          const child = Bun.spawn([process.execPath, "test", "test/session/prompt.test.ts", "-t", "P6 host fixture reconnect"], {
            cwd: resolve(import.meta.dir, ".."), env: { ...process.env, POSITRONIC_P6_RUNNER_CONFIG: runnerConfig }, stdout: "pipe", stderr: "pipe",
          })
          const [exit, output, error] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
          if (exit !== 0) throw new Error(`session reconnection failed: ${output} ${error}`)
          expect(JSON.parse(await readFile(runnerStatus, "utf8"))).toMatchObject({ state: expected, request: { sessionID: call.sessionID } })
        }
        if (interruptSwitch || interruptRestore) {
          const deadline = Date.now() + 45_000
          while (!(await Bun.file(switchStopped).exists()) && Date.now() < deadline) await Bun.sleep(100)
          expect(await Bun.file(switchStopped).exists()).toBe(true)
          expect((await new UpdateLedger.Store(ledger).status(requestId))?.state).toBe(interruptRestore ? "rolling-back" : "switching")
          await run(["/usr/bin/systemctl", "--user", "stop", controllerUnit])
          await rm(switchGate)
          await run(["/usr/bin/systemctl", "--user", "start", "--no-block", controllerUnit])
          let interrupted = await new UpdateLedger.Store(ledger).status(requestId)
          for (let attempt = 0; attempt < 120 && interrupted?.state !== "needs-manual-recovery"; attempt++) {
            await Bun.sleep(250)
            interrupted = await new UpdateLedger.Store(ledger).status(requestId)
          }
          expect(interrupted?.state).toBe("needs-manual-recovery")
          expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
          expect((await new UpdateLedger.Store(ledger).intents(requestId)).map((intent) => intent.effect)).toEqual(interruptRestore ? ["switch", "restore"] : ["switch"])
          await reconnect("needs-manual-recovery")
          return
        }
        let status = await new UpdateLedger.Store(ledger).status(requestId)
        let candidateLogs = ""
        for (
          let attempt = 0;
          attempt < 180 && status?.state !== "rolled-back" && status?.state !== "succeeded" && status?.state !== "needs-manual-recovery";
          attempt++
        ) {
          await Bun.sleep(500)
          status = await new UpdateLedger.Store(ledger).status(requestId)
          if (realCandidate && status?.state === "verifying") {
            const ids = await dockerRun(["compose", ...composeArgs, "ps", "-q", "agent"]).catch(() => "")
            if (ids) {
              const logs = Bun.spawn([docker, "logs", ids], { stdout: "pipe", stderr: "pipe" })
              candidateLogs = (await new Response(logs.stdout).text()) + (await new Response(logs.stderr).text())
              await logs.exited
            }
          }
        }
        if (realCandidate) {
          if (status?.state !== "succeeded") throw new Error(`candidate did not become healthy: ${JSON.stringify(status)} ${candidateLogs}`)
          expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(candidateImage)
          expect((await layout.observe(["agent"]))[0]?.states.some((state) => state.health === "healthy")).toBe(true)
          const record = JSON.parse(await readFile(join(candidateDir, "build-record.json"), "utf8"))
          const version = await dockerRun(["run", "--rm", "--entrypoint", "/opt/positronic/bin/opencode", candidateImage, "--version"])
          expect(version).toContain(record.arguments.POSITRONIC_VERSION)
          const health = JSON.parse(await dockerRun(["compose", ...composeArgs, "exec", "-T", "agent", "bun", "-e", "console.log(await (await fetch('http://127.0.0.1:4096/global/health')).text())"]))
          expect(health).toMatchObject({ healthy: true, version: record.arguments.POSITRONIC_VERSION })
          expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
          expect((await new UpdateLedger.Store(ledger).intents(requestId)).map((intent) => intent.effect)).toEqual(["switch"])
          await reconnect("succeeded")
          return
        }
        if (successfulCandidate) {
          expect(status?.state).toBe("succeeded")
          expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(candidateImage)
          expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
          expect((await new UpdateLedger.Store(ledger).intents(requestId)).map((intent) => intent.effect)).toEqual(["switch"])
          return
        }
        if (["after-intent-switch", "after-intent-restore", "after-transition-rolling-back"].includes(failpoint ?? "")) {
          expect(status?.state).toBe("needs-manual-recovery")
          expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
          if (process.env.POSITRONIC_TEST_P6_MANUAL_RECOVERY === "1") {
            const cli = (command: string) => {
              const child = Bun.spawn([process.execPath, controllerMain, command, requestId], {
                env: { ...process.env, POSITRONIC_UPDATE_CONTROLLER_CONFIG: controllerConfigPath }, stdout: "pipe", stderr: "pipe",
              })
              return Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
            }
            const restored = await cli("--manual-restore")
            if (restored[0] !== 0) throw new Error(`manual restore failed: ${restored[2]}`)
            expect(JSON.parse(restored[1]).state).toBe("needs-manual-recovery")
            expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
            expect((await cli("--manual-restore"))[0]).not.toBe(0)
            const recovered = await cli("--manual-reconcile")
            if (recovered[0] !== 0) throw new Error(`manual reconciliation failed: ${recovered[2]}`)
            expect(JSON.parse(recovered[1]).state).toBe("rolled-back")
            expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
            expect((await new UpdateLedger.Store(ledger).intents(requestId)).map((intent) => intent.effect)).toEqual(["switch", "manual-restore", "manual-reconcile"])
            expect(await readFile(composeFile, "utf8")).toBe(originalCompose)
            expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(previousImage)
            expect(await new UpdateLedger.Store(ledger).active()).toBeUndefined()
            await reconnect("rolled-back")
          }
          return
        }
        if (status?.state !== "rolled-back")
          throw new Error(
            JSON.stringify({
              status,
              compose: await readFile(composeFile, "utf8"),
              observed: await layout.observe(["agent"]).catch((error) => String(error)),
            }),
          )
        expect(await readFile(composeFile, "utf8")).toBe(originalCompose)
        expect(await readFile(settings, "utf8")).toBe("previous settings\n")
        expect(await readFile(dropIn, "utf8")).toBe(`[Service]\nEnvironment=POSITRONIC_FIXTURE_SETTINGS=${settings}\n`)
        expect(
          await run(["/usr/bin/systemctl", "--user", "show", executorUnit, "--property=ActiveState", "--value"]),
        ).toBe("active")
        expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(previousImage)
        expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
        if (exerciseV2) await runV2("resume")
        // A boundary that stops before the switch effect leaves no restore:
        // the effect never happened, so there is nothing to undo.
        expect((await new UpdateLedger.Store(ledger).intents(requestId)).map((intent) => intent.effect)).toEqual(
          failpoint === "after-transition-switching" ? ["switch"] : ["switch", "restore"],
        )
        expect(await Effect.runPromise(runtime.deploymentStatus(actor, requestId, "status"))).toMatchObject({
          state: "rolled-back", request: { sessionID: call.sessionID },
        })
        await reconnect("rolled-back")
      } finally {
        if (runner && runner.exitCode === null) { runner.kill("SIGKILL"); await runner.exited }
        if (oldSocket === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
        else process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = oldSocket
        if (oldTokenFile === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
        else process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = oldTokenFile
        await executor?.close()
        await dockerRun(["compose", ...composeArgs, "down", "--remove-orphans"]).catch(() => {})
        if (controllerLinked)
          await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", controllerUnit], {
            stdout: "ignore",
            stderr: "ignore",
          }).exited
        if (linked) {
          await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", unit], {
            stdout: "ignore",
            stderr: "ignore",
          }).exited
        }
        if (executorLinked)
          await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", executorUnit], {
            stdout: "ignore",
            stderr: "ignore",
          }).exited
        if (linked || controllerLinked || executorLinked)
          await Bun.spawn(["/usr/bin/systemctl", "--user", "daemon-reload"], { stdout: "ignore", stderr: "ignore" })
            .exited
        await dockerRun(["image", "rm", retained, ...tags]).catch(() => {})
        await rm(dropInDirectory, { recursive: true, force: true })
        await rm(root, { recursive: true, force: true })
      }
    })
  }),
  180_000,
)
