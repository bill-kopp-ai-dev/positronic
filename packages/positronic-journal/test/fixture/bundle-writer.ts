import { Effect } from "effect"
import { BundleJournalStore } from "../../src/bundle-store"
import { Note } from "../../src/note"
const principal: Note.Principal = {
  id: "session:a",
  invoker: "agent",
  sessionID: "a",
  read: true,
  provenance: true,
  append: true,
  update: true,
  archive: false,
  authorizationRevision: "one",
}
const store = new BundleJournalStore({
  home: process.env.JOURNAL_TEST_HOME!,
  enabled: () => true,
  fault: (point) => {
    if (point === process.env.JOURNAL_TEST_CRASH) process.exit(29)
  },
})
const result = await Effect.runPromise(
  store.noteAppend(
    { key: "global", displayName: "Global" },
    {
      requestId: process.env.JOURNAL_TEST_REQUEST!,
      ifAbsent: true,
      input: { type: "JournalEntry:Agent", body: "concurrent" },
    },
    principal,
  ),
)
console.log(JSON.stringify(result))
