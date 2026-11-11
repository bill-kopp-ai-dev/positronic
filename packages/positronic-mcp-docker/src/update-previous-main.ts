import { UpdateHostRuntime } from "./update-host-runtime"

if (import.meta.main) {
  const config = process.env.POSITRONIC_UPDATE_CONTROLLER_CONFIG
  if (!config) throw new Error("POSITRONIC_UPDATE_CONTROLLER_CONFIG is required")
  const runtime = await UpdateHostRuntime.create(config)
  process.stdout.write(`${JSON.stringify(await runtime.resolvePrevious())}\n`)
}
