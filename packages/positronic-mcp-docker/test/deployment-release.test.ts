import { expect, test } from "bun:test"
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentRelease } from "../src/deployment-release"

test("candidate identity is derived from the exact build record and manifest", async () => {
  const directory = await mkdtemp(join(tmpdir(), "deployment-release-"))
  try {
    const record = JSON.stringify({ imageId: `sha256:${"a".repeat(64)}`, commit: "abc", sourceTree: "def", arguments: { POSITRONIC_VERSION: "1.0" } })
    const manifest = { schemaVersion: 1 as const, imageId: `sha256:${"a".repeat(64)}`, buildRecord: DeploymentRelease.digest(record), version: "1.0", sourceCommit: "abc", sourceTree: "def" }
    expect(DeploymentRelease.manifestFromBuildRecord(Buffer.from(record))).toEqual(manifest)
    expect(() => DeploymentRelease.manifestFromBuildRecord(Buffer.from('{"imageId":"invalid"}'))).toThrow()
    await writeFile(join(directory, "build-record.json"), record)
    await writeFile(join(directory, "release.json"), JSON.stringify(manifest))
    expect(await DeploymentRelease.verifiedCandidate(directory)).toEqual({ imageId: manifest.imageId, buildRecord: manifest.buildRecord, version: manifest.version })
    await writeFile(join(directory, "build-record.json"), record + " ")
    await expect(DeploymentRelease.verifiedCandidate(directory)).rejects.toThrow("mismatch")
    await rm(join(directory, "release.json"))
    await symlink(join(directory, "build-record.json"), join(directory, "release.json"))
    await expect(DeploymentRelease.verifiedCandidate(directory)).rejects.toThrow()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
