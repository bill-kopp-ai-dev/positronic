import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Context, Duration, Effect, Layer, Schedule, Scope, Stream } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { LLMEvent } from "@opencode-ai/llm"
import { Projects } from "@positronic/projects"
import { MemoryGraph } from "@positronic/memory-graphify"
import { SkillWorkshop } from "@positronic/skill-workshop"
import { Agent } from "@/agent/agent"
import { Config } from "@/config/config"
import { InstanceState } from "@/effect/instance-state"
import { Provider } from "@/provider/provider"
import { LLM } from "@/session/llm"
import { MessageID, SessionID } from "@/session/schema"
import { Session } from "@/session/session"

const DREAM_AGENT: Agent.Info = {
  name: "dream",
  mode: "primary",
  permission: [],
  options: {},
  native: true,
  prompt: "",
}

const DREAM_STATE_VERSION = 1
const DREAM_INTERVAL_HOURS = 6
const MIN_SESSION_AGE_MS = 60 * 60 * 1000

export interface DreamStatus {
  readonly schemaVersion: 1
  readonly intervalHours: number
  readonly running: boolean
  readonly lastRunAt?: string
  readonly lastSuccessAt?: string
  readonly lastError?: string
  readonly sessionsConsolidated: number
  readonly workshopSignals: number
  readonly globalSuggestions: readonly string[]
}

interface DreamAnalysis {
  readonly summary: string
  readonly entities: readonly string[]
  readonly frictions: readonly string[]
}

interface ProjectDreamState {
  readonly schemaVersion: 1
  readonly processedSessionIDs: readonly string[]
  readonly frictionCounts: Readonly<Record<string, number>>
  readonly signaledFrictions: readonly string[]
}

interface CrossProjectState {
  readonly schemaVersion: 1
  readonly entities: Readonly<Record<string, readonly string[]>>
  readonly suggestedEntities: readonly string[]
}

interface InstanceDream {
  readonly run: (
    input?: { force?: boolean },
  ) => Effect.Effect<DreamStatus, MemoryGraph.MemoryGraphError | Session.NotFound | Projects.RegistryErrorOrFs>
}

export interface Interface {
  /**
   * Starts the non-blocking, scoped background consolidation loop for the active project instance.
   *
   * @capability experimental.positronic.dream.init
   * @invoker runtime
   * @input none
   * @output void
   * @example yield* dream.init()
   * @adr 0015
   */
  readonly init: () => Effect.Effect<void>
  /**
   * Consolidates eligible inactive sessions into declarative project memory.
   *
   * @capability experimental.positronic.dream.run
   * @invoker operator, runtime
   * @input { force?: boolean }
   * @output DreamStatus
   * @example const status = yield* dream.run({ force: true })
   * @adr 0015
   */
  readonly run: (
    input?: { force?: boolean },
  ) => Effect.Effect<DreamStatus, MemoryGraph.MemoryGraphError | Session.NotFound | Projects.RegistryErrorOrFs>
  /**
   * Reads the durable status used by the Dream TUI and HTTP surfaces.
   *
   * @capability experimental.positronic.dream.status
   * @invoker operator, agent, runtime
   * @input none
   * @output DreamStatus
   * @example const status = yield* dream.status()
   * @adr 0015
   */
  readonly status: () => Effect.Effect<DreamStatus>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/Dream") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const agents = yield* Agent.Service
    const config = yield* Config.Service
    const fs = yield* FSUtil.Service
    const llm = yield* LLM.Service
    const memory = yield* MemoryGraph.Service
    const projects = yield* Projects.Service
    const provider = yield* Provider.Service
    const sessions = yield* Session.Service
    const workshop = yield* SkillWorkshop.Service
    const home = Projects.Paths.resolvePositronicPaths().home

