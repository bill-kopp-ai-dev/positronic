import { StdioClientTransport, type StdioServerParameters } from "@modelcontextprotocol/sdk/client/stdio.js"
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js"
import type { LifecycleEvent, ManagedServers } from "@positronic/mcp-docker/managed"
import { CleanupPending } from "@positronic/mcp-docker/execution"

/** SDK adaptation stays in the application; Docker ownership stays in the capability. */
export function managedStdio(parameters: StdioServerParameters, managed: ManagedServers) {
  return managed.ownsCommand([parameters.command, ...(parameters.args ?? [])])
    ? new ManagedStdioTransport(parameters, managed)
    : new StdioClientTransport(parameters)
}

export class ManagedStdioTransport implements Transport {
  onclose?: Transport["onclose"]
  onerror?: Transport["onerror"]
  onmessage?: Transport["onmessage"]
  private acquiring?: ReturnType<ManagedServers["execution"]>
  private acquired?: Awaited<ReturnType<ManagedServers["execution"]>>
  private stdio?: StdioClientTransport
  private starting?: Promise<void>
  private closing?: Promise<void>
  private closed = false
  private readonly attempt = crypto.randomUUID()
  private stage: LifecycleEvent["stage"] = "acquire"
  private tail = Buffer.alloc(0)
  private stderrBytes = 0
  private failure?: Promise<void>
  private message?: string

  constructor(
    private readonly parameters: StdioServerParameters,
    private readonly managed: ManagedServers,
  ) {}

  get pid() {
    return this.stdio?.pid ?? null
  }
  get stderr() {
    return this.stdio?.stderr ?? null
  }
  get ownsExecution() {
    return !this.closed && !!this.acquired?.run && !!this.acquired.container
  }
  /** Passive ownership evidence of the running execution. It never reaches the Engine. */
  get execution() {
    if (!this.acquired?.run || !this.acquired.container) return undefined
    return { run: this.acquired.run, container: this.acquired.container }
  }
  get diagnostic() {
    return this.message
  }
  observe() {
    return this.acquired?.observe() ?? Promise.resolve("container-not-running" as const)
  }
  memory() {
    return this.acquired?.memory() ?? Promise.resolve({ status: "unavailable" as const, reason: "not-observed" })
  }
  initialized() {
    this.stage = "tools-list"
  }
  async ready() {
    if (this.closed || this.failure) throw new Error(this.message ?? "Managed MCP closed before ready")
    await this.record("succeeded")
    if (this.closed || this.failure) throw new Error(this.message ?? "Managed MCP closed before ready")
    this.stage = "close"
  }
  failed(cause?: unknown) {
    return (this.failure ??= (async () => {
      if (cause instanceof CleanupPending) this.stage = "create"
      const vault = "the configured vault path is not readable and writable by the container user"
      const stderr = this.tail.toString().includes(vault) ? vault : undefined
      const code = stderr ? "container-vault-access-denied"
        : cause instanceof CleanupPending ? "container-create-unknown"
        : this.stage === "acquire" ? "execution-acquire-failed"
        : this.stage === "start" ? "container-start-failed"
        : this.stage === "initialize" ? "mcp-initialize-failed"
        : this.stage === "tools-list" ? "mcp-tools-list-failed" : "transport-closed"
      this.message = `${code} (${this.stage})${stderr ? `: ${stderr}` : ""}`
      await this.record("failed", { code, stderr, stderrBytes: this.stderrBytes, ...(cause instanceof CleanupPending ? { run: cause.run } : {}) })
    })())
  }
  private record(result: "started" | "succeeded" | "failed", detail?: Pick<LifecycleEvent, "code" | "stderr" | "stderrBytes" | "run">) {
    return this.managed.recordLifecycle([this.parameters.command, ...(this.parameters.args ?? [])], this.parameters.cwd, result, {
      attempt: this.attempt, run: this.acquired?.run, stage: this.stage, ...detail,
    }).catch(() => { throw new Error("MCP lifecycle audit failed") })
  }

  async start() {
    if (this.acquiring || this.closed) throw new Error("Managed MCP transport already started or closed")
    this.acquiring = this.record("started").then(() =>
      this.managed.execution([this.parameters.command, ...(this.parameters.args ?? [])], this.parameters.cwd))
    const execution = await this.acquiring
    this.acquired = execution
    if (this.closed) {
      await execution.close()
      throw new Error("Managed MCP start cancelled")
    }
    this.stdio = new StdioClientTransport({
      ...this.parameters,
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
        ...this.parameters.env,
      },
      stderr: "pipe",
      command: execution.command[0]!,
      args: execution.command.slice(1),
    })
    // Drain from before spawn, including output split across chunks. Never
    // publish arbitrary stderr: image output can contain credentials or paths.
    this.stdio.stderr?.on("data", (chunk: Buffer) => {
      this.stderrBytes += chunk.length
      this.tail = Buffer.from(Buffer.concat([this.tail, chunk.subarray(-8192)]).subarray(-8192))
    })
    this.stdio.onmessage = (message) => this.onmessage?.(message)
    this.stdio.onerror = (error) => this.onerror?.(error)
    this.stdio.onclose = () => {
      // A killed Docker CLI closes the SDK protocol before Client.close() can
      // find its transport. Cleanup must also run on this independent path.
      if (this.closed) return this.onclose?.()
      void this.failed().then(() => this.close(), async (cause) => {
        await this.close()
        throw cause
      }).then(
        () => this.onclose?.(),
        (cause) => {
          this.onerror?.(cause instanceof Error ? cause : new Error("MCP cleanup-pending"))
          this.onclose?.()
        },
      )
    }
    this.stage = "start"
    this.starting = this.stdio.start()
    await this.starting
    this.stage = "initialize"
  }

  send: Transport["send"] = (message) => {
    if (this.closed || !this.stdio) return Promise.reject(new Error("Managed MCP transport closed"))
    return this.stdio.send(message)
  }

  close() {
    this.closed = true
    return (this.closing ??= (async () => {
      // A rejected acquisition has no handle to clean up. Keep its original
      // failure in `start()`/`failed()`; only report cleanup when an owned
      // stdio process or execution actually rejects its close operation.
      const execution = await this.acquiring?.catch(() => undefined)
      await this.starting?.catch(() => {})
      const failure = await this.stdio?.close().then(
        () => undefined,
        (cause: unknown) => cause,
      )
      await execution?.close()
      if (failure) throw failure
    })())
  }
}
