import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentAuthorization } from "../src/deployment-authorization"
import { DeploymentRelease } from "../src/deployment-release"
import { DeploymentSnapshot } from "../src/deployment-snapshot"
import { DeploymentTransport } from "../src/deployment-transport"
import { UpdateBarrier } from "../src/update-barrier"
import { UpdateControllerRunner } from "../src/update-controller-runner"
import { UpdateHostCompose } from "../src/update-host-compose"
import { UpdateHostDriver } from "../src/update-host-driver"
import { UpdateHostLayout } from "../src/update-host-layout"
import { UpdateHostPreflight } from "../src/update-host-preflight"
import { UpdateHostSystemd } from "../src/update-host-systemd"

test.skipIf(process.env.POSITRONIC_TEST_DOCKER_BARRIER !== "1" || process.env.POSITRONIC_TEST_SYSTEMD_FIXTURE !== "1")(
  "authorized host controller restores the retained previous Compose release when candidate health fails", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-host-rollback-"))
    const previousDir = await mkdtemp(join(root, "previous-")), candidateDir = await mkdtemp(join(root, "candidate-"))
    const snapshot = await mkdtemp(join(root, "snapshot-")), locks = await mkdtemp(join(root, "locks-"))
    const barrier = await mkdtemp(join(root, "barrier-")), ledger = await mkdtemp(join(root, "ledger-"))
    const id = crypto.randomUUID().replaceAll("-", ""), project = `p6rollback${id}`
    const unit = `positronic-p6-rollback-${id}.service`, retained = `positronic-update-retained/fixture:${id}`
    const tags = [`p6-rollback:${id}-old`, `p6-rollback:${id}-bad`]
    const docker = Bun.which("docker")!, composeFile = join(root, "compose.json"), unitFile = join(root, unit)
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
    const settings = join(root, "settings.json"), executable = join(root, "host-executable")
    let previousImage = "", candidateImage = "", linked = false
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
      await writeFile(composeFile, JSON.stringify({ name: project, services: { agent: { image: previousImage,
        environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier }, volumes: [{ type: "bind", source: barrier, target: barrier }] } } }))
      await writeFile(settings, "previous settings\n")
      await writeFile(executable, "previous executable\n")
      await writeFile(unitFile, `[Unit]\nDescription=P6 rollback fixture\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=${docker} compose ${composeArgs.join(" ")} up -d\nExecStop=${docker} compose ${composeArgs.join(" ")} down --remove-orphans\n`)
      await run(["/usr/bin/systemctl", "--user", "link", "--runtime", unitFile])
      linked = true
      await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
      await run(["/usr/bin/systemctl", "--user", "start", unit])
      const layout = new UpdateHostLayout.Compose({ docker, socket: "/var/run/docker.sock", file: composeFile,
        projectDirectory: root, barrierDirectory: barrier, services: ["agent"] })
      const preflight = new UpdateHostPreflight.Preflight({ candidateDirectory: candidateDir, snapshotDirectory: snapshot,
        docker, socket: "/var/run/docker.sock", retainedImage: retained, lockDirectory: locks })
      const previous = await DeploymentSnapshot.capture(snapshot, { "release.json": join(previousDir, "release.json"),
        "build-record.json": join(previousDir, "build-record.json"), "compose.json": composeFile, "settings.json": settings,
        "service.unit": unitFile, "host-executable": executable })
      let running = await layout.observe(["agent"])
      for (let attempt = 0; attempt < 30 && !running[0]?.states.some((state) => state.health === "healthy"); attempt++) {
        await Bun.sleep(500)
        running = await layout.observe(["agent"])
      }
      expect(running[0]?.imageIds).toContain(previousImage)
      expect(running[0]?.states.some((state) => state.health === "healthy")).toBe(true)
      await preflight.retain(previous)
      const candidate = await DeploymentRelease.verifiedCandidate(candidateDir)
      const request = { id: "rollback-fixture", sessionID: "fixture-session", target: "agent" as const, candidate, previous }
      const context = { requestId: request.id, sessionID: request.sessionID, target: request.target }
      const service = new DeploymentTransport.Service(ledger, keys.publicKey, async () => {})
      await service.execute("submit", DeploymentAuthorization.issue(keys.privateKey, "submit", request, context))
      await writeFile(publicKeyPath, keys.publicKey.export({ type: "spki", format: "pem" }), { mode: 0o600 })
      const lifecycle = new UpdateHostSystemd.Restore({ systemctl: "/usr/bin/systemctl", unit,
        controllerUnit: "positronic-update-controller.service", target: "agent" })
      const switcher = new UpdateHostCompose.Switch({ file: composeFile, barrierDirectory: barrier, services: ["agent"],
        releaseServices: ["agent"], preflight, layout, lifecycle })
      const observer = UpdateHostCompose.observer(layout, ["agent"], preflight)
      const driver = UpdateHostDriver.compose(barrier, preflight, layout, { "compose.json": composeFile, "settings.json": settings,
        "service.unit": unitFile, "host-executable": executable }, switcher, lifecycle, observer)
      const controller = await UpdateControllerRunner.create(ledger, publicKeyPath, driver)
      const status = await controller.once()
      if (status?.state !== "rolled-back") throw new Error(JSON.stringify({ status,
        compose: await readFile(composeFile, "utf8"), observed: await layout.observe(["agent"]).catch((error) => String(error)) }))
      expect(await readFile(composeFile, "utf8")).toBe(JSON.stringify({ name: project, services: { agent: { image: previousImage,
        environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier }, volumes: [{ type: "bind", source: barrier, target: barrier }] } } }))
      expect(await readFile(settings, "utf8")).toBe("previous settings\n")
      expect((await layout.observe(["agent"]))[0]?.imageIds).toContain(previousImage)
      expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
      expect((await service.execute("status", DeploymentAuthorization.issue(keys.privateKey, "status", context, context)))?.state).toBe("rolled-back")
    } finally {
      await dockerRun(["compose", ...composeArgs, "down", "--remove-orphans"]).catch(() => {})
      if (linked) {
        await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", unit], { stdout: "ignore", stderr: "ignore" }).exited
        await Bun.spawn(["/usr/bin/systemctl", "--user", "daemon-reload"], { stdout: "ignore", stderr: "ignore" }).exited
      }
      await dockerRun(["image", "rm", retained, ...tags]).catch(() => {})
      await rm(root, { recursive: true, force: true })
    }
  }, 180_000,
)
