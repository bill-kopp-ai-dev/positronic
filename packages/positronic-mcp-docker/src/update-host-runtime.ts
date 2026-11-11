export * as UpdateHostRuntime from "./update-host-runtime"

import { constants } from "node:fs"
import { open } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { Schema } from "effect"
import { UpdateControllerRunner } from "./update-controller-runner"
import { UpdateHostCompose } from "./update-host-compose"
import { UpdateHostDriver } from "./update-host-driver"
import { UpdateHostLayout } from "./update-host-layout"
import { UpdateHostPreflight } from "./update-host-preflight"
import { UpdateHostPrevious } from "./update-host-previous"
import { UpdateHostSystemd } from "./update-host-systemd"

const strict = { parseOptions: { onExcessProperty: "error" as const } }
const Paths = Schema.Struct({
  ledgerDirectory: Schema.String,
  publicKeyPath: Schema.String,
  candidateDirectory: Schema.String,
  snapshotDirectory: Schema.String,
  docker: Schema.String,
  socket: Schema.String,
  retainedImage: Schema.String,
  lockDirectory: Schema.String,
  composeFile: Schema.String,
  projectDirectory: Schema.String,
  barrierDirectory: Schema.String,
  services: Schema.Array(Schema.String),
  releaseServices: Schema.Array(Schema.String),
  systemctl: Schema.String,
  targetUnit: Schema.String,
  target: Schema.Literals(["agent", "executor"]),
  controllerUnit: Schema.String,
  previousSources: Schema.optional(Schema.Struct({
    "release.json": Schema.optional(Schema.String),
    "build-record.json": Schema.String,
    "compose.json": Schema.String,
    "settings.json": Schema.String,
    "service.unit": Schema.String,
    "host-executable": Schema.String,
  }).annotate(strict)),
  restoreTargets: Schema.Struct({
    "compose.json": Schema.String,
    "settings.json": Schema.String,
    "service.unit": Schema.String,
    "host-executable": Schema.String,
  }).annotate(strict),
}).annotate(strict)

/** Build the executable controller entirely from a host-owned private config. */
export async function create(configPath: string) {
  if (!isAbsolute(configPath)) throw new Error("controller config path must be absolute")
  const file = await open(configPath, constants.O_RDONLY | constants.O_NOFOLLOW)
  let config: typeof Paths.Type
  try {
    const info = await file.stat()
    if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077) || info.nlink !== 1)
      throw new Error("controller config must be a private owner-controlled file")
    config = Schema.decodeUnknownSync(Paths)(JSON.parse(await file.readFile("utf8")))
  } finally {
    await file.close()
  }
  const paths = [config.ledgerDirectory, config.publicKeyPath, config.candidateDirectory, config.snapshotDirectory,
    config.docker, config.socket, config.lockDirectory, config.composeFile, config.projectDirectory,
    config.barrierDirectory, config.systemctl, ...Object.values(config.restoreTargets)]
  if (!paths.every(isAbsolute) || !config.services.length || !config.releaseServices.length ||
    config.releaseServices.some((service) => !config.services.includes(service))) throw new Error("invalid controller host paths or service inventory")

  const preflight = new UpdateHostPreflight.Preflight({ candidateDirectory: config.candidateDirectory,
    snapshotDirectory: config.snapshotDirectory, docker: config.docker, socket: config.socket,
    retainedImage: config.retainedImage, lockDirectory: config.lockDirectory })
  const layout = new UpdateHostLayout.Compose({ docker: config.docker, socket: config.socket, file: config.composeFile,
    projectDirectory: config.projectDirectory, barrierDirectory: config.barrierDirectory, services: config.services })
  const lifecycle = new UpdateHostSystemd.Restore({ systemctl: config.systemctl, unit: config.targetUnit,
    controllerUnit: config.controllerUnit, target: config.target })
  const switcher = new UpdateHostCompose.Switch({ file: config.composeFile, barrierDirectory: config.barrierDirectory,
    services: config.services, releaseServices: config.releaseServices, preflight, layout, lifecycle })
  const observer = UpdateHostCompose.observer(layout, config.releaseServices, preflight)
  const driver = UpdateHostDriver.compose(config.barrierDirectory, preflight, layout, config.restoreTargets,
    switcher, lifecycle, observer)
  const controller = await UpdateControllerRunner.create(config.ledgerDirectory, config.publicKeyPath, driver)
  return {
    ...controller,
    async resolvePrevious() {
      if (!config.previousSources) throw new Error("host previous artifact sources are not configured")
      const sources = Object.fromEntries(Object.entries(config.previousSources).filter((entry) => entry[1] !== undefined)) as typeof config.previousSources
      if (!Object.values(sources).every(isAbsolute)) throw new Error("previous artifact paths must be absolute")
      return UpdateHostPrevious.capture(preflight, layout, config.releaseServices, sources)
    },
  }
}
