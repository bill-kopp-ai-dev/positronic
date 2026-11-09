import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Schema } from "effect"
import { ImageReference } from "../src/image-reference"
import { MaintenanceJobs } from "../src/maintenance"
import { ManagedServers } from "../src/managed"
import { RuntimeImageSchema } from "../src/runtime-image-schema"
import { RuntimeClient } from "../src/runtime-client"

const identity = {
  imageId: `sha256:${"a".repeat(64)}`,
  configDigest: `sha256:${"b".repeat(64)}`,
  manifestDigest: `sha256:${"a".repeat(64)}`,
  manifestMediaType: "application/vnd.oci.image.manifest.v1+json" as const,
}
const base: typeof RuntimeImageSchema.LocalBase.Type = {
  ...identity,
  jobId: "c".repeat(64),
  imageName: "docker.io/positronic-build/fixture:base",
  localReference: `docker.io/positronic-build/fixture:base@${identity.manifestDigest}`,
  platform: "linux/amd64",
  scanSha256: "d".repeat(64),
  sbomSha256: "e".repeat(64),
  gate: ["HIGH", "CRITICAL"],
}

test("metadata distinguishes config/manifest and rejects absent, mismatched, indexed and excessive descriptors", () => {
  const metadata = {
    "containerimage.digest": identity.manifestDigest,
    "containerimage.config.digest": identity.configDigest,
    "containerimage.descriptor": { digest: identity.manifestDigest, mediaType: identity.manifestMediaType },
  }
  expect(ImageReference.metadata(JSON.stringify(metadata))["containerimage.config.digest"]).toBe(identity.configDigest)
  for (const raw of [
    "{}",
    "not JSON",
    JSON.stringify({ ...metadata, "containerimage.digest": identity.configDigest }),
    JSON.stringify({
      ...metadata,
      "containerimage.descriptor": {
        digest: identity.manifestDigest,
        mediaType: "application/vnd.oci.image.index.v1+json",
      },
    }),
    JSON.stringify({ ...metadata, private: "x".repeat(65536) }),
  ])
    expect(() => ImageReference.metadata(raw)).toThrow("image-identity-unverified")
})

test("local Dockerfile mode checks literal stages and COPY sources and rejects unverifiable resolution", () => {
  ImageReference.validateDockerfile(
    `FROM ${base.localReference} AS base\nCOPY value /value\nFROM scratch\nCOPY --from=base /value /value\nCOPY --from=0 /value /another\n`,
    [base],
  )
  for (const text of [
    `ARG BASE=${base.localReference}\nFROM \u0024{BASE}\n`,
    `FROM ${base.localReference}\nFROM unauthorized:latest\n`,
    `# syntax=docker/dockerfile:1\nFROM ${base.localReference}\n`,
    `FROM ${base.localReference}\nRUN --network=default true\n`,
    `FROM ${base.localReference}\nRUN --mount=from=unauthorized true\n`,
    `FROM ${base.localReference}\nADD https://example.invalid/file /file\n`,
    `FROM ${base.localReference}\nCOPY --from=unauthorized /x /x\n`,
    `FROM ${base.localReference}\nFROM 0\n`,
    "FROM scratch\n",
    `FROM ${base.localReference}\nRUN echo <<EOF\nhello\nEOF\n`,
  ])
    expect(() => ImageReference.validateDockerfile(text, [base])).toThrow("local-base-invalid")
})

