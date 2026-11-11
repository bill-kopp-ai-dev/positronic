import { UpdateHostRuntime } from "./update-host-runtime"

if (import.meta.main) {
  const config = process.env.POSITRONIC_UPDATE_CONTROLLER_CONFIG
  if (!config) throw new Error("POSITRONIC_UPDATE_CONTROLLER_CONFIG is required")
  const controller = await UpdateHostRuntime.create(config)
  await controller.serve()
}
