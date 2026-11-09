import { createPrivateKey, createPublicKey, type KeyObject } from "node:crypto"
import { constants } from "node:fs"
import { lstat, open, realpath, rename } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { RuntimePolicySchema } from "./runtime-policy-schema"

export * as PolicyBootstrap from "./policy-bootstrap"

const Stamp = Schema.Struct({ container: Schema.String, startedAt: Schema.String })
const Inspection = Schema.Array(
  Schema.Struct({
    Id: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
    State: Schema.Struct({ Running: Schema.Boolean, StartedAt: Schema.String }),
    Config: Schema.Struct({
      OpenStdin: Schema.Boolean,
      Tty: Schema.Boolean,
      User: Schema.String,
      Env: Schema.Array(Schema.String),
      Labels: Schema.NullOr(Schema.Record(Schema.String, Schema.String)),
    }),
  }),
)

/** Executor-only startup delivery. No bridge operation can select a container or request key bytes. */
export class Delivery {
  private child?: Bun.Subprocess<"pipe", "ignore", "ignore">
  private closed = false
  private busy = false
  private pending?: Promise<void>
  private constructor(
    private options: { directory: string; container: string; keyFile: string; publicKey: KeyObject },
  ) {}

  static async open(options: { directory: string; container: string; keyFile: string; publicKey: KeyObject }) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(options.container))
      throw new RuntimePolicySchema.PolicyError("policy-denied")
    // Fail closed on misconfiguration before exposing the executor socket.
    const bytes = await authority(options.keyFile, options.publicKey)
    bytes.fill(0)
    return new Delivery(options)
  }

  async tick() {
    if (this.closed || this.busy) return
    this.busy = true
    const work = (async () => {
      const inspection = Bun.spawn(["docker", "container", "inspect", this.options.container], {
        stdout: "pipe",
        stderr: "ignore",
        env: { ...process.env },
        timeout: 3000,
      })
      const [text, code] = await Promise.all([new Response(inspection.stdout).text(), inspection.exited])
      if (code !== 0 || text.length > 1024 * 1024) return
      const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(text)
      const parsed = Schema.decodeUnknownOption(Inspection)(json._tag === "Some" ? json.value : undefined)
      if (parsed._tag === "None" || parsed.value.length !== 1) return
      const container = parsed.value[0]
      if (
        !container.State.Running ||
        !container.Config.OpenStdin ||
        container.Config.Tty ||
        container.Config.User.split(":")[0] !== String(process.getuid!()) ||
        container.Config.Labels?.["io.positronic.policy-authority"] !== "ed25519-fd-v1" ||
        !container.Config.Env.includes("POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD=0")
      )
        return
      if (this.closed) return
      const stamp = { container: container.Id, startedAt: container.State.StartedAt }
      const ledger = join(this.options.directory, "authority-delivery.json")
      const previous = await privateBytes(ledger).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code !== "ENOENT") throw cause
      })
      if (previous) {
        const value = Schema.decodeUnknownSync(Stamp)(
          Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(previous.toString()),
        )
        if (value.container === stamp.container && value.startedAt === stamp.startedAt) return
      }
      // Record intent before transmitting. After an uncertain crash never retransmit a key to the same boot.
      // The eager server consumer closes fd 0 before accepting prompts. A new container boot is a new identity.
      const file = await open(
        ledger + ".tmp",
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
        0o600,
      ).catch(async (cause: NodeJS.ErrnoException) => {
        if (cause.code !== "EEXIST") throw cause
        throw new RuntimePolicySchema.PolicyError("recovery-pending")
      })
      await file.writeFile(JSON.stringify(stamp)).finally(async () => {
        await file.sync()
        await file.close()
      })
      await rename(ledger + ".tmp", ledger)
      const parent = await open(this.options.directory, "r")
      await parent.sync().finally(() => parent.close())
      const key = await authority(this.options.keyFile, this.options.publicKey)
      if (this.closed) {
        key.fill(0)
        return
      }
      const frame = Buffer.alloc(4)
      frame.writeUInt32BE(key.length)
      const child = Bun.spawn(["docker", "attach", "--sig-proxy=false", "--no-stdin=false", container.Id], {
        stdin: "pipe",
        env: { ...process.env },
        stdout: "ignore",
        stderr: "ignore",
      })
      this.child = child
      const timer = setTimeout(() => child.kill("SIGTERM"), 2000)
      await (async () => {
        child.stdin.write(frame)
        child.stdin.write(key)
        await child.stdin.flush()
        child.stdin.end()
        await child.exited
      })().finally(() => {
        key.fill(0)
        clearTimeout(timer)
        if (child.exitCode === null) child.kill("SIGTERM")
        this.child = undefined
      })
    })().finally(() => {
      this.busy = false
    })
    this.pending = work
    return work
  }
  async close() {
    this.closed = true
    this.child?.kill("SIGTERM")
    await this.pending?.catch(() => {})
  }
}

async function privateBytes(path: string) {
  const info = await lstat(path)
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.uid !== process.getuid!() ||
    info.mode & 0o077 ||
    info.size > 4096 ||
    (await realpath(path)) !== path
  )
    throw new RuntimePolicySchema.PolicyError("policy-denied")
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  return (async () => {
    const info = await file.stat()
    if (
      !info.isFile() ||
      info.uid !== process.getuid!() ||
      info.mode & 0o077 ||
      info.size > 4096 ||
      (await realpath(`/proc/self/fd/${file.fd}`)) !== path
    )
      throw new RuntimePolicySchema.PolicyError("policy-denied")
    const bytes = await file.readFile()
    if (bytes.length > 4096) throw new RuntimePolicySchema.PolicyError("policy-denied")
    return bytes
  })().finally(() => file.close())
}

async function authority(path: string, publicKey: KeyObject) {
  const bytes = await privateBytes(path)
  const key = createPrivateKey(bytes)
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !createPublicKey(key)
      .export({ type: "spki", format: "der" })
      .equals(publicKey.export({ type: "spki", format: "der" }))
  ) {
    bytes.fill(0)
    throw new RuntimePolicySchema.PolicyError("policy-denied")
  }
  return bytes
}
