import { Schema } from "effect"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { Paths } from "@positronic/projects"
import { Managed } from "@positronic/mcp-docker"
import { homeIdentity } from "@positronic/mcp-docker/execution"

/**
 * Passive inventory of the MCP servers visible in one Location.
 *
 * The projection never reaches the Engine. It reuses the installed registry,
 * the state the broker already holds and the ownership evidence of the
 * executions it owns. A server without a valid observation is reported as
 * `not-observed`; an activated server is never presumed to be connected.
 */

/** One MCP server instance visible in the current Location. */
export const Row = Schema.Struct({
  /** Opaque row identity. Stable while the server keeps the same Location. */
  key: Schema.String,
  label: Schema.String,
  scope: Schema.Literals(["global", "local"]),
  /** Presentation label of the Location. Never an absolute path. */
  location: Schema.String,
  state: Schema.Literals(["connected", "degraded", "not-observed"]),
  reason: Schema.optional(
    Schema.Literals([
      "not-started",
      "connection-failed",
      "transport-closed",
      "identity-mismatch",
      "observation-unavailable",
      "needs-auth",
      "needs-client-registration",
    ]),
  ),
  memory: Schema.optional(Schema.Struct({
    status: Schema.Literals(["available", "unavailable"]),
    source: Schema.optional(Schema.Literals(["container-cgroup-v2", "docker-engine-api"])),
    observedAt: Schema.String,
    bytes: Schema.optional(Schema.Number),
    reason: Schema.optional(Schema.String),
  })),
}).annotate({ identifier: "PositronicMcpInventoryRow" })
export type Row = Schema.Schema.Type<typeof Row>

/** One page of the inventory, ordered by a stable key. */
export const Page = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  location: Schema.String,
  rows: Schema.Array(Row),
  offset: Schema.Number,
  limit: Schema.Number,
  total: Schema.Number,
  reason: Schema.optional(Schema.Literals(["registry-unavailable"])),
}).annotate({ identifier: "PositronicMcpInventoryPage" })
export type Page = Schema.Schema.Type<typeof Page>

/** An installed server as recorded in the managed registry. */
export interface InstalledServer {
  readonly id: string
  readonly displayName: string
  readonly scope: "global" | "local"
  readonly activated: boolean
  readonly allowedProjects: readonly { readonly projectKey: string; readonly projectRoot: string }[]
}

/** What the broker already knows about one server in this Location. */
export interface OpenInstance {
  readonly serverId: string
  readonly status: "connected" | "failed" | "disabled" | "needs_auth" | "needs_client_registration"
  readonly managed: boolean
  readonly ownsExecution: boolean
  readonly failure?: "connection-failed" | "transport-closed"
  readonly run?: string
  readonly container?: string
  readonly memory?: () => Promise<{ status: "available"; bytes: number; source: "container-cgroup-v2" | "docker-engine-api" } | { status: "unavailable"; reason: string }>
}

/** The Location the page belongs to. */
export interface Location {
  /** Opaque identity, comparable with the execution context label. */
  readonly identity: string
  /** Presentation label. Never an absolute path. */
  readonly label: string
  readonly kind: "home" | "project"
  readonly projectKey?: string
  readonly projectRoot?: string
}

/** A row plus the execution identity a collector uses to attribute a sample. */
export interface Entry extends Row {
  readonly serverId: string
  readonly run?: string
  readonly container?: string
}

const DEFAULT_LIMIT = 16
const MAX_LIMIT = 64
const HOME_LABEL = "Home"
const PROJECT_LABEL = "Project"

/** Opaque row identity: the server and its Location, never the execution. */
export function keyFor(serverId: string, location: Location) {
  return createHash("sha256")
    .update(serverId)
    .update(" ")
    .update(location.identity)
    .digest("hex")
    .slice(0, 32)
}

/**
 * Resolves the Location of an instance directory. The identity matches the
 * context label the broker records for the executions it owns, so a row and
 * its execution can be compared without exposing either. A server configured
 * with its own working directory records that directory instead.
 */
