import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentAuthorization } from "../src/deployment-authorization"
import { DeploymentTransport } from "../src/deployment-transport"
import { UpdateBarrier } from "../src/update-barrier"

test("signed request survives controller restart and waits for requester process lease", async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-authorized-process-"))
  const ledger = join(root, "ledger")
  const barrierDirectory = join(root, "barrier")
  const key = generateKeyPairSync("ed25519")
  const publicKey = join(root, "public.pem")
  const marker = join(root, "switch")
  const request = { id: "first", sessionID: "session", target: "agent" as const,
    candidate: { imageId: `sha256:${"a".repeat(64)}`, buildRecord: `sha256:${"b".repeat(64)}`, version: "fixture" },
    previous: { release: `sha256:${"c".repeat(64)}`, config: `sha256:${"d".repeat(64)}` } }
  const context = { requestId: request.id, sessionID: request.sessionID, target: request.target }
  const modulePath = join(import.meta.dir, "../src")
  const requesterScript = `import { UpdateBarrier } from ${JSON.stringify(join(modulePath, "update-barrier.ts"))};
    const lease = await new UpdateBarrier.Barrier(process.argv[1]).admit();
    console.log('ready'); await Bun.stdin.stream().getReader().read(); await lease.close();`
  const controllerScript = `import { readFile, writeFile } from 'node:fs/promises';
    import { UpdateControllerRunner } from ${JSON.stringify(join(modulePath, "update-controller-runner.ts"))};
    import { UpdateHostBarrier } from ${JSON.stringify(join(modulePath, "update-host-barrier.ts"))};
    const driver = UpdateHostBarrier.bind(process.argv[2], {
      preflight: async () => true, switchRelease: async () => writeFile(process.argv[4], 'switched'),
      observe: async () => { try { await readFile(process.argv[4]); return 'candidate' } catch { return 'previous' } },
      healthy: async () => true, restore: async () => {},
    });
    const controller = await UpdateControllerRunner.create(process.argv[1], process.argv[3], driver);
    const result = process.argv[5] === 'serve' ? await controller.serve(50) : await controller.once();
    console.log(JSON.stringify(result));`
  const requester = Bun.spawn([process.execPath, "-e", requesterScript, barrierDirectory], { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  const startController = (mode = "once") => {
    const child = Bun.spawn([process.execPath, "-e", controllerScript, ledger, barrierDirectory, publicKey, marker, mode], { stdout: "pipe", stderr: "pipe" })
    return {
      child,
      result: (async () => {
        const [exit, output, errors] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
        if (exit !== 0) throw new Error(`controller fixture failed: ${errors}`)
        return JSON.parse(output) as { state: string }
      })(),
    }
  }
  const runController = async () => startController().result
  try {
    await writeFile(publicKey, key.publicKey.export({ type: "spki", format: "pem" }))
    expect(new TextDecoder().decode((await requester.stdout.getReader().read()).value)).toContain("ready")
    const service = new DeploymentTransport.Service(ledger, key.publicKey, async () => {})
    const submit = DeploymentAuthorization.issue(key.privateKey, "submit", request, context)
    expect(await service.execute("submit", submit)).toMatchObject({ state: "awaiting-barrier" })
    expect((await runController()).state).toBe("admitted")
    expect(await new UpdateBarrier.Barrier(barrierDirectory).requesterReleased(request.id)).toBe(false)
    const competing = { ...request, id: "second" }
    await expect(service.execute("submit", DeploymentAuthorization.issue(key.privateKey, "submit", competing, { ...context, requestId: competing.id }))).rejects.toThrow()
    await expect(readFile(marker)).rejects.toThrow()
    const servingController = startController("serve")
    await Bun.sleep(150)
    await expect(readFile(marker)).rejects.toThrow()
    requester.stdin.write("done\n")
    requester.stdin.end()
    expect(await requester.exited).toBe(0)
    expect((await servingController.result).state).toBe("succeeded")
    expect(await readFile(marker, "utf8")).toBe("switched")
    expect(await service.execute("status", DeploymentAuthorization.issue(key.privateKey, "status", context, context))).toMatchObject({ state: "succeeded" })
  } finally {
    requester.stdin.end()
    if (requester.exitCode === null) requester.kill()
    await requester.exited
    await rm(root, { recursive: true, force: true })
  }
}, 30_000)
