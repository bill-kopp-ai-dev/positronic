import { afterAll, expect } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { Effect } from "effect"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { Database } from "@opencode-ai/core/database/database"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { EventV2Bridge } from "../src/event-v2-bridge"
import { Agent } from "../src/agent/agent"
import { Session } from "../src/session/session"
import { MessageID, PartID } from "../src/session/schema"
import { Truncate } from "../src/tool/truncate"
import { Tool } from "../src/tool/tool"
import { DeploymentSubmitTool, DeploymentStatusTool } from "../src/tool/deployment"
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
    const sessions = yield* Session.Service
    const context = yield* Effect.context<Session.Service | Agent.Service | Truncate.Service>()
    yield* Effect.promise(async () => {
      const root = await mkdtemp(join(tmpdir(), "positronic-host-rollback-"))
      const previousDir = await mkdtemp(join(root, "previous-")),
        candidateDir = await mkdtemp(join(root, "candidate-"))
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
      let previousImage = "",
        candidateImage = "",
        linked = false
      let controllerLinked = false
      let executorLinked = false
      let executor: Awaited<ReturnType<typeof startExecutor>> | undefined
      let requesterLease: Awaited<ReturnType<UpdateBarrier.Barrier["admit"]>> | undefined
      const oldSocket = process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
      const oldTokenFile = process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
      try {
        for (const [index, tag] of tags.entries()) {
          const health = index === 0 ? "process.exit(0)" : "process.exit(1)"
          await writeFile(
            join(root, "Dockerfile"),
            `FROM oven/bun:1.3.14-debian\nLABEL org.opencontainers.image.version="v${index}" org.opencontainers.image.revision="fixture" io.positronic.source-tree="tree${index}"\nHEALTHCHECK --start-period=0s --interval=1s --timeout=1s --retries=1 CMD ["bun","-e","${health}"]\nCMD ["bun","-e","setInterval(() => {}, 1000)"]\n`,
          )
          await dockerRun(["build", "--network", "none", "--pull=false", "-t", tag, root])
        }
        previousImage = await dockerRun(["image", "inspect", "--format", "{{.Id}}", tags[0]!])
        candidateImage = await dockerRun(["image", "inspect", "--format", "{{.Id}}", tags[1]!])
        for (const [index, directory] of [previousDir, candidateDir].entries()) {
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
                  environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier },
                  volumes: [{ type: "bind", source: barrier, target: barrier }],
                },
              ]),
            ),
          }),
        )
        await writeFile(settings, "previous settings\n")
        await writeFile(executable, "#!/bin/sh\nexec /usr/bin/sleep infinity\n", { mode: 0o700 })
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
          systemctl: "/usr/bin/systemctl",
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
          `[Unit]\nDescription=P6 independent controller fixture\n[Service]\nType=oneshot\nEnvironment=POSITRONIC_UPDATE_CONTROLLER_CONFIG=${controllerConfigPath}\nExecStart=${process.execPath} ${controllerMain}\n`,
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
        const input = { target: "agent" as const, candidate, previous }
        await writeFile(tokenFile, token, { mode: 0o600 })
        executor = await startExecutor({
          socket: executorSocket,
          token,
          commands: [],
          paths: { home: root, projects: root, source: { home: "env", projects: "env" } },
          deployment: new DeploymentTransport.Service(ledger, keys.publicKey, async () => {
            await run(["/usr/bin/systemctl", "--user", "start", "--no-block", controllerUnit])
          }),
        })
        process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = executorSocket
        process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = tokenFile
        const runtime = RuntimeAccess.make(
          () => Effect.succeed({ action: "allow", scope: "session", trust: "full" }),
          () => Effect.succeed(root),
          undefined,
          (action, payload, context) => DeploymentAuthorization.issue(keys.privateKey, action, payload, context),
        )
        const runEffect = <A, E>(effect: Effect.Effect<A, E, Session.Service | Agent.Service | Truncate.Service>) =>
          Effect.runPromise(effect.pipe(Effect.provide(context)))
        const session = await runEffect(sessions.create({ title: "P6 controller restart fixture" }))
        const model = { providerID: ProviderV2.ID.make("test"), modelID: ModelV2.ID.make("test") }
        const user = await runEffect(
          sessions.updateMessage({
            id: MessageID.ascending(),
            sessionID: session.id,
            role: "user",
            agent: "build",
            model,
            time: { created: Date.now() },
          }),
        )
        const messageID = MessageID.ascending()
        await runEffect(
          sessions.updateMessage({
            id: messageID,
            sessionID: session.id,
            role: "assistant",
            parentID: user.id,
            mode: "build",
            agent: "build",
            cost: 0,
            path: { cwd: root, root },
            tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
            modelID: model.modelID,
            providerID: model.providerID,
            time: { created: Date.now() },
          }),
        )
        const callID = "p6-deployment-call"
        await runEffect(
          sessions.updatePart({
            id: PartID.ascending(),
            sessionID: session.id,
            messageID,
            type: "tool",
            tool: "deployment_submit",
            callID,
            state: { status: "running", input, time: { start: Date.now() } },
          }),
        )
        const { Database } = await import("bun:sqlite")
        const sqlite = new Database(sessionDatabase, { readonly: true })
        try {
          const row = sqlite
            .query<{ data: string }, [string]>("select data from part where message_id = ?")
            .get(messageID)
          expect(row && JSON.parse(row.data)).toMatchObject({
            type: "tool",
            tool: "deployment_submit",
            callID,
            state: { input },
          })
        } finally {
          sqlite.close()
        }
        const requestId = RuntimeContracts.requestId(session.id, { messageID, callID })
        const toolContext = {
          sessionID: session.id,
          messageID,
          callID,
          agent: "build",
          abort: new AbortController().signal,
          messages: [],
          metadata: () => Effect.void,
          ask: () => Effect.void,
        }
        const submit = await runEffect(
          DeploymentSubmitTool.pipe(Effect.provideService(RuntimeAccess.Service, runtime), Effect.flatMap(Tool.init)),
        )
        const statusTool = await runEffect(
          DeploymentStatusTool.pipe(Effect.provideService(RuntimeAccess.Service, runtime), Effect.flatMap(Tool.init)),
        )
        requesterLease = await new UpdateBarrier.Barrier(barrier).admit()
        expect(JSON.parse((await runEffect(submit.execute(input, toolContext))).output)).toMatchObject({ requestId })
        const barrierDeadline = Date.now() + 30_000
        while (!(await new UpdateBarrier.Barrier(barrier).isClosed()) && Date.now() < barrierDeadline) {
          const entry = await new UpdateLedger.Store(ledger).status(requestId)
          if (entry && ["cancelled", "needs-manual-recovery"].includes(entry.state))
            throw new Error(`controller stopped before barrier admission: ${JSON.stringify(entry)}`)
          await Bun.sleep(50)
        }
        expect(await readFile(composeFile, "utf8")).toContain(previousImage)
        expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
        await run(["/usr/bin/systemctl", "--user", "stop", controllerUnit])
        expect((await new UpdateLedger.Store(ledger).status(requestId))?.state).toBe("admitted")
        expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(true)
        expect(
          JSON.parse((await runEffect(statusTool.execute({ requestId, action: "reconcile" }, toolContext))).output),
        ).toMatchObject({ requestId, state: "admitted" })
        expect(JSON.parse((await runEffect(submit.execute(input, toolContext))).output)).toMatchObject({
          requestId,
          state: "admitted",
        })
        expect(await readFile(composeFile, "utf8")).toContain(previousImage)
        await requesterLease.close()
        requesterLease = undefined
        let status = await new UpdateLedger.Store(ledger).status(requestId)
        for (
          let attempt = 0;
          attempt < 180 && status?.state !== "rolled-back" && status?.state !== "needs-manual-recovery";
          attempt++
        ) {
          await Bun.sleep(500)
          status = await new UpdateLedger.Store(ledger).status(requestId)
        }
        if (status?.state !== "rolled-back")
          throw new Error(
            JSON.stringify({
              status,
              compose: await readFile(composeFile, "utf8"),
              observed: await layout.observe(["agent"]).catch((error) => String(error)),
            }),
          )
        expect(await readFile(composeFile, "utf8")).toBe(
          JSON.stringify({
            name: project,
            services: Object.fromEntries(
              ["agent", "executor"].map((name) => [
                name,
                {
                  image: previousImage,
                  environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier },
                  volumes: [{ type: "bind", source: barrier, target: barrier }],
                },
              ]),
            ),
          }),
        )
        expect(await readFile(settings, "utf8")).toBe("previous settings\n")
        expect(await readFile(dropIn, "utf8")).toBe(`[Service]\nEnvironment=POSITRONIC_FIXTURE_SETTINGS=${settings}\n`)
        expect(
          await run(["/usr/bin/systemctl", "--user", "show", executorUnit, "--property=ActiveState", "--value"]),
        ).toBe("active")
        expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(previousImage)
        expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
        expect((await new UpdateLedger.Store(ledger).intents(requestId)).map((intent) => intent.effect)).toEqual([
          "switch",
          "restore",
        ])
        expect(
          JSON.parse((await runEffect(statusTool.execute({ requestId, action: "status" }, toolContext))).output),
        ).toMatchObject({
          state: "rolled-back",
          request: { sessionID: session.id },
        })
      } finally {
        if (requesterLease) await requesterLease.close().catch(() => {})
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
