import { expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentRelease } from "../src/deployment-release"
import { DeploymentSnapshot } from "../src/deployment-snapshot"

test("private previous-release snapshot verifies every retained artifact and detects tampering", async () => {
  const source = await mkdtemp(join(tmpdir(), "positronic-release-source-"))
  const snapshot = await mkdtemp(join(tmpdir(), "positronic-release-snapshot-"))
  const historical = await mkdtemp(join(tmpdir(), "positronic-release-historical-"))
  try {
    const imageId = `sha256:${"a".repeat(64)}`
    const record = JSON.stringify({ imageId, commit: "abc", sourceTree: "tree", arguments: { POSITRONIC_VERSION: "1.0" } })
    await writeFile(join(source, "build-record.json"), record)
    await writeFile(join(source, "release.json"), JSON.stringify({ schemaVersion: 1, imageId, buildRecord: DeploymentRelease.digest(record), version: "1.0", sourceCommit: "abc", sourceTree: "tree" }))
    const sources = {
      "release.json": join(source, "release.json"), "build-record.json": join(source, "build-record.json"),
      "compose.json": join(source, "compose.json"), "settings.json": join(source, "settings.json"),
      "service.unit": join(source, "service.unit"), "host-executable": join(source, "host-executable"),
    }
    await Promise.all(["compose.json", "settings.json", "service.unit", "host-executable"].map((name) => writeFile(join(source, name), name)))
    await chmod(sources["host-executable"], 0o700)
    const identity = await DeploymentSnapshot.capture(snapshot, sources)
    const historicalIdentity = await DeploymentSnapshot.capture(historical, {
      "build-record.json": sources["build-record.json"], "compose.json": sources["compose.json"],
      "settings.json": sources["settings.json"], "service.unit": sources["service.unit"],
      "host-executable": sources["host-executable"],
    })
    expect((await DeploymentSnapshot.verify(historical, historicalIdentity)).imageId).toBe(imageId)
    expect(JSON.parse(await readFile(join(historical, "release.json"), "utf8")).buildRecord).toBe(DeploymentRelease.digest(record))
    const verified = await DeploymentSnapshot.verify(snapshot, identity)
    expect(verified.imageId).toBe(imageId)
    expect(verified.modes["host-executable"]).toBe(0o700)
    expect(await readFile(join(snapshot, "compose.json"), "utf8")).toBe("compose.json")
    await writeFile(join(source, "compose.json"), "changed source")
    expect((await DeploymentSnapshot.verify(snapshot, identity)).imageId).toBe(imageId)
    const targets = {
      "compose.json": sources["compose.json"], "settings.json": sources["settings.json"],
      "service.unit": sources["service.unit"], "host-executable": sources["host-executable"],
    }
    await DeploymentSnapshot.restore(snapshot, identity, targets)
    expect(await readFile(targets["compose.json"], "utf8")).toBe("compose.json")
    expect((await Bun.file(targets["host-executable"]).stat()).mode & 0o777).toBe(0o700)
    await writeFile(targets["compose.json"], "candidate")
    await rm(targets["service.unit"])
    await symlink(targets["settings.json"], targets["service.unit"])
    await expect(DeploymentSnapshot.restore(snapshot, identity, targets)).rejects.toThrow("unsafe restore target")
    expect(await readFile(targets["compose.json"], "utf8")).toBe("candidate")
    await rm(targets["service.unit"])
    await writeFile(targets["service.unit"], "candidate unit")
    await writeFile(join(snapshot, "settings.json"), "tampered")
    await expect(DeploymentSnapshot.verify(snapshot, identity)).rejects.toThrow("artifact mismatch")
    await expect(DeploymentSnapshot.restore(snapshot, identity, targets)).rejects.toThrow("artifact mismatch")
    expect(await readFile(targets["compose.json"], "utf8")).toBe("candidate")
    await rm(join(snapshot, "settings.json"))
    await symlink(join(source, "settings.json"), join(snapshot, "settings.json"))
    await expect(DeploymentSnapshot.verify(snapshot, identity)).rejects.toThrow()
    await expect(DeploymentSnapshot.capture(snapshot, sources)).rejects.toThrow("empty")
  } finally {
    await rm(source, { recursive: true, force: true })
    await rm(snapshot, { recursive: true, force: true })
    await rm(historical, { recursive: true, force: true })
  }
})
