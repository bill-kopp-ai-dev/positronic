import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { Effect } from "effect"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeContracts } from "../src/positronic/runtime/contracts"
import { startExecutor } from "@positronic/mcp-docker/executor"
import { DeploymentAuthorization } from "@positronic/mcp-docker/deployment-authorization"
import { DeploymentRelease } from "@positronic/mcp-docker/deployment-release"
import { DeploymentTransport } from "@positronic/mcp-docker/deployment-transport"
import { UpdateLedger } from "@positronic/mcp-docker/update-ledger"
import { UpdateBarrier } from "@positronic/mcp-docker/update-barrier"
import { UpdateHostLayout } from "@positronic/mcp-docker/update-host-layout"
import { UpdateHostPreflight } from "@positronic/mcp-docker/update-host-preflight"
import { UpdateHostPrevious } from "@positronic/mcp-docker/update-host-previous"

test.skipIf(process.env.POSITRONIC_TEST_DOCKER_BARRIER !== "1" || process.env.POSITRONIC_TEST_SYSTEMD_FIXTURE !== "1")(
  "authorized host controller restores the retained previous Compose release when candidate health fails", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-host-rollback-"))
    const previousDir = await mkdtemp(join(root, "previous-")), candidateDir = await mkdtemp(join(root, "candidate-"))
    const snapshot = await mkdtemp(join(root, "snapshot-")), locks = await mkdtemp(join(root, "locks-"))
    const barrier = await mkdtemp(join(root, "barrier-")), ledger = await mkdtemp(join(root, "ledger-"))
    const id = crypto.randomUUID().replaceAll("-", ""), project = `p6rollback${id}`
    const unit = `positronic-p6-rollback-${id}.service`, controllerUnit = `positronic-p6-controller-${id}.service`
    const retained = `positronic-update-retained/fixture:${id}`
    const tags = [`p6-rollback:${id}-old`, `p6-rollback:${id}-bad`]
    const docker = Bun.which("docker")!, composeFile = join(root, "compose.json"), unitFile = join(root, unit)
    const executorSocket = join(root, "executor.sock"), tokenFile = join(root, "executor.token"), token = crypto.randomUUID()
    const run = async (args: string[]) => {
      const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" })
      const [exit, output, error] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
      if (exit !== 0) throw new Error(`rollback fixture failed: ${error}`)
      return output.trim()
    }
    const dockerRun = (args: string[]) => run([docker, ...args])
    const composeArgs = ["--project-directory", root, "--file", composeFile]
    const keys = generateKeyPairSync("ed25519")
    const publicKeyPath = join(root, "public.pem")
    const controllerConfigPath = join(root, "controller.json"), controllerUnitPath = join(root, controllerUnit)
    const controllerMain = resolve(import.meta.dir, "../../positronic-mcp-docker/src/update-controller-main.ts")
    const settings = join(root, "settings.json"), executable = join(root, "host-executable")
    let previousImage = "", candidateImage = "", linked = false
    let controllerLinked = false
    let executor: Awaited<ReturnType<typeof startExecutor>> | undefined
    let requesterLease: Awaited<ReturnType<UpdateBarrier.Barrier["admit"]>> | undefined
    const oldSocket = process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
    const oldTokenFile = process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
    try {
      for (const [index, tag] of tags.entries()) {
        const health = index === 0 ? "process.exit(0)" : "process.exit(1)"
        await writeFile(join(root, "Dockerfile"), `FROM oven/bun:1.3.14-debian\nLABEL org.opencontainers.image.version="v${index}" org.opencontainers.image.revision="fixture" io.positronic.source-tree="tree${index}"\nHEALTHCHECK --start-period=0s --interval=1s --timeout=1s --retries=1 CMD ["bun","-e","${health}"]\nCMD ["bun","-e","setInterval(() => {}, 1000)"]\n`)
        await dockerRun(["build", "--network", "none", "--pull=false", "-t", tag, root])
      }
      previousImage = await dockerRun(["image", "inspect", "--format", "{{.Id}}", tags[0]!])
      candidateImage = await dockerRun(["image", "inspect", "--format", "{{.Id}}", tags[1]!])
      for (const [index, directory] of [previousDir, candidateDir].entries()) {
        const record = JSON.stringify({ imageId: index === 0 ? previousImage : candidateImage, commit: "fixture",
          sourceTree: `tree${index}`, arguments: { POSITRONIC_VERSION: `v${index}` } })
        await writeFile(join(directory, "build-record.json"), record)
        await writeFile(join(directory, "release.json"), JSON.stringify(DeploymentRelease.manifestFromBuildRecord(Buffer.from(record))))
      }
      await writeFile(composeFile, JSON.stringify({ name: project, services: Object.fromEntries(["agent", "executor"].map((name) => [name, {
        image: previousImage, environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier },
        volumes: [{ type: "bind", source: barrier, target: barrier }],
      }])) }))
      await writeFile(settings, "previous settings\n")
      await writeFile(executable, "previous executable\n")
      await writeFile(unitFile, `[Unit]\nDescription=P6 rollback fixture\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=${docker} compose ${composeArgs.join(" ")} up -d\nExecStop=${docker} compose ${composeArgs.join(" ")} down --remove-orphans\n`)
      await writeFile(controllerConfigPath, JSON.stringify({ ledgerDirectory: ledger, publicKeyPath, candidateDirectory: candidateDir,
        snapshotDirectory: snapshot, docker, socket: "/var/run/docker.sock", retainedImage: retained, lockDirectory: locks,
        composeFile, projectDirectory: root, barrierDirectory: barrier, services: ["agent", "executor"], releaseServices: ["agent"],
        systemctl: "/usr/bin/systemctl", targetUnit: unit, target: "agent", controllerUnit,
        restoreTargets: { "compose.json": composeFile, "settings.json": settings, "service.unit": unitFile, "host-executable": executable } }), { mode: 0o600 })
      await writeFile(controllerUnitPath, `[Unit]\nDescription=P6 independent controller fixture\n[Service]\nType=oneshot\nEnvironment=POSITRONIC_UPDATE_CONTROLLER_CONFIG=${controllerConfigPath}\nExecStart=${process.execPath} ${controllerMain}\n`)
      await run(["/usr/bin/systemd-analyze", "--user", "verify", unitFile, controllerUnitPath])
      await run(["/usr/bin/systemctl", "--user", "link", "--runtime", unitFile])
      linked = true
      await run(["/usr/bin/systemctl", "--user", "link", "--runtime", controllerUnitPath])
      controllerLinked = true
      await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
      await run(["/usr/bin/systemctl", "--user", "start", unit])
      const layout = new UpdateHostLayout.Compose({ docker, socket: "/var/run/docker.sock", file: composeFile,
        projectDirectory: root, barrierDirectory: barrier, services: ["agent", "executor"] })
      const preflight = new UpdateHostPreflight.Preflight({ candidateDirectory: candidateDir, snapshotDirectory: snapshot,
        docker, socket: "/var/run/docker.sock", retainedImage: retained, lockDirectory: locks })
      const previous = await UpdateHostPrevious.capture(preflight, layout, ["agent"], { "release.json": join(previousDir, "release.json"),
        "build-record.json": join(previousDir, "build-record.json"), "compose.json": composeFile, "settings.json": settings,
        "service.unit": unitFile, "host-executable": executable })
      let running = await layout.observe(["agent"])
      for (let attempt = 0; attempt < 30 && !running[0]?.states.some((state) => state.health === "healthy"); attempt++) {
        await Bun.sleep(500)
        running = await layout.observe(["agent"])
      }
      expect(running[0]?.imageIds).toContain(previousImage)
      expect(running[0]?.states.some((state) => state.health === "healthy")).toBe(true)
      const candidate = await DeploymentRelease.verifiedCandidate(candidateDir)
      const input = { target: "agent" as const, candidate, previous }
      const call = { name: "deployment_submit", messageID: "message", callID: "call", input, completed: false }
      const actor: RuntimeAccess.Actor = { sessionID: "fixture-session", directory: root, rules: [], calls: [call],
        messageID: call.messageID, callID: call.callID }
      const requestId = RuntimeContracts.requestId(actor.sessionID, call)
      await writeFile(publicKeyPath, keys.publicKey.export({ type: "spki", format: "pem" }), { mode: 0o600 })
      await writeFile(tokenFile, token, { mode: 0o600 })
      executor = await startExecutor({ socket: executorSocket, token, commands: [],
        paths: { home: root, projects: root, source: { home: "env", projects: "env" } },
        deployment: new DeploymentTransport.Service(ledger, keys.publicKey, async () => {
          await run(["/usr/bin/systemctl", "--user", "start", "--no-block", controllerUnit])
        }) })
      process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = executorSocket
      process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = tokenFile
      const runtime = RuntimeAccess.make(() => Effect.succeed({ action: "allow", scope: "session", trust: "full" }),
        () => Effect.succeed(root), undefined,
        (action, payload, context) => DeploymentAuthorization.issue(keys.privateKey, action, payload, context))
      requesterLease = await new UpdateBarrier.Barrier(barrier).admit()
      expect(await Effect.runPromise(runtime.deploymentSubmit(actor, input))).toMatchObject({ requestId })
      await Bun.sleep(500)
      expect(await readFile(composeFile, "utf8")).toContain(previousImage)
      expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
      await requesterLease.close()
      requesterLease = undefined
      let status = await new UpdateLedger.Store(ledger).status(requestId)
      for (let attempt = 0; attempt < 180 && status?.state !== "rolled-back" && status?.state !== "needs-manual-recovery"; attempt++) {
        await Bun.sleep(500)
        status = await new UpdateLedger.Store(ledger).status(requestId)
      }
      if (status?.state !== "rolled-back") throw new Error(JSON.stringify({ status,
        compose: await readFile(composeFile, "utf8"), observed: await layout.observe(["agent"]).catch((error) => String(error)) }))
      expect(await readFile(composeFile, "utf8")).toBe(JSON.stringify({ name: project, services: Object.fromEntries(["agent", "executor"].map((name) => [name, {
        image: previousImage, environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier },
        volumes: [{ type: "bind", source: barrier, target: barrier }],
      }])) }))
      expect(await readFile(settings, "utf8")).toBe("previous settings\n")
      expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(previousImage)
      expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
      expect(await Effect.runPromise(runtime.deploymentStatus(actor, requestId, "status")))
        .toMatchObject({ state: "rolled-back", request: { sessionID: actor.sessionID } })
    } finally {
      if (requesterLease) await requesterLease.close().catch(() => {})
      if (oldSocket === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
      else process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = oldSocket
      if (oldTokenFile === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
      else process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = oldTokenFile
      await executor?.close()
      await dockerRun(["compose", ...composeArgs, "down", "--remove-orphans"]).catch(() => {})
      if (controllerLinked) await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", controllerUnit], { stdout: "ignore", stderr: "ignore" }).exited
      if (linked) {
        await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", unit], { stdout: "ignore", stderr: "ignore" }).exited
      }
      if (linked || controllerLinked) await Bun.spawn(["/usr/bin/systemctl", "--user", "daemon-reload"], { stdout: "ignore", stderr: "ignore" }).exited
      await dockerRun(["image", "rm", retained, ...tags]).catch(() => {})
      await rm(root, { recursive: true, force: true })
    }
  }, 180_000,
)
