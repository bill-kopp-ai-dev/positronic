import path from "node:path"
import { pathToFileURL } from "node:url"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { ConfigV1 } from "@opencode-ai/core/v1/config/config"
import { serviceUse } from "@opencode-ai/core/effect/service-use"
import { Client, type ClientOptions } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js"
import {
  ListRootsRequestSchema,
  type CallToolResult,
  type LoggingMessageNotification,
  LoggingMessageNotificationSchema,
  type Tool as MCPToolDef,
  ToolListChangedNotificationSchema,
} from "@modelcontextprotocol/sdk/types.js"
import { Config } from "@/config/config"
import { ConfigMCPV1 } from "@opencode-ai/core/v1/config/mcp"
import { NamedError } from "@opencode-ai/core/util/error"
import { InstallationVersion } from "@opencode-ai/core/installation/version"
import { withTimeout } from "@/util/timeout"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { McpOAuthPendingProvider, McpOAuthProvider, OAUTH_CALLBACK_PATH } from "./oauth-provider"
import { McpOAuthCallback } from "./oauth-callback"
import { McpAuth } from "./auth"
import { EventV2Bridge } from "@/event-v2-bridge"
import { TuiEvent } from "@/server/tui-event"
import { Cause, Effect, Exit, Layer, Context, Schema, Stream, Semaphore } from "effect"
import { EffectBridge } from "@/effect/bridge"
import { InstanceState } from "@/effect/instance-state"
import { ChildProcess, ChildProcessSpawner } from "effect/unstable/process"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { McpCatalog } from "./catalog"
import { RequestPolicy } from "@positronic/mcp-docker/request-policy"
import { McpRequest } from "./request"
import { McpEvent } from "@opencode-ai/schema/mcp-event"
import { McpBrowser } from "./browser"
import { McpDocker } from "@positronic/mcp-docker"
import { managedStdio, ManagedStdioTransport } from "./managed-stdio"
import { McpInventory } from "./inventory"

const DEFAULT_TIMEOUT = 30_000
const CLIENT_OPTIONS = {
  capabilities: {
    // https://github.com/anomalyco/opencode/issues/11948
    // sampling: {},
    // https://github.com/anomalyco/opencode/issues/23066
    // elicitation: {},
    // https://github.com/anomalyco/opencode/issues/2308
    roots: {},
    // https://github.com/anomalyco/opencode/issues/28567
    // tasks: {},
  },
} satisfies ClientOptions

export const Resource = Schema.Struct({
  name: Schema.String,
  uri: Schema.String,
  description: Schema.optional(Schema.String),
  mimeType: Schema.optional(Schema.String),
  client: Schema.String,
}).annotate({ identifier: "McpResource" })
export type Resource = Schema.Schema.Type<typeof Resource>

export const ToolsChanged = McpEvent.ToolsChanged

export const BrowserOpenFailed = McpEvent.BrowserOpenFailed

export const Failed = NamedError.create("MCPFailed", {
  name: Schema.String,
})

export class NotFoundError extends Schema.TaggedErrorClass<NotFoundError>()("MCP.NotFoundError", {
  name: Schema.String,
}) {}

type MCPClient = Client

function createClient(directory: string) {
  const client = new Client({ name: "opencode", version: InstallationVersion }, CLIENT_OPTIONS)
  client.setRequestHandler(ListRootsRequestSchema, () =>
    Promise.resolve({ roots: [{ uri: pathToFileURL(directory).href }] }),
  )
  return client
}

const StatusConnected = Schema.Struct({ status: Schema.Literal("connected") }).annotate({
  identifier: "MCPStatusConnected",
})
const StatusDisabled = Schema.Struct({ status: Schema.Literal("disabled") }).annotate({
  identifier: "MCPStatusDisabled",
})
const StatusFailed = Schema.Struct({ status: Schema.Literal("failed"), error: Schema.String }).annotate({
  identifier: "MCPStatusFailed",
})
const StatusNeedsAuth = Schema.Struct({ status: Schema.Literal("needs_auth") }).annotate({
  identifier: "MCPStatusNeedsAuth",
})
const StatusNeedsClientRegistration = Schema.Struct({
  status: Schema.Literal("needs_client_registration"),
  error: Schema.String,
}).annotate({ identifier: "MCPStatusNeedsClientRegistration" })

export const Status = Schema.Union([
  StatusConnected,
  StatusDisabled,
  StatusFailed,
  StatusNeedsAuth,
  StatusNeedsClientRegistration,
]).annotate({ identifier: "MCPStatus", discriminator: "status" })
export type Status = Schema.Schema.Type<typeof Status>

// Store transports for OAuth servers to allow finishing auth
type TransportWithAuth = StreamableHTTPClientTransport | SSEClientTransport
const pendingOAuthTransports = new Map<string, { transport: TransportWithAuth; provider?: McpOAuthPendingProvider }>()

// Prompt cache types
type PromptInfo = Awaited<ReturnType<MCPClient["listPrompts"]>>["prompts"][number]
type ResourceInfo = Awaited<ReturnType<MCPClient["listResources"]>>["resources"][number]
type ResourceTemplateInfo = Awaited<ReturnType<MCPClient["listResourceTemplates"]>>["resourceTemplates"][number]
type McpEntry = NonNullable<ConfigV1.Info["mcp"]>[string]

function isMcpConfigured(entry: McpEntry): entry is ConfigMCPV1.Info {
  return typeof entry === "object" && entry !== null && "type" in entry
}

function remoteURL(value: string) {
  if (URL.canParse(value)) return new URL(value)
}

interface CreateResult {
  mcpClient?: MCPClient
  status: Status
  defs?: MCPToolDef[]
  instructions?: string
}

interface AuthResult {
  authorizationUrl: string
  oauthState: string
  client?: MCPClient
}

// --- Effect Service ---

interface State {
  mutations: ReturnType<typeof Semaphore.makeUnsafe>
  config: Record<string, ConfigMCPV1.Info & { requestPolicy?: RequestPolicy.Policy }>
  managedCommands: Record<string, string>
  status: Record<string, Status>
  clients: Record<string, MCPClient>
  defs: Record<string, MCPToolDef[]>
  instructions: Record<string, string>
}

export interface ServerInstructions {
  name: string
  instructions: string
  tools: string[]
}

export type ManagedObservation = {
  status: "not-started" | "starting" | "ready" | "degraded"
  generation?: string
  cause?:
    | "connection-failed" | "transport-closed" | "generation-mismatch" | "observation-unavailable" | "identity-mismatch"
  message?: string
  warnings?: string[]
}

