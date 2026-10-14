import { Effect } from "effect"
import { runtime } from "./dream-journal"

const [home, at, point] = process.argv.slice(2)
const fixture = runtime(
  home!,
  () => Number(at),
  (seen) => {
    if (seen === point) process.exit(73)
  },
  (seen) => { if (`journal-${seen}` === point) process.exit(73) },
)
await Effect.runPromise(fixture.worker.dispatch("ses_hb"))