async function fixture(real = false) {
  const directory = await mkdtemp(join(tmpdir(), "positronic-image-reference-"))
  const home = join(directory, "home")
  const source = join(directory, "source")
  const bin = join(directory, "bin")
  await Promise.all([mkdir(home), mkdir(source), mkdir(bin)])
  for (const args of [
    ["init", "-q"],
    [
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "--allow-empty",
      "-qm",
      "fixture",
    ],
  ])
    expect(await Bun.spawn(["git", "-C", source, ...args], { stdout: "ignore", stderr: "ignore" }).exited).toBe(0)
  await writeFile(join(source, "Dockerfile"), "FROM scratch\nCOPY marker /marker\n")
  await writeFile(join(source, "marker"), `producer-${directory}`)
  await writeFile(join(source, ".dockerignore"), "")
  if (!real)
    await writeFile(
      join(bin, "docker"),
      `#!${process.execPath}\n${await readFile(join(import.meta.dir, "fixtures/image-reference-docker.ts"), "utf8")}`,
      { mode: 0o700 },
    )
  // This fixture proves identity/lifecycle. Vulnerability enforcement has separate tests and live qualification.
  await writeFile(
    join(bin, "trivy"),
    '#!/bin/sh\nif [ "$1" = --version ]; then echo "Version: fixture"; elif [ "$5" = json ]; then echo \'{"Results":[]}\'; else echo \'{"bomFormat":"CycloneDX"}\'; fi\n',
    { mode: 0o700 },
  )
  const policy: MaintenanceJobs.Policy = {
    stateDirectory: join(directory, "state"),
    recipes: [
      {
        project: "fixture",
        id: "producer",
        hostRoot: source,
        agentRoot: source,
        dockerfile: "Dockerfile",
        platform: "linux/amd64",
        network: "none",
        buildArgs: {},
        timeoutMs: 20000,
        maxFiles: 100,
        maxBytes: 1000000,
        rejectSeverities: [],
      },
    ],
  }
  const managed = new ManagedServers({ home, projects: directory, source: { home: "env", projects: "env" } })
  const configuration = { policy }
  const previousPath = process.env.PATH
  process.env.PATH = `${bin}:${previousPath}`
  const jobs = await MaintenanceJobs.Maintenance.open(policy, managed, home, async () => configuration.policy)
  const build = async (requestId: string, recipe = "producer") =>
    jobs.submit({ project: "fixture", recipe, directory: source, sessionID: "fixture", requestId })
  const settle = async (id: string) => {
    const deadline = Date.now() + 25000
    while (["queued", "running"].includes(jobs.status(id).state)) {
      if (Date.now() > deadline) throw new Error("job timeout")
      await Bun.sleep(10)
    }
    return jobs.status(id)
  }
  return {
    directory,
    source,
    home,
    bin,
    get policy() {
      return configuration.policy
    },
    jobs,
    managed,
    build,
    settle,
    setRecipes(recipes: MaintenanceJobs.Policy["recipes"]) {
      configuration.policy = { ...configuration.policy, recipes }
    },
    async [Symbol.asyncDispose]() {
      await jobs.close()
      process.env.PATH = previousPath
      await rm(directory, { recursive: true, force: true })
    },
  }
}

test("named output reaches public schema, retries exactly and removes only its tag with durable recovery", async () => {
  await using f = await fixture()
  const first = await f.settle((await f.build("first")).id)
  expect(first).toMatchObject({ ...identity, state: "succeeded", imageResolution: "verified" })
  expect(first.localReference).toBe(`${first.imageName}@${first.manifestDigest}`)
  expect(first.imageName).toMatch(/^docker.io\/positronic-build\/[a-f0-9]{64}:[a-f0-9]{64}$/)
  expect(Schema.decodeUnknownSync(RuntimeClient.ImageJob)(first)).toMatchObject({
    ...identity,
    imageResolution: "verified",
  })
  expect((await f.build("first")).id).toBe(first.id)
  expect(JSON.stringify(first)).not.toContain("SYNTHETIC_PRIVATE_TOKEN")
  const second = await f.settle((await f.build("second")).id)
  expect(second.imageName).not.toBe(first.imageName)
  const removed = await f.jobs.remove(first.id)
  expect(removed).toMatchObject({
    state: "completed",
    referenceRemoved: true,
    contentRemoved: false,
    imageName: first.imageName,
    manifestDigest: first.manifestDigest,
  })
  expect(await f.jobs.remove(first.id)).toEqual(removed)
  await f.jobs.close()
  const reopened = await MaintenanceJobs.Maintenance.open(f.policy, f.managed, f.home)
  expect(await reopened.remove(first.id)).toEqual(removed)
  expect(await reopened.remove(second.id)).toMatchObject({
    state: "completed",
    referenceRemoved: true,
    contentRemoved: true,
  })
  await reopened.close()
  const commands: string[][] = await Bun.file(join(f.policy.stateDirectory, "fake-commands.json")).json()
  expect(commands.filter((args) => args[0] === "buildx" && args[1] === "build")).toHaveLength(2)
  expect(commands.filter((args) => args[0] === "image" && args[1] === "rm")).toHaveLength(2)
})