/** An MCP tool in its native shape; consumers adapt it to their own tool format. */
export interface McpTool {
  /** Shared cached definition; consumers must copy rather than mutate it. */
  readonly def: MCPToolDef
  readonly client: MCPClient
  readonly timeout?: number
  readonly deadline?: RequestPolicy.Deadline
  readonly authorize?: () => Promise<void>
  readonly recordResult?: (result: "succeeded" | "failed" | "uncertain") => Promise<void>
}

export interface NativeTool extends McpTool {
  readonly server: string
  readonly complete: boolean
  readonly generation: object
}

export interface Interface {
  readonly snapshot: () => Effect.Effect<NativeTool[]>
  readonly callProtected: (
    tool: NativeTool,
    args: unknown,
    validate: (value: CallToolResult) => void,
  ) => Effect.Effect<CallToolResult, Error>

  readonly status: () => Effect.Effect<Record<string, Status>>
  readonly managedObservation: () => Effect.Effect<Record<string, ManagedObservation>>
  readonly managedInventory: (input?: {
    offset?: number
    limit?: number
  }) => Effect.Effect<McpInventory.Page>
  readonly reconcileManaged: (name?: string) => Effect.Effect<Record<string, ManagedObservation>>
  readonly clients: () => Effect.Effect<Record<string, MCPClient>>
  readonly instructions: () => Effect.Effect<ServerInstructions[]>
  readonly tools: () => Effect.Effect<Record<string, McpTool>>
  readonly prompts: () => Effect.Effect<Record<string, PromptInfo & { client: string }>>
  readonly resources: (clientName?: string) => Effect.Effect<Record<string, ResourceInfo & { client: string }>>
  readonly resourceTemplates: (
    clientName?: string,
  ) => Effect.Effect<Record<string, ResourceTemplateInfo & { client: string }>>
  readonly add: (name: string, mcp: ConfigMCPV1.Info) => Effect.Effect<{ status: Record<string, Status> | Status }>
  readonly connect: (name: string) => Effect.Effect<void, NotFoundError>
  readonly disconnect: (name: string) => Effect.Effect<void, NotFoundError>
  readonly getPrompt: (
    clientName: string,
    name: string,
    args?: Record<string, string>,
  ) => Effect.Effect<Awaited<ReturnType<MCPClient["getPrompt"]>> | undefined>
  readonly readResource: (
    clientName: string,
    resourceUri: string,
  ) => Effect.Effect<Awaited<ReturnType<MCPClient["readResource"]>> | undefined>
  readonly startAuth: (
    mcpName: string,
  ) => Effect.Effect<{ authorizationUrl: string; oauthState: string }, NotFoundError>
  readonly authenticate: (
    mcpName: string,
    onAuthorization?: (authorizationUrl: string) => void,
  ) => Effect.Effect<Status, NotFoundError>
  readonly finishAuth: (mcpName: string, authorizationCode: string) => Effect.Effect<Status, NotFoundError>
  readonly removeAuth: (mcpName: string) => Effect.Effect<void>
  readonly supportsOAuth: (mcpName: string) => Effect.Effect<boolean, NotFoundError>
  readonly hasStoredTokens: (mcpName: string) => Effect.Effect<boolean>
  readonly getAuthStatus: (mcpName: string) => Effect.Effect<AuthStatus>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/MCP") {}

export const use = serviceUse(Service)

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const auth = yield* McpAuth.Service
    const events = yield* EventV2Bridge.Service
    const browser = yield* McpBrowser.Service
    const mcpDocker = yield* McpDocker.Service

    type Transport = StdioClientTransport | ManagedStdioTransport | StreamableHTTPClientTransport | SSEClientTransport

    /**
     * Connect a client via the given transport with resource safety:
     * on failure the transport is closed; on success the caller owns it.
     */
    const connectTransport = Effect.fn("MCP.connectTransport")(function* (transport: Transport, timeout: number) {
      const directory = yield* InstanceState.directory
      return yield* Effect.acquireUseRelease(
        Effect.succeed(transport),
        (t) =>
          Effect.tryPromise({
            try: () => {
              const client = createClient(directory)
              return withTimeout(client.connect(t), timeout).then(() => client)
            },
            catch: (e) => (e instanceof Error ? e : new Error(String(e))),
          }),
        (t, exit) =>
          Exit.isFailure(exit)
            ? Effect.tryPromise(() => t.close()).pipe(
                Effect.catch(() => Effect.logError("MCP cleanup-pending; inspect private execution records")),
              )
            : Effect.void,
      )
    })

    const DISABLED_RESULT: CreateResult = { status: { status: "disabled" } }

    const connectRemote = Effect.fn("MCP.connectRemote")(function* (
      key: string,
      mcp: ConfigMCPV1.Info & { type: "remote" },
    ) {
      const oauthDisabled = mcp.oauth === false
      const oauthConfig = typeof mcp.oauth === "object" ? mcp.oauth : undefined
      const url = remoteURL(mcp.url)
      if (!url) {
        return {
          client: undefined as MCPClient | undefined,
          status: { status: "failed" as const, error: `Invalid MCP URL for "${key}"` },
        }
      }
      let authProvider: McpOAuthProvider | undefined

      if (!oauthDisabled) {
        authProvider = new McpOAuthProvider(
          key,
          mcp.url,
          {
            clientId: oauthConfig?.clientId,
            clientSecret: oauthConfig?.clientSecret,
            scope: oauthConfig?.scope,
            callbackPort: oauthConfig?.callbackPort,
            redirectUri: oauthConfig?.redirectUri,
          },
          {
            onRedirect: async () => {},
          },
          auth,
        )
      }

      const transports: Array<{ name: string; transport: TransportWithAuth }> = [
        {
          name: "StreamableHTTP",
          transport: new StreamableHTTPClientTransport(url, {
            authProvider,
            requestInit: mcp.headers ? { headers: mcp.headers } : undefined,
          }),
        },
        {
          name: "SSE",
          transport: new SSEClientTransport(url, {
            authProvider,
            requestInit: mcp.headers ? { headers: mcp.headers } : undefined,
          }),
        },
      ]

      const connectTimeout = mcp.timeout ?? DEFAULT_TIMEOUT
      let lastStatus: Status | undefined

      for (const { name, transport } of transports) {
        const result = yield* connectTransport(transport, connectTimeout).pipe(
          Effect.map((client) => ({ client, transportName: name })),
          Effect.catch((error) => {
            const lastError = error instanceof Error ? error : new Error(String(error))
            const isAuthError =
              error instanceof UnauthorizedError || (authProvider && lastError.message.includes("OAuth"))

            if (isAuthError) {
              if (lastError.message.includes("registration") || lastError.message.includes("client_id")) {
                lastStatus = {
                  status: "needs_client_registration" as const,
                  error: "Server does not support dynamic client registration. Please provide clientId in config.",
                }
                return events
                  .publish(TuiEvent.ToastShow, {
                    title: "MCP Authentication Required",
                    message: `Server "${key}" requires a pre-registered client ID. Add clientId to your config.`,
                    variant: "warning",
                    duration: 8000,
                  })
                  .pipe(Effect.ignore, Effect.as(undefined))
              } else {
                pendingOAuthTransports.set(key, { transport })
                lastStatus = { status: "needs_auth" as const }
                return events
                  .publish(TuiEvent.ToastShow, {
                    title: "MCP Authentication Required",
                    message: `Server "${key}" requires authentication. Run: opencode mcp auth ${key}`,
                    variant: "warning",
                    duration: 8000,
                  })
                  .pipe(Effect.ignore, Effect.as(undefined))
              }
            }

            lastStatus = { status: "failed" as const, error: lastError.message }
            return Effect.void
          }),
        )
        if (result) return { client: result.client, status: { status: "connected" } as Status }
        // If this was an auth error, stop trying other transports
        if (lastStatus?.status === "needs_auth" || lastStatus?.status === "needs_client_registration") break
      }

      return {
        client: undefined as MCPClient | undefined,
        status: (lastStatus ?? { status: "failed", error: "Unknown error" }) as Status,
      }
    })