export async function resolveLocation(directory: string): Promise<Location> {
  const root = await Managed.projectRootForDirectory(directory)
  if (!root)
    return {
      identity: homeIdentity(directory),
      label: HOME_LABEL,
      kind: "home",
    }
  return {
    identity: homeIdentity(directory),
    label: await projectLabel(root),
    kind: "project",
    projectKey: Paths.projectKeyForPath(root),
    projectRoot: root,
  }
}

async function projectLabel(root: string) {
  const text = await Bun.file(join(root, ".positronic", "project.json"))
    .text()
    .catch(() => undefined)
  if (text === undefined) return PROJECT_LABEL
  const parsed = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(text)
  if (parsed._tag === "None") return PROJECT_LABEL
  const config = Schema.decodeUnknownOption(Schema.Struct({ displayName: Schema.optional(Schema.String) }))(parsed.value)
  if (config._tag === "None") return PROJECT_LABEL
  const displayName = config.value.displayName?.trim()
  return displayName && displayName.length > 0 ? displayName : PROJECT_LABEL
}

/**
 * A server is visible here when it is activated and its reach covers this
 * Location: a Global server reaches every project, a Local server only the
 * projects it was assigned to.
 */
function visible(server: InstalledServer, location: Location) {
  if (!server.activated) return false
  if (server.scope === "global") return true
  if (!location.projectKey || !location.projectRoot) return false
  return server.allowedProjects.some(
    (project) =>
      project.projectKey === location.projectKey && project.projectRoot === location.projectRoot,
  )
}

function stateFor(instance: OpenInstance | undefined): { state: Row["state"]; reason?: Row["reason"] } {
  if (!instance) return { state: "not-observed", reason: "not-started" }
  if (instance.status === "connected")
    return instance.managed && !instance.ownsExecution
      ? { state: "degraded", reason: "identity-mismatch" }
      : { state: "connected" }
  if (instance.status === "failed") return { state: "degraded", reason: instance.failure ?? "connection-failed" }
  if (instance.status === "needs_auth") return { state: "degraded", reason: "needs-auth" }
  if (instance.status === "needs_client_registration")
    return { state: "degraded", reason: "needs-client-registration" }
  return { state: "not-observed", reason: "not-started" }
}

/**
 * Projects the visible servers of one Location. The order is stable, so a
 * page boundary does not move a row between pages.
 */
export function project(input: {
  location: Location
  installed: readonly InstalledServer[]
  open: readonly OpenInstance[]
}): Entry[] {
  const open = new Map(input.open.map((instance) => [instance.serverId, instance]))
  return input.installed
    .filter((server) => visible(server, input.location))
    .map((server) => {
      const instance = open.get(server.id)
      const observed = stateFor(instance)
      return {
        key: keyFor(server.id, input.location),
        label: server.displayName,
        scope: server.scope,
        location: input.location.label,
        state: observed.state,
        ...(observed.reason ? { reason: observed.reason } : {}),
        serverId: server.id,
        ...(instance?.run ? { run: instance.run } : {}),
        ...(instance?.container ? { container: instance.container } : {}),
      }
    })
    .sort((left, right) => {
      if (left.label !== right.label) return left.label < right.label ? -1 : 1
      if (left.serverId === right.serverId) return 0
      return left.serverId < right.serverId ? -1 : 1
    })
}

/** Cuts one page out of the projected rows. */
export function page(input: {
  location: Location
  entries: readonly Entry[]
  offset?: number
  limit?: number
  reason?: Page["reason"]
}): Page {
  const offset = Number.isFinite(input.offset) ? Math.max(0, Math.floor(input.offset!)) : 0
  const limit = Number.isFinite(input.limit)
    ? Math.min(MAX_LIMIT, Math.max(1, Math.floor(input.limit!)))
    : DEFAULT_LIMIT
  const rows = input.entries.slice(offset, offset + limit).map((entry) => ({
    key: entry.key,
    label: entry.label,
    scope: entry.scope,
    location: entry.location,
    state: entry.state,
    ...(entry.reason ? { reason: entry.reason } : {}),
  }))
  return {
    schemaVersion: 1,
    location: input.location.label,
    rows,
    offset,
    limit,
    total: input.entries.length,
    ...(input.reason ? { reason: input.reason } : {}),
  }
}

export * as McpInventory from "./inventory"
