/**
 * Pure decision table for the Skills Navigator confirmation gate.
 *
 * Skills have two classes — Global (user-scoped on the host, requires
 * `acknowledgeGlobal: true` and a typed phrase) and Local (project-scoped,
 * mutated directly, rm-I-style typed-name for destructive ops). Both
 * flows decide whether to act directly, gate on a typed phrase or just
 * ask the operator to type the skill name back.
 *
 * ADR 0018 mandates the exact phrasing for global mutations:
 *   - `create global skill <name>`
 *   - `update global skill <name>`
 *   - delete is reached via the same gate with `delete global skill <name>`
 *
 * This module owns the wording so the renderer never has to know about
 * the policy; it only renders the intent and the expected phrase.
 */
import type { ProposalSummary, SkillScope } from "./types"

export type GlobalMutationOp = "create" | "update" | "delete"

/**
 * Confirmed destructive op for the installed-skill flow.
 *   - `global` requires `<op> global skill <name>`.
 *   - `delete-local` requires typing the skill name back (rm -I style).
 *
 * `View` and Local edits are direct and never produce a confirmation
 * intent.
 */
export type ConfirmationIntent =
  | {
      readonly kind: "global"
      readonly operation: GlobalMutationOp
      readonly name: string
      readonly source: "installed" | "proposal"
      /** The staged proposal to approve. Names are not unique across agents. */
      readonly proposal?: { readonly agentID: string; readonly id: string }
    }
  | { readonly kind: "delete-local"; readonly name: string }

export type ActionResult =
  | { readonly kind: "direct" }
  | { readonly kind: "confirm"; readonly intent: ConfirmationIntent; readonly phrase: string }

/**
 * Resolve the action for an already-installed skill. `operation: "view"`
 * is always direct (used by `enter`/detail-open). Local edits are
 * direct; Local deletes ask the operator to type the skill name.
 */
export function actionForInstalled(
  scope: SkillScope,
  operation: "view" | "edit" | "delete",
  name: string,
): ActionResult {
  if (operation === "view") return { kind: "direct" }
  if (scope === "local") {
    if (operation === "edit") return { kind: "direct" }
    return { kind: "confirm", intent: { kind: "delete-local", name }, phrase: name }
  }
  // global skill
  const globalOperation: GlobalMutationOp = operation === "edit" ? "update" : "delete"
  return {
    kind: "confirm",
    intent: { kind: "global", operation: globalOperation, name, source: "installed" },
    phrase: `${globalOperation} global skill ${name}`,
  }
}

/**
 * Resolve the action for a staged proposal.
 *
 *   - Local proposals are approved directly (no phrase, no
 *     `acknowledgeGlobal`).
 *   - Global proposals require the typed phrase matching
 *     `<operation> global skill <name>`, where `operation` is the
 *     proposal's own operation (create/update/delete).
 */
export function confirmationForProposal(proposal: ProposalSummary): ActionResult {
  if (proposal.scope === "project") return { kind: "direct" }
  return {
    kind: "confirm",
    intent: {
      kind: "global",
      operation: proposal.operation,
      name: proposal.name,
      source: "proposal",
      proposal: { agentID: proposal.agentID, id: proposal.id },
    },
    phrase: `${proposal.operation} global skill ${proposal.name}`,
  }
}

/**
 * Render the phrase an operator must type for the given intent. Helper
 * so the renderer never recomputes the wording; useful when a confirm
 * flow is recreated (e.g. resume after a refresh).
 */
export function phraseFor(intent: ConfirmationIntent): string {
  if (intent.kind === "delete-local") return intent.name
  return `${intent.operation} global skill ${intent.name}`
}
