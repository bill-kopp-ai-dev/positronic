import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentAuthorization } from "../src/deployment-authorization"
import { DeploymentRelease } from "../src/deployment-release"
import { DeploymentSnapshot } from "../src/deployment-snapshot"
import { UpdateBarrier } from "../src/update-barrier"
import { UpdateController } from "../src/update-controller"
import { UpdateHostDriver } from "../src/update-host-driver"
import { UpdateHostPreflight } from "../src/update-host-preflight"
import { UpdateHostLayout } from "../src/update-host-layout"
import { UpdateLedger } from "../src/update-ledger"

test.skipIf(process.env.POSITRONIC_TEST_DOCKER_BARRIER !== "1")("host driver verifies artifact and retained image identities before using the shared barrier", async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-host-driver-"))
  const release = await mkdtemp(join(root, "release-"))
  const snapshot = await mkdtemp(join(root, "snapshot-"))
  const ledger = await mkdtemp(join(root, "ledger-"))
  const docker = Bun.which("docker")!
  const retainedImage = `positronic-update-retained/fixture:${crypto.randomUUID().replaceAll("-", "")}`
  const fixtureImage = `positronic-p6-image:${crypto.randomUUID().replaceAll("-", "")}`
  let expectedImage = ""
  try {
    await writeFile(join(root, "Dockerfile"), 'FROM oven/bun:1.3.14-debian\nLABEL org.opencontainers.image.version="fixture" org.opencontainers.image.revision="fixture" io.positronic.source-tree="fixture"\n')
    const build = Bun.spawn([docker, "build", "--network", "none", "--pull=false", "-t", fixtureImage, root], { stdout: "ignore", stderr: "ignore" })
    expect(await build.exited).toBe(0)
    const inspect = Bun.spawn([docker, "image", "inspect", "--format", "{{.Id}}", fixtureImage], { stdout: "pipe", stderr: "pipe" })
    const [status, imageId] = await Promise.all([inspect.exited, new Response(inspect.stdout).text()])
    expect(status).toBe(0)
    const image = imageId.trim()
    expectedImage = image
    const record = JSON.stringify({ imageId: image, commit: "fixture", sourceTree: "fixture", arguments: { POSITRONIC_VERSION: "fixture" } })
    const manifest = JSON.stringify({ schemaVersion: 1, imageId: image, buildRecord: DeploymentRelease.digest(record), version: "fixture", sourceCommit: "fixture", sourceTree: "fixture" })
    await writeFile(join(release, "build-record.json"), record)
    await writeFile(join(release, "release.json"), manifest)
    const files = {
      "release.json": join(release, "release.json"), "build-record.json": join(release, "build-record.json"),
      "compose.json": join(release, "compose.json"), "settings.json": join(release, "settings.json"),
      "service.unit": join(release, "service.unit"), "host-executable": join(release, "host-executable"),
    }
    await Promise.all(["compose.json", "settings.json", "service.unit", "host-executable"].map((name) => writeFile(join(release, name), name)))
    const previous = await DeploymentSnapshot.capture(snapshot, files)
    const request = { id: "fixture", sessionID: "session", target: "agent" as const,
      candidate: { imageId: image, buildRecord: DeploymentRelease.digest(record), version: "fixture" }, previous }
    const preflight = new UpdateHostPreflight.Preflight({ candidateDirectory: release, snapshotDirectory: snapshot, docker, socket: "/var/run/docker.sock", retainedImage, lockDirectory: ledger })
    await preflight.retain(previous)
    await preflight.retain(previous)
    const list = Bun.spawn([docker, "image", "ls", "--no-trunc", "--format", "{{.ID}}"], { stdout: "pipe", stderr: "ignore" })
    const [listStatus, listed] = await Promise.all([list.exited, new Response(list.stdout).text()])
    expect(listStatus).toBe(0)
    const other = listed.split("\n").find((id) => /^sha256:[a-f0-9]{64}$/.test(id) && id !== image)
    if (other) {
      const tag = Bun.spawn([docker, "image", "tag", other, retainedImage], { stdout: "ignore", stderr: "ignore" })
      expect(await tag.exited).toBe(0)
      try {
        await expect(preflight.retain(previous)).rejects.toThrow("reference already used")
        await expect(preflight.check(request)).rejects.toThrow("previous image unavailable or changed")
      } finally {
        const reset = Bun.spawn([docker, "image", "tag", image, retainedImage], { stdout: "ignore", stderr: "ignore" })
        expect(await reset.exited).toBe(0)
      }
    }
    expect((await preflight.check(request)).previous.imageId).toBe(image)
    await expect(preflight.check({ ...request, candidate: { ...request.candidate, version: "other" } })).rejects.toThrow("candidate identity")
    const forged = JSON.stringify({ imageId: image, commit: "fixture", sourceTree: "fixture", arguments: { POSITRONIC_VERSION: "forged" } })
    try {
      await writeFile(join(release, "build-record.json"), forged)
      await writeFile(join(release, "release.json"), JSON.stringify(DeploymentRelease.manifestFromBuildRecord(Buffer.from(forged))))
      await expect(preflight.check({ ...request, candidate: { imageId: image, buildRecord: DeploymentRelease.digest(forged), version: "forged" } })).rejects.toThrow("image labels mismatch")
    } finally {
      await writeFile(join(release, "build-record.json"), record)
      await writeFile(join(release, "release.json"), manifest)
    }
    const changed = new UpdateHostPreflight.Preflight({ candidateDirectory: release, snapshotDirectory: snapshot, docker, socket: "/var/run/docker.sock", retainedImage: `positronic-update-retained/missing:${crypto.randomUUID().replaceAll("-", "")}`, lockDirectory: ledger })
    await expect(changed.check(request)).rejects.toThrow("inspection failed")
    const barrierDirectory = join(root, "barrier")
    const barrier = new UpdateBarrier.Barrier(barrierDirectory)
    const lease = await barrier.admit()
    const composeFile = join(root, "compose.json")
    const compose = { name: "p6-fixture", services: { agent: {
      image: fixtureImage, environment: { POSITRONIC_UPDATE_BARRIER_DIR: barrierDirectory },
      volumes: [{ type: "bind", source: barrierDirectory, target: barrierDirectory }],
    } } }
    await writeFile(composeFile, JSON.stringify(compose))
    const layout = new UpdateHostLayout.Compose({ docker, socket: "/var/run/docker.sock", file: composeFile,
      projectDirectory: root, barrierDirectory, services: ["agent"] })
    const keys = generateKeyPairSync("ed25519")
    const store = new UpdateLedger.Store(ledger)
    await store.submitAuthorized(DeploymentAuthorization.issue(keys.privateKey, "submit", request, { sessionID: request.sessionID, requestId: request.id, target: request.target }), keys.publicKey)
    const targets = { "compose.json": files["compose.json"], "settings.json": files["settings.json"],
      "service.unit": files["service.unit"], "host-executable": files["host-executable"] }
    class Effects {
      switches = 0
      async preflight() { return true }
      async switchRelease() { this.switches++ }
      async observe() { return "candidate" as const }
      async healthy() { return true }
      async restore(_request: unknown, restoreFiles: () => Promise<void>) { await restoreFiles() }
    }
    const effects = new Effects()
    const driver = UpdateHostDriver.bind(barrierDirectory, preflight, layout, targets, effects)
    const controller = new UpdateController.Controller(ledger, driver, keys.publicKey)
    expect((await controller.run(request.id))?.state).toBe("admitted")
    expect(effects.switches).toBe(0)
    await writeFile(composeFile, JSON.stringify({ ...compose, services: { agent: { ...compose.services.agent, environment: {} } } }))
    await expect(driver.switchRelease(request)).rejects.toThrow("no shared update barrier")
    expect(effects.switches).toBe(0)
    await writeFile(composeFile, JSON.stringify(compose))
    await lease.close()
    expect((await controller.run(request.id))?.state).toBe("succeeded")
    expect(effects.switches).toBe(1)
    await writeFile(targets["settings.json"], "candidate settings")
    await driver.restore(request)
    expect(await readFile(targets["settings.json"], "utf8")).toBe("settings.json")
    await writeFile(join(snapshot, "settings.json"), "tampered")
    await expect(preflight.check(request)).rejects.toThrow("artifact mismatch")
    await expect(driver.switchRelease(request)).rejects.toThrow("artifact mismatch")
    await expect(driver.restore(request)).rejects.toThrow("artifact mismatch")
    expect(effects.switches).toBe(1)
  } finally {
    const lookup = Bun.spawn([docker, "image", "inspect", "--format", "{{.Id}}", retainedImage], { stdout: "pipe", stderr: "ignore" })
    const [status, found] = await Promise.all([lookup.exited, new Response(lookup.stdout).text()])
    if (status === 0 && found.trim() === expectedImage) {
      const remove = Bun.spawn([docker, "image", "rm", retainedImage], { stdout: "ignore", stderr: "ignore" })
      expect(await remove.exited).toBe(0)
    }
    const fixtureLookup = Bun.spawn([docker, "image", "inspect", "--format", "{{.Id}}", fixtureImage], { stdout: "pipe", stderr: "ignore" })
    const [fixtureStatus, fixtureFound] = await Promise.all([fixtureLookup.exited, new Response(fixtureLookup.stdout).text()])
    if (fixtureStatus === 0 && (!expectedImage || fixtureFound.trim() === expectedImage)) {
      const remove = Bun.spawn([docker, "image", "rm", fixtureImage], { stdout: "ignore", stderr: "ignore" })
      expect(await remove.exited).toBe(0)
    }
    await rm(root, { recursive: true, force: true })
  }
}, 30_000)
