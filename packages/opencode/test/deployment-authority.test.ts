import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { resolve } from "node:path"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentAuthorization } from "@positronic/mcp-docker/deployment-authorization"
import { DeploymentSchema } from "@positronic/mcp-docker/deployment-schema"
import { createPublicKey } from "node:crypto"
import { readFile, stat } from "node:fs/promises"

test("deployment signer consumes a process-bound private descriptor and signs the session claim", async () => {
  const keys = generateKeyPairSync("ed25519")
  const pem = keys.privateKey.export({ type: "pkcs8", format: "pem" })
  const frame = Buffer.alloc(4)
  frame.writeUInt32BE(Buffer.byteLength(pem))
  const module = resolve(import.meta.dir, "../src/positronic/runtime/deployment-authority.ts")
  const request = { id: "request", sessionID: "session", target: "agent", candidate: {
    imageId: `sha256:${"a".repeat(64)}`, buildRecord: `sha256:${"b".repeat(64)}`, version: "fixture",
  }, previous: { release: `sha256:${"c".repeat(64)}`, config: `sha256:${"d".repeat(64)}` } }
  const script = `import { DeploymentAuthority } from ${JSON.stringify(module)};
    const input = JSON.parse(process.argv[1]);
    const signed = DeploymentAuthority.signer('submit', input, { sessionID: input.sessionID, requestId: input.id, target: input.target });
    console.log(JSON.stringify({ signed, clean: !process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_FD && !process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_PID }));`
  const child = Bun.spawn(["/bin/sh", "-c", 'POSITRONIC_DEPLOYMENT_AUTHORITY_FD=0 POSITRONIC_DEPLOYMENT_AUTHORITY_PID=$$ exec "$@"', "fixture", process.execPath, "-e", script, JSON.stringify(request)],
    { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  child.stdin.write(frame)
  child.stdin.write(pem)
  child.stdin.end()
  const [exit, output, errors] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
  if (exit !== 0) throw new Error(errors)
  const result = JSON.parse(output)
  expect(result.clean).toBe(true)
  expect(DeploymentAuthorization.check(keys.publicKey, "submit", result.signed, DeploymentSchema.Request).input).toEqual(request)
  expect(() => DeploymentAuthorization.check(keys.publicKey, "status", result.signed, DeploymentSchema.Request)).toThrow()
  const stale = Bun.spawn([process.execPath, "-e", `import { DeploymentAuthority } from ${JSON.stringify(module)};
    console.log(JSON.stringify({ available: !!DeploymentAuthority.signer, clean: !process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_FD && !process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_PID }));`],
    { env: { ...process.env, POSITRONIC_DEPLOYMENT_AUTHORITY_FD: "0", POSITRONIC_DEPLOYMENT_AUTHORITY_PID: "0" }, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
  const [staleExit, staleOutput] = await Promise.all([stale.exited, new Response(stale.stdout).text()])
  expect(staleExit).toBe(0)
  expect(JSON.parse(staleOutput)).toEqual({ available: false, clean: true })
})

test("host launcher gives the signer a private descriptor without a shared key path", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-deployment-launch-"))
  try {
    const keys = generateKeyPairSync("ed25519")
    const path = join(directory, "key.pem")
    await writeFile(path, keys.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 })
    const module = resolve(import.meta.dir, "../src/positronic/runtime/deployment-authority.ts")
    const launcher = resolve(import.meta.dir, "../../../positronic/scripts/positronic-deployment-authority-launch.py")
    const script = `import { DeploymentAuthority } from ${JSON.stringify(module)};
      const input = {requestId:'request',sessionID:'session',target:'agent'};
      console.log(JSON.stringify(DeploymentAuthority.signer('status', input, input)));`
    const child = Bun.spawn(["python3", launcher, "--key", path, "--", process.execPath, "-e", script], { stdout: "pipe", stderr: "pipe" })
    const [exit, output, error] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
    if (exit !== 0) throw new Error(error)
    expect(DeploymentAuthorization.check(keys.publicKey, "status", JSON.parse(output), DeploymentSchema.Lookup).input).toEqual({ requestId: "request", sessionID: "session", target: "agent" })
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test("host launcher provisions one private authority pair on first launch", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-deployment-provision-"))
  try {
    const module = resolve(import.meta.dir, "../src/positronic/runtime/deployment-authority.ts")
    const launcher = resolve(import.meta.dir, "../../../positronic/scripts/positronic-deployment-authority-launch.py")
    const script = `import { DeploymentAuthority } from ${JSON.stringify(module)};
      const input = {requestId:'request',sessionID:'session',target:'executor'};
      console.log(JSON.stringify(DeploymentAuthority.signer('status', input, input)));`
    const command = ["python3", launcher, "--key-directory", directory, "--", process.execPath, "-e", script]
    const launch = async () => {
      const child = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" })
      const [exit, output, error] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
      if (exit !== 0) throw new Error(error)
      return JSON.parse(output)
    }
    const signed = await launch()
    const privateInfo = await stat(join(directory, "deployment-private.pem"))
    const publicInfo = await stat(join(directory, "deployment-public.pem"))
    expect(privateInfo.mode & 0o777).toBe(0o600)
    expect(publicInfo.mode & 0o777).toBe(0o600)
    const publicKey = createPublicKey(await readFile(join(directory, "deployment-public.pem")))
    expect(DeploymentAuthorization.check(publicKey, "status", signed, DeploymentSchema.Lookup).input)
      .toEqual({ requestId: "request", sessionID: "session", target: "executor" })
    expect(DeploymentAuthorization.check(publicKey, "status", await launch(), DeploymentSchema.Lookup).input)
      .toEqual({ requestId: "request", sessionID: "session", target: "executor" })
  } finally { await rm(directory, { recursive: true, force: true }) }
})
