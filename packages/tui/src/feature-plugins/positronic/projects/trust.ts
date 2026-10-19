/**
 * Trust-gating UX rules for the Projects Navigator. The TUI uses these
 * helpers to decide whether a `tree` selection should:
 *
 *  - open the editor directly (operator `full` trust, or `default`
 *    trust on a non-sensitive path),
 *  - open an inline `[Y/n]` confirmation prompt (`default` + sensitive
 *    OR `minimal` + non-sensitive), or
 *  - block the action entirely (`minimal` + sensitive — the trust
 *    surface refuses the path).
 *
 * The same rule is rendered in the tree footer so the operator can
 * predict what `e` will do *before* pressing it. The HTTP server
 * remains the only authoritative gate; this module is UX.
 */

export type Trust = "full" | "minimal" | "default"

export type EditAction =
  | { readonly _tag: "direct" }
  | { readonly _tag: "confirm"; readonly reason: "sensitive" | "trust-gated" }
  | { readonly _tag: "block"; readonly reason: "trust-gated" }

export type ActionForInput = {
  readonly trust: Trust
  readonly sensitive: boolean
}

/**
 * Pure function that maps the (trust, sensitive) tuple to the UX
 * action the TUI should take when the operator presses `e` on a tree
 * entry. Kept dependency-free so it can be unit-tested without
 * rendering anything.
 */
export function actionFor(input: ActionForInput): EditAction {
  const { trust, sensitive } = input
  if (trust === "full") return { _tag: "direct" }
  if (trust === "minimal") {
    return sensitive
      ? { _tag: "block", reason: "trust-gated" }
      : { _tag: "confirm", reason: "trust-gated" }
  }
  // default
  return sensitive
    ? { _tag: "confirm", reason: "sensitive" }
    : { _tag: "direct" }
}

export type FooterHint = {
  readonly label: string
  readonly tone: "muted" | "warn" | "danger"
}

/**
 * Footer hint for the tree view. The hint is contextual so operators
 * on `minimal` trust know they need to confirm any edit, while
 * operators on `default` trust only see the extra prompt when the
 * selection is sensitive.
 */
export function footerHint(input: ActionForInput): FooterHint {
  const action = actionFor(input)
  if (action._tag === "direct") {
    return { label: "e edit", tone: "muted" }
  }
  if (action._tag === "confirm" && action.reason === "sensitive") {
    return { label: "e edit (y confirm, sensitive)", tone: "warn" }
  }
  if (action._tag === "confirm") {
    return { label: "e edit (y confirm)", tone: "warn" }
  }
  return { label: "e edit (blocked by trust)", tone: "danger" }
}

export function describeAction(action: EditAction): string {
  switch (action._tag) {
    case "direct":
      return "direct"
    case "confirm":
      return action.reason === "sensitive" ? "confirm (sensitive)" : "confirm (trust-gated)"
    case "block":
      return "blocked (trust-gated)"
  }
}
