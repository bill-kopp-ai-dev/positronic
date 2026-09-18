# @positronic/journal

Per-project journal for the alternative-positronic OS agent. Markdown file at
`$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md`, indexed by SQLite at
`<projectRoot>/.positronic/state.sqlite`. See [ADR 0008](../../../../docs/decisions/0008-journal.md).

## Public API

```ts
import { Journal } from "@positronic/journal"

const entries = yield* Journal.Service.use((svc) => svc.read("alpha"))
const header = yield* Journal.Service.use((svc) =>
  svc.append("alpha", { author: "operator", body: "hello world" }),
)
```