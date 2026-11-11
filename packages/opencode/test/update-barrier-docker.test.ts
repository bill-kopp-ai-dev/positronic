import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { UpdateBarrier } from "@positronic/mcp-docker/update-barrier"

test.skipIf(process.env.POSITRONIC_TEST_DOCKER_BARRIER !== "1")("host and container share the same barrier and lease inode", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-barrier-namespace-"))
  const root = resolve(import.meta.dir, "../../..")
  const script = `import { Effect } from "effect";
    import { SessionAdmission } from "@opencode-ai/core/session/admission";
    import { UpdateAdmission } from ${JSON.stringify(join(root, "packages/opencode/src/positronic/runtime/update-admission.ts"))};
    await Effect.runPromise(Effect.gen(function* () {
      const admission = yield* SessionAdmission.Service;
      const lease = yield* admission.acquire('fixture-session');
      console.log('ready'); yield* Effect.promise(() => Bun.stdin.stream().getReader().read());
      yield* lease.release;
    }).pipe(Effect.provide(UpdateAdmission.layer(process.argv[1]))));`
  const child = Bun.spawn(["docker", "run", "--rm", "-i", "--network", "none", "--user", `${process.getuid!()}:${process.getgid!()}`,
    "--mount", `type=bind,src=${directory},dst=${directory}`,
    "--mount", `type=bind,src=${root},dst=${root},readonly`,
    "--workdir", join(root, "packages/opencode"),
    "--entrypoint", "bun", "oven/bun:1.3.14-debian", "-e", script, directory],
    { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  try {
    const output = new TextDecoder().decode((await child.stdout.getReader().read()).value)
    if (!output.includes("ready")) throw new Error(`container failed: ${await new Response(child.stderr).text()}`)
    const barrier = new UpdateBarrier.Barrier(directory)
    await barrier.install("request")
    expect(await barrier.requesterReleased("request")).toBe(false)
    await expect(barrier.admit()).rejects.toBeInstanceOf(UpdateBarrier.Closed)
    child.stdin.write("stop\n")
    await child.stdin.flush()
    child.stdin.end()
    expect(await child.exited).toBe(0)
    expect(await new UpdateBarrier.Barrier(directory).requesterReleased("request")).toBe(true)
    await barrier.release("request")
  } finally {
    child.stdin.end()
    await child.exited
    await rm(directory, { recursive: true, force: true })
  }
}, 60_000)
