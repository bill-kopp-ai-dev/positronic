import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/unstable/httpapi"
import { Projects } from "@positronic/projects"
import { Journal } from "@positronic/journal"
import { Goal } from "@positronic/goal"
import { Schedule } from "@positronic/schedule"
import { Policy } from "@positronic/policy-hierarchy"
import { GlobalAgent } from "@positronic/global-agent"
import { Tokens } from "@positronic/global-agent/tokens"
import { McpDocker } from "@positronic/mcp-docker"
import { SkillWorkshop } from "@positronic/skill-workshop"
import { Dream } from "@/dream"
import { InstanceHttpApi } from "../api"

const asInternal = (cause: unknown): HttpApiError.InternalServerError => {
  void cause
  return new HttpApiError.InternalServerError({})
}

const asNotFoundOrInternal = (cause: unknown): HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (cause && typeof cause === "object" && "_tag" in cause && (cause as { _tag: unknown })._tag === "ProjectRegistryError") {
    const tag = (cause as { reason?: string }).reason
    if (tag === "not-found" || tag === "outside-root") {
      return new HttpApiError.NotFound({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

const asConflictOrInternal = (
  cause: unknown,
): HttpApiError.Conflict | HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (cause && typeof cause === "object" && "_tag" in cause && (cause as { _tag: unknown })._tag === "ProjectRegistryError") {
    const reason = (cause as { reason?: string }).reason
    if (reason === "outside-root") {
      return new HttpApiError.NotFound({})
    }
    const message = (cause as { message?: string }).message ?? ""
    if (message.includes("mtime conflict")) {
      return new HttpApiError.Conflict({})
    }
    if (message.includes("exceeds")) {
      return new HttpApiError.InternalServerError({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

export const positronicHandlers = HttpApiBuilder.group(InstanceHttpApi, "positronic", (handlers) =>
  Effect.gen(function* () {
    const projects = yield* Projects.Service
    const journal = yield* Journal.Service
    const goal = yield* Goal.Service
    const schedule = yield* Schedule.Service
    const policy = yield* Policy.Service
    const globalAgent = yield* GlobalAgent.Service
    const tokens = yield* Tokens.Service
    const mcpDocker = yield* McpDocker.Service
    const workshop = yield* SkillWorkshop.Service
    const dream = yield* Dream.Service

    const listProjects = Effect.fn("PositronicHttpApi.listProjects")(function* () {
      yield* projects.restore()
      const items = yield* projects.list().pipe(Effect.mapError(asInternal))
      return { items }
    })

    const infoProject = Effect.fn("PositronicHttpApi.infoProject")(function* (ctx: { params: { keyOrName: string } }) {
      yield* projects.restore()
      const result = yield* projects.info(ctx.params.keyOrName).pipe(Effect.mapError(asInternal))
      const summary: {
        name: string
        displayName: string
        projectKey: string
        projectRoot: string
        createdAt: number
        trust: "full" | "minimal" | "default"
        open: boolean
        git: boolean
        description?: string
      } = {
        name: result.name,
        displayName: result.displayName,
        projectKey: result.projectKey,
        projectRoot: result.projectRoot,
        createdAt: result.createdAt,
        trust: result.trust,
        open: result.open,
        git: result.git,
        ...(result.description !== undefined ? { description: result.description } : {}),
      }
      return summary
    })

    const openedProjects = Effect.fn("PositronicHttpApi.openedProjects")(function* () {
      yield* projects.restore()
      return { projects: yield* projects.opened() }
    })

    const openProject = Effect.fn("PositronicHttpApi.openProject")(function* (ctx: { params: { keyOrName: string } }) {
      yield* projects.restore()
      return yield* projects.open(ctx.params.keyOrName).pipe(Effect.mapError(asInternal))
    })

    const closeProject = Effect.fn("PositronicHttpApi.closeProject")(function* (ctx: {
      params: { keyOrName: string }
    }) {
      yield* projects.restore()
      return { closed: yield* projects.close(ctx.params.keyOrName).pipe(Effect.mapError(asInternal)) }
    })

    const projectTree = Effect.fn("PositronicHttpApi.projectTree")(function* (ctx: {
      params: { keyOrName: string }
      query: { depth?: number; includeHidden?: "true" | "false"; includeIgnored?: "true" | "false" }
    }) {
      yield* projects.restore()
      return yield* projects
        .tree(ctx.params.keyOrName, {
          depth: ctx.query.depth,
          includeHidden: ctx.query.includeHidden === "true",
          includeIgnored: ctx.query.includeIgnored === "true",
        })
        .pipe(Effect.mapError(asInternal))
    })

    const readProjectFile = Effect.fn("PositronicHttpApi.readProjectFile")(function* (ctx: {
      params: { keyOrName: string }
      query: { path: string }
    }) {
      yield* projects.restore()
      return yield* projects
        .readFile(ctx.params.keyOrName, ctx.query.path)
        .pipe(Effect.mapError(asNotFoundOrInternal))
    })

    const writeProjectFile = Effect.fn("PositronicHttpApi.writeProjectFile")(function* (ctx: {
      params: { keyOrName: string }
      query: { path: string }
      payload: { path: string; content: string; expectedMtime: number }
    }) {
      yield* projects.restore()
      return yield* projects
        .writeFile(ctx.params.keyOrName, {
          relpath: ctx.query.path,
          content: ctx.payload.content,
          expectedMtime: ctx.payload.expectedMtime,
        })
        .pipe(Effect.mapError(asConflict))
    })

    const asConflict = (cause: unknown): HttpApiError.Conflict | HttpApiError.InternalServerError => {
      if (cause && typeof cause === "object" && "_tag" in cause && (cause as { _tag: unknown })._tag === "ProjectRegistryError") {
        const reason = (cause as { reason?: string }).reason
        if (reason === "outside-root") {
          return new HttpApiError.Conflict({})
        }
        const message = (cause as { message?: string }).message ?? ""
        if (message.includes("mtime conflict")) {
          return new HttpApiError.Conflict({})
        }
        if (message.includes("exceeds")) {
          return new HttpApiError.InternalServerError({})
        }
      }
      return new HttpApiError.InternalServerError({})
    }

    const globalContext = Effect.fn("PositronicHttpApi.globalContext")(function* () {
      const payload = yield* globalAgent.context().pipe(Effect.mapError(asInternal))
      return { payload }
    })

    const identity = Effect.fn("PositronicHttpApi.identity")(function* () {
      return yield* globalAgent.identity().pipe(Effect.mapError(asInternal))
    })

    const updateIdentity = Effect.fn("PositronicHttpApi.updateIdentity")(function* (ctx: {
      payload: { soul: string }
    }) {
      return yield* globalAgent.writeSoul(ctx.payload.soul).pipe(Effect.mapError(asInternal))
    })

    const journalEntries = Effect.fn("PositronicHttpApi.journalEntries")(function* (ctx: {
      params: { keyOrName: string }
    }) {
      const [header, entries] = yield* Effect.all(
        [journal.header(ctx.params.keyOrName), journal.list(ctx.params.keyOrName)],
        { concurrency: "unbounded" },
      ).pipe(Effect.mapError(asInternal))
      return {
        header: {
          schemaVersion: 1 as const,
          projectKey: header.projectKey,
          journalPointer: header.journalPointer,
          projectPath: header.projectPath,
          displayName: header.displayName,
          createdAt: header.createdAt,
          lastEntryAt: header.lastEntryAt,
        },
        entries: entries.map((entry) => ({
          timestamp: entry.timestamp,
          author: entry.author,
          body: "",
          preview: entry.preview,
        })),
      }
    })

    const goalStatus = Effect.fn("PositronicHttpApi.goalStatus")(function* (ctx: { params: { sessionID: string } }) {
      const current = yield* goal.read(ctx.params.sessionID).pipe(Effect.mapError(asInternal))
      if (!current) return { goal: undefined }
      const limits = current.limits
      const progress = current.progress
      return {
        goal: {
          schemaVersion: 1 as const,
          id: current.id,
          sessionID: current.sessionID,
          projectKey: current.projectKey,
          projectPath: current.projectPath,
          displayName: current.displayName,
          objective: current.objective,
          status: current.status,
          createdAt: current.createdAt,
          updatedAt: current.updatedAt,
          progress: {
            turns: progress.turns,
            tokens: progress.tokens,
            noProgressTurns: progress.noProgressTurns,
          },
          limits: {
            maxTurns: limits.maxTurns,
            maxDurationSeconds: limits.maxDurationSeconds,
            maxTokens: limits.maxTokens,
            maxNoProgressTurns: limits.maxNoProgressTurns,
            minProgressTokens: limits.minProgressTokens,
          },
          ...(current.reason !== undefined ? { reason: current.reason } : {}),
        },
      }
    })

    const listSchedules = Effect.fn("PositronicHttpApi.listSchedules")(function* () {
      const all = yield* schedule.list().pipe(Effect.mapError(asInternal))
      return {
        schedules: all.map((item) => ({
          schedule: {
            id: item.schedule.id,
            name: item.schedule.name,
            enabled: item.schedule.enabled,
            kind: item.schedule.kind,
            trigger: item.schedule.trigger,
            prompt: item.schedule.prompt,
            ...(item.schedule.cron !== undefined ? { cron: item.schedule.cron } : {}),
            ...(item.schedule.intervalMs !== undefined ? { intervalMs: item.schedule.intervalMs } : {}),
            ...(item.schedule.runAt !== undefined ? { runAt: item.schedule.runAt } : {}),
            ...(item.schedule.projectKey !== undefined ? { projectKey: item.schedule.projectKey } : {}),
            ...(item.schedule.projectPath !== undefined ? { projectPath: item.schedule.projectPath } : {}),
            ...(item.schedule.sessionID !== undefined ? { sessionID: item.schedule.sessionID } : {}),
            ...(item.schedule.skill !== undefined ? { skill: item.schedule.skill } : {}),
          },
          ...(item.nextRunAt !== undefined ? { nextRunAt: item.nextRunAt } : {}),
        })),
      }
    })

    const authorize = Effect.fn("PositronicHttpApi.authorize")(function* (ctx: {
      payload: {
        permission: string
        pattern: string
        projectPath?: string
        workspaceID?: string
        sessionID?: string
        callID?: string
      }
    }) {
      const decision = yield* policy
        .authorize({
          permission: ctx.payload.permission,
          pattern: ctx.payload.pattern,
          ...(ctx.payload.projectPath !== undefined ? { projectPath: ctx.payload.projectPath } : {}),
          ...(ctx.payload.workspaceID !== undefined ? { workspaceID: ctx.payload.workspaceID } : {}),
          ...(ctx.payload.sessionID !== undefined ? { sessionID: ctx.payload.sessionID } : {}),
          ...(ctx.payload.callID !== undefined ? { callID: ctx.payload.callID } : {}),
        })
        .pipe(Effect.mapError(asInternal))
      const response: {
        action: "allow" | "deny" | "ask"
        scope: "global" | "project" | "workspace" | "session" | "inherited"
        trust: "full" | "minimal" | "default"
        matched?: { permission: string; pattern: string; action: "allow" | "deny" | "ask" | "inherit" }
      } = {
        action: decision.action,
        scope: decision.scope,
        trust: decision.trust,
        ...(decision.matched !== undefined ? { matched: decision.matched } : {}),
      }
      return response
    })

    const dreamStatus = Effect.fn("PositronicHttpApi.dreamStatus")(function* () {
      return yield* dream.status().pipe(Effect.mapError(asInternal))
    })

    const mcpStatus = Effect.fn("PositronicHttpApi.mcpStatus")(function* () {
      const [manifests, containers] = yield* Effect.all([
        mcpDocker.list(),
        mcpDocker.containers().pipe(Effect.catch(() => Effect.succeed([]))),
      ]).pipe(Effect.mapError(asInternal))
      return { manifests, containers }
    })

    const workshopList = Effect.fn("PositronicHttpApi.workshopList")(function* () {
      return { proposals: yield* workshop.list().pipe(Effect.mapError(asInternal)) }
    })

    const tokenList = Effect.fn("PositronicHttpApi.tokenList")(function* () {
      return { tokens: yield* tokens.list().pipe(Effect.mapError(asInternal)) }
    })

    return handlers
      .handle("listProjects", listProjects)
      .handle("infoProject", infoProject)
      .handle("openedProjects", openedProjects)
      .handle("openProject", openProject)
      .handle("closeProject", closeProject)
      .handle("projectTree", projectTree)
      .handle("readProjectFile", readProjectFile)
      .handle("writeProjectFile", writeProjectFile)
      .handle("globalContext", globalContext)
      .handle("identity", identity)
      .handle("updateIdentity", updateIdentity)
      .handle("journalEntries", journalEntries)
      .handle("goalStatus", goalStatus)
      .handle("listSchedules", listSchedules)
      .handle("authorize", authorize)
      .handle("dreamStatus", dreamStatus)
      .handle("mcpStatus", mcpStatus)
      .handle("workshopList", workshopList)
      .handle("tokenList", tokenList)
  }),
)
