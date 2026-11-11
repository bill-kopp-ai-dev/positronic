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
import { DeploymentSnapshot } from "./deployment-snapshot"
import { DeploymentRelease } from "./deployment-release"
import { UpdateHostSystemd } from "./update-host-systemd"

const strict = { parseOptions: { onExcessProperty: "error" as const } }
export const Paths = Schema.Struct({
  schemaVersion: Schema.Literal(2),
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
  previousSources: Schema.optional(
    Schema.Struct({
      "release.json": Schema.optional(Schema.String),
      "build-record.json": Schema.String,
    }).annotate(strict),
  ),
  restoreTargets: Schema.Record(Schema.String, Schema.String),
  externalFiles: Schema.optional(Schema.Array(Schema.String)),
  units: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      fragment: Schema.String,
      dropIns: Schema.Array(Schema.String),
      executables: Schema.Array(Schema.String),
      configuration: Schema.Array(Schema.String),
      configurationRoots: Schema.optional(Schema.Array(Schema.String)),
    }).annotate(strict),
  ),
}).annotate(strict)

/** Build the executable controller entirely from a host-owned private config. */
export async function create(configPath: string) {
  if (!isAbsolute(configPath)) throw new Error("controller config path must be absolute")
  const file = await open(configPath, constants.O_RDONLY | constants.O_NOFOLLOW)
  let config: typeof Paths.Type
  try {
    const info = await file.stat()
    if (!info.isFile() || info.uid !== process.getuid!() || info.mode & 0o077 || info.nlink !== 1)
      throw new Error("controller config must be a private owner-controlled file")
    config = Schema.decodeUnknownSync(Paths)(JSON.parse(await file.readFile("utf8")))
  } finally {
    await file.close()
  }
  const paths = [
    config.ledgerDirectory,
    config.publicKeyPath,
    config.candidateDirectory,
    config.snapshotDirectory,
    config.docker,
    config.socket,
    config.lockDirectory,
    config.composeFile,
    config.projectDirectory,
    config.barrierDirectory,
    config.systemctl,
    ...(config.externalFiles ?? []),
    ...Object.values(config.restoreTargets),
  ]
  if (
    !paths.every(isAbsolute) ||
    !config.services.length ||
    !config.releaseServices.length ||
    config.releaseServices.some((service) => !config.services.includes(service))
  )
    throw new Error("invalid controller host paths or service inventory")
  // The current candidate manifest identifies an OCI image only. It does not
  // identify a replacement for the independently installed host executor.
  if (config.target === "executor") throw new Error("host executor update is not supported by this release manifest")
  if (
    ["release.json", "build-record.json", "snapshot.json"].some((name) => name in config.restoreTargets) ||
    config.composeFile !== config.restoreTargets["compose.json"] ||
    new Set(Object.values(config.restoreTargets)).size !== Object.values(config.restoreTargets).length
  )
    throw new Error("restore targets must identify the effective Compose and distinct host artifacts")

  const ids = config.units.flatMap((unit) => [
    unit.fragment,
    ...unit.dropIns,
    ...unit.executables,
    ...unit.configuration,
  ])
  if (
    ids.some((id) => !config.restoreTargets[id]) ||
    !ids.includes("compose.json") ||
    Object.keys(config.restoreTargets).some((id) => !ids.includes(id))
  )
    throw new Error("unbound host artifact inventory")
  const preflight = new UpdateHostPreflight.Preflight({
    candidateDirectory: config.candidateDirectory,
    snapshotDirectory: config.snapshotDirectory,
    docker: config.docker,
    socket: config.socket,
    retainedImage: config.retainedImage,
    lockDirectory: config.lockDirectory,
  })
  const layout = new UpdateHostLayout.Compose({
    docker: config.docker,
    socket: config.socket,
    file: config.composeFile,
    projectDirectory: config.projectDirectory,
    barrierDirectory: config.barrierDirectory,
    services: config.services,
  })
  const lifecycle = new UpdateHostSystemd.Restore({
    systemctl: config.systemctl,
    unit: config.targetUnit,
    controllerUnit: config.controllerUnit,
    target: config.target,
    units: config.units,
    files: config.restoreTargets,
    externalFiles: config.externalFiles,
  })
  const switcher = new UpdateHostCompose.Switch({
    file: config.composeFile,
    barrierDirectory: config.barrierDirectory,
    services: config.services,
    releaseServices: config.releaseServices,
    preflight,
    layout,
    lifecycle,
  })
  const hostInventory = {
    units: config.units,
    files: config.restoreTargets,
    externalFiles: config.externalFiles ?? [],
    services: config.services,
    releaseServices: config.releaseServices,
    target: config.target,
    targetUnit: config.targetUnit,
    controllerUnit: config.controllerUnit,
    composeFile: config.composeFile,
    projectDirectory: config.projectDirectory,
    barrierDirectory: config.barrierDirectory,
    docker: config.docker,
    socket: config.socket,
  }
  const checkInventory = async (request: Parameters<typeof DeploymentSnapshot.verify>[1]) => {
    const snapshot = await DeploymentSnapshot.verify(config.snapshotDirectory, request)
    if (JSON.stringify(snapshot.hostInventory) !== JSON.stringify(hostInventory))
      throw new Error("host inventory changed after capture")
  }
  const observeConfig = async () =>
    DeploymentRelease.digest(
      JSON.stringify({
        systemd: await lifecycle.inventory(),
        compose: await layout.check(),
      }),
    )
  const baseObserver = UpdateHostCompose.observer(layout, config.releaseServices, preflight)
  const observer = {
    ...baseObserver,
    async preflight(request: Parameters<typeof baseObserver.preflight>[0]) {
      if (request.target !== config.target) return false
      await checkInventory(request.previous)
      const snapshot = await DeploymentSnapshot.verify(config.snapshotDirectory, request.previous)
      if (snapshot.effectiveConfig !== (await observeConfig()))
        throw new Error("effective deployment changed after capture")
      return baseObserver.preflight(request)
    },
  }
  const driver = UpdateHostDriver.compose(
    config.barrierDirectory,
    preflight,
    layout,
    config.restoreTargets,
    switcher,
    lifecycle,
    observer,
    (request) => checkInventory(request.previous),
  )
  const controller = await UpdateControllerRunner.create(config.ledgerDirectory, config.publicKeyPath, driver)
  return {
    ...controller,
    async resolvePrevious() {
      if (!config.previousSources) throw new Error("host previous artifact sources are not configured")
      const sources = { ...config.previousSources, ...config.restoreTargets }
      if (!Object.values(sources).every((path) => path === undefined || isAbsolute(path)))
        throw new Error("previous artifact paths must be absolute")
      return UpdateHostPrevious.capture(
        preflight,
        layout,
        config.releaseServices,
        sources,
        observeConfig,
        hostInventory,
      )
    },
  }
}
