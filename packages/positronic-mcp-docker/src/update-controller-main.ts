import { UpdateHostRuntime } from "./update-host-runtime"

if (import.meta.main) {
  const config = process.env.POSITRONIC_UPDATE_CONTROLLER_CONFIG
  if (!config) throw new Error("POSITRONIC_UPDATE_CONTROLLER_CONFIG is required")
  const controller = await UpdateHostRuntime.create(config)
  if (process.argv.includes("--check-config")) process.exit(0)
  await controller.serve()
}