    const state = yield* InstanceState.make((ctx) =>
      Effect.gen(function* () {
        const scope = yield* Scope.Scope
        const intervalHours = (yield* config.get()).experimental?.positronic?.memory?.dream_interval_hours ?? DREAM_INTERVAL_HOURS
        const runEffect = Effect.fn("Dream.run")(function* (input?: { force?: boolean }) {
          const project = yield* projects.info(ctx.directory).pipe(Effect.provideService(FSUtil.Service, fs))
          const status = yield* readStatus(home)
          yield* writeStatus(home, { ...status, intervalHours, running: true, lastRunAt: new Date().toISOString(), lastError: undefined })
          const projectState = yield* readProjectState(home, project.projectKey)
          const cutoff = Date.now() - MIN_SESSION_AGE_MS
          const eligible = (yield* sessions.list())
            .filter((session) => input?.force || session.time.updated <= cutoff)
            .filter((session) => input?.force || !projectState.processedSessionIDs.includes(session.id))

          const result = yield* Effect.forEach(
            eligible,
            Effect.fnUntraced(function* (session) {
              const transcript = transcriptFor(yield* sessions.messages({ sessionID: session.id }))
              if (!transcript) return { entities: [] as string[], frictions: [] as string[] }
              const analysis = yield* analyze({ agents, llm, provider, sessionID: session.id, transcript }).pipe(
                Effect.catchCause((cause) =>
                  Effect.logWarning("dream analysis fell back to local extraction", { sessionID: session.id, cause }).pipe(
                    Effect.as(fallbackAnalysis(transcript)),
                  ),
                ),
              )
              const now = new Date().toISOString()
              const entities = normalize(analysis.entities)
              yield* Effect.forEach(
                entities,
                (entity) =>
                  memory.upsert({
                    id: dreamEntityID(entity),
                    scope: "project",
                    projectKey: project.projectKey,
                    kind: "entity",
                    content: entity,
                    metadata: { source: "dream", sessionID: session.id },
                    createdAt: now,
                    updatedAt: now,
                  }),
                { discard: true },
              )
              yield* memory.upsert({
                id: `dream-session-${session.id}`,
                scope: "project",
                projectKey: project.projectKey,
                kind: "observation",
                content: analysis.summary,
                metadata: { source: "dream", sessionID: session.id, title: session.title },
                createdAt: now,
                updatedAt: now,
                edges: entities.map((entity) => ({
                  sourceID: `dream-session-${session.id}`,
                  targetID: dreamEntityID(entity),
                  relation: "mentions",
                })),
              })
              return { entities, frictions: normalize(analysis.frictions) }
            }),
            { concurrency: 1 },
          )

          const frictionCounts = { ...projectState.frictionCounts }
          result.flatMap((item) => item.frictions).forEach((friction) => {
            frictionCounts[friction] = (frictionCounts[friction] ?? 0) + 1
          })
          const newSignals = Object.entries(frictionCounts)
            .filter(([friction, count]) => count >= 2 && !projectState.signaledFrictions.includes(friction))
            .map(([friction]) => friction)
          yield* Effect.forEach(
            newSignals,
            (friction) =>
              workshop
                .propose({
                  agentID: "dream-system",
                  name: `dream-${slug(friction)}`,
                  description: `Repeated friction detected by Dream: ${friction}`,
                  scope: "project",
                  projectPath: project.projectRoot,
                  content: skillProposal(friction),
                })
                .pipe(
                  Effect.catchCause((cause) =>
                    Effect.logWarning("dream workshop signal could not be staged", { friction, cause }),
                  ),
                ),
            { discard: true },
          )
          yield* writeProjectState(home, project.projectKey, {
            schemaVersion: DREAM_STATE_VERSION,
            processedSessionIDs: [...new Set([...projectState.processedSessionIDs, ...eligible.map((session) => session.id)])],
            frictionCounts,
            signaledFrictions: [...new Set([...projectState.signaledFrictions, ...newSignals])],
          })
          const suggestions = yield* recordCrossProjectPatterns(home, project.projectKey, result.flatMap((item) => item.entities))
          const completed: DreamStatus = {
            schemaVersion: 1,
            intervalHours,
            running: false,
            lastRunAt: new Date().toISOString(),
            lastSuccessAt: new Date().toISOString(),
            sessionsConsolidated: status.sessionsConsolidated + eligible.length,
            workshopSignals: status.workshopSignals + newSignals.length,
            globalSuggestions: suggestions,
          }
          yield* writeStatus(home, completed)
          return completed
        })
        const run = (input?: { force?: boolean }) => runEffect(input).pipe(
          Effect.catchCause((cause) =>
            Effect.gen(function* () {
              const previous = yield* readStatus(home)
              yield* writeStatus(home, { ...previous, intervalHours, running: false, lastError: String(cause) })
              return yield* Effect.failCause(cause)
            }),
          ),
        )
        yield* run().pipe(
          Effect.catchCause((cause) => Effect.logWarning("dream background run failed", { directory: ctx.directory, cause })),
          Effect.repeat(Schedule.spaced(Duration.hours(intervalHours))),
          Effect.delay(Duration.minutes(1)),
          Effect.forkScoped,
        )
        return { run }
      }),
    )

