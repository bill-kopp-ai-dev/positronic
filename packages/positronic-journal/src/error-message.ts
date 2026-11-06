import { Note } from "./note"

// Only fixed classifications may cross the model-facing boundary. A code may
// otherwise originate in an adapter and contain private diagnostic text.
const guidance: Readonly<Record<string, string>> = {
  "request-id":
    "Copy the complete signed requestId verbatim from journal_request. If an earlier write is uncertain, query journal_operation with its original handle before another write.",
  "request-expired": "The handle expired. Reconcile any uncertain earlier write before requesting a new handle.",
  "request-owner": "Use the same authenticated session and target that obtained the handle.",
  "request-delegation": "The handle belongs to a different delegated task.",
  "idempotency-conflict":
    "This handle is already bound to a different payload. Query journal_operation; retry only the identical payload. A changed, distinct write needs its own handle after reconciliation.",
  "revision-changed": "Reload journal_read and evaluate the current documentRevision before updating.",
  "note-protected": "The note is protected; do not retry the mutation.",
  "note-archived": "The note is archived; do not retry the mutation.",
  "journal-disabled": "Journal is disabled in this runtime.",
  "journal-paused": "Journal writes are paused.",
  "journal-busy": "Retry the same request and identical payload after the current writer finishes.",
  "note-id-required": "Supply noteId for action=read.",
  "operation-reference-required": "Supply exactly one operationId or requestId.",
}

export function message(error: unknown) {
  if (!(error instanceof Note.Error))
    return "Journal: operation failed. No private diagnostic details are exposed. Reconcile an uncertain write with journal_operation before retrying."
  const code = Object.hasOwn(guidance, error.code) ? error.code : error.reason
  return `Journal: ${error.reason} (${code}). ${guidance[code] ?? "Check the authorized target, permissions, input schema and storage limits. Reconcile uncertain writes before retrying."}`
}

export * as JournalErrorMessage from "./error-message"
