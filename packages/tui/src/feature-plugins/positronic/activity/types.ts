/**
 * Activity panel — pure types.
 *
 * Phase 1 of POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md read the agenda and the
 * goal. Phase 2 adds the evidence of the session itself — the inputs it owes,
 * the delegations it owns and the shell jobs it owns — and correlates that
 * evidence with the occurrences so one piece of work is counted once.
 *
 * The file holds only types so the correlation rules, the state derivation
 * and the bindings can be exercised without a terminal.
 */

export type ActivityScope = {
  readonly kind: "session"
  readonly sessionID: string
  readonly directory?: string
}

export type ActivitySourceID = "work" | "goal"

export type ActivityEntry = {
  /** Stable identity of the entry: `scheduleID:runID` or the goal id. */
  readonly id: string
  readonly source: ActivitySourceID
  readonly title: string
  readonly status: string
  readonly at?: number
  readonly detail?: string
  readonly scheduleName?: string
  readonly scheduleID?: string
  readonly runID?: string
  /** The schedule runs a fixed command instead of a prompt. */
  readonly fixedShell?: boolean
  /** Session named by the receipt, when the run produced one. */
  readonly sessionID?: string
  readonly messageID?: string
  readonly attempts?: number
  readonly reasonCode?: string
  readonly finishedAt?: number
  readonly events?: ReadonlyArray<{
    readonly at: number
    readonly status: string
    readonly attempt: number
    readonly detail?: string
    readonly reasonCode?: string
  }>
}

export type ActivitySource<T = ActivityEntry> = {
  readonly entries: readonly T[]
  /** Message of the last failed read. Kept together with the entries so a
   * failed refresh degrades to a stale view instead of an empty one. */
  readonly error?: string
  readonly fetchedAt?: number
  readonly pending: boolean
  /** Number of entries left out because the read was capped. */
  readonly omitted?: number
}

/** One row of the list. Every source is projected onto this shape. */
export type ActivityRow = {
  readonly id: string
  readonly title: string
  readonly status: string
  readonly at?: number
  readonly kind?: string
}

/** The three states the panel must tell apart, plus the two in-between ones. */
export type SourceState = "loading" | "empty" | "unavailable" | "stale" | "ready"

export type Mode = "browse" | "help"

/** The origin of one session input. It names the work that produced it. */
export type ActivityOrigin =
  | { readonly type: "human" }
  | { readonly type: "schedule"; readonly scheduleID: string; readonly runID: string }
  | { readonly type: "delegation"; readonly delegationID: string }
  | { readonly type: "goal"; readonly goalID: string; readonly decisionID: string; readonly revision: number }

export type ActivityInputState = "admitted" | "promoted" | "dispositioned"

export type ActivityInput = {
  readonly messageID: string
  readonly delivery: "steer" | "queue"
  readonly state: ActivityInputState
  readonly admittedAt: number
  readonly origin?: ActivityOrigin
  readonly disposition?: "blocked" | "skipped"
}

export type ActivityDelegation = {
  readonly id: string
  readonly childSessionID: string
  readonly state: string
  readonly phase: string
  readonly origin:
    | { readonly type: "tool"; readonly assistantMessageID: string; readonly toolCallID: string }
    | { readonly type: "schedule"; readonly scheduleID: string; readonly runID: string }
  readonly mode: "sync" | "background"
  readonly outcome?: string
  readonly cancelRequested: boolean
  readonly finishedAt?: number
}

export type ActivityProcess = {
  readonly id: string
  readonly toolCallID: string
  readonly state: string
  readonly cancelRequested: boolean
  readonly reason?: string
}

/** The bounded evidence one session read returns. */
export type SessionActivity = {
  readonly sessionID: string
  readonly location: string
  readonly inbox: {
    readonly pending: readonly ActivityInput[]
    readonly pendingTotal: number
    readonly settled: readonly ActivityInput[]
    readonly settledTotal: number
  }
  readonly delegations: readonly ActivityDelegation[]
  readonly delegationsTotal: number
  readonly processes: readonly ActivityProcess[]
  readonly processesTotal: number
}

/** The kind of work a row stands for. */
export type WorkKind = "occurrence" | "input" | "delegation" | "process" | "goal"

/**
 * The action one source supports for a work.
 *
 * The panel offers the action of the source that owns the evidence: the
 * agenda cancels a run and the child it opened, a delegation of the session
 * cancels that delegation, and a shell job of the session stops that
 * process. A work with no owner of its own has no action.
 */
export type ActivityAction =
  | {
      readonly kind: "agenda"
      readonly workID: string
      readonly scheduleID: string
      readonly scheduleName: string
      readonly runID: string
      readonly label: string
    }
  | {
      readonly kind: "delegation"
      readonly workID: string
      readonly delegationID: string
      readonly label: string
    }
  | {
      readonly kind: "process"
      readonly workID: string
      readonly jobID: string
      readonly label: string
    }

/** The answer of the agenda cancel, with the state it confirmed. */
export type ScheduleCancelAnswer = {
  readonly scheduleID: string
  readonly scheduleName: string
  readonly status: string
  readonly runID?: string
  readonly detail?: string
  readonly reasonCode?: string
}

/** The answer of a cancel, with the state read back by the original identity. */
export type ActivityCancelAnswer = {
  readonly confirmed: boolean
  readonly detail: string
  readonly delegation?: {
    readonly id: string
    readonly state: string
    readonly phase: string
    readonly outcome?: string
    readonly cancelRequested: boolean
  }
  readonly process?: {
    readonly id: string
    readonly state: string
    readonly cancelRequested: boolean
  }
}

/** The coarse state used to tell a divergence from a normal progression. */
export type WorkState = "pending" | "running" | "done" | "failed" | "unknown"

export type WorkFacets = {
  readonly occurrence?: {
    readonly state: string
    readonly attempts?: number
    readonly reasonCode?: string
    readonly startedAt?: number
    readonly finishedAt?: number
    readonly detail?: string
    /** The occurrence runs a fixed command; the agenda owns its cancel. */
    readonly fixedShell?: boolean
    readonly events?: ActivityEntry["events"]
  }
  readonly input?: {
    readonly state: ActivityInputState
    readonly delivery: "steer" | "queue"
    readonly disposition?: string
    readonly admittedAt: number
  }
  readonly delegation?: {
    readonly state: string
    readonly phase: string
    readonly outcome?: string
    readonly cancelRequested: boolean
    readonly childSessionID: string
    /** The origin of the delegation decides which operation cancels it. */
    readonly origin: "tool" | "schedule"
    readonly finishedAt?: number
  }
  readonly process?: {
    readonly id: string
    readonly state: string
    readonly cancelRequested: boolean
    readonly reason?: string
  }
}

export type WorkLinks = {
  readonly scheduleID?: string
  readonly scheduleName?: string
  readonly runID?: string
  readonly messageID?: string
  readonly childSessionID?: string
  readonly delegationID?: string
  readonly origin?: ActivityOrigin
}

/**
 * One piece of work. An occurrence, the input it produced and the child it
 * opened are facets of the same row, so the operator never counts one job
 * three times.
 */
export type WorkItem = {
  readonly id: string
  readonly kind: WorkKind
  readonly title: string
  readonly status: string
  readonly at?: number
  readonly facets: WorkFacets
  readonly links: WorkLinks
}