    const connectLocal = Effect.fn("MCP.connectLocal")(function* (
      key: string,
      mcp: ConfigMCPV1.Info & { type: "local" },
    ) {
      const [cmd, ...args] = mcp.command
      const baseDir = yield* InstanceState.directory
      const cwd = mcp.cwd ? path.resolve(baseDir, mcp.cwd) : baseDir
      const transport = managedStdio(
        {
          stderr: "pipe",
          command: cmd,
          args,
          cwd,
          env: {
            ...process.env,
            ...(cmd === "opencode" ? { BUN_BE_BUN: "1" } : {}),
            ...mcp.environment,
          },
        },
        mcpDocker.managedServers,
      )

      const connectTimeout = mcp.timeout ?? DEFAULT_TIMEOUT
      return yield* connectTransport(transport, connectTimeout).pipe(
        Effect.map((client): { client: MCPClient | undefined; status: Status } => {
          if (transport instanceof ManagedStdioTransport) transport.initialized()
          return { client, status: { status: "connected" } }
        }),
        Effect.catch((error): Effect.Effect<{ client: MCPClient | undefined; status: Status }> => {
          if (transport instanceof ManagedStdioTransport) return Effect.promise(async () => {
            await transport.failed(error)
            return { client: undefined, status: { status: "failed", error: transport.diagnostic! } }
          })
          const msg = error instanceof Error ? error.message : String(error)
          return Effect.succeed({ client: undefined, status: { status: "failed", error: msg } })
        }),
      )
    })

    const create = Effect.fn("MCP.create")(
      function* (key: string, mcp: ConfigMCPV1.Info & { requestPolicy?: RequestPolicy.Policy }) {
        if (mcp.enabled === false) {
          return DISABLED_RESULT
        }

        const { client: mcpClient, status } =
          mcp.type === "remote"
            ? yield* connectRemote(key, mcp as ConfigMCPV1.Info & { type: "remote" })
            : yield* connectLocal(key, mcp as ConfigMCPV1.Info & { type: "local" })

        if (!mcpClient) {
          if (status.status !== "connected" && status.status !== "disabled") {
            yield* Effect.logWarning("server unavailable", { key, type: mcp.type, status: status.status })
          }
          return { status } satisfies CreateResult
        }

        return yield* Effect.gen(function* () {
          const listed = mcpClient.getServerCapabilities()?.tools ? yield* McpCatalog.defs(mcpClient, RequestPolicy.deadline("discovery", mcp.requestPolicy, mcp.timeout)) : []
          if (!listed) {
            return yield* Effect.fail(new Error("Failed to get tools"))
          }
          const transport = mcpClient.transport
          if (transport instanceof ManagedStdioTransport) yield* Effect.tryPromise(() => transport.ready())
          return {
            mcpClient,
            status,
            defs: listed,
            instructions: mcpClient.getInstructions()?.trim(),
          } satisfies CreateResult
        }).pipe(
          Effect.catchCause((cause) => Effect.gen(function* () {
            const transport = mcpClient.transport
            if (transport instanceof ManagedStdioTransport && !Cause.hasInterruptsOnly(cause))
              yield* Effect.tryPromise(() => transport.failed(Cause.squash(cause))).pipe(Effect.onError(() =>
                Effect.tryPromise(() => mcpClient.close()).pipe(Effect.ignore)),
                )
            yield* Effect.tryPromise(() => mcpClient.close()).pipe(Effect.ignore)
            if (transport instanceof ManagedStdioTransport && !Cause.hasInterruptsOnly(cause))
              return yield* Effect.fail(new Error(transport.diagnostic))
            return yield* Effect.failCause(cause)
          }),
          ),
        )
      },
      Effect.map((result): CreateResult => result),
      Effect.catchCause((cause) => {
        if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt
        const error = Cause.squash(cause)
        return Effect.succeed<CreateResult>({
          status: { status: "failed", error: error instanceof Error ? error.message : String(error) },
        })
      }),
    )
    const cfgSvc = yield* Config.Service

    const descendants = Effect.fnUntraced(
      function* (pid: number) {
        if (process.platform === "win32") return [] as number[]
        const pids: number[] = []
        const queue = [pid]
        for (let index = 0; index < queue.length; index++) {
          const current = queue[index]
          const handle = yield* spawner.spawn(ChildProcess.make("pgrep", ["-P", String(current)], { stdin: "ignore" }))
          const text = yield* Stream.mkString(Stream.decodeText(handle.stdout))
          yield* handle.exitCode
          for (const tok of text.split("\n")) {
            const cpid = parseInt(tok, 10)
            if (!isNaN(cpid) && !pids.includes(cpid)) {
              pids.push(cpid)
              queue.push(cpid)
            }
          }
        }
        return pids
      },
      Effect.scoped,
      Effect.catch(() => Effect.succeed([] as number[])),
    )

