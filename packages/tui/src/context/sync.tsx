import type {
  Message,
  Agent,
  Provider,
  Session,
  Part,
  AssistantMessage,
  Config,
  Todo,
  Command,
  PermissionRequest,
  QuestionRequest,
  LspStatus,
  McpStatus,
  McpResource,
  FormatterStatus,
  SessionStatus,
  ProviderListResponse,
  ProviderAuthMethod,
  VcsInfo,
  SnapshotFileDiff,
  ConsoleState,
  SessionFailure,
} from "@opencode-ai/sdk/v2"
import { createStore, produce, reconcile } from "solid-js/store"
import { useProject } from "./project"
import { useEvent } from "./event"
import { useSDK } from "./sdk"
import { useTuiStartup } from "./runtime"
import { createSimpleContext } from "./helper"
import { useExit } from "./exit"
import { useArgs } from "./args"
import { batch, onMount } from "solid-js"
import path from "path"
import { useKV } from "./kv"
import { usePermission } from "./permission"

const emptyConsoleState: ConsoleState = {
  consoleManagedProviders: [],
  switchableOrgCount: 0,
}

function search<T>(items: T[], target: string, key: (item: T) => string) {
  let left = 0
  let right = items.length - 1
  while (left <= right) {
    const middle = Math.floor((left + right) / 2)
    const value = key(items[middle])
    if (value === target) return { found: true, index: middle }
    if (value < target) left = middle + 1
    else right = middle - 1
  }
  return { found: false, index: left }
}

function compareMessage(a: Message, b: Message) {
  return a.time.created - b.time.created || a.id.localeCompare(b.id)
}

function adaptV2Message(sessionID: string, input: unknown): { info: Message; parts: Part[] } | undefined {
  if (!input || typeof input !== "object") return undefined
  const value = input as Record<string, unknown>
  if (value.type !== "user" && value.type !== "assistant") return undefined
  const time = value.time
  if (!time || typeof time !== "object") return undefined
  const failure = value.error ? toLegacyError(value.error as SessionFailure) : undefined
  const info = value.type === "user"
    ? {
        id: value.id,
        sessionID,
        role: "user",
        time,
        agent: value.agent ?? "",
        model: value.model ?? { providerID: "", modelID: "" },
        tools: value.tools ?? {},
      }
    : {
        id: value.id,
        sessionID,
        role: "assistant",
        time,
        parentID: value.parentID ?? "",
        modelID: value.model && typeof value.model === "object" ? (value.model as Record<string, unknown>).modelID ?? "" : "",
        providerID: value.model && typeof value.model === "object" ? (value.model as Record<string, unknown>).providerID ?? "" : "",
        mode: "",
        agent: value.agent ?? "",
        path: { cwd: "", root: "" },
        cost: value.cost ?? 0,
        tokens: value.tokens ?? { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        ...(failure ? { error: failure } : {}),
      }
  const parts: Part[] = []
  if (typeof value.id !== "string") return undefined
  if (value.type === "user" && typeof value.text === "string") {
    parts.push({ id: `prt_v2_${value.id}`, sessionID, messageID: value.id, type: "text", text: value.text })
  }
  if (value.type === "assistant" && Array.isArray(value.content)) {
    for (const item of value.content) {
      if (!item || typeof item !== "object" || typeof item.id !== "string" || typeof item.text !== "string") continue
      if (item.type === "text") parts.push({ id: item.id, sessionID, messageID: value.id, type: "text", text: item.text })
      if (item.type === "reasoning") {
        parts.push({ id: item.id, sessionID, messageID: value.id, type: "reasoning", text: item.text, time: { start: item.time?.created ?? (time as { created: number }).created, end: item.time?.completed } })
      }
    }
  }
  return { info: info as unknown as Message, parts }
}

const messageKey = (message: Message) => message.time.created + message.id

const emptyTokens = () => ({ input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } })

