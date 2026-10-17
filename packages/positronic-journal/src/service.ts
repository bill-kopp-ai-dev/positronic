import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { BundleJournalStore, type Options } from "./bundle-store"

export interface Interface {
  /**
   * Reads the exact authorized OKF document and CAS revision; content and provenance grants are both required.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.read
   * @invoker operator, agent
   * @input { target: Note.Target, noteId: string, principal: Note.Principal }
   * @output Note.Detail
   * @example const note = yield* journal.noteRead(target, noteId, principal)
   * @adr 0023
   */
  readonly noteRead: BundleJournalStore["noteRead"]
  /**
   * Reads authorized journal maintenance events and retained aggregates with bounded pagination; excludes note bodies and request handles.
   * @capability experimental.positronic.project.journal.note.history
   * @invoker operator, agent
   * @input { target: Note.Target, noteId: string, query: Note.HistoryQuery, principal: Note.Principal }
   * @output Note.History
   * @example const history = yield* journal.noteHistory(target, noteId, { limit: 20 }, principal)
   * @adr 0026
   */
  readonly noteHistory: BundleJournalStore["noteHistory"]
  /** Server-only source projection primitive; callers must resolve and revalidate JournalAccess first. */
  readonly noteSource: BundleJournalStore["noteSource"]
  /**
   * Lists authorized summaries with bounded pagination; counts and cursors exclude hidden notes.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.list
   * @invoker operator, agent
   * @input { target: Note.Target, filter: Note.Filter, principal: Note.Principal }
   * @output Note.Page
   * @example const page = yield* journal.noteList(target, { limit: 10 }, principal)
   * @adr 0023
   */
  readonly noteList: BundleJournalStore["noteList"]
  /**
   * Searches authorized note content with bounded pagination and current grants.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.search
   * @invoker operator, agent
   * @input { target: Note.Target, filter: Note.Filter, principal: Note.Principal }
   * @output Note.Page
   * @example const page = yield* journal.noteSearch(target, { text: "deploy" }, principal)
   * @adr 0023
   */
  readonly noteSearch: BundleJournalStore["noteSearch"]
  /**
   * Commits one OKF note with a signed request handle. Origin and generated metadata are server-owned; Memory remains pending.
   * Agents resolve through JournalAccess. Runtime append is limited to server-owned journalize-dream delegation under ADR 0025; HTTP/tools cannot supply it.
   *
   * @capability experimental.positronic.project.journal.note.append
   * @invoker agent, runtime with journalize-dream delegation
   * @input { target: Note.Target, input: Note.Append, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.noteAppend(target, { requestId, ifAbsent: true, input }, principal)
   * @adr 0023
   */
  readonly noteAppend: BundleJournalStore["noteAppend"]
  /**
   * Replaces factual content with exact document CAS. Protection, lifecycle, origin and verification are not input fields.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.update
   * @invoker agent
   * @input { target: Note.Target, noteId: string, input: Note.Update, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.noteUpdate(target, noteId, { requestId, expectedRevision, input }, principal)
   * @adr 0023
   */
  readonly noteUpdate: BundleJournalStore["noteUpdate"]
  /**
   * Archives an unprotected note using exact CAS; preserves the logical identity and historical document. HTTP and CLI call this operation archive; no purge occurs.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.delete
   * @invoker operator
   * @input { target: Note.Target, noteId: string, input: Note.Archive, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.noteDelete(target, noteId, { requestId, expectedRevision, reason: "retire" }, principal)
   * @adr 0023
   */
  readonly noteDelete: BundleJournalStore["noteDelete"]
  readonly setProtected: BundleJournalStore["setProtected"]
  readonly setLifecycle: BundleJournalStore["setLifecycle"]
  readonly flagForReview: BundleJournalStore["flagForReview"]
  readonly resolveReview: BundleJournalStore["resolveReview"]
  readonly reinforce: BundleJournalStore["reinforce"]
  readonly compact: BundleJournalStore["compact"]
  readonly restore: BundleJournalStore["restore"]
  /**
   * Renders a bounded Markdown index from authorized summaries, with continuation when required.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.index
   * @invoker operator, agent
   * @input { target: Note.Target, filter: Note.Filter, principal: Note.Principal }
   * @output Note.Index
   * @example const index = yield* journal.noteIndex(target, { limit: 10 }, principal)
   * @adr 0023
   */
  readonly noteIndex: BundleJournalStore["noteIndex"]
  /**
   * Measures authorized administrator storage, category coverage, reservations and pressure. Journal quota is enforced separately from observed Memory and shared project SQLite.
   * @capability experimental.positronic.project.journal.storage.stats
   * @invoker operator with target maintenance and global administrative grants
   * @input { target: Note.Target, principal: Note.Principal }
   * @output Note.StorageStats with disk categories and partial coverage
   * @example positronic journal note storage-stats global
   * @adr 0027
   */
  readonly storageStats: BundleJournalStore["storageStats"]
  readonly noteIdentity: BundleJournalStore["noteIdentity"]
  readonly repoMaintenance: BundleJournalStore["repoMaintenance"]
  readonly agingCandidates: BundleJournalStore["agingCandidates"]
  /**
   * Issues a signed handle bound to target and principal with a 30-day lifetime. The private journalize-dream delegation issues a deterministic non-expiring handle; its bounded durable intent cannot be collected into a new append.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.request
   * @invoker operator, agent, runtime with journalize-dream delegation
   * @input { target: Note.Target, principal: Note.Principal }
   * @output Note.Handle
   * @example const handle = yield* journal.request(target, principal)
   * @adr 0023
   */
  readonly request: BundleJournalStore["request"]
  /**
   * Inspects an operation owned by the currently authorized principal. Callers use exactly one operation reference.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.operation
   * @invoker operator, agent, runtime with journalize-dream delegation
   * @input { target: Note.Target, query: { operationId?: string, requestId?: string }, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.operation(target, { requestId }, principal)
   * @adr 0023
   */
  readonly operation: BundleJournalStore["operation"]
  /**
   * Applies a previously validated reconciliation against the live bundle
   * store. The actor must already have `journal_maintenance` and
   * `journal_append`; the Operation layer exposes this as
   * `experimental.positronic.project.journal.reconcile` and requires the
   * additional `journal_reconcile` capability grant on top of the operator
   * maintenance rights. The applied document revision reported back to the
   * caller is the bundle-store fingerprint of the re-serialized document
   * (which contains the generated sources field), not the canonical
   * manifest documentHash.
   *
   * @capability experimental.positronic.project.journal.reconcile
   * @invoker operator
   * @input { input: import("./reconciliation").ApplyInput }
   * @output { result: import("./reconciliation").ApplyResult }
   * @example const result = yield* journal.reconcile({ input })
   * @adr 0023,0027
   */
  readonly reconcile?: (input: import("./reconciliation").ApplyInput) => Promise<import("./reconciliation").ApplyResult>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Journal") {}

export const make = (paths: Paths.PositronicPaths, options: Pick<Options, "now" | "enabled" | "fault" | "diskPolicy"> = {}) => {
  const notes = new BundleJournalStore({ home: paths.home, ...options })
  const reconcile: Interface["reconcile"] = (input) =>
    import("./reconciliation").then(({ Reconciliation }) => Reconciliation.apply({ ...input, journal: notes }))
  return {
    noteAppendAtId: notes.noteAppendAtId.bind(notes),
    request: notes.request.bind(notes),
    noteRead: notes.noteRead.bind(notes),
    noteHistory: notes.noteHistory.bind(notes),
    noteSource: notes.noteSource.bind(notes),
    noteList: notes.noteList.bind(notes),
    noteSearch: notes.noteSearch.bind(notes),
    noteIndex: notes.noteIndex.bind(notes),
    storageStats: notes.storageStats.bind(notes),
    noteIdentity: notes.noteIdentity.bind(notes),
    repoMaintenance: notes.repoMaintenance.bind(notes),
    agingCandidates: notes.agingCandidates.bind(notes),
    noteAppend: notes.noteAppend.bind(notes),
    noteUpdate: notes.noteUpdate.bind(notes),
    noteDelete: notes.noteDelete.bind(notes),
    setProtected: notes.setProtected.bind(notes),
    setLifecycle: notes.setLifecycle.bind(notes),
    flagForReview: notes.flagForReview.bind(notes),
    resolveReview: notes.resolveReview.bind(notes),
    reinforce: notes.reinforce.bind(notes),
    compact: notes.compact.bind(notes),
    restore: notes.restore.bind(notes),
    operation: notes.operation.bind(notes),
    reconcile,
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service, never, never> =>
  Layer.succeed(Service, make(paths))

export const layer: Layer.Layer<Service, never, never> = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [],
})

export * from "./paths"
export * from "./schema"
