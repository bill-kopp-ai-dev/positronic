import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentRelease } from "../src/deployment-release"
import { DeploymentSnapshot } from "../src/deployment-snapshot"
import { UpdateHostCompose } from "../src/update-host-compose"
import { UpdateHostLayout } from "../src/update-host-layout"
import { UpdateHostPreflight } from "../src/update-host-preflight"
import { UpdateHostSystemd } from "../src/update-host-systemd"
import { UpdateHostDriver } from "../src/update-host-driver"

test.skipIf(process.env.POSITRONIC_TEST_DOCKER_BARRIER !== "1" || process.env.POSITRONIC_TEST_SYSTEMD_FIXTURE !== "1")(
  "switches only the selected image while a transient fixture unit is stopped", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-compose-switch-"))
    const previousDir = await mkdtemp(join(root, "previous-"))
    const candidateDir = await mkdtemp(join(root, "candidate-"))
    const snapshot = await mkdtemp(join(root, "snapshot-"))
    const locks = await mkdtemp(join(root, "locks-"))
    const barrier = await mkdtemp(join(root, "barrier-"))
    const id = crypto.randomUUID().replaceAll("-", "")
    const unit = `positronic-p6-compose-${id}.service`
    const images = [`positronic-p6-switch:${id}-old`, `positronic-p6-switch:${id}-new`]
    const retainedImage = `positronic-update-retained/fixture:${id}`
    const docker = Bun.which("docker")!
    const command = async (args: string[]) => {
      const child = Bun.spawn([docker, ...args], { stdout: "pipe", stderr: "pipe" })
      const [exit, output, error] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
      if (exit !== 0) throw new Error(`docker fixture failed: ${error}`)
      return output.trim()
    }
    try {
      const imageIds: string[] = []
      for (const [index, tag] of images.entries()) {
        await writeFile(join(root, "Dockerfile"), `FROM oven/bun:1.3.14-debian\nLABEL org.opencontainers.image.version="v${index}" org.opencontainers.image.revision="fixture" io.positronic.source-tree="tree${index}"\n`)
        await command(["build", "--network", "none", "--pull=false", "-t", tag, root])
        imageIds.push(await command(["image", "inspect", "--format", "{{.Id}}", tag]))
      }
      for (const [index, dir] of [previousDir, candidateDir].entries()) {
        const record = JSON.stringify({ imageId: imageIds[index], commit: "fixture", sourceTree: `tree${index}`, arguments: { POSITRONIC_VERSION: `v${index}` } })
        await writeFile(join(dir, "build-record.json"), record)
        await writeFile(join(dir, "release.json"), JSON.stringify(DeploymentRelease.manifestFromBuildRecord(Buffer.from(record))))
      }
      const composeFile = join(root, "compose.json")
      const compose = { name: `p6${id}`, services: { agent: { image: imageIds[0], environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier },
        volumes: [{ type: "bind", source: barrier, target: barrier }] } } }
      await writeFile(composeFile, JSON.stringify(compose))
      const settings = join(root, "settings.json"), service = join(root, "service.unit"), executable = join(root, "host-executable")
      for (const path of [settings, service, executable]) await writeFile(path, "fixture")
      const previous = await DeploymentSnapshot.capture(snapshot, { "release.json": join(previousDir, "release.json"),
        "build-record.json": join(previousDir, "build-record.json"), "compose.json": composeFile,
        "settings.json": settings, "service.unit": service, "host-executable": executable })
      const candidate = await DeploymentRelease.verifiedCandidate(candidateDir)
      const request = { id: "fixture", sessionID: "session", target: "agent" as const, candidate, previous }
      const preflight = new UpdateHostPreflight.Preflight({ candidateDirectory: candidateDir, snapshotDirectory: snapshot, docker,
        socket: "/var/run/docker.sock", retainedImage, lockDirectory: locks })
      await preflight.retain(previous)
      const layout = new UpdateHostLayout.Compose({ docker, socket: "/var/run/docker.sock", file: composeFile, projectDirectory: root,
        barrierDirectory: barrier, services: ["agent"] })
      const start = Bun.spawn(["/usr/bin/systemd-run", "--user", `--unit=${unit}`, "--property=Type=oneshot", "--property=RemainAfterExit=yes", "/usr/bin/true"], { stdout: "ignore", stderr: "pipe" })
      const [started, error] = await Promise.all([start.exited, new Response(start.stderr).text()])
      if (started !== 0) throw new Error(`systemd fixture failed: ${error}`)
      const lifecycle = new UpdateHostSystemd.Restore({ systemctl: "/usr/bin/systemctl", unit, controllerUnit: "positronic-update-controller.service", target: "agent" })
      const switcher = new UpdateHostCompose.Switch({ file: composeFile, barrierDirectory: barrier, services: ["agent"], releaseServices: ["agent"], preflight, layout, lifecycle })
      const driver = UpdateHostDriver.compose(barrier, preflight, layout, { "compose.json": composeFile, "settings.json": settings,
        "service.unit": service, "host-executable": executable }, switcher, lifecycle,
        { preflight: async () => true, observe: async () => "unknown", healthy: async () => false })
      // Transient systemd units disappear at daemon-reload; the durable controller must reconcile the incomplete restart.
      await expect(driver.switchRelease(request)).rejects.toThrow("systemd user operation failed")
      expect(JSON.parse(await readFile(composeFile, "utf8")).services.agent.image).toBe(imageIds[1])
      expect((await DeploymentSnapshot.verify(snapshot, previous)).imageId).toBe(imageIds[0])
    } finally {
      const stop = Bun.spawn(["/usr/bin/systemctl", "--user", "stop", unit], { stdout: "ignore", stderr: "ignore" })
      await stop.exited
      for (const tag of [retainedImage, ...images]) {
        const remove = Bun.spawn([docker, "image", "rm", tag], { stdout: "ignore", stderr: "ignore" })
        await remove.exited
      }
      await rm(root, { recursive: true, force: true })
    }
  }, 60_000,
)