// The default renderer understands the legacy assistant error union. Map the
// sanitized V2 failure onto it so classified provider errors stay visible.
function toLegacyError(error: SessionFailure): AssistantMessage["error"] {
  if (error.type === "unknown") return { name: "UnknownError", data: { message: error.message } }
  const status = "status" in error ? error.status : undefined
  const statusCode = typeof status === "number" ? status : undefined
  return {
    name: "APIError",
    data: {
      message: error.message,
      ...(statusCode === undefined ? {} : { statusCode }),
      isRetryable: false,
    },
  }
}

export const {
  context: SyncContext,
  use: useSync,
  provider: SyncProvider,
} = createSimpleContext({
  name: "Sync",
  init: () => {
    const startup = useTuiStartup()
    const kv = useKV()
    const permission = usePermission()
    const [store, setStore] = createStore<{
      status: "loading" | "partial" | "complete"
      provider: Provider[]
      provider_default: Record<string, string>
      provider_next: ProviderListResponse
      console_state: ConsoleState
      capabilities: {
        experimentalBackgroundSubagents: boolean
      }
      provider_auth: Record<string, ProviderAuthMethod[]>
      agent: Agent[]
      command: Command[]
      permission: {
        [sessionID: string]: PermissionRequest[]
      }
      question: {
        [sessionID: string]: QuestionRequest[]
      }
      config: Config
      session: Session[]
      session_status: {
        [sessionID: string]: SessionStatus
      }
      session_diff: {
        [sessionID: string]: SnapshotFileDiff[]
      }
      todo: {
        [sessionID: string]: Todo[]
      }
      message: {
        [sessionID: string]: Message[]
      }
      part: {
        [messageID: string]: Part[]
      }
      lsp: LspStatus[]
      mcp: {
        [key: string]: McpStatus
      }
      mcp_resource: {
        [key: string]: McpResource
      }
      formatter: FormatterStatus[]
      vcs: VcsInfo | undefined
    }>({
      provider_next: {
        all: [],
        default: {},
        connected: [],
      },
      console_state: emptyConsoleState,
      capabilities: {
        experimentalBackgroundSubagents: false,
      },
      provider_auth: {},
      config: {},
      status: "loading",
      agent: [],
      permission: {},
      question: {},
      command: [],
      provider: [],
      provider_default: {},
      session: [],
      session_status: {},
      session_diff: {},
      todo: {},
      message: {},
      part: {},
      lsp: [],
      mcp: {},
      mcp_resource: {},
      formatter: [],
      vcs: undefined,
    })

    const event = useEvent()
    const project = useProject()
    const sdk = useSDK()

    const fullSyncedSessions = new Set<string>()
    const syncingSessions = new Map<string, Promise<void>>()
    const previousV2Cursor = new Map<string, string>()
    const hydratingSessions = new Map<string, { messages: Set<string>; parts: Set<string> }>()
    const touchMessage = (sessionID: string, messageID: string) => {
      hydratingSessions.get(sessionID)?.messages.add(messageID)
    }
    const touchPart = (sessionID: string, partID: string) => {
      hydratingSessions.get(sessionID)?.parts.add(partID)
    }

    // The default session renderer consumes the legacy-shaped message/part
    // stores below. V2 sessions never emit the legacy `message.*` events, so
    // the `session.next.*` cases further down upsert the same shapes live,
    // mirroring what `adaptV2Message` produces during hydration.
    const upsertMessage = (info: Message) => {
      touchMessage(info.sessionID, info.id)
      const messages = store.message[info.sessionID]
      if (!messages) {
        setStore("message", info.sessionID, [info])
        return
      }
      const result = search(messages, messageKey(info), messageKey)
      if (result.found) {
        setStore("message", info.sessionID, result.index, reconcile(info))
        return
      }
      setStore(
        "message",
        info.sessionID,
        produce((draft) => {
          draft.splice(result.index, 0, info)
        }),
      )
      const updated = store.message[info.sessionID]
      if (updated.length > 100) {
        const oldest = updated[0]
        batch(() => {
          setStore(
            "message",
            info.sessionID,
            produce((draft) => {
              draft.shift()
            }),
          )
          setStore(
            "part",
            produce((draft) => {
              delete draft[oldest.id]
            }),
          )
        })
      }
    }

    const upsertPart = (part: Part) => {
      touchPart(part.sessionID, part.id)
      const parts = store.part[part.messageID]
      if (!parts) {
        setStore("part", part.messageID, [part])
        return
      }
      const result = search(parts, part.id, (item) => item.id)
      if (result.found) {
        setStore("part", part.messageID, result.index, reconcile(part))
        return
      }
      setStore(
        "part",
        part.messageID,
        produce((draft) => {
          draft.splice(result.index, 0, part)
        }),
      )
    }

    function sessionListQuery(): { scope?: "project"; path?: string } {
      if (!kv.get("session_directory_filter_enabled", true)) return { scope: "project" }
      if (!project.data.instance.path.worktree || !project.data.instance.path.directory) return { scope: "project" }
      return {
        path: path
          .relative(path.resolve(project.data.instance.path.worktree), project.data.instance.path.directory)
          .replaceAll("\\", "/"),
      }
    }

    function listSessions() {
      return sdk.client.session
        .list({ start: Date.now() - 30 * 24 * 60 * 60 * 1000, ...sessionListQuery() })
        .then((x) => (x.data ?? []).toSorted((a, b) => a.id.localeCompare(b.id)))
    }

    event.subscribe((event, { directory, workspace }) => {
      switch (event.type) {
        case "server.instance.disposed":
          void bootstrap()
          break
        case "permission.replied": {
          const requests = store.permission[event.properties.sessionID]
          if (!requests) break
          const match = search(requests, event.properties.requestID, (r) => r.id)
          if (!match.found) break
          setStore(
            "permission",
            event.properties.sessionID,
            produce((draft) => {
              draft.splice(match.index, 1)
            }),
          )
          break
        }

        case "permission.asked": {
          const request = event.properties
          if (permission.mode === "auto") {
            void sdk.client.permission.reply({
              requestID: request.id,
              reply: "once",
              directory,
              workspace,
            })
            break
          }
          const requests = store.permission[request.sessionID]
          if (!requests) {
            setStore("permission", request.sessionID, [request])
            break
          }
          const match = search(requests, request.id, (r) => r.id)
          if (match.found) {
            setStore("permission", request.sessionID, match.index, reconcile(request))
            break
          }
          setStore(
            "permission",
            request.sessionID,
            produce((draft) => {
              draft.splice(match.index, 0, request)
            }),
          )
          break
        }

        case "question.replied":
        case "question.rejected": {
          const requests = store.question[event.properties.sessionID]
          if (!requests) break
          const match = search(requests, event.properties.requestID, (r) => r.id)
          if (!match.found) break
          setStore(
            "question",
            event.properties.sessionID,
            produce((draft) => {
              draft.splice(match.index, 1)
            }),
          )
          break
        }

        case "question.asked": {
          const request = event.properties
          const requests = store.question[request.sessionID]
          if (!requests) {
            setStore("question", request.sessionID, [request])
            break
          }
          const match = search(requests, request.id, (r) => r.id)
          if (match.found) {
            setStore("question", request.sessionID, match.index, reconcile(request))
            break
          }
          setStore(
            "question",
            request.sessionID,
            produce((draft) => {
              draft.splice(match.index, 0, request)
            }),
          )
          break
        }

        case "todo.updated":
          setStore("todo", event.properties.sessionID, event.properties.todos)
          break

        case "session.diff":
          setStore("session_diff", event.properties.sessionID, event.properties.diff)
          break

        case "session.deleted": {
          const result = search(store.session, event.properties.info.id, (s) => s.id)
          if (result.found) {
            setStore(
              "session",
              produce((draft) => {
                draft.splice(result.index, 1)
              }),
            )
          }
          break
        }
        case "session.updated": {
          const result = search(store.session, event.properties.info.id, (s) => s.id)
          if (result.found) {
            setStore("session", result.index, reconcile(event.properties.info))
            break
          }
          setStore(
            "session",
            produce((draft) => {
              draft.splice(result.index, 0, event.properties.info)
            }),
          )
          break
        }

        case "session.next.moved": {
          const result = search(store.session, event.properties.sessionID, (s) => s.id)
          if (!result.found) break
          setStore(
            "session",
            result.index,
            produce((session) => {
              session.directory = event.properties.location.directory
              session.path = event.properties.subdirectory
              session.workspaceID = event.properties.location.workspaceID
              session.time.updated = event.properties.timestamp
            }),
          )
          break
        }

        case "session.next.title.updated": {
          const result = search(store.session, event.properties.sessionID, (s) => s.id)
          if (!result.found) break
          setStore(
            "session",
            result.index,
            produce((session) => {
              session.title = event.properties.title
            }),
          )
          break
        }

        case "session.next.prompted": {
          const props = event.properties
          upsertMessage({
            id: props.messageID,
            sessionID: props.sessionID,
            role: "user",
            time: { created: props.timestamp },
            agent: "",
            model: { providerID: "", modelID: "" },
            tools: {},
          })
          if (props.prompt.text) {
            upsertPart({
              id: `prt_v2_${props.messageID}`,
              sessionID: props.sessionID,
              messageID: props.messageID,
              type: "text",
              text: props.prompt.text,
            })
          }
          break
        }

        case "session.next.preparation.failed": {
          const props = event.properties
          const lastUser = (store.message[props.sessionID] ?? []).findLast((message) => message.role === "user")
          upsertMessage({
            id: props.messageID,
            sessionID: props.sessionID,
            role: "assistant",
            time: { created: props.timestamp, completed: props.timestamp },
            error: { name: "UnknownError", data: { message: props.message } },
            parentID: lastUser?.id ?? "",
            modelID: lastUser?.model?.modelID ?? "",
            providerID: lastUser?.model?.providerID ?? "",
            mode: "",
            agent: lastUser?.agent ?? "",
            path: { cwd: "", root: "" },
            cost: 0,
            tokens: emptyTokens(),
          })
          break
        }

        case "session.next.step.started": {
          const props = event.properties
          upsertMessage({
            id: props.assistantMessageID,
            sessionID: props.sessionID,
            role: "assistant",
            time: { created: props.timestamp },
            parentID: "",
            modelID: props.model.id,
            providerID: props.model.providerID,
            mode: "",
            agent: props.agent,
            path: { cwd: "", root: "" },
            cost: 0,
            tokens: emptyTokens(),
          })
          break
        }

        case "session.next.step.ended": {
          const props = event.properties
          touchMessage(props.sessionID, props.assistantMessageID)
          const messages = store.message[props.sessionID]
          const index = messages?.findIndex((item) => item.id === props.assistantMessageID) ?? -1
          if (index === -1) break
          setStore(
            "message",
            props.sessionID,
            index,
            produce((draft: Message) => {
              if (draft.role !== "assistant") return
              draft.time.completed = props.timestamp
              draft.finish = props.finish
              draft.cost = props.cost
              draft.tokens = { ...props.tokens }
            }),
          )
          break
        }

        case "session.next.step.failed": {
          const props = event.properties
          touchMessage(props.sessionID, props.assistantMessageID)
          const messages = store.message[props.sessionID]
          const index = messages?.findIndex((item) => item.id === props.assistantMessageID) ?? -1
          if (index === -1) break
          setStore(
            "message",
            props.sessionID,
            index,
            produce((draft: Message) => {
              if (draft.role !== "assistant") return
              draft.time.completed = props.timestamp
              draft.error = toLegacyError(props.error)
            }),
          )
          break
        }

        case "session.next.text.started": {
          const props = event.properties
          if (store.part[props.assistantMessageID]?.some((part) => part.id === props.textID)) break
          upsertPart({
            id: props.textID,
            sessionID: props.sessionID,
            messageID: props.assistantMessageID,
            type: "text",
            text: "",
          })
          break
        }

        case "session.next.text.delta": {
          const props = event.properties
          const parts = store.part[props.assistantMessageID]
          const index = parts?.findIndex((part) => part.id === props.textID) ?? -1
          if (index === -1) break
          touchPart(props.sessionID, props.textID)
          setStore(
            "part",
            props.assistantMessageID,
            index,
            produce((draft: Part) => {
              if (draft.type === "text") draft.text += props.delta
            }),
          )
          break
        }

        case "session.next.text.ended": {
          const props = event.properties
          upsertPart({
            id: props.textID,
            sessionID: props.sessionID,
            messageID: props.assistantMessageID,
            type: "text",
            text: props.text,
          })
          break
        }

        case "session.next.reasoning.started": {
          const props = event.properties
          if (store.part[props.assistantMessageID]?.some((part) => part.id === props.reasoningID)) break
          upsertPart({
            id: props.reasoningID,
            sessionID: props.sessionID,
            messageID: props.assistantMessageID,
            type: "reasoning",
            text: "",
            time: { start: props.timestamp },
          })
          break
        }

        case "session.next.reasoning.delta": {
          const props = event.properties
          const parts = store.part[props.assistantMessageID]
          const index = parts?.findIndex((part) => part.id === props.reasoningID) ?? -1
          if (index === -1) break
          touchPart(props.sessionID, props.reasoningID)
          setStore(
            "part",
            props.assistantMessageID,
            index,
            produce((draft: Part) => {
              if (draft.type === "reasoning") draft.text += props.delta
            }),
          )
          break
        }

        case "session.next.reasoning.ended": {
          const props = event.properties
          const parts = store.part[props.assistantMessageID]
          const index = parts?.findIndex((part) => part.id === props.reasoningID) ?? -1
          if (index === -1) {
            upsertPart({
              id: props.reasoningID,
              sessionID: props.sessionID,
              messageID: props.assistantMessageID,
              type: "reasoning",
              text: props.text,
              time: { start: props.timestamp, end: props.timestamp },
            })
            break
          }
          touchPart(props.sessionID, props.reasoningID)
          setStore(
            "part",
            props.assistantMessageID,
            index,
            produce((draft: Part) => {
              if (draft.type !== "reasoning") return
              draft.text = props.text
              draft.time = { start: draft.time?.start ?? props.timestamp, end: props.timestamp }
            }),
          )
          break
        }

        case "session.status": {
          setStore("session_status", event.properties.sessionID, event.properties.status)
          break
        }

        case "message.updated": {
          upsertMessage(event.properties.info)
          break
        }
        case "message.removed": {
          touchMessage(event.properties.sessionID, event.properties.messageID)
          const messages = store.message[event.properties.sessionID]
          const index = messages.findIndex((message) => message.id === event.properties.messageID)
          if (index !== -1) {
            setStore(
              "message",
              event.properties.sessionID,
              produce((draft) => {
                draft.splice(index, 1)
              }),
            )
          }
          break
        }
        case "message.part.updated": {
          upsertPart(event.properties.part)
          break
        }

        case "message.part.delta": {
          const parts = store.part[event.properties.messageID]
          if (!parts) break
          const result = search(parts, event.properties.partID, (part) => part.id)
          if (!result.found) break
          touchPart(event.properties.sessionID, event.properties.partID)
          setStore(
            "part",
            event.properties.messageID,
            produce((draft) => {
              const part = draft[result.index]
              const field = event.properties.field as keyof typeof part
              const existing = part[field] as string | undefined
              ;(part[field] as string) = (existing ?? "") + event.properties.delta
            }),
          )
          break
        }

        case "message.part.removed": {
          touchPart(event.properties.sessionID, event.properties.partID)
          const parts = store.part[event.properties.messageID]
          const result = search(parts, event.properties.partID, (part) => part.id)
          if (result.found) {
            setStore(
              "part",
              event.properties.messageID,
              produce((draft) => {
                draft.splice(result.index, 1)
              }),
            )
          }
          break
        }

        case "lsp.updated": {
          const workspace = project.workspace.current()
          void sdk.client.lsp.status({ workspace }).then((x) => setStore("lsp", x.data ?? []))
          break
        }

        case "vcs.branch.updated": {
          if (workspace === project.workspace.current()) {
            setStore("vcs", { branch: event.properties.branch })
          }
          break
        }
      }
    })

    const exit = useExit()
    const args = useArgs()

    async function bootstrap(input: { fatal?: boolean } = {}) {
      const fatal = input.fatal ?? true
      const workspace = project.workspace.current()
      const projectPromise = project.sync()
      const sessionListPromise = projectPromise.then(() => listSessions())

      // blocking - include session.list when continuing a session
      const providersPromise = sdk.client.config.providers({ workspace }, { throwOnError: true })
      const providerListPromise = sdk.client.provider.list({ workspace }, { throwOnError: true })
      const capabilitiesPromise = sdk.client.experimental.capabilities
        .get({ workspace }, { throwOnError: true })
        .then((x) => x.data)
        .catch(() => undefined)
      const consoleStatePromise = sdk.client.experimental.console
        .get({ workspace }, { throwOnError: true })
        .then((x) => x.data)
        .catch(() => emptyConsoleState)
      const agentsPromise = sdk.client.app.agents({ workspace }, { throwOnError: true })
      const configPromise = sdk.client.config.get({ workspace }, { throwOnError: true })
      await Promise.all([
        providersPromise,
        providerListPromise,
        capabilitiesPromise,
        agentsPromise,
        configPromise,
        projectPromise,
        ...(args.continue ? [sessionListPromise] : []),
      ])
        .then(async () => {
          const providersResponse = providersPromise.then((x) => x.data!)
          const providerListResponse = providerListPromise.then((x) => x.data!)
          const capabilitiesResponse = capabilitiesPromise
          const consoleStateResponse = consoleStatePromise
          const agentsResponse = agentsPromise.then((x) => x.data ?? [])
          const configResponse = configPromise.then((x) => x.data!)
          const sessionListResponse = args.continue ? sessionListPromise : undefined

          return Promise.all([
            providersResponse,
            providerListResponse,
            capabilitiesResponse,
            consoleStateResponse,
            agentsResponse,
            configResponse,
            ...(sessionListResponse ? [sessionListResponse] : []),
          ]).then((responses) => {
            const providers = responses[0]
            const providerList = responses[1]
            const capabilities = responses[2]
            const consoleState = responses[3]
            const agents = responses[4]
            const config = responses[5]
            const sessions = responses[6]

            batch(() => {
              setStore("provider", reconcile(providers.providers))
              setStore("provider_default", reconcile(providers.default))
              setStore("provider_next", reconcile(providerList))
              setStore("capabilities", "experimentalBackgroundSubagents", capabilities?.backgroundSubagents === true)
              setStore("console_state", reconcile(consoleState))
              setStore("agent", reconcile(agents))
              setStore("config", reconcile(config))
              if (sessions !== undefined) setStore("session", reconcile(sessions))
            })
          })
        })
        .then(() => {
          if (store.status !== "complete") setStore("status", "partial")
          // non-blocking
          void Promise.all([
            ...(args.continue ? [] : [sessionListPromise.then((sessions) => setStore("session", reconcile(sessions)))]),
            consoleStatePromise.then((consoleState) => setStore("console_state", reconcile(consoleState))),
            sdk.client.command.list({ workspace }).then((x) => setStore("command", reconcile(x.data ?? []))),
            sdk.client.lsp.status({ workspace }).then((x) => setStore("lsp", reconcile(x.data ?? []))),
            sdk.client.mcp.status({ workspace }).then((x) => setStore("mcp", reconcile(x.data ?? {}))),
            sdk.client.experimental.resource
              .list({ workspace })
              .then((x) => setStore("mcp_resource", reconcile(x.data ?? {}))),
            sdk.client.formatter.status({ workspace }).then((x) => setStore("formatter", reconcile(x.data ?? []))),
            sdk.client.session.status({ workspace }).then((x) => {
              setStore("session_status", reconcile(x.data ?? {}))
            }),
            sdk.client.provider.auth({ workspace }).then((x) => setStore("provider_auth", reconcile(x.data ?? {}))),
            sdk.client.vcs.get({ workspace }).then((x) => setStore("vcs", reconcile(x.data))),
            project.workspace.sync(),
          ]).then(() => {
            setStore("status", "complete")
          })
        })
        .catch(async (e) => {
          console.error("tui bootstrap failed", {
            error: e instanceof Error ? e.message : String(e),
            name: e instanceof Error ? e.name : undefined,
            stack: e instanceof Error ? e.stack : undefined,
          })
          if (fatal) {
            exit(e)
          } else {
            throw e
          }
        })
    }

    onMount(() => {
      void bootstrap()
    })

    const result = {
      data: store,
      set: setStore,
      get status() {
        return store.status
      },
      get ready() {
        if (startup.skipInitialLoading) return true
        return store.status !== "loading"
      },
      get path() {
        return project.instance.path()
      },
      session: {
        get(sessionID: string) {
          const match = search(store.session, sessionID, (s) => s.id)
          if (match.found) return store.session[match.index]
          return undefined
        },
        query() {
          return sessionListQuery()
        },
        async refresh() {
          const list = await listSessions()
          setStore("session", reconcile(list))
        },
        status(sessionID: string) {
          const session = result.session.get(sessionID)
          if (!session) return "idle"
          if (session.time.compacting) return "compacting"
          const messages = store.message[sessionID] ?? []
          const last = messages.at(-1)
          if (!last) return "idle"
          if (last.role === "user") return "working"
          return last.time.completed ? "idle" : "working"
        },
        async sync(sessionID: string) {
          if (fullSyncedSessions.has(sessionID)) return
          const syncing = syncingSessions.get(sessionID)
          if (syncing) return syncing
          const tracker = { messages: new Set<string>(), parts: new Set<string>() }
          hydratingSessions.set(sessionID, tracker)
          const task = (async () => {
            const [session, messages, v2Messages, todo, diff] = await Promise.all([
              sdk.client.session.get({ sessionID }, { throwOnError: true }),
              sdk.client.session.messages({ sessionID, limit: 100 }, { throwOnError: true }),
              sdk.client.v2.session.messages({ sessionID, limit: 100 }, { throwOnError: true }),
              sdk.client.session.todo({ sessionID }),
              sdk.client.session.diff({ sessionID }),
            ])
            if (!Array.isArray(messages.data)) throw new Error("Invalid session messages response")
            if (!Array.isArray(v2Messages.data?.data)) throw new Error("Invalid V2 session messages response")
            if (!session.data) throw new Error("Invalid session response")
            const byID = new Map((messages.data ?? []).map((message) => [message.info.id, message]))
            for (const message of v2Messages.data.data) {
              const adapted = adaptV2Message(sessionID, message)
              if (adapted) {
                const legacy = byID.get(adapted.info.id)
                const info = legacy?.info.role === "user" && adapted.info.role === "user"
                  ? { ...adapted.info, agent: legacy.info.agent, model: legacy.info.model }
                  : adapted.info
                byID.set(adapted.info.id, legacy ? { info, parts: legacy.parts } : adapted)
              }
            }
            if (v2Messages.data.cursor?.next) previousV2Cursor.set(sessionID, v2Messages.data.cursor.next)
            else previousV2Cursor.delete(sessionID)
            const combinedMessages = [...byID.values()]
            setStore(
              produce((draft) => {
                const match = search(draft.session, sessionID, (s) => s.id)
                if (match.found) draft.session[match.index] = session.data!
                if (!match.found) draft.session.splice(match.index, 0, session.data!)
                if (todo.data) draft.todo[sessionID] = todo.data
                const currentMessages = draft.message[sessionID] ?? []
                const infos = combinedMessages.flatMap((message) => {
                  if (!tracker.messages.has(message.info.id)) return [message.info]
                  const current = currentMessages.find((item) => item.id === message.info.id)
                  return current ? [current] : []
                })
                infos.push(
                  ...currentMessages.filter(
                    (message) => tracker.messages.has(message.id) && !infos.some((item) => item.id === message.id),
                  ),
                )
                infos.sort(compareMessage)
                const removed = infos.slice(0, -100)
                const visible = infos.slice(-100)
                const visibleIDs = new Set(visible.map((message) => message.id))
                for (const message of combinedMessages) {
                  if (!visibleIDs.has(message.info.id)) {
                    delete draft.part[message.info.id]
                    continue
                  }
                  const currentParts = draft.part[message.info.id] ?? []
                  const parts = message.parts.flatMap((part) => {
                    const current = currentParts.find((item) => item.id === part.id)
                    if (tracker.parts.has(part.id)) return current ? [current] : []
                    if (
                      current &&
                      (part.type === "text" || part.type === "reasoning") &&
                      (current.type === "text" || current.type === "reasoning") &&
                      part.text.length === 0 &&
                      current.text.length > 0
                    ) {
                      return [current]
                    }
                    return [part]
                  })
                  parts.push(
                    ...currentParts.filter(
                      (part) => tracker.parts.has(part.id) && !parts.some((item) => item.id === part.id),
                    ),
                  )
                  draft.part[message.info.id] = parts
                }
                for (const message of removed) delete draft.part[message.id]
                draft.message[sessionID] = visible
                if (diff.data) draft.session_diff[sessionID] = diff.data
              }),
            )
            fullSyncedSessions.add(sessionID)
          })().finally(() => {
            syncingSessions.delete(sessionID)
            hydratingSessions.delete(sessionID)
          })
          syncingSessions.set(sessionID, task)
          return task
        },
        async previous(sessionID: string) {
          const cursor = previousV2Cursor.get(sessionID)
          if (!cursor) return false
          const response = await sdk.client.v2.session.messages({ sessionID, limit: 100, cursor }, { throwOnError: true })
          if (!Array.isArray(response.data?.data)) throw new Error("Invalid V2 session messages response")
          const messages = response.data.data.flatMap((message) => {
            const adapted = adaptV2Message(sessionID, message)
            return adapted ? [adapted] : []
          }).toSorted((a, b) => compareMessage(a.info, b.info))
          setStore(
            produce((draft) => {
              const visible = messages.map((message) => message.info)
              const visibleIDs = new Set(visible.map((message) => message.id))
              for (const message of draft.message[sessionID] ?? []) if (!visibleIDs.has(message.id)) delete draft.part[message.id]
              for (const message of messages) draft.part[message.info.id] = message.parts
              draft.message[sessionID] = visible
            }),
          )
          if (response.data.cursor?.next) previousV2Cursor.set(sessionID, response.data.cursor.next)
          else previousV2Cursor.delete(sessionID)
          return true
        },
      },
      bootstrap,
    }
    return result
  },
})