    return Service.of({
      init: Effect.fn("Dream.init")(function* () {
        yield* InstanceState.get(state)
      }),
      run: Effect.fn("Dream.manualRun")(function* (input) {
        return yield* InstanceState.useEffect(state, (dream) => dream.run(input))
      }),
      status: () => readStatus(home),
    })
  }),
)

function readJson<T>(path: string, fallback: T): Effect.Effect<T> {
  return Effect.tryPromise({
    try: () => readFile(path, "utf8").then((value) => JSON.parse(value) as T),
    catch: (cause) => cause,
  }).pipe(Effect.catch(() => Effect.succeed(fallback)))
}

function writeJson(path: string, value: unknown): Effect.Effect<void> {
  return Effect.tryPromise({
    try: async () => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      const temporary = `${path}.${crypto.randomUUID()}.tmp`
      await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 })
      await rename(temporary, path)
    },
    catch: (cause) => new Error(String(cause)),
  }).pipe(
    Effect.catchCause((cause) => Effect.logWarning("dream state write failed", { path, cause })),
    Effect.asVoid,
  )
}

function defaultStatus(): DreamStatus {
  return {
    schemaVersion: 1,
    intervalHours: DREAM_INTERVAL_HOURS,
    running: false,
    sessionsConsolidated: 0,
    workshopSignals: 0,
    globalSuggestions: [],
  }
}

function readStatus(home: string): Effect.Effect<DreamStatus> {
  return readJson(join(home, "dream", "status.json"), defaultStatus())
}

function writeStatus(home: string, status: DreamStatus): Effect.Effect<void> {
  return writeJson(join(home, "dream", "status.json"), status)
}

function readProjectState(home: string, projectKey: string): Effect.Effect<ProjectDreamState> {
  return readJson(join(home, "dream", "projects", `${projectKey}.json`), {
    schemaVersion: DREAM_STATE_VERSION,
    processedSessionIDs: [],
    frictionCounts: {},
    signaledFrictions: [],
  })
}

function writeProjectState(home: string, projectKey: string, state: ProjectDreamState): Effect.Effect<void> {
  return writeJson(join(home, "dream", "projects", `${projectKey}.json`), state)
}

function recordCrossProjectPatterns(home: string, projectKey: string, entities: readonly string[]): Effect.Effect<readonly string[]> {
  return Effect.gen(function* () {
    const path = join(home, "dream", "cross-project.json")
    const previous = yield* readJson<CrossProjectState>(path, { schemaVersion: 1, entities: {}, suggestedEntities: [] })
    const nextEntities = { ...previous.entities }
    normalize(entities).forEach((entity) => {
      nextEntities[entity] = [...new Set([...(nextEntities[entity] ?? []), projectKey])]
    })
    const newSuggestions = Object.entries(nextEntities)
      .filter(([entity, projects]) => projects.length >= 2 && !previous.suggestedEntities.includes(entity))
      .map(([entity]) => entity)
    const next: CrossProjectState = {
      schemaVersion: 1,
      entities: nextEntities,
      suggestedEntities: [...new Set([...previous.suggestedEntities, ...newSuggestions])],
    }
    yield* writeJson(path, next)
    return newSuggestions
  })
}

