import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { PolicyBootstrap } from "../src/policy-bootstrap"
import { RuntimePolicy } from "../src/runtime-policy"

test("bootstrap uses a fixed compatible target, records before delivery and never retransmits to the same boot", async () => {
  const root = await mkdtemp(join(tmpdir(), "policy-bootstrap-"))
  const directory = join(root, "private")
  const bin = join(root, "bin")
  await mkdir(directory, { mode: 0o700 })
  await mkdir(bin)
  const keys = generateKeyPairSync("ed25519")
  const keyFile = join(directory, "authority.pem")
  const publicFile = join(directory, "authority.pub")
  await writeFile(keyFile, keys.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 })
  await writeFile(publicFile, keys.publicKey.export({ type: "spki", format: "pem" }), { mode: 0o600 })
  expect((await RuntimePolicy.loadPublicKey(publicFile, directory)).asymmetricKeyType).toBe("ed25519")
  await expect(RuntimePolicy.loadPublicKey(publicFile, bin)).rejects.toMatchObject({ code: "policy-denied" })
  const metadata = {
    Id: "a".repeat(64),
    State: { Running: true, StartedAt: "boot-one" },
    Config: {
      OpenStdin: true,
      Tty: false,
      User: String(process.getuid!()),
      Env: ["POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD=0"],
      Labels: { "io.positronic.policy-authority": "ed25519-fd-v1" },
    },
  }
  const inspection = join(root, "inspection.json")
  const deliveries = join(root, "deliveries")
  await writeFile(inspection, JSON.stringify([metadata]))
  // Real child processes: inspect fixture then consume a frame, only after its durable admission exists.
  await writeFile(
    join(bin, "docker"),
    `#!/usr/bin/python3
import json,sys,struct
from pathlib import Path
root=Path(${JSON.stringify(root)})
if sys.argv[1:3]==['container','inspect']:
 print((root/'inspection.json').read_text());sys.exit(0)
assert sys.argv[1:4]==['attach','--sig-proxy=false','--no-stdin=false']
assert (root/'private/authority-delivery.json').exists()
length=struct.unpack('>I',sys.stdin.buffer.read(4))[0]
key=sys.stdin.buffer.read(length)
assert key.startswith(b'-----BEGIN PRIVATE KEY-----')
with (root/'deliveries').open('a') as f:f.write('delivered\\n')
`,
    { mode: 0o700 },
  )
  const previousPath = process.env.PATH
  process.env.PATH = `${bin}:${previousPath}`
  const options = { directory, container: "fixture-agent", keyFile, publicKey: keys.publicKey }
  const delivery = await PolicyBootstrap.Delivery.open(options)
  await (async () => {
    await delivery.tick()
    expect(await readFile(deliveries, "utf8")).toBe("delivered\n")
    await delivery.tick()
    const reopened = await PolicyBootstrap.Delivery.open(options)
    await reopened.tick()
    expect(await readFile(deliveries, "utf8")).toBe("delivered\n")
    metadata.State.StartedAt = "boot-two"
    await writeFile(inspection, JSON.stringify([metadata]))
    await reopened.tick()
    expect(await readFile(deliveries, "utf8")).toBe("delivered\ndelivered\n")
    metadata.State.StartedAt = "boot-three"
    metadata.Config.Tty = true
    await writeFile(inspection, JSON.stringify([metadata]))
    await reopened.tick()
    expect(await readFile(deliveries, "utf8")).toBe("delivered\ndelivered\n")
    expect(await readFile(join(directory, "authority-delivery.json"), "utf8")).not.toContain("PRIVATE KEY")
    await reopened.close()
    await chmod(keyFile, 0o644)
    await expect(PolicyBootstrap.Delivery.open(options)).rejects.toMatchObject({ code: "policy-denied" })
  })().finally(async () => {
    await delivery.close()
    if (previousPath === undefined) delete process.env.PATH
    else process.env.PATH = previousPath
    await rm(root, { recursive: true, force: true })
  })
})
