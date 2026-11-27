/**
 * Activity panel — pure types.
 *
 * Phase 1 of POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md. The panel reads the
 * sources that already have a consumer — the schedule (agenda) runs bound to
 * the session and the session goal — and exposes them under one scope.
 *
 * The file holds only types so the correlation rules, the state derivation
 * and the bindings can be exercised without a terminal.
 */

export type ActivityScope = {
  readonly kind: "session"
  readonly sessionID: string
  readonly directory?: string
}

export type ActivitySourceID = "agenda" | "goal"

export type ActivityEntry = {
  /** Stable identity of the entry: `scheduleID:runID` or the goal id. */
  readonly id: string
  readonly source: ActivitySourceID
  readonly title: string
  readonly status: string
  readonly at?: number
  readonly detail?: string
  readonly scheduleName?: string
  readonly runID?: string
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

export type ActivitySource = {
  readonly entries: readonly ActivityEntry[]
  /** Message of the last failed read. Kept together with the entries so a
   * failed refresh degrades to a stale view instead of an empty one. */
  readonly error?: string
  readonly fetchedAt?: number
  readonly pending: boolean
  /** Number of entries left out because the read was capped. */
  readonly omitted?: number
}

/** The three states the panel must tell apart, plus the two in-between ones. */
export type SourceState = "loading" | "empty" | "unavailable" | "stale" | "ready"

export type Mode = "browse" | "help"
