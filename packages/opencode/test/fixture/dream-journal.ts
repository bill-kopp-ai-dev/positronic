import { join } from "node:path"
import { Effect } from "effect"
import { BundleStore, DreamSnapshot, Note } from "@positronic/journal"
import { TaskStore } from "../../src/heartbeat/task-store"
import { GlobalStorage } from "../../src/positronic/memory/global-storage"
import {
  GlobalGraphOperations,
  JOURNAL_TASK,
  completionID,
  type Operation,
} from "../../src/positronic/memory/global-graph-operations"
import { DreamJournalDispatcher, type Work } from "../../src/positronic/journal/dream-dispatcher"

/** Filesystem/Journal are real. The fixture supplies the narrow source authorization port. */
export function runtime(
  home: string,
  now: () => number,
  fault?: (point: "prepared" | "appended" | "checkpoint" | "ack") => void,
  journalFault?: (point: "intent" | "publish" | "state" | "index") => void,
) {
  const tasks = new TaskStore(home, now)
  const storage = new GlobalStorage({ home }, { backend: "sqlite" })
  const operations = new GlobalGraphOperations(storage, tasks)
  const journal = new BundleStore.BundleJournalStore({ home, enabled: () => true, now, fault:journalFault })
  const authorize = (work: Work) =>
    Effect.gen(function* () {
      const allowed = () =>
        tasks
          .valid(work.task, work.job)
          .pipe(
            Effect.flatMap((valid) =>
              Effect.promise(
                async () =>
                  valid &&
                  ["ses_hb", "ses_hb2"].includes(work.executionSessionID) &&
                  !(await Bun.file(join(home, `deny-${work.source.id}`)).exists()),
              ),
            ),
          )
      if (!(yield* allowed())) return yield* Note.fail("forbidden", "fixture-denied")
      return {
        target: work.source.projectKey
          ? {
              key: work.source.projectKey,
              projectKey: work.source.projectKey,
              projectRoot: join(home, "projects", work.source.projectKey),
              displayName: work.source.projectKey,
            }
          : { key: "global", displayName: "Global" },
        principal: {
          id: work.job.principal_id,
          invoker: "runtime" as const,
          sessionID: work.source.id,
          read: true,
          provenance: true,
          append: true,
          update: false,
          archive: false,
          authorizationRevision: "fixture",
          delegation: {
            task: JOURNAL_TASK,
            key: DreamSnapshot.requestKey(work.completion.id, work.job.destination),
            completionID: work.completion.id,
            executionSessionID: work.executionSessionID,
          },
          revalidate: () => Effect.runPromise(allowed()),
        } satisfies Note.Principal,
      }
    })
  return {
    tasks,
    storage,
    operations,
    journal,
    worker: DreamJournalDispatcher.make({ tasks, operations, journal, authorize, now, fault }),
  }
}
export function operation(at: number, input: Partial<Operation> = {}): Operation {
  const id = crypto.randomUUID()
  const attempt = input.attempt ?? 1
  return {
    version: 2,
    id,
    action: "update",
    idempotencyKey: id,
    requestHash: "hash",
    base: { version: 2, target: "global", schemaVersion: 3, backend: "sqlite", revision: "base" },
    state: "success",
    phase: "complete",
    sources: [{ id: "ses_a", title: "Source A", revision: "v1" }],
    processed: 1,
    batches: 1,
    analysisCalls: 1,
    budget: {
      maxBatches: 10,
      maxAnalysisCalls: 200,
      maxDurationMs: 1800000,
      maxInputChars: 1000,
      maxOutputTokens: 1000,
    },
    sourceFingerprint: "sources",
    pid: process.pid,
    host: "fixture",
    createdAt: new Date(at - 1000).toISOString(),
    finishedAt: new Date(at).toISOString(),
    result: "published",
    resumable: false,
    ...input,
    attempt,
    completionID: completionID(input.id ?? id, attempt),
  }
}
export const publish = (tasks: TaskStore, op: Operation) =>
  tasks
    .reserve(JOURNAL_TASK, op.completionID!, op.id, op.attempt!)
    .pipe(
      Effect.andThen(
        tasks.publish(JOURNAL_TASK, {
          id: op.completionID!,
          operationID: op.id,
          attempt: op.attempt!,
          payload: JSON.stringify(op),
        }),
      ),
    )
export const operator: Note.Principal = {
  id: "operator",
  invoker: "operator",
  read: true,
  provenance: true,
  append: false,
  update: false,
  archive: true,
  authorizationRevision: "fixture",
}