    function watch(s: State, name: string, client: MCPClient, bridge: EffectBridge.Shape, timeout?: number | RequestPolicy.Deadline,
    ) {
      const transport = client.transport
      client.onclose = () => {
        if (s.clients[name] !== client) return
        delete s.clients[name]
        delete s.defs[name]
        delete s.instructions[name]
        s.status[name] = { status: "failed", error: transport instanceof ManagedStdioTransport ? (transport.diagnostic ?? "transport-closed")
              : "Connection closed",
        }
        bridge.fork(
          Effect.logWarning("MCP connection closed", { server: name }).pipe(
            Effect.andThen(events.publish(ToolsChanged, { server: name })),
            Effect.ignore,
          ),
        )
      }

      client.setNotificationHandler(LoggingMessageNotificationSchema, (notification) =>
        bridge.promise(serverLog(name, notification.params)),
      )

      if (!client.getServerCapabilities()?.tools) return
      client.setNotificationHandler(ToolListChangedNotificationSchema, async () => {
        if (s.clients[name] !== client || s.status[name]?.status !== "connected") return

        const listed = await bridge.promise(McpCatalog.defs(client, typeof timeout === "object" ? timeout : RequestPolicy.deadline("discovery", s.config[name]?.requestPolicy, timeout),
          ),
        )
        if (!listed) {
          const changed = !!s.defs[name]?.length
          delete s.defs[name]
          if (changed) await bridge.promise(events.publish(ToolsChanged, { server: name }).pipe(Effect.ignore))
          return
        }
        if (s.clients[name] !== client || s.status[name]?.status !== "connected") return

        const changed = JSON.stringify(s.defs[name] ?? []) !== JSON.stringify(listed)
        s.defs[name] = listed
        if (changed) await bridge.promise(events.publish(ToolsChanged, { server: name }).pipe(Effect.ignore))
      })
    }

    function serverLog(name: string, params: LoggingMessageNotification["params"]) {
      const fields = { server: name, logger: params.logger, level: params.level, data: params.data }
      switch (params.level) {
        case "debug":
          return Effect.logDebug("MCP server log", fields)
        case "info":
        case "notice":
          return Effect.logInfo("MCP server log", fields)
        case "warning":
          return Effect.logWarning("MCP server log", fields)
        case "error":
        case "critical":
        case "alert":
        case "emergency":
          return Effect.logError("MCP server log", fields)
      }
    }

    const state = yield* InstanceState.make<State>(
      Effect.fn("MCP.state")(function* () {
        const cfg = yield* cfgSvc.get()
        const bridge = yield* EffectBridge.make()
        const dockerConfig = yield* mcpDocker
          .activeConfigs(yield* InstanceState.directory)
          .pipe(
            Effect.catch((error) =>
              Effect.logWarning("failed to load project Docker MCP activation", { error }).pipe(
                Effect.as({} as Record<string, McpDocker.LocalMcpConfig>),
              ),
            ),
          )
        const config = { ...dockerConfig, ...(cfg.mcp ?? {}) }
        const s: State = {
          mutations: Semaphore.makeUnsafe(1),
          config: {},
          managedCommands: {},
          status: {},
          clients: {},
          defs: {},
          instructions: {},
        }

        yield* Effect.forEach(
          Object.entries(config),
          ([key, mcp]) =>
            Effect.gen(function* () {
              if (!isMcpConfigured(mcp)) {
                yield* Effect.logError("Ignoring MCP config entry without type", { key })
                return
              }

              if (mcp.enabled === false) {
                s.status[key] = { status: "disabled" }
                return
              }

              if (dockerConfig[key]) {
                s.config[key] = mcp
                if (!cfg.mcp?.[key])
                  s.managedCommands[key] = JSON.stringify({
                    command: dockerConfig[key].command,
                    refreshKey: dockerConfig[key].refreshKey,
                  })
              }

              const result = yield* create(key, mcp)
              s.status[key] = result.status
              if (result.mcpClient) {
                s.clients[key] = result.mcpClient
                s.defs[key] = result.defs!
                if (result.instructions) s.instructions[key] = result.instructions
                watch(s, key, result.mcpClient, bridge, RequestPolicy.deadline("discovery", dockerConfig[key]?.requestPolicy, mcp.timeout),
                )
              }
            }),
          { concurrency: "unbounded" },
        )

        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            const clients = Object.values(s.clients)
            s.clients = {}
            s.defs = {}
            s.instructions = {}
            yield* Effect.forEach(
              clients,
              (client) =>
                Effect.gen(function* () {
                  const pid =
                    client.transport instanceof StdioClientTransport ||
                    client.transport instanceof ManagedStdioTransport
                      ? client.transport.pid
                      : null
                  if (typeof pid === "number") {
                    const pids = yield* descendants(pid)
                    for (const dpid of pids) {
                      try {
                        process.kill(dpid, "SIGTERM")
                      } catch {}
                    }
                  }
                  yield* Effect.tryPromise(() => client.close()).pipe(
                    Effect.catch(() => Effect.logError("MCP cleanup-pending; inspect private execution records")),
                  )
                }),
              { concurrency: "unbounded" },
            )
            pendingOAuthTransports.clear()
          }),
        )

