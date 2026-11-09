import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { RuntimePolicyAuthorization } from "@positronic/mcp-docker/runtime-policy-authorization"
import { RuntimePolicySchema } from "@positronic/mcp-docker/runtime-policy-schema"

for (const stdin of [false, true])
  test(`trusted launcher consumes signing authority before tools start (stdin=${stdin})`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "policy-authority-"))
    const keys = generateKeyPairSync("ed25519")
    const file = join(directory, "authority.pem")
    await writeFile(file, keys.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 })
    const module = resolve(import.meta.dir, "../src/positronic/runtime/policy-authority.ts")
    const launcher = resolve(import.meta.dir, "../../../positronic/scripts/positronic-policy-authority-launch.py")
    const selection = {
      version: 1 as const,
      family: "maintenance" as const,
      scope: "project" as const,
      project: "fixture",
      target: "canonical",
    }
    const childCode = `import { RuntimePolicyAuthority } from ${JSON.stringify(module)}; console.log(JSON.stringify({ unavailable: !RuntimePolicyAuthority.signer, input: await Bun.stdin.text() }));`
    const code = `import { RuntimePolicyAuthority } from ${JSON.stringify(module)};
    const selection = ${JSON.stringify(selection)};
    const envelope = RuntimePolicyAuthority.signer("get", selection, { sessionID:"ses_fixture", requestId:"a".repeat(64), selection });
    const child = Bun.spawn([process.execPath, "-e", ${JSON.stringify(childCode)}], {stdin:"pipe", stdout:"pipe"});
    child.stdin.write("tool-input"); child.stdin.end();
    const output = await new Response(child.stdout).text(); await child.exited;
    console.log(JSON.stringify({envelope, child:output.trim(), removed:!process.env.POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD}));`
    await (async () => {
      const child = Bun.spawn(
        ["python3", launcher, "--key", file, ...(stdin ? ["--stdin"] : []), "--", process.execPath, "-e", code],
        { stdout: "pipe", stderr: "pipe" },
      )
      const [out, err, status] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ])
      expect({ status, err }).toEqual({ status: 0, err: "" })
      const result = JSON.parse(out)
      expect(JSON.parse(result.child)).toEqual({ unavailable: true, input: "tool-input" })
      expect(result.removed).toBe(true)
      expect(
        RuntimePolicyAuthorization.check(keys.publicKey, "get", result.envelope, RuntimePolicySchema.Selection).input,
      ).toEqual(selection)
      expect(out).not.toContain("PRIVATE KEY")
    })().finally(() => rm(directory, { recursive: true, force: true }))
  })

test("framed OCI startup authority accepts segmented delivery without waiting for stdin EOF", async () => {
  const keys = generateKeyPairSync("ed25519")
  const module = resolve(import.meta.dir, "../src/positronic/runtime/policy-authority.ts")
  const code = `import { RuntimePolicyAuthority } from ${JSON.stringify(module)}; console.log(!!RuntimePolicyAuthority.signer)`
  const key = Buffer.from(keys.privateKey.export({ type: "pkcs8", format: "pem" }))
  const frame = Buffer.alloc(4)
  frame.writeUInt32BE(key.length)
  const child = Bun.spawn(
    [
      "/bin/sh",
      "-c",
      'export POSITRONIC_RUNTIME_POLICY_AUTHORITY_PID=$$; exec "$@"',
      "authority-test",
      process.execPath,
      "-e",
      code,
    ],
    {
      env: { ...process.env, POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD: "0" },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      timeout: 5000,
    },
  )
  child.stdin.write(frame)
  await child.stdin.flush()
  // Actual segmented transport, not a readiness sleep: payload must be read after the independent header.
  await Bun.sleep(40)
  child.stdin.write(key)
  await child.stdin.flush()
  const [out, err, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  child.stdin.end()
  key.fill(0)
  expect({ status, err, out: out.trim() }).toEqual({ status: 0, err: "", out: "true" })
})
