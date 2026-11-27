import type { Part, SessionStatus } from "@opencode-ai/sdk/v2"
import { Locale } from "./locale"

/**
 * An operation a tool call started that outlives the call itself.
 *
 * A call of `bash` or `task` can return a handle while the process or the
 * child keeps running. The call has a state of its own and the operation has
 * another one, and the history shows both: the call that finished and the
 * work that did not.
 */
export type Operation = {
  /** The identity of the operation, the one its owner uses to reach it. */
  handle: string
  kind: "shell" | "delegation" | "subagent"
  /** The state observed when the call returned. */
  state: string
  /** The child session, when the operation runs one. */
  childID?: string
  /** The deadline of a background shell job, when the call reported one. */
  deadlineAt?: number
}

/** The operation of a part, with the liveness the TUI can observe. */
export type OperationState = {
  operation: Operation
  active: boolean
}

/**
 * The operation a call of the given tool started, read from the structured
 * output it reported.
 *
 * The background shell returns the handle of the job it launched and the
 * delegation returns the handle of the child it admitted. Both report the
 * state observed at that moment; the live outcome belongs to the server
 * interface of the Plan 23.
 */
export function operationFromStructured(tool: string, structured: Record<string, unknown>): Operation | undefined {
  const handle = typeof structured.id === "string" ? structured.id : undefined
  if (!handle) return undefined
  const state = typeof structured.state === "string" ? structured.state : undefined
  if (!state) return undefined
  if (tool === "bash") {
    if (state !== "running") return undefined
    return {
      handle,
      kind: "shell",
      state,
      deadlineAt: typeof structured.deadlineAt === "number" ? structured.deadlineAt : undefined,
    }
  }
  if (tool === "task") {
    const childID = typeof structured.childID === "string" ? structured.childID : undefined
    if (!childID) return undefined
    return { handle, kind: "delegation", state, childID }
  }
  return undefined
}

/**
 * The operation a part reports, when the call started one that outlives it.
 *
 * The V2 projection carries the operation the call reported. The legacy
 * background subagent returns the handle of the child session while the child
 * keeps running.
 */
export function operationOf(part: Part): Operation | undefined {
  if (part.type !== "tool") return undefined
  if (part.state.status === "pending") return undefined
  const metadata = part.state.metadata
  if (!metadata) return undefined

  const carried = carriedOperation(metadata.operation)
  if (carried) return carried

  if (metadata.background !== true) return undefined
  const childID = typeof metadata.sessionId === "string" ? metadata.sessionId : undefined
  const handle = typeof metadata.jobId === "string" ? metadata.jobId : childID
  if (!handle) return undefined
  return { handle, kind: "subagent", state: "running", childID }
}

/** The operation the V2 projection carried with the part. */
function carriedOperation(value: unknown): Operation | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  if (!("handle" in value) || !("state" in value) || !("kind" in value)) return undefined
  const handle = value.handle
  const state = value.state
  const kind = operationKind(value.kind)
  if (typeof handle !== "string" || typeof state !== "string" || !kind) return undefined
  const childID = "childID" in value && typeof value.childID === "string" ? value.childID : undefined
  const deadlineAt = "deadlineAt" in value && typeof value.deadlineAt === "number" ? value.deadlineAt : undefined
  return { handle, kind, state, childID, deadlineAt }
}

function operationKind(value: unknown): Operation["kind"] | undefined {
  if (value === "shell" || value === "delegation" || value === "subagent") return value
  return undefined
}

/**
 * Whether the operation is still running, as far as the TUI can observe.
 *
 * A shell job and a delegation report the state observed when the call
 * returned, and the live outcome needs the server interface of the Plan 23.
 * The legacy background subagent is observed live, through the status of its
 * child session.
 */
export function operationActive(operation: Operation, childStatus?: SessionStatus): boolean {
  if (operation.kind === "subagent") {
    if (!childStatus) return false
    return childStatus.type !== "idle"
  }
  if (operation.kind === "delegation") return operation.state !== "terminal"
  return operation.state === "running"
}

/** The operation of a part, with the liveness the TUI can observe. */
export function operationStateOf(
  part: Part,
  childStatus: (sessionID: string) => SessionStatus | undefined,
): OperationState | undefined {
  const operation = operationOf(part)
  if (!operation) return undefined
  const child = operation.childID ? childStatus(operation.childID) : undefined
  return { operation, active: operationActive(operation, child) }
}

/** The operations of the parts, keyed by the id of the part that reported them. */
export function operationStates(input: {
  parts: readonly Part[]
  childStatus: (sessionID: string) => SessionStatus | undefined
}): Map<string, OperationState> {
  const states = new Map<string, OperationState>()
  for (const part of input.parts) {
    const state = operationStateOf(part, input.childStatus)
    if (!state) continue
    states.set(part.id, state)
  }
  return states
}

/** The state of the call that started the operation, as the history shows it. */
export function callStateLabel(status: string) {
  if (status === "completed") return "call completed"
  if (status === "running") return "call running"
  if (status === "error") return "call failed"
  return "call pending"
}

/** How the operation is named in the history. */
export function operationName(operation: Operation) {
  if (operation.kind === "delegation") return `delegation ${operation.handle}`
  if (operation.kind === "subagent") return `child ${operation.handle}`
  return `job ${operation.handle}`
}

/** The state of the operation, as the history shows it. */
export function operationState(operation: Operation, active: boolean) {
  if (operation.kind === "delegation") {
    const child = operation.childID ? ` (child ${operation.childID})` : ""
    return `${operationName(operation)} ${active ? "still running" : "finished"}${child}`
  }
  if (operation.kind === "shell") {
    const deadline = operation.deadlineAt ? ` until ${Locale.time(operation.deadlineAt)}` : ""
    return `${operationName(operation)} still running${deadline}`
  }
  return `${operationName(operation)} ${active ? "still running" : "finished"}`
}

/** The line the history shows for a call and the operation it started. */
export function operationNote(operation: Operation, callStatus: string, active: boolean) {
  return `${callStateLabel(callStatus)} · ${operationState(operation, active)}`
}