test("base receipts are frozen; missing or retargeted declared base fails before a second build", async () => {
  await using f = await fixture()
  const producer = await f.settle((await f.build("base")).id)
  f.setRecipes([...f.policy.recipes, { ...f.policy.recipes[0], id: "consumer", localBases: [producer.id] }])
  await writeFile(join(f.source, "Dockerfile"), `FROM ${producer.localReference}\nCOPY marker /child\n`)
  const good = await f.settle((await f.build("good", "consumer")).id)
  expect(good).toMatchObject({
    state: "succeeded",
    localBases: [{ jobId: producer.id, localReference: producer.localReference, gate: [] }],
  })
  await f.jobs.remove(producer.id)
  const failed = await f.settle((await f.build("missing", "consumer")).id)
  expect(failed).toMatchObject({
    state: "failed",
    code: "base-unavailable",
    phase: "bases",
    diagnostic: { reason: "base-unavailable", expectedReference: producer.localReference },
    localBases: [{ jobId: producer.id }],
  })
  const images = await Bun.file(join(f.policy.stateDirectory, "fake-images.json")).json()
  images[producer.imageName!] = {
    ...identity,
    hasOnBuild: false,
    platform: "linux/amd64",
    configDigest: `sha256:${"e".repeat(64)}`,
  }
  await Bun.write(join(f.policy.stateDirectory, "fake-images.json"), JSON.stringify(images))
  const divergent = await f.settle((await f.build("changed", "consumer")).id)
  expect(divergent).toMatchObject({ state: "failed", code: "base-unavailable" })
  await expect(f.jobs.remove(producer.id)).resolves.toMatchObject({ state: "completed" })
  expect(
    (await Bun.file(join(f.policy.stateDirectory, "fake-commands.json")).json()).filter(
      (args: string[]) => args[0] === "buildx" && args[1] === "build",
    ),
  ).toHaveLength(2)
})

test("report-only is not a blocking gate and another project's producer grants no access", async () => {
  await using f = await fixture()
  const producer = await f.settle((await f.build("base")).id)
  f.setRecipes([
    ...f.policy.recipes,
    { ...f.policy.recipes[0], id: "consumer", localBases: [producer.id], rejectSeverities: ["HIGH"] },
  ])
  await expect(f.build("gate", "consumer")).rejects.toMatchObject({ code: "base-gate-insufficient" })
  f.setRecipes(
    f.policy.recipes.map((recipe) =>
      recipe.id === "consumer" ? { ...recipe, rejectSeverities: [], project: "other" } : recipe,
    ),
  )
  await expect(
    f.jobs.submit({
      project: "other",
      recipe: "consumer",
      directory: f.source,
      sessionID: "fixture",
      requestId: "foreign",
    }),
  ).rejects.toMatchObject({ code: "policy-denied" })
})

