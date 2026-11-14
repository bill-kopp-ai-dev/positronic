import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Option, Schema } from "effect"
import { createEffect, createRoot, createSignal, onCleanup } from "solid-js"
import { EMPTY_PROJECT_STATS, type ProjectSummary } from "../projects/types"
import type { SessionProjectState } from "../../../placement"
import type { PlacementClient } from "../../../placement"

// Decode the wire boundary locally without importing the registry's filesystem services.
const Summary = Schema.Struct({
  name: Schema.String,
  displayName: Schema.String,
  projectKey: Schema.String,
  projectRoot: Schema.String,
  createdAt: Schema.Number,
  trust: Schema.Literals(["full", "minimal", "default"]),
  open: Schema.Boolean,
  git: Schema.Boolean,
  description: Schema.optional(Schema.String),
  stats: Schema.optional(
    Schema.Struct({
      lastActivityAt: Schema.optional(Schema.Number),
      entryCount: Schema.optional(Schema.Number),
      fileCount: Schema.Number,
      dirCount: Schema.Number,
      sensitiveCount: Schema.Number,
      treeTruncated: Schema.Boolean,
      branch: Schema.optional(Schema.String),
    }),
  ),
})
const decode = Schema.decodeUnknownOption(Schema.Struct({ projects: Schema.Array(Summary) }))

export type IndicatorState = {
  active?: ProjectSummary
  confirmed: boolean
  loading: boolean
  error?: "http" | "payload" | "network" | "timeout" | "unavailable"
  metadataError?: boolean
  revision?: number
  directory?: string
}

/** Local scheduling seams keep tests independent of the process clock and network. */
export type IndicatorSchedule = {
  every: (fn: () => void, ms: number) => () => void
  after: (fn: () => void, ms: number) => () => void
}

const schedule: IndicatorSchedule = {
  every(fn, ms) {
    const timer = setInterval(fn, ms)
    return () => clearInterval(timer)
  },
  after(fn, ms) {
    const timer = setTimeout(fn, ms)
    return () => clearTimeout(timer)
  },
}