function analyze(input: {
  agents: Agent.Interface
  llm: LLM.Interface
  provider: Provider.Interface
  sessionID: string
  transcript: string
}) {
  return Effect.gen(function* () {
    const agent = (yield* input.agents.defaultInfo()) ?? DREAM_AGENT
    const fallback = yield* input.provider.defaultModel()
    const model = agent.model
      ? yield* input.provider.getModel(agent.model.providerID, agent.model.modelID)
      : ((yield* input.provider.getSmallModel(fallback.providerID)) ??
        (yield* input.provider.getModel(fallback.providerID, fallback.modelID)))
    const sessionID = SessionID.descending()
    const text = yield* input.llm
      .stream({
        agent,
        user: {
          id: MessageID.ascending(),
          sessionID,
          role: "user",
          time: { created: Date.now() },
          agent: agent.name,
          model: { providerID: model.providerID, modelID: model.id },
        },
        system: ["You consolidate old coding sessions into durable declarative memory. Return JSON only."],
        small: true,
        tools: {},
        model,
        sessionID,
        retries: 1,
        messages: [
          {
            role: "user",
            content: `Return JSON with string fields summary, entities, and frictions. entities and frictions must be arrays of concise strings.\n\nSession:\n${input.transcript.slice(0, 12000)}`,
          },
        ],
      })
      .pipe(Stream.filter(LLMEvent.is.textDelta), Stream.map((event) => event.text), Stream.mkString)
    return parseAnalysis(text, input.transcript)
  })
}

export function parseAnalysis(output: string, transcript = ""): DreamAnalysis {
  const cleaned = output.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")
  const parsed = Effect.runSync(Effect.try({ try: () => JSON.parse(cleaned) as Partial<DreamAnalysis>, catch: () => undefined }))
  if (!parsed || typeof parsed.summary !== "string") return fallbackAnalysis(transcript || output)
  return {
    summary: parsed.summary.trim() || fallbackAnalysis(transcript).summary,
    entities: normalize(Array.isArray(parsed.entities) ? parsed.entities.filter((item): item is string => typeof item === "string") : []),
    frictions: normalize(Array.isArray(parsed.frictions) ? parsed.frictions.filter((item): item is string => typeof item === "string") : []),
  }
}

export function fallbackAnalysis(transcript: string): DreamAnalysis {
  const words = transcript.match(/\b(?:error|failed|failure|blocked|issue|problem|retry|timeout)\b/gi) ?? []
  const entities = transcript.match(/\b[A-Z][A-Za-z0-9_-]{2,}\b/g) ?? []
  return {
    summary: transcript.replace(/\s+/g, " ").trim().slice(0, 1200),
    entities: normalize(entities).slice(0, 12),
    frictions: normalize(words),
  }
}

export function transcriptFor(messages: readonly { readonly parts: readonly { readonly type: string; readonly text?: string }[] }[]): string {
  return messages.flatMap((message) => message.parts.filter((part) => part.type === "text" && part.text).map((part) => part.text!)).join("\n")
}

function normalize(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim().replace(/\s+/g, " ")).filter(Boolean))]
}

function slug(value: string): string {
  const result = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 57)
  return result || "pattern"
}

export function dreamEntityID(entity: string): string {
  let hash = 2_166_136_261
  for (const character of entity) {
    hash ^= character.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16_777_619)
  }
  return `dream-entity-${slug(entity)}-${(hash >>> 0).toString(16).padStart(8, "0")}`
}

function skillProposal(friction: string): string {
  const name = `dream-${slug(friction)}`
  return `---\nname: ${name}\ndescription: Handle repeated ${friction} friction detected by Dream.\n---\n\n# ${friction}\n\nUse this staged proposal as a review point for diagnosing and preventing repeated ${friction} failures.\n`
}

export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [Agent.node, Config.node, FSUtil.node, LLM.node, MemoryGraph.node, Projects.node, Provider.node, Session.node, SkillWorkshop.node],
})

export * as Dream from "./dream"