        return s
      }),
    )

    function closeClient(s: State, name: string) {
      const client = s.clients[name]
      const changed = !!client && !!s.defs[name]?.length
      delete s.clients[name]
      delete s.defs[name]
      delete s.instructions[name]
      return Effect.gen(function* () {
        if (changed) yield* events.publish(ToolsChanged, { server: name })
        if (!client) return
        yield* Effect.tryPromise(() => client.close()).pipe(
        Effect.catch(() => Effect.logError("MCP cleanup-pending; inspect private execution records")),
        )
      })
    }

    const storeClient = Effect.fnUntraced(function* (
      s: State,
      name: string,
      client: MCPClient,
      listed: MCPToolDef[],
      instructions: string | undefined,
      timeout?: number,
    ) {
      const bridge = yield* EffectBridge.make()
      const previous = s.clients[name]
      const changed = previous !== client || JSON.stringify(s.defs[name] ?? []) !== JSON.stringify(listed)
      s.status[name] = { status: "connected" }
      s.clients[name] = client
      s.defs[name] = listed
      if (instructions) s.instructions[name] = instructions
      else delete s.instructions[name]
      watch(s, name, client, bridge, timeout)
      if (previous) yield* Effect.tryPromise(() => previous.close()).pipe(Effect.ignore)
      if (changed && (listed.length > 0 || !!previous)) yield* events.publish(ToolsChanged, { server: name })
      return s.status[name]
    })

    const status = Effect.fn("MCP.status")(function* () {
      yield* refreshManaged()
      const s = yield* InstanceState.get(state)

      const cfg = yield* cfgSvc.get()
      const config = cfg.mcp ?? {}
      const result: Record<string, Status> = {}

      for (const [key, mcp] of Object.entries(config)) {
        if (!isMcpConfigured(mcp)) continue
        result[key] = s.status[key] ?? { status: "disabled" }
      }

      for (const key of Object.keys(s.config)) {
        result[key] = s.status[key] ?? { status: "disabled" }
      }

      return result
    })

    const managedObservation = Effect.fn("MCP.managedObservation")(function* () {
      if (!(yield* InstanceState.has(state))) return {}
      const s = yield* InstanceState.get(state)
      return Object.fromEntries(yield* Effect.forEach(Object.keys(s.managedCommands), (name) => Effect.gen(function* () {
        const client = s.clients[name]
        const transport = client?.transport
        const ownsExecution = transport instanceof ManagedStdioTransport && transport.ownsExecution
        const engine = transport instanceof ManagedStdioTransport
          ? yield* Effect.promise(() => transport.observe()) : undefined
        const connected = s.status[name]?.status === "connected" && !!client && !!s.defs[name] && ownsExecution && engine === "running"
        const failed = s.status[name]?.status === "failed"
        const message = s.status[name]?.status === "failed" ? s.status[name].error : engine !== "running" ? engine : undefined
        const command = JSON.parse(s.managedCommands[name]!) as { refreshKey?: string }
        return [name, {
          status: connected ? "ready" : failed || engine ? "degraded" : "starting",
          generation: command.refreshKey ? Bun.hash(command.refreshKey).toString(16) : undefined,
          ...(message ? { message } : {}),
          ...(engine && engine !== "running" ? { cause: "observation-unavailable" }
            : !ownsExecution && client ? { cause: "identity-mismatch" }
            : failed ? { cause: s.status[name]?.status === "failed" && s.status[name].error === "Connection closed"
            ? "transport-closed"
            : "connection-failed",
                          } : {}),
        } satisfies ManagedObservation,
              ]
      }), { concurrency: 4 },
        ),
      )
    })

    /**
     * The MCP servers this Location can see, read from the registry, the state
     * the broker already holds and the ownership of the running executions.
     * The projection never reaches the Engine and never visits another
     * Location.
     */
    const managedInventory = Effect.fn("MCP.managedInventory")(function* (input?: {
      offset?: number
      limit?: number
    }) {
      const directory = yield* InstanceState.directory
      const location = yield* Effect.promise(() => McpInventory.resolveLocation(directory))
      const registry = yield* Effect.promise(() =>
        mcpDocker.managedServers
          .registry()
          .then((value) => ({ servers: value.servers, unavailable: false as const }))
          .catch(() => ({ servers: [] as McpInventory.InstalledServer[], unavailable: true as const })),
      )
      const open = yield* openInstances()
      const entries = McpInventory.project({ location, installed: registry.servers, open })
      const result = McpInventory.page({
        location,
        entries,
        offset: input?.offset,
        limit: input?.limit,
        ...(registry.unavailable ? { reason: "registry-unavailable" as const } : {}),
      })
      const byKey = new Map(entries.map((entry) => [entry.key, entry]))
      const byServer = new Map(open.map((instance) => [instance.serverId, instance]))
      return {
        ...result,
        rows: yield* Effect.forEach(
          result.rows,
          (row) => Effect.promise(async () => {
            const entry = byKey.get(row.key)
            const instance = entry ? byServer.get(entry.serverId) : undefined
            const sample = instance?.status === "connected" && instance.managed && instance.ownsExecution && instance.memory
              ? await instance.memory().catch(() => ({ status: "unavailable" as const, reason: "engine-unavailable" }))
              : { status: "unavailable" as const, reason: instance?.status === "connected" ? "identity-mismatch" : "not-observed" }
            return {
              ...row,
              memory: {
                ...sample,
                source: "container-cgroup-v2" as const,
                observedAt: new Date().toISOString(),
              },
            }
          }),
          { concurrency: 2 },
        ),
      }
    })

    const openInstances = Effect.fn("MCP.openInstances")(function* () {
      if (!(yield* InstanceState.has(state))) return [] as McpInventory.OpenInstance[]
      const s = yield* InstanceState.get(state)
      const names = new Set([
        ...Object.keys(s.managedCommands),
        ...Object.keys(s.clients),
        ...Object.keys(s.status),
      ])
      return [...names].map((serverId) => {
        const transport = s.clients[serverId]?.transport
        const managed = Object.hasOwn(s.managedCommands, serverId)
        const execution = transport instanceof ManagedStdioTransport ? transport.execution : undefined
        const status = s.status[serverId]
        return {
          serverId,
          status: status?.status ?? ("disabled" as const),
          managed,
          ownsExecution: transport instanceof ManagedStdioTransport && transport.ownsExecution,
          ...(status?.status === "failed"
            ? { failure: status.error === "Connection closed" ? ("transport-closed" as const) : ("connection-failed" as const) }
            : {}),
          ...(execution ? { run: execution.run, container: execution.container } : {}),
          ...(transport instanceof ManagedStdioTransport ? { memory: () => transport.memory() } : {}),
        }
      })
    })

    const reconcileManaged = Effect.fn("MCP.reconcileManaged")(function* (name?: string) {
      yield* refreshManaged(name)
      const observed = yield* managedObservation()
      return name ? { [name]: observed[name] ?? { status: "not-started" as const } } : observed
    })

    const clients = Effect.fn("MCP.clients")(function* () {
      yield* refreshManaged()
      const s = yield* InstanceState.get(state)
      return s.clients
    })

    const instructions = Effect.fn("MCP.instructions")(function* () {
      yield* refreshManaged()
      const s = yield* InstanceState.get(state)
      const visible = new Set(Object.keys(yield* tools()))
      return Object.entries(s.instructions)
        .filter(([name]) => s.status[name]?.status === "connected")
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, item]) => ({
          name,
          instructions: item,
          tools: (s.defs[name] ?? [])
            .map((tool) => McpCatalog.toolName(name, tool.name))
            .filter((tool) => visible.has(tool)),
        }))
    })

    const createAndStore = Effect.fn("MCP.createAndStore")(function* (name: string, mcp: ConfigMCPV1.Info) {
      const s = yield* InstanceState.get(state)
      const result = yield* create(name, mcp)

      s.status[name] = result.status
      if (!result.mcpClient) {
        yield* closeClient(s, name)
        delete s.clients[name]
        return result.status
      }

      return yield* storeClient(s, name, result.mcpClient, result.defs!, result.instructions, mcp.timeout)
    })

    const refreshManaged = Effect.fn("MCP.refreshManaged")(function* (reconnect?: string) {
      const s = yield* InstanceState.get(state)
      return yield* s.mutations.withPermits(1)(
        Effect.gen(function* () {
          const cfg = yield* cfgSvc.get()
          const directory = yield* InstanceState.directory
          const desired = yield* mcpDocker
            .activeConfigs(directory)
            .pipe(
              Effect.catch((cause) =>
                Effect.logWarning("failed to refresh managed MCP servers", { cause }).pipe(Effect.as(undefined)),
              ),
            )
          if (!desired) {
            for (const name of Object.keys(s.managedCommands)) {
              yield* closeClient(s, name)
              delete s.config[name]
              s.status[name] = { status: "failed", error: "Managed MCP inventory unavailable" }
            }
            return
          }
          const names = new Set([...Object.keys(s.managedCommands), ...Object.keys(desired)])
          for (const name of names) {
            if (cfg.mcp?.[name]) continue
            const next = desired[name]
            if (!next) {
              if (!s.managedCommands[name]) continue
              yield* closeClient(s, name)
              delete s.config[name]
              delete s.managedCommands[name]
              s.status[name] = { status: "disabled" }
              continue
            }
            const command = JSON.stringify({ command: next.command, refreshKey: next.refreshKey })
            if (s.managedCommands[name] === command && (name !== reconnect || (s.status[name]?.status === "connected" && s.clients[name])))
              continue
            const configured = { ...next, command: [...next.command] }
            s.config[name] = configured
            s.managedCommands[name] = command
            yield* createAndStore(name, configured)
          }
        }),
      )
    })

    const add = Effect.fn("MCP.add")(function* (name: string, mcp: ConfigMCPV1.Info) {
      const s = yield* InstanceState.get(state)
      return yield* s.mutations.withPermits(1)(
        Effect.gen(function* () {
          s.config[name] = mcp
          yield* createAndStore(name, mcp)
          return { status: s.status }
        }),
      )
    })

    const connect = Effect.fn("MCP.connect")(function* (name: string) {
      const s = yield* InstanceState.get(state)
      return yield* s.mutations.withPermits(1)(
        Effect.gen(function* () {
          const mcp = yield* requireMcpConfig(name)
          yield* createAndStore(name, { ...mcp, enabled: true })
        }),
      )
    })

    const disconnect = Effect.fn("MCP.disconnect")(function* (name: string) {
      const s = yield* InstanceState.get(state)
      return yield* s.mutations.withPermits(1)(
        Effect.gen(function* () {
          yield* requireMcpConfig(name)
          yield* closeClient(s, name)
          delete s.clients[name]
          s.status[name] = { status: "disabled" }
        }),
      )
    })

    function requestTimeout(s: State, name: string, configured: McpEntry | undefined, fallback?: number) {
      const staticTimeout = configured && isMcpConfigured(configured) ? configured.timeout : undefined
      return s.config[name]?.timeout ?? staticTimeout ?? fallback
    }

    const generations = new WeakMap<MCPClient, Map<string, { key: string; listed: MCPToolDef[]; token: object }>>()
    const snapshot = Effect.fn("MCP.snapshot")(function* () {
      yield* refreshManaged()
      const result: NativeTool[] = []
      const s = yield* InstanceState.get(state)

      const cfg = yield* cfgSvc.get()
      const config = cfg.mcp ?? {}
      const defaultTimeout = cfg.experimental?.mcp_timeout
      const directory = yield* InstanceState.directory

      for (const [clientName, client] of Object.entries(s.clients)) {
        if (s.status[clientName]?.status !== "connected") continue
        const mcpConfig = config[clientName]
        const listed = s.defs[clientName]
        if (!listed) {
          yield* Effect.logWarning("missing cached tools for connected server", { clientName })
          continue
        }
        const timeout = requestTimeout(s, clientName, mcpConfig, defaultTimeout)
        const isManaged = !mcpConfig && !!s.managedCommands[clientName]
        const managed = isManaged
          ? yield* Effect.tryPromise({
              try: () => mcpDocker.managedServers.inspect(clientName),
              catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
            }).pipe(Effect.catch(() => Effect.succeed(undefined)))
          : undefined
        const profile = managed ? yield* Effect.tryPromise({
          try: () => mcpDocker.managedServers.config(clientName, managed.scope === "local" ? directory : undefined),
          catch: (cause) => cause,
        }).pipe(Effect.orElseSucceed(() => undefined)) : undefined
        const key = JSON.stringify({ config: s.config[clientName], profile, managed, timeout })
        const cached = generations.get(client) ?? new Map()
        generations.set(client, cached)
        const previous = cached.get(clientName)
        const generation = previous?.key === key && previous.listed === listed ? previous.token : {}
        cached.set(clientName, { key, listed, token: generation })
        for (const def of listed) {
          if (isManaged && !managed) continue
          if (managed && !managed.activated) continue
          if (managed && !profile?.allowedTools.includes(def.name)) continue
          result.push({
            server: clientName,
            generation,
            def: structuredClone(def),
            complete: McpCatalog.complete(def),
            client,
            timeout,
            deadline: RequestPolicy.deadline("tool", profile?.requestPolicy, timeout, def.name),
            authorize: managed ? () => mcpDocker.managedServers.authorize(directory, clientName, def.name) : undefined,
            recordResult: managed
              ? (result) => mcpDocker.managedServers.recordCallResult(directory, clientName, def.name, result)
              : undefined,
          })
        }
      }
      return result
    })

    const tools = () =>
      snapshot().pipe(
        Effect.map((items) =>
          Object.fromEntries(items.map((item) => [McpCatalog.toolName(item.server, item.def.name), item])),
        ),
      )

    const callProtected: Interface["callProtected"] = (tool, args, validate) =>
      Effect.gen(function* () {
        const current = (yield* snapshot()).find(
          (item) => item.server === tool.server && item.def.name === tool.def.name,
        )
        if (!current || current.generation !== tool.generation)
          return yield* Effect.fail(new Error("Stale MCP tool call"))
        if (current.authorize) {
          yield* Effect.tryPromise({
            try: current.authorize,
            catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
          })
          // Authorization can wait on inventory/image I/O. Observe revocations
          // completed during that wait before using the captured connection.
          const authorized = (yield* snapshot()).find(
            (item) => item.server === tool.server && item.def.name === tool.def.name,
          )
          if (authorized?.generation !== tool.generation)
            return yield* Effect.fail(new Error("Stale MCP tool call"))
        }
        const s = yield* InstanceState.get(state)
        return yield* Effect.tryPromise({
          try: (signal) => {
            // Permission/inventory checks may yield. Never switch to a replacement client.
            if (
              s.clients[tool.server] !== current.client ||
              s.defs[tool.server] !== generations.get(current.client)?.get(tool.server)?.listed ||
              generations.get(current.client)?.get(tool.server)?.token !== tool.generation ||
              s.status[tool.server]?.status !== "connected"
            )
              throw new Error("Stale MCP tool call")
            signal.throwIfAborted()
            return McpCatalog.callTool(
              current.def,
              current.client,
              args,
              signal,
              current.deadline ?? RequestPolicy.deadline("tool", undefined, current.timeout),
              current.recordResult,
              validate,
            )
          },
          catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
        })
      })

    function collectFromConnected<T extends { name: string }>(
      s: State,
      listFn: (c: Client, timeout?: number | RequestPolicy.Deadline, signal?: AbortSignal) => Promise<T[]>,
      label: string,
      key?: (item: T) => string,
      targetClientName?: string,
    ) {
      return Effect.gen(function* () {
        const cfg = yield* cfgSvc.get()
        const directory = yield* InstanceState.directory
        return yield* Effect.forEach(
          Object.entries(s.clients).filter(
            ([name]) => s.status[name]?.status === "connected" && (!targetClientName || name === targetClientName),
          ),
          ([clientName, client]) => Effect.gen(function* () {
            const managed = !!s.managedCommands[clientName]
            const profile = managed ? yield* Effect.tryPromise({
              try: async () => {
                await mcpDocker.managedServers.authorize(directory, clientName, label, "discovery")
                return mcpDocker.managedServers.config(clientName, directory)
              },
              catch: (cause) => cause,
            }).pipe(Effect.orElseSucceed(() => undefined)) : undefined
            if (managed && !profile) return []
            const kind = label === "resource templates" ? "resourceTemplates" : label === "prompts" ? "prompts" : "resources"
            const items = yield* McpCatalog.fetch(clientName, client, (c, signal) => listFn(c,
              RequestPolicy.deadline("discovery", profile?.requestPolicy,
                requestTimeout(s, clientName, cfg.mcp?.[clientName], cfg.experimental?.mcp_timeout),
                    ), signal,
                  ), label, key,
              )
            return Object.entries(items ?? {}).filter(([, item]) =>
              RequestPolicy.allows(profile?.permissions, kind, key ? key(item) : item.name),
              )
          }),
          { concurrency: "unbounded" },
        ).pipe(Effect.map((results) => Object.fromEntries<T & { client: string }>(results.flat())))
      })
    }

    const prompts = Effect.fn("MCP.prompts")(function* () {
      yield* refreshManaged()
      return yield* collectFromConnected(yield* InstanceState.get(state), McpCatalog.prompts, "prompts")
    })

    const resources = Effect.fn("MCP.resources")(function* (clientName?: string) {
      yield* refreshManaged()
      return yield* collectFromConnected(
        yield* InstanceState.get(state),
        McpCatalog.resources,
        "resources",
        (resource) => resource.uri,
        clientName,
      )
    })

    const resourceTemplates = Effect.fn("MCP.resourceTemplates")(function* (clientName?: string) {
      yield* refreshManaged()
      return yield* collectFromConnected(
        yield* InstanceState.get(state),
        McpCatalog.resourceTemplates,
        "resource templates",
        (template) => template.uriTemplate,
        clientName,
      )
    })

    const withClient = Effect.fnUntraced(function* <A>(
      clientName: string,
      fn: (client: MCPClient, options: Parameters<MCPClient["readResource"]>[1]) => Promise<A>,
      label: string,
      meta?: Record<string, unknown>,
    ) {
      yield* refreshManaged()
      const s = yield* InstanceState.get(state)
      const client = s.clients[clientName]
      if (!client) {
        yield* Effect.logWarning(`client not found for ${label}`, { clientName })
        return undefined
      }
      const cfg = yield* cfgSvc.get()
      const directory = yield* InstanceState.directory
      return yield* Effect.tryPromise({
        try: async (signal) => {
          const managed = !!s.managedCommands[clientName]
          if (managed) await mcpDocker.managedServers.authorize(directory, clientName,
            String(meta?.resourceUri ?? meta?.promptName ?? ""), label === "readResource" ? "resources" : "prompts",
            )
          const profile = managed ? await mcpDocker.managedServers.config(clientName, directory) : undefined
          return McpRequest.request(RequestPolicy.deadline("read", profile?.requestPolicy,
            requestTimeout(s, clientName, cfg.mcp?.[clientName], cfg.experimental?.mcp_timeout),
            ),
            (options) => fn(client, options), signal,
          ).then(
              async (value) => {
                if (managed) await mcpDocker.managedServers.recordCallResult(directory, clientName, label, "succeeded")
                return value
              },
              async (cause) => {
                if (managed) await mcpDocker.managedServers.recordCallResult(directory, clientName, label, "failed")
                throw cause
              },
            )
        },
        catch: (error) => error,
      }).pipe(
        Effect.tapError((error) =>
          Effect.logError(`failed to ${label}`, {
            clientName,
            ...meta,
            error: error instanceof Error ? error.message : String(error),
          }),
        ),
        Effect.orElseSucceed(() => undefined),
      )
    })

    const getPrompt = Effect.fn("MCP.getPrompt")(function* (
      clientName: string,
      name: string,
      args?: Record<string, string>,
    ) {
      return yield* withClient(
        clientName,
        (client, options) => client.getPrompt({ name, arguments: args }, options),
        "getPrompt",
        { promptName: name },
      )
    })

    const readResource = Effect.fn("MCP.readResource")(function* (clientName: string, resourceUri: string) {
      return yield* withClient(
        clientName,
        (client, options) => client.readResource({ uri: resourceUri }, options),
        "readResource",
        { resourceUri },
      )
    })

    const getMcpConfig = Effect.fnUntraced(function* (mcpName: string) {
      const s = yield* InstanceState.get(state)
      if (s.config[mcpName]) return s.config[mcpName]

      const cfg = yield* cfgSvc.get()
      const mcpConfig = cfg.mcp?.[mcpName]
      if (!mcpConfig || !isMcpConfigured(mcpConfig)) return undefined
      return mcpConfig
    })

    const requireMcpConfig = Effect.fnUntraced(function* (mcpName: string) {
      const mcpConfig = yield* getMcpConfig(mcpName)
      if (!mcpConfig) return yield* new NotFoundError({ name: mcpName })
      return mcpConfig
    })

    const startAuth = Effect.fn("MCP.startAuth")(function* (mcpName: string) {
      const mcpConfig = yield* requireMcpConfig(mcpName)
      if (mcpConfig.type !== "remote") throw new Error(`MCP server ${mcpName} is not a remote server`)
      if (mcpConfig.oauth === false) throw new Error(`MCP server ${mcpName} has OAuth explicitly disabled`)
      const url = remoteURL(mcpConfig.url)
      if (!url) throw new Error(`Invalid MCP URL for "${mcpName}"`)

      // OAuth config is optional - if not provided, we'll use auto-discovery
      const oauthConfig = typeof mcpConfig.oauth === "object" ? mcpConfig.oauth : undefined

      // Resolve effective redirect URI: explicit redirectUri > callbackPort shorthand > default
      const effectiveRedirectUri =
        oauthConfig?.redirectUri ??
        (oauthConfig?.callbackPort ? `http://127.0.0.1:${oauthConfig.callbackPort}${OAUTH_CALLBACK_PATH}` : undefined)

      // Start the callback server with custom redirectUri if configured
      yield* Effect.promise(() => McpOAuthCallback.ensureRunning(effectiveRedirectUri))

      const oauthState = Array.from(crypto.getRandomValues(new Uint8Array(32)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
      yield* auth.updateOAuthState(mcpName, oauthState)
      let capturedUrl: URL | undefined
      const authProvider = new McpOAuthPendingProvider(
        mcpName,
        mcpConfig.url,
        {
          clientId: oauthConfig?.clientId,
          clientSecret: oauthConfig?.clientSecret,
          scope: oauthConfig?.scope,
          redirectUri: effectiveRedirectUri,
        },
        {
          onRedirect: async (url) => {
            capturedUrl = url
          },
        },
        auth,
      )

      const transport = new StreamableHTTPClientTransport(url, {
        authProvider,
        requestInit: mcpConfig.headers ? { headers: mcpConfig.headers } : undefined,
      })
      const directory = yield* InstanceState.directory

      return yield* Effect.tryPromise({
        try: () => {
          const client = createClient(directory)
          return client.connect(transport).then(async () => {
            await authProvider.commit()
            return { authorizationUrl: "", oauthState, client } satisfies AuthResult
          })
        },
        catch: (error) => error,
      }).pipe(
        Effect.catch((error) => {
          if (error instanceof UnauthorizedError && capturedUrl) {
            pendingOAuthTransports.set(mcpName, { transport, provider: authProvider })
            return Effect.succeed({ authorizationUrl: capturedUrl.toString(), oauthState } satisfies AuthResult)
          }
          return Effect.die(error)
        }),
      )
    })

    const authenticate = Effect.fn("MCP.authenticate")(function* (
      mcpName: string,
      onAuthorization?: (authorizationUrl: string) => void,
    ) {
      const result = yield* startAuth(mcpName)
      if (!result.authorizationUrl) {
        const client = "client" in result ? result.client : undefined
        const mcpConfig = yield* requireMcpConfig(mcpName).pipe(
          Effect.tapError(() => Effect.tryPromise(() => client?.close() ?? Promise.resolve()).pipe(Effect.ignore)),
        )

        const listed = client
          ? client.getServerCapabilities()?.tools
            ? yield* McpCatalog.defs(client, mcpConfig.timeout)
            : []
          : undefined
        if (!client || !listed) {
          yield* Effect.tryPromise(() => client?.close() ?? Promise.resolve()).pipe(Effect.ignore)
          return { status: "failed", error: "Failed to get tools" } satisfies Status
        }

        const s = yield* InstanceState.get(state)
        yield* auth.clearOAuthState(mcpName)
        return yield* storeClient(s, mcpName, client, listed, client.getInstructions()?.trim(), mcpConfig.timeout)
      }

      const callbackPromise = McpOAuthCallback.waitForCallback(result.oauthState, mcpName)
      onAuthorization?.(result.authorizationUrl)

      yield* browser.open(result.authorizationUrl).pipe(
        Effect.catch(() => {
          return events.publish(BrowserOpenFailed, { mcpName, url: result.authorizationUrl }).pipe(Effect.ignore)
        }),
      )

      const code = yield* Effect.promise(() => callbackPromise)

      const storedState = yield* auth.getOAuthState(mcpName)
      if (storedState !== result.oauthState) {
        yield* auth.clearOAuthState(mcpName)
        throw new Error("OAuth state mismatch - potential CSRF attack")
      }
      yield* auth.clearOAuthState(mcpName)
      return yield* finishAuth(mcpName, code)
    })

    const finishAuth = Effect.fn("MCP.finishAuth")(function* (mcpName: string, authorizationCode: string) {
      yield* requireMcpConfig(mcpName)
      const pending = pendingOAuthTransports.get(mcpName)
      if (!pending) throw new Error(`No pending OAuth flow for MCP server: ${mcpName}`)

      const error = yield* Effect.tryPromise({
        try: () => pending.transport.finishAuth(authorizationCode),
        catch: (error) => error,
      }).pipe(
        Effect.match({
          onFailure: (error) => (error instanceof Error ? error.message : String(error)),
          onSuccess: () => undefined,
        }),
      )

      if (error) return { status: "failed", error: `OAuth completion failed: ${error}` } satisfies Status

      yield* Effect.promise(() => pending.provider?.commit() ?? Promise.resolve())
      yield* auth.clearCodeVerifier(mcpName)
      pendingOAuthTransports.delete(mcpName)

      const mcpConfig = yield* requireMcpConfig(mcpName)

      return yield* createAndStore(mcpName, { ...mcpConfig, enabled: true })
    })

    const removeAuth = Effect.fn("MCP.removeAuth")(function* (mcpName: string) {
      yield* auth.remove(mcpName)
      McpOAuthCallback.cancelPending(mcpName)
      pendingOAuthTransports.delete(mcpName)
    })

    const supportsOAuth = Effect.fn("MCP.supportsOAuth")(function* (mcpName: string) {
      const mcpConfig = yield* requireMcpConfig(mcpName)
      return mcpConfig.type === "remote" && mcpConfig.oauth !== false
    })

    const hasStoredTokens = Effect.fn("MCP.hasStoredTokens")(function* (mcpName: string) {
      const entry = yield* auth.get(mcpName)
      return !!entry?.tokens
    })

    const getAuthStatus = Effect.fn("MCP.getAuthStatus")(function* (mcpName: string) {
      const runtimeConfig = (yield* InstanceState.has(state))
        ? (yield* InstanceState.get(state)).config[mcpName]
        : undefined
      const mcpConfig = runtimeConfig ?? (yield* cfgSvc.get()).mcp?.[mcpName]
      if (!mcpConfig || !isMcpConfigured(mcpConfig) || mcpConfig.type !== "remote") return "not_authenticated"
      const entry = yield* auth.getForUrl(mcpName, mcpConfig.url)
      if (!entry?.tokens) return "not_authenticated"
      if (entry.tokens.expiresAt && entry.tokens.expiresAt < Date.now() / 1000) return "expired"
      return "authenticated"
    })

    return Service.of({
      snapshot,
      callProtected,
      status,
      managedObservation,
      managedInventory,
      reconcileManaged,
      clients,
      instructions,
      tools,
      prompts,
      resources,
      resourceTemplates,
      add,
      connect,
      disconnect,
      getPrompt,
      readResource,
      startAuth,
      authenticate,
      finishAuth,
      removeAuth,
      supportsOAuth,
      hasStoredTokens,
      getAuthStatus,
    })
  }),
)

export type AuthStatus = "authenticated" | "expired" | "not_authenticated"

export const node = LayerNode.make({
  service: Service,
  layer: layer,
  deps: [CrossSpawnSpawner.node, McpAuth.node, EventV2Bridge.node, Config.node, McpBrowser.node, McpDocker.node],
})

export * as MCP from "."