export function createProjectIndicator(input: {
  request: TuiPluginApi["request"]
  placement?: Pick<PlacementClient, "read"> & Partial<Pick<PlacementClient, "readGlobal">>
  signal: AbortSignal
  route?: () => string
  sessionID?: () => string | undefined
  schedule?: IndicatorSchedule
  report?: (code: NonNullable<IndicatorState["error"]>) => void
}) {
  return createRoot((dispose) => {
    const [state, setState] = createSignal<IndicatorState>({ confirmed: false, loading: true })
    const clock = input.schedule ?? schedule
    const runtime = {
      disposed: false,
      revision: 0,
      queued: false,
      controller: undefined as AbortController | undefined,
      previousRoute: [input.route?.(), input.sessionID?.()].join(":"),
      reported: undefined as IndicatorState["error"],
    }

    function load() {
      if (runtime.disposed || runtime.controller) return
      const revision = runtime.revision
      const sessionID = input.sessionID?.()
      const controller = new AbortController()
      runtime.controller = controller
      setState((value) => ({ ...value, loading: true }))
      // Race also bounds JSON decoding and transports that don't settle after abort.
      const deadline = Promise.withResolvers<never>()
      const cancel = clock.after(() => {
        deadline.reject(new Error("timeout"))
        controller.abort()
      }, 10_000)
      const aborted = () => {
        cancel()
        deadline.reject(new Error("disposed"))
      }
      controller.signal.addEventListener("abort", aborted, { once: true })
      const request = Promise.resolve()
        .then(() => {
          if (controller.signal.aborted) throw new Error("disposed")
          if (input.placement) {
            if (sessionID) return input.placement.read(sessionID, controller.signal).then((value) => Response.json(value))
            if (!input.placement.readGlobal) throw new Error("unavailable")
            return input.placement.readGlobal(controller.signal).then((value) => Response.json(value))
          }
          return input.request(
            sessionID
              ? `/experimental/positronic/sessions/${encodeURIComponent(sessionID)}/project`
              : "/experimental/positronic/projects/opened",
            { signal: controller.signal },
          )
        })
        .then(async (response) => {
          if (controller.signal.aborted) throw new Error("disposed")
          if (!response.ok) throw new Error("http")
          const payload = await response.json().catch(() => {
            throw new Error("payload")
          })
          if (sessionID) {
            const placement = payload as SessionProjectState
            if (
              (placement.selection !== "global" && placement.selection !== "project") ||
              typeof placement.revision !== "number" ||
              typeof placement.directory !== "string" ||
              (placement.availability !== "available" && placement.availability !== "unavailable")
            )
              throw new Error("payload")
            if (placement.selection === "global") return { active: undefined, revision: placement.revision, directory: placement.directory }
            if (!placement.projectKey) throw new Error("payload")
            if (placement.availability === "unavailable") throw new Error("unavailable")
            const metadataTimeout = Promise.withResolvers<undefined>()
            const stopMetadata = clock.after(() => metadataTimeout.resolve(undefined), 2_000)
            const abortMetadata = () => metadataTimeout.resolve(undefined)
            controller.signal.addEventListener("abort", abortMetadata, { once: true })
            const metadata = await Promise.race([input.request("/experimental/positronic/projects", { signal: controller.signal }).then(async (response) => {
              if (!response.ok) throw new Error("metadata")
              const payload = await response.json() as { items?: { summary?: ProjectSummary }[] }
              return payload.items?.find((item) => item.summary?.projectKey === placement.projectKey)?.summary
            }).catch(() => undefined), metadataTimeout.promise]).finally(() => { stopMetadata(); controller.signal.removeEventListener("abort", abortMetadata) })
            if (controller.signal.aborted) throw new Error("disposed")
            return { active: {
              ...metadata,
              name: metadata?.name ?? placement.directory.split("/").filter(Boolean).at(-1) ?? "Project",
              displayName: metadata?.displayName ?? placement.directory.split("/").filter(Boolean).at(-1) ?? "Project",
              projectKey: placement.projectKey,
              projectRoot: placement.directory,
              createdAt: metadata?.createdAt ?? 0,
              trust: metadata?.trust ?? "default" as const,
              open: true,
              git: metadata?.git ?? false,
              stats: metadata?.stats ?? { ...EMPTY_PROJECT_STATS },
            }, revision: placement.revision, directory: placement.directory, metadataError: !metadata }
          }
          const decoded = decode(payload)
          if (Option.isNone(decoded) || decoded.value.projects.length > 1) throw new Error("payload")
          const project = decoded.value.projects[0]
          return project ? { ...project, stats: project.stats ?? { ...EMPTY_PROJECT_STATS } } : undefined
        })
      void Promise.race([request, deadline.promise])
        .then(
          (value) => {
            if (runtime.disposed || revision !== runtime.revision || sessionID !== input.sessionID?.()) return
            if (sessionID && value && "revision" in value && typeof value.revision === "number") {
              if (state().revision !== undefined && value.revision < state().revision!) {
                setState((current) => ({ ...current, loading: false }))
                return
              }
              runtime.reported = undefined
              setState({ ...value, confirmed: true, loading: false })
              return
            }
            runtime.reported = undefined
            setState({ active: value as ProjectSummary | undefined, confirmed: true, loading: false })
          },
          (cause: unknown) => {
            if (runtime.disposed || revision !== runtime.revision) return
            const error =
              cause instanceof Error &&
              (cause.message === "http" || cause.message === "payload" || cause.message === "timeout" || cause.message === "unavailable")
                ? cause.message
                : "network"
            setState((value) => ({ ...value, loading: false, error }))
            if (runtime.reported === error) return
            runtime.reported = error
            input.report?.(error)
          },
        )
        .finally(() => {
          cancel()
          controller.signal.removeEventListener("abort", aborted)
          if (runtime.controller !== controller) return
          runtime.controller = undefined
          if (!runtime.queued || runtime.disposed) return
          runtime.queued = false
          load()
        })
    }

    function refresh() {
      if (runtime.disposed) return
      runtime.revision++
      if (runtime.controller) {
        const previous = runtime.controller
        runtime.controller = undefined
        previous.abort()
      }
      runtime.queued = false
      load()
    }

    const stop = clock.every(load, 15_000)
    onCleanup(() => {
      runtime.disposed = true
      runtime.queued = false
      stop()
      runtime.controller?.abort()
      input.signal.removeEventListener("abort", dispose)
    })
    input.signal.addEventListener("abort", dispose, { once: true })
    createEffect(() => {
      const current = [input.route?.(), input.sessionID?.()].join(":")
      if (runtime.previousRoute !== current) {
        setState({ confirmed: false, loading: true })
        refresh()
      }
      runtime.previousRoute = current
    })
    if (input.signal.aborted) dispose()
    load()
    function reset() {
      setState({ confirmed: false, loading: true })
      refresh()
    }
    return { state, refresh, reset, dispose }
  })
}
