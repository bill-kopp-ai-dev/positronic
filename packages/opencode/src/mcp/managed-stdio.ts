import { StdioClientTransport, type StdioServerParameters } from "@modelcontextprotocol/sdk/client/stdio.js"
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js"
import type { ManagedServers } from "@positronic/mcp-docker/managed"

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
    return !!this.acquired?.run && !!this.acquired.container
  }

  async start() {
    if (this.acquiring || this.closed) throw new Error("Managed MCP transport already started or closed")
    this.acquiring = this.managed.execution([this.parameters.command, ...(this.parameters.args ?? [])], this.parameters.cwd)
    const execution = await this.acquiring
    this.acquired = execution
    if (this.closed) {
      await execution.close()
      throw new Error("Managed MCP start cancelled")
    }
    this.stdio = new StdioClientTransport({
      ...this.parameters,
      command: execution.command[0]!,
      args: execution.command.slice(1),
    })
    this.stdio.onmessage = (message) => this.onmessage?.(message)
    this.stdio.onerror = (error) => this.onerror?.(error)
    this.stdio.onclose = () => {
      // A killed Docker CLI closes the SDK protocol before Client.close() can
      // find its transport. Cleanup must also run on this independent path.
      void this.close().then(
        () => this.onclose?.(),
        (cause) => {
          this.onerror?.(cause instanceof Error ? cause : new Error("MCP cleanup-pending"))
          this.onclose?.()
        },
      )
    }
    this.starting = this.stdio.start()
    return this.starting
  }

  send: Transport["send"] = (message) => {
    if (this.closed || !this.stdio) return Promise.reject(new Error("Managed MCP transport closed"))
    return this.stdio.send(message)
  }

  close() {
    this.closed = true
    return (this.closing ??= (async () => {
      const execution = await this.acquiring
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
