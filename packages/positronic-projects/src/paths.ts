import { basename, isAbsolute, relative, resolve } from "node:path"
import { existsSync, statSync } from "node:fs"

export interface PositronicPaths {
  readonly home: string
  readonly projects: string
  readonly source: Readonly<{
    home: "env" | "home-default"
    projects: "env" | "home-default"
  }>
}

/** The configured parent contains the mandatory `Projects` registry directory. */
export function projectsRoot(paths: PositronicPaths): string {
  return resolve(paths.projects, "Projects")
}

export class PathResolutionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PathResolutionError"
  }
}

function assertAbsolute(path: string, name: string): void {
  if (!isAbsolute(path)) {
    throw new PathResolutionError(`${name} must be an absolute path (got: ${JSON.stringify(path)})`)
  }
  const normalized = resolve(path)
  if (relative(normalized, path).startsWith("..") || normalized !== path) {
    throw new PathResolutionError(`${name} must not contain ` + "`..`" + ` segments that escape the path`)
  }
}

function ensureDirectoryIfExists(path: string, name: string): void {
  if (!existsSync(path)) return
  const stat = statSync(path)
  if (!stat.isDirectory()) {
    throw new PathResolutionError(`${name} points at a non-directory: ${path}`)
  }
}

export function resolvePositronicPaths(env: NodeJS.ProcessEnv = process.env): PositronicPaths {
  const snapshot = env as Record<string, string | undefined>
  const home = snapshot["HOME"]
  if (!home) throw new PathResolutionError("Cannot resolve Positronic paths: $HOME is not set")

  let homeValue: string
  let homeSource: PositronicPaths["source"]["home"]
  if (snapshot["POSITRONIC_HOME"]) {
    homeValue = snapshot["POSITRONIC_HOME"]
    assertAbsolute(homeValue, "POSITRONIC_HOME")
    ensureDirectoryIfExists(homeValue, "POSITRONIC_HOME")
    homeSource = "env"
  } else {
    homeValue = resolve(home, ".positronic")
    homeSource = "home-default"
  }

  let projectsValue: string
  let projectsSource: PositronicPaths["source"]["projects"]
  if (snapshot["POSITRONIC_PROJECTS"]) {
    projectsValue = snapshot["POSITRONIC_PROJECTS"]
    assertAbsolute(projectsValue, "POSITRONIC_PROJECTS")
    ensureDirectoryIfExists(projectsValue, "POSITRONIC_PROJECTS")
    projectsSource = "env"
  } else {
    // projectsRoot acrescenta Projects; o padrao compartilhado por dev e prod e ~/Projects.
    projectsValue = resolve(home)
    projectsSource = "home-default"
  }

  return {
    home: homeValue,
    projects: projectsValue,
    source: { home: homeSource, projects: projectsSource },
  }
}

export interface ProjectLayout {
  readonly projectRoot: string
  readonly capsuleDir: string
  readonly configPath: string
  readonly instructionsPath: string
  readonly policyPath: string
  readonly stateDbPath: string
  readonly journalPath: string
  readonly projectKey: string
}

export interface HomeLayout {
  readonly home: string
  readonly journalsRoot: string
  readonly stateDbPath: string
}

export function projectKeyForPath(projectPath: string): string {
  if (!projectPath || projectPath === "/") return "global"
  return sha256Base64url(resolve(projectPath))
}

function sha256Base64url(input: string): string {
  const hasher = new Bun.CryptoHasher("sha256")
  hasher.update(input)
  return hasher.digest("base64url")
}

export function projectLayout(projectPath: string, paths: PositronicPaths): ProjectLayout {
  const projectRoot = resolve(projectPath)
  const capsuleDir = resolve(projectRoot, ".positronic")
  const key = projectKeyForPath(projectRoot)
  return {
    projectRoot,
    capsuleDir,
    configPath: resolve(capsuleDir, "project.json"),
    instructionsPath: resolve(capsuleDir, "PROJECT.md"),
    policyPath: resolve(capsuleDir, "policy.json"),
    stateDbPath: resolve(capsuleDir, "state.sqlite"),
    journalPath: resolve(paths.home, "journals", key, "JOURNAL.md"),
    projectKey: key,
  }
}

export function homeLayout(paths: PositronicPaths): HomeLayout {
  return {
    home: paths.home,
    journalsRoot: resolve(paths.home, "journals"),
    stateDbPath: resolve(paths.home, "state.sqlite"),
  }
}

export function isDirectChild(parent: string, child: string): boolean {
  if (basename(parent) !== "Projects") return false
  const rel = relative(parent, child)
  if (rel === "" || rel.startsWith("..")) return false
  return rel.split("/").length === 1
}

export * as Paths from "./paths"
