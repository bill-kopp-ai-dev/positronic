import { UpdateHostRuntime } from "./update-host-runtime"

if (import.meta.main) {
  const config = process.env.POSITRONIC_UPDATE_CONTROLLER_CONFIG
  if (!config) throw new Error("POSITRONIC_UPDATE_CONTROLLER_CONFIG is required")
  const controller = await UpdateHostRuntime.create(config)
  if (process.argv.includes("--check-config")) process.exit(0)
  if (process.argv[2] === "--manual-reconcile" && process.argv.length === 4) {
    process.stdout.write(`${JSON.stringify(await controller.reconcileManual(process.argv[3]!))}\n`)
    process.exit(0)
  }
  if (process.argv[2] === "--manual-restore" && process.argv.length === 4) {
    process.stdout.write(`${JSON.stringify(await controller.restoreManual(process.argv[3]!))}\n`)
    process.exit(0)
  }
  if (process.argv.length !== 2) throw new Error("invalid controller arguments")
  await controller.serve()
}
