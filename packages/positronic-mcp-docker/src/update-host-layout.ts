export * as UpdateHostLayout from "./update-host-layout"

import { isAbsolute, normalize, relative, resolve } from "node:path"

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function contains(parent: string, child: string) {
  const path = relative(parent, child)
  return path === "" || (!path.startsWith("../") && path !== ".." && !isAbsolute(path))
}

/** Validate the effective `docker compose config --format json` output.
 * All services must be enumerated by host configuration; none may silently
 * start with a permissive admission layer or a different barrier inode. */
export function validate(value: unknown, directory: string, services: readonly string[]) {
  if (!isAbsolute(directory) || normalize(directory) !== directory || directory === "/") throw new Error("invalid barrier directory")
  if (!object(value) || !object(value.services) || !services.length || new Set(services).size !== services.length)
    throw new Error("invalid compose service inventory")
  const actual = Object.keys(value.services).sort()
  if (JSON.stringify(actual) !== JSON.stringify([...services].sort())) throw new Error("compose service inventory mismatch")
  for (const name of services) {
    const service = value.services[name]
    if (!object(service) || !object(service.environment) || service.environment.POSITRONIC_UPDATE_BARRIER_DIR !== directory)
      throw new Error(`service ${name} has no shared update barrier`)
    if (!Array.isArray(service.volumes)) throw new Error(`service ${name} has no barrier mount`)
    const relevant = service.volumes.filter((volume: unknown) => object(volume) && typeof volume.target === "string" &&
      isAbsolute(volume.target) && (contains(resolve(volume.target), directory) || contains(directory, resolve(volume.target))))
    if (relevant.length !== 1) throw new Error(`service ${name} has ambiguous barrier mounts`)
    const mount = relevant[0]
    if (!object(mount) || mount.type !== "bind" || typeof mount.source !== "string" || typeof mount.target !== "string" ||
      !isAbsolute(mount.source) || resolve(mount.source) !== resolve(mount.target) ||
      !contains(resolve(mount.target), directory) || mount.read_only === true)
      throw new Error(`service ${name} barrier mount is not shared and writable`)
  }
}

/** Paths and the complete service inventory are controlled by the host. */
export class Compose {
  constructor(private readonly config: { docker: string; socket: string; file: string; projectDirectory: string; barrierDirectory: string; services: readonly string[] }) {
    if (![config.docker, config.socket, config.file, config.projectDirectory, config.barrierDirectory].every(isAbsolute))
      throw new Error("compose host paths must be absolute")
  }

  get barrierDirectory() { return this.config.barrierDirectory }
  get file() { return this.config.file }

  async check() {
    const env: NodeJS.ProcessEnv = { ...process.env, DOCKER_HOST: `unix://${this.config.socket}` }
    delete env.DOCKER_CONTEXT
    const child = Bun.spawn([this.config.docker, "--host", `unix://${this.config.socket}`, "compose", "--project-directory", this.config.projectDirectory,
      "--file", this.config.file, "config", "--format", "json"], { env, stdin: "ignore", stdout: "pipe", stderr: "ignore" })
    const [exit, output] = await Promise.all([child.exited, new Response(child.stdout).text()])
    if (exit !== 0) throw new Error("cannot resolve effective compose configuration")
    validate(JSON.parse(output), this.config.barrierDirectory, this.config.services)
  }
}
