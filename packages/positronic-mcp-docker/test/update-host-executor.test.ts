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
import { UpdateHostExecutor } from "../src/update-host-executor"
import { UpdateHostExecutorDriver } from "../src/update-host-executor-driver"
import { UpdateHostPreflight } from "../src/update-host-preflight"
import { UpdateHostSystemd } from "../src/update-host-systemd"

const digest = (bytes: Uint8Array) => `sha256:${new Bun.CryptoHasher("sha256").update(bytes).digest("hex")}`

/** Two standalone executables with distinct identities, as the host executor is. */
async function compile(root: string, name: string, marker: string, exit?: number) {
  const source = join(root, `${name}.ts`)
  await writeFile(
    source,
    exit === undefined
      ? `console.log(${JSON.stringify(marker)})\nsetInterval(() => {}, 1000)\n`
      : `console.log(${JSON.stringify(marker)})\nprocess.exit(${exit})\n`,
  )
  const output = join(root, name)
  const child = Bun.spawn([process.execPath, "build", source, "--compile", "--outfile", output], {
    stdout: "pipe",
    stderr: "pipe",
  })
  const [code, , error] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  if (code !== 0) throw new Error(`executor fixture build failed: ${error}`)
  return output
}

test.skipIf(process.env.POSITRONIC_TEST_SYSTEMD_FIXTURE !== "1")(
  "executor target installs the candidate executable, observes the running binary and restores the previous one",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-host-executor-"))
    const candidateDir = await mkdtemp(join(root, "candidate-"))
    const snapshot = await mkdtemp(join(root, "snapshot-"))
    const locks = await mkdtemp(join(root, "locks-"))
    const barrier = await mkdtemp(join(root, "barrier-"))
    const ledger = await mkdtemp(join(root, "ledger-"))
    const id = crypto.randomUUID().replaceAll("-", "")
    const unit = `positronic-p6-executor-${id}.service`
    const unitFile = join(root, unit)
    const installed = join(root, "host-executable")
    const keys = generateKeyPairSync("ed25519")
    const publicKeyPath = join(root, "public.pem")
    let linked = false
    const run = async (args: string[]) => {
      const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" })
      const [exit, output, error] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ])
      if (exit !== 0) throw new Error(`executor fixture failed: ${error}`)
      return output.trim()
    }
    try {
      const previousArtifact = await compile(root, "previous-executable", "previous")
      const candidateArtifact = await compile(root, "candidate-executable", "candidate")
      await Bun.$`cp ${previousArtifact} ${installed}`.quiet()
      const previousBytes = await readFile(installed)
      const candidateBytes = await readFile(candidateArtifact)
      expect(digest(previousBytes)).not.toBe(digest(candidateBytes))
      const imageId = `sha256:${"a".repeat(64)}`
      const record = JSON.stringify({
        imageId,
        commit: "fixture",
        sourceTree: "tree0",
        arguments: { POSITRONIC_VERSION: "v0" },
        hostExecutor: { digest: digest(candidateBytes), version: "v0" },
      })
      await writeFile(join(candidateDir, "build-record.json"), record)
      await writeFile(
        join(candidateDir, "release.json"),
        JSON.stringify(DeploymentRelease.manifestFromBuildRecord(Buffer.from(record))),
      )
      await writeFile(
        unitFile,
        `[Unit]\nDescription=P6 executor fixture\n[Service]\nType=simple\nExecStart=${installed}\n`,
      )
      await run(["/usr/bin/systemd-analyze", "--user", "verify", unitFile])
      await run(["/usr/bin/systemctl", "--user", "link", "--runtime", unitFile])
      linked = true
      await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
      await run(["/usr/bin/systemctl", "--user", "start", unit])
      const lifecycle = new UpdateHostSystemd.Restore({
        systemctl: "/usr/bin/systemctl",
        unit,
        target: "executor",
        controllerUnit: "positronic-update-controller.service",
      })
      const composeFile = join(root, "compose.json")
      await writeFile(composeFile, JSON.stringify({ name: `p6executor${id}`, services: {} }))
      const previous = await DeploymentSnapshot.capture(snapshot, {
        "release.json": join(candidateDir, "release.json"),
        "build-record.json": join(candidateDir, "build-record.json"),
        "compose.json": composeFile,
        "host-executable": installed,
      })
      expect((await DeploymentSnapshot.verify(snapshot, previous)).files["host-executable"]).toBe(digest(previousBytes))
      const host = new UpdateHostExecutor.Host({
        artifact: candidateArtifact,
        installed,
        unit,
        snapshotDirectory: snapshot,
        retained: "host-executable",
        lifecycle,
      })
      const candidate = DeploymentRelease.candidate(await DeploymentRelease.verifiedManifest(candidateDir))
      expect(candidate.hostExecutor?.digest).toBe(digest(candidateBytes))
      const request = {
        id: "executor-fixture",
        sessionID: "fixture-session",
        target: "executor" as const,
        candidate,
        previous,
      }
      const context = { requestId: request.id, sessionID: request.sessionID, target: request.target }
      await new DeploymentTransport.Service(ledger, keys.publicKey, async () => {}).execute(
        "submit",
        DeploymentAuthorization.issue(keys.privateKey, "submit", request, context),
      )
      await writeFile(publicKeyPath, keys.publicKey.export({ type: "spki", format: "pem" }), { mode: 0o600 })
      const preflight = new UpdateHostPreflight.Preflight({
        candidateDirectory: candidateDir,
        snapshotDirectory: snapshot,
        docker: "/usr/bin/docker",
        socket: "/var/run/docker.sock",
        retainedImage: `positronic-update-retained/fixture:${id}`,
        lockDirectory: locks,
      })
      const driver = UpdateHostExecutorDriver.compose(barrier, host, preflight, async () => {})
      const controller = await UpdateControllerRunner.create(ledger, publicKeyPath, driver)
      const status = await controller.once()
      expect(status?.state).toBe("succeeded")
      // The installed bytes are the candidate bytes and the unit runs them.
      expect(digest(await readFile(installed))).toBe(digest(candidateBytes))
      expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)

      // A second request whose candidate fails health restores the previous
      // executable and leaves the unit running it.
      const failingArtifact = await compile(root, "failing-executable", "failing", 1)
      const failingBytes = await readFile(failingArtifact)
      const failingRecord = JSON.stringify({
        imageId,
        commit: "fixture",
        sourceTree: "tree1",
        arguments: { POSITRONIC_VERSION: "v1" },
        hostExecutor: { digest: digest(failingBytes), version: "v1" },
      })
      const failingDir = await mkdtemp(join(root, "failing-"))
      await writeFile(join(failingDir, "build-record.json"), failingRecord)
      await writeFile(
        join(failingDir, "release.json"),
        JSON.stringify(DeploymentRelease.manifestFromBuildRecord(Buffer.from(failingRecord))),
      )
      const failingHost = new UpdateHostExecutor.Host({
        artifact: failingArtifact,
        installed,
        unit,
        snapshotDirectory: snapshot,
        retained: "host-executable",
        lifecycle,
      })
      const failingPreflight = new UpdateHostPreflight.Preflight({
        candidateDirectory: failingDir,
        snapshotDirectory: snapshot,
        docker: "/usr/bin/docker",
        socket: "/var/run/docker.sock",
        retainedImage: `positronic-update-retained/fixture:${id}`,
        lockDirectory: locks,
      })
      const failingRequest = {
        id: "executor-rollback",
        sessionID: "fixture-session",
        target: "executor" as const,
        candidate: DeploymentRelease.candidate(await DeploymentRelease.verifiedManifest(failingDir)),
        previous,
      }
      const failingContext = {
        requestId: failingRequest.id,
        sessionID: failingRequest.sessionID,
        target: failingRequest.target,
      }
      const failingLedger = await mkdtemp(join(root, "ledger-failing-"))
      await new DeploymentTransport.Service(failingLedger, keys.publicKey, async () => {}).execute(
        "submit",
        DeploymentAuthorization.issue(keys.privateKey, "submit", failingRequest, failingContext),
      )
      const failingController = await UpdateControllerRunner.create(
        failingLedger,
        publicKeyPath,
        UpdateHostExecutorDriver.compose(barrier, failingHost, failingPreflight, async () => {}),
      )
      const failingStatus = await failingController.once()
      expect(failingStatus?.state).toBe("rolled-back")
      // The previous executable is restored byte for byte and the unit runs it.
      expect(digest(await readFile(installed))).toBe(digest(previousBytes))
      expect(await new UpdateBarrier.Barrier(barrier).isClosed()).toBe(false)
    } finally {
      await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", unit], {
        stdout: "ignore",
        stderr: "ignore",
      }).exited
      if (linked)
        await Bun.spawn(["/usr/bin/systemctl", "--user", "daemon-reload"], { stdout: "ignore", stderr: "ignore" })
          .exited
      await rm(root, { recursive: true, force: true })
    }
  },
  180_000,
)
