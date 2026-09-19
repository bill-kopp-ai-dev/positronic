# @positronic/journal

Per-project journal for the alternative-positronic OS agent. Markdown file at
`$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md`, indexed by SQLite at
`<projectRoot>/.positronic/state.sqlite`. See [ADR 0008](../../../../docs/decisions/0008-journal.md).

## Public API

```ts
import { Journal } from "@positronic/journal"

const journal = yield* Journal.Service
const entries = yield* journal.read("alpha")
const header = yield* journal.append("alpha", { author: "operator", body: "hello world" })
```
