# @positronic/projects

Registry of project capsules under `$POSITRONIC_PROJECTS/Projects/<name>/`.
Each capsule carries its own `policy.json`, durable instructions in
`PROJECT.md`, and a stable `projectKey` derived from the canonical project
path. See [ADR 0007](../../../../docs/decisions/0007-projects-registry.md).

## Public API

```ts
import { Projects } from "@positronic/projects"

const projects = yield* Projects.Service

const items = yield* projects.list()
const info = yield* projects.info("alternative-positronic")
const opened = yield* projects.open("alternative-positronic")
yield* projects.close("alternative-positronic")
```

The process-local registry remembers at most one active project at a time.
The active project is persisted under `$POSITRONIC_HOME/state.json` and
reloaded on the next process boot.
