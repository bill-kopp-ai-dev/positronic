import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentRelease } from "../src/deployment-release"
import { DeploymentSnapshot } from "../src/deployment-snapshot"
import { UpdateHostLayout } from "../src/update-host-layout"
import { UpdateHostPreflight } from "../src/update-host-preflight"
import { UpdateHostPrevious } from "../src/update-host-previous"

test.skipIf(process.env.POSITRONIC_TEST_DOCKER_BARRIER !== "1")(
  "captures and retains the healthy running Compose release by immutable image identity",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-previous-release-"))
    const previousDir = await mkdtemp(join(root, "previous-"))
    const candidateDir = await mkdtemp(join(root, "candidate-"))
    const snapshot = await mkdtemp(join(root, "snapshot-"))
    const locks = await mkdtemp(join(root, "locks-"))
    const barrier = await mkdtemp(join(root, "barrier-"))
    const id = crypto.randomUUID().replaceAll("-", "")
    const project = `p6previous${id}`
    const retained = `positronic-update-retained/fixture:${id}`
    const docker = Bun.which("docker")!
    const composeFile = join(root, "compose.json")
    const command = async (args: string[]) => {
      const child = Bun.spawn([docker, ...args], { stdout: "pipe", stderr: "pipe" })
      const [exit, output, error] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ])
      if (exit !== 0) throw new Error(`previous release fixture failed: ${error}`)
      return output.trim()
    }
    let imageId = ""
    try {
      await writeFile(
        join(root, "Dockerfile"),
        `FROM oven/bun:1.3.14-debian\nLABEL org.opencontainers.image.version="fixture" org.opencontainers.image.revision="fixture" io.positronic.source-tree="fixture-tree"\nHEALTHCHECK --interval=1s --timeout=1s --retries=8 CMD ["bun","-e","process.exit(0)"]\nCMD ["bun","-e","setInterval(() => {}, 1000)"]\n`,
      )
      await command(["build", "--network", "none", "--pull=false", "-t", `p6-previous:${id}`, root])
      imageId = await command(["image", "inspect", "--format", "{{.Id}}", `p6-previous:${id}`])
      const record = JSON.stringify({
        imageId,
        commit: "fixture",
        sourceTree: "fixture-tree",
        arguments: { POSITRONIC_VERSION: "fixture" },
      })
      await writeFile(join(previousDir, "build-record.json"), record)
      await writeFile(
        join(previousDir, "release.json"),
        JSON.stringify(DeploymentRelease.manifestFromBuildRecord(Buffer.from(record))),
      )
      const compose = {
        name: project,
        services: {
          agent: {
            image: imageId,
            environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrier },
            volumes: [{ type: "bind", source: barrier, target: barrier }],
          },
        },
      }
      await writeFile(composeFile, JSON.stringify(compose))
      const settings = join(root, "settings.json"),
        service = join(root, "service.unit"),
        executable = join(root, "host-executable")
      for (const path of [settings, service, executable]) await writeFile(path, "fixture")
      const layout = new UpdateHostLayout.Compose({
        docker,
        socket: "/var/run/docker.sock",
        file: composeFile,
        projectDirectory: root,
        barrierDirectory: barrier,
        services: ["agent"],
      })
      await layout.check()
      await command(["compose", "--project-directory", root, "--file", composeFile, "up", "-d"])
      for (let attempt = 0; attempt < 30; attempt++) {
        const running = await layout.observe(["agent"])
        if (running[0]?.imageIds[0] === imageId && running[0].states[0]?.health === "healthy") break
        await Bun.sleep(500)
      }
      const preflight = new UpdateHostPreflight.Preflight({
        candidateDirectory: candidateDir,
        snapshotDirectory: snapshot,
        docker,
        socket: "/var/run/docker.sock",
        retainedImage: retained,
        lockDirectory: locks,
      })
      const sources = {
        "release.json": join(previousDir, "release.json"),
        "build-record.json": join(previousDir, "build-record.json"),
        "compose.json": composeFile,
        "settings.json": settings,
        "service.unit": service,
        "host-executable": executable,
      }
      const previous = await UpdateHostPrevious.capture(preflight, layout, ["agent"], sources)
      expect((await DeploymentSnapshot.verify(snapshot, previous)).imageId).toBe(imageId)
      expect(await command(["image", "inspect", "--format", "{{.Id}}", retained])).toBe(imageId)
      expect(JSON.parse(await readFile(composeFile, "utf8")).services.agent.image).toBe(imageId)
      const raceSnapshot = await mkdtemp(join(root, "race-snapshot-"))
      const racePreflight = new UpdateHostPreflight.Preflight({
        candidateDirectory: candidateDir,
        snapshotDirectory: raceSnapshot,
        docker,
        socket: "/var/run/docker.sock",
        retainedImage: retained,
        lockDirectory: locks,
      })
      let observations = 0
      await expect(
        UpdateHostPrevious.capture(racePreflight, layout, ["agent"], sources, async () => {
          await layout.check()
          observations++
          if (observations === 2) await writeFile(settings, "changed during capture")
          return `sha256:${"a".repeat(64)}`
        }),
      ).rejects.toThrow("changed during capture")
    } finally {
      await command(["compose", "--project-directory", root, "--file", composeFile, "down", "--remove-orphans"]).catch(
        () => {},
      )
      if (imageId) {
        await command(["image", "rm", retained, imageId]).catch(() => {})
      }
      await rm(root, { recursive: true, force: true })
    }
  },
  120_000,
)