test("uncertain removal is observed without replay, and partial build recovery never rebuilds", async () => {
  await using f = await fixture()
  const producer = await f.settle((await f.build("base")).id)
  await Bun.write(join(f.policy.stateDirectory, "deny-remove"), "1")
  expect(await f.jobs.remove(producer.id)).toMatchObject({
    state: "uncertain",
    referenceRemoved: false,
    contentRemoved: false,
  })
  await rm(join(f.policy.stateDirectory, "deny-remove"))
  expect(await f.jobs.remove(producer.id)).toMatchObject({ state: "uncertain" })
  await Bun.write(join(f.policy.stateDirectory, "fake-images.json"), "{}")
  expect(await f.jobs.remove(producer.id)).toMatchObject({ state: "completed", contentRemoved: true })
  await Bun.write(join(f.policy.stateDirectory, "fail-build"), "1")
  const partial = await f.settle((await f.build("partial")).id)
  expect(partial).toMatchObject({ state: "failed", imageId: identity.imageId, imageResolution: "verified" })
  await expect(f.jobs.authorize(partial.id)).rejects.toMatchObject({ code: "policy-denied" })
  await f.jobs.close()
  const file = join(f.policy.stateDirectory, partial.id, "receipt.json")
  const receipt = await Bun.file(file).json()
  await Bun.write(file, JSON.stringify({ ...receipt, state: "running", phase: "build", imageResolution: "pending" }))
  const reopened = await MaintenanceJobs.Maintenance.open(f.policy, f.managed, f.home)
  expect(reopened.status(partial.id)).toMatchObject({
    state: "interrupted",
    code: "executor-restarted-result-uncertain",
    imageResolution: "verified",
  })
  expect(
    (
      await reopened.submit({
        project: "fixture",
        recipe: "producer",
        directory: f.source,
        sessionID: "fixture",
        requestId: "partial",
      })
    ).state,
  ).toBe("interrupted")
  await reopened.close()
  const commands: string[][] = await Bun.file(join(f.policy.stateDirectory, "fake-commands.json")).json()
  expect(commands.filter((args) => args[0] === "image" && args[1] === "rm")).toHaveLength(1)
  expect(commands.filter((args) => args[0] === "buildx" && args[1] === "build")).toHaveLength(2)
})

test("invalid metadata retains partial output but cannot complete or authorize it", async () => {
  await using f = await fixture()
  await Bun.write(join(f.policy.stateDirectory, "bad-metadata"), "1")
  const partial = await f.settle((await f.build("bad-metadata")).id)
  expect(partial).toMatchObject({
    state: "failed",
    code: "image-identity-unverified",
    imageId: identity.imageId,
    imageResolution: "unverified",
  })
  expect(partial.localReference).toBeUndefined()
  await expect(f.jobs.authorize(partial.id)).rejects.toMatchObject({ code: "policy-denied" })
  expect(await f.jobs.remove(partial.id)).toMatchObject({ state: "completed", referenceRemoved: true })
})

test("active consumers protect bases; cancellation leaves recoverable output and no perpetual lease", async () => {
  await using f = await fixture()
  const producer = await f.settle((await f.build("base")).id)
  f.setRecipes([...f.policy.recipes, { ...f.policy.recipes[0], id: "consumer", localBases: [producer.id] }])
  await writeFile(join(f.source, "Dockerfile"), `FROM ${producer.localReference}\nCOPY marker /child\n`)
  await Bun.write(join(f.policy.stateDirectory, "hold-build"), "1")
  const consumer = await f.build("active", "consumer")
  await expect(f.jobs.remove(producer.id)).rejects.toMatchObject({ code: "policy-denied" })
  await f.jobs.cancel(consumer.id)
  await f.jobs.close()
  const reopened = await MaintenanceJobs.Maintenance.open(f.policy, f.managed, f.home)
  expect(await reopened.remove(producer.id)).toMatchObject({ state: "completed", referenceRemoved: true })
  await reopened.close()
})

test.skipIf(process.env.POSITRONIC_TEST_DOCKER !== "1")(
  "real Engine builds a named producer and consumes its manifest with a fresh child snapshot",
  async () => {
    await using f = await fixture(true)
    const first = await f.settle((await f.build("base")).id)
    expect(first).toMatchObject({ state: "succeeded", imageResolution: "verified" })
    expect(first.configDigest).not.toBe(first.manifestDigest)
    f.setRecipes([...f.policy.recipes, { ...f.policy.recipes[0], id: "consumer", localBases: [first.id] }])
    await writeFile(join(f.source, "Dockerfile"), `FROM ${first.localReference}\nCOPY marker /unique-${first.id}\n`)
    const child = await f.settle((await f.build("child", "consumer")).id)
    expect(child).toMatchObject({ state: "succeeded", imageResolution: "verified", localBases: [{ jobId: first.id }] })
    expect(child.manifestDigest).not.toBe(first.manifestDigest)
    expect(await f.jobs.remove(child.id)).toMatchObject({ state: "completed", referenceRemoved: true })
    expect(await f.jobs.remove(first.id)).toMatchObject({ state: "completed", referenceRemoved: true })
  },
  60000,
)
