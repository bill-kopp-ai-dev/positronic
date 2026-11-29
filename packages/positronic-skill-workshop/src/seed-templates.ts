import { chmod, link, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { createHash, randomUUID } from "node:crypto"
import { basename, dirname, isAbsolute, relative, resolve } from "node:path"
import { FileLock } from "@positronic/platform/file-lock"
import { Effect } from "effect"
import { assertSkillName, globalSkillDirectory, globalSkillsRoot } from "./paths"
import { InstallationChannel } from "@positronic/opencode-core/installation/version"

/**
 * J-12 seed/upgrade helpers for the global `journaling-workflow` skill
 * (and any other skill shipped as a `share/templates/global-skills/<name>/SKILL.md`
 * template). The module is deliberately small and effect-free so it
 * can be exercised by `bun test` and reused by CLI/HTTP surfaces.
 *
 * Constraints (from plan §J-12.2..J-12.4):
 *
 *  - directories are 0o700, files 0o600;
 *  - the `home` argument must be an absolute path inside
 *    `globalSkillsRoot(home)` and must not escape that root;
 *  - `seed` is non-destructive: an existing `SKILL.md` is reported as
 *    `skipped` and the file is left byte-identical;
 *  - `upgrade` is a no-overwrite proposal: it always returns a unified
 *    diff and never replaces the file without an explicit `confirm: true`;
 *  - `discover` enumerates the skills present on disk so callers can
 *    assert resolution in both project and global sessions.
 */

export const DIRECTORY_MODE = 0o700
export const FILE_MODE = 0o600

export type SeedOutcome = "created" | "skipped" | "absent"
export interface SeedResult {
  readonly skill: string
  readonly outcome: SeedOutcome
  readonly path: string
}

export interface UpgradeDiffLine {
  readonly kind: "context" | "added" | "removed"
  readonly text: string
}
export interface UpgradeResult {
  readonly skill: string
  readonly path: string
  readonly identical: boolean
  readonly currentHash: string | null
  readonly diff: readonly UpgradeDiffLine[]
}

function assertSafeHome(home: string): string {
  if (!isAbsolute(home)) throw new Error("home must be an absolute path")
  return resolve(home)
}

function assertUnderRoot(home: string, target: string): void {
  const root = resolve(globalSkillsRoot(home))
  const absolute = resolve(target)
  const rel = relative(root, absolute)
  if (rel.startsWith("..") || isAbsolute(rel) || rel === "") {
    throw new Error(`target ${target} must live under ${root}`)
  }
}

/** Exposed for tests so the path-traversal defense is exercisable without writing files. */
export const _testing = { assertUnderRoot, assertSafeHome }

async function ensureRoot(home: string): Promise<string> {
  const root = resolve(globalSkillsRoot(home))
  await mkdir(root, { recursive: true, mode: DIRECTORY_MODE })
  await chmod(root, DIRECTORY_MODE)
  return root
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8")
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null
    throw cause
  }
}

/**
 * Seed one skill into the global skills root. When the destination
 * already exists, the function leaves the file untouched and reports
 * `skipped`; this matches the plan's "no silent overwrite" rule and
 * means callers can use `seed` safely for first-time installs.
 */
export async function seedSkill(home: string, skill: string, content: string): Promise<SeedResult> {
  const safeHome = assertSafeHome(home)
  const name = assertSkillName(skill)
  const destination = globalSkillDirectory(safeHome, name)
  assertUnderRoot(safeHome, destination)
  const helper = process.env.POSITRONIC_SEED_HELPER
  if (InstallationChannel === "positronic-oci" && !helper) {
    throw new Error("OCI skill seed requires the exclusive seed helper")
  }
  if (helper) {
    const result = Bun.spawnSync([helper, process.env.HOME ?? safeHome, safeHome, `global-skills/${name}/SKILL.md`], {
      stdin: new TextEncoder().encode(content),
      stdout: "pipe",
      stderr: "pipe",
    })
    if (result.exitCode !== 0) throw new Error("Exclusive skill seed refused unsafe or incomplete destination")
    return {
      skill: name,
      outcome: result.stdout.toString().trim() === "created" ? "created" : "skipped",
      path: destination,
    }
  }
  const existing = await readIfExists(destination)
  if (existing !== null) {
    return { skill: name, outcome: "skipped", path: destination }
  }
  await ensureRoot(safeHome)
  await mkdir(dirname(destination), { recursive: true, mode: DIRECTORY_MODE })
  await chmod(dirname(destination), DIRECTORY_MODE)
  try {
    await writeFile(destination, content, { mode: FILE_MODE, flag: "wx" })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      return { skill: name, outcome: "skipped", path: destination }
    throw error
  }
  await chmod(destination, FILE_MODE)
  return { skill: name, outcome: "created", path: destination }
}

/** List the skills installed under the global skills root. */
export async function discoverSkills(home: string): Promise<readonly string[]> {
  const safeHome = assertSafeHome(home)
  const root = resolve(globalSkillsRoot(safeHome))
  const entries = await readdirOrEmpty(root)
  return entries.filter((entry) => SKILL_NAME_RE.test(entry)).toSorted()
}

const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/

async function readdirOrEmpty(path: string): Promise<readonly string[]> {
  const { readdir, stat } = await import("node:fs/promises")
  try {
    const statResult = await stat(path)
    if (!statResult.isDirectory()) return []
    return (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() || entry.isFile())
      .map((entry) => entry.name)
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return []
    throw cause
  }
}

/**
 * Compute a unified diff between an installed skill and the proposed
 * content. The result is the data the operator reviews before any
 * upgrade. When the existing file is missing the diff is "all added"
 * but `identical: false`; when the existing file matches the proposal,
 * `identical: true` and the diff is empty.
 */
export async function upgradeDiff(home: string, skill: string, proposed: string): Promise<UpgradeResult> {
  const safeHome = assertSafeHome(home)
  const name = assertSkillName(skill)
  const path = globalSkillDirectory(safeHome, name)
  assertUnderRoot(safeHome, path)
  const existing = await readIfExists(path)
  const currentHash = existing === null ? null : contentHash(existing)
  if (existing === proposed) {
    return { skill: name, path, identical: true, currentHash, diff: [] }
  }
  if (existing === null) {
    return {
      skill: name,
      path,
      identical: false,
      currentHash,
      diff: proposed.split("\n").map((text) => ({ kind: "added" as const, text })),
    }
  }
  return {
    skill: name,
    path,
    identical: false,
    currentHash,
    diff: lineDiff(existing, proposed),
  }
}

function lineDiff(before: string, after: string): readonly UpgradeDiffLine[] {
  const beforeLines = before.split("\n")
  const afterLines = after.split("\n")
  const out: UpgradeDiffLine[] = []
  let i = 0
  let j = 0
  while (i < beforeLines.length || j < afterLines.length) {
    if (i < beforeLines.length && (j >= afterLines.length || beforeLines[i] !== afterLines[j])) {
      out.push({ kind: "removed", text: beforeLines[i]! })
      i++
      continue
    }
    if (j < afterLines.length && (i >= beforeLines.length || beforeLines[i] !== afterLines[j])) {
      out.push({ kind: "added", text: afterLines[j]! })
      j++
      continue
    }
    out.push({ kind: "context", text: beforeLines[i]! })
    i++
    j++
  }
  return out
}

export interface UpgradeOptions {
  /** Required to apply the upgrade. Without it the call returns the diff but does not write. */
  readonly confirm?: boolean
  /** Hash returned by the reviewed preview; required for an apply. */
  readonly expectedCurrentHash?: string | null
}

export interface UpgradeApplyResult extends UpgradeResult {
  readonly applied: boolean
  readonly outcome: SeedOutcome
  readonly backupPath?: string
}

/**
 * Apply an upgrade. The default mode is proposal-only: the diff is
 * returned without writing. Pass `confirm: true` to actually replace
 * the file, with the same atomic semantics as `seedSkill` (0700
 * directory, 0600 file). The home directory and skill name are
 * revalidated on every call; an existing file that the operator has
 * locally edited is preserved unless `confirm: true` is passed and the
 * caller has shown the diff.
 */
export async function upgradeSkill(
  home: string,
  skill: string,
  proposed: string,
  options: UpgradeOptions = {},
): Promise<UpgradeApplyResult> {
  const diff = await upgradeDiff(home, skill, proposed)
  if (diff.identical) {
    return { ...diff, applied: false, outcome: "skipped" }
  }
  if (!options.confirm) {
    return { ...diff, applied: false, outcome: "absent" }
  }
  if (options.expectedCurrentHash === undefined || options.expectedCurrentHash !== diff.currentHash) {
    throw new Error("installed skill changed since preview; request a new diff")
  }
  const safeHome = assertSafeHome(home)
  await ensureRoot(safeHome)
  await mkdir(dirname(diff.path), { recursive: true, mode: DIRECTORY_MODE })
  await chmod(dirname(diff.path), DIRECTORY_MODE)
  const skillDirectory = dirname(diff.path)
  return Effect.runPromise(FileLock.withLock(dirname(skillDirectory), `.${basename(skillDirectory)}.lock`, Effect.tryPromise({
    try: async () => {
      const current = await readIfExists(diff.path)
      if ((current === null ? null : contentHash(current)) !== options.expectedCurrentHash)
        throw new Error("installed skill changed since preview; request a new diff")
      const backupPath = current === null ? undefined : `${diff.path}.backup-${Date.now()}-${randomUUID()}`
      if (backupPath) await writeFile(backupPath, current!, { mode: FILE_MODE, flag: "wx" })
      const temporary = `${diff.path}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, proposed, { mode: FILE_MODE, flag: "wx" })
        const latest = await readIfExists(diff.path)
        if ((latest === null ? null : contentHash(latest)) !== options.expectedCurrentHash)
          throw new Error("installed skill changed since preview; request a new diff")
        if (current === null) {
          await link(temporary, diff.path)
        } else {
          await rename(temporary, diff.path)
        }
      } finally {
        await rm(temporary, { force: true })
      }
      return { ...diff, applied: true, outcome: "created" as const, ...(backupPath ? { backupPath } : {}) }
    },
    catch: (cause) => cause instanceof Error ? cause : new Error(String(cause)),
  })))
}

function contentHash(content: string): string {
  return createHash("sha256").update(content).digest("hex")
}

/**
 * Bundled skills that ship with this package. The list is the source
 * of truth for `seedAll` and `discoverAllMismatch`: changing a skill
 * here forces every fresh install to carry the new template.
 */
export const BUNDLED_SKILLS = [
  "journaling-workflow",
  "journaling-dream-worker",
  "memory-navigation-workflow",
  "memory-maintenance",
  "memory-care",
  "runtime-policy-management",
  "mcp-docker-workflow",
] as const
export type BundledSkill = (typeof BUNDLED_SKILLS)[number]

/**
 * Resolve a bundled template by name from the package's `assets/`
 * mirror. The mirrors are populated from
 * `positronic/share/templates/global-skills/<name>/SKILL.md`; the
 * function returns the empty string when the mirror is missing,
 * matching the `loadOptional` contract used elsewhere in the package.
 */
export async function bundledContent(skill: BundledSkill): Promise<string> {
  const packaged = process.env.POSITRONIC_SKILL_ASSETS_DIR
  if (packaged) {
    const content = await Bun.file(resolve(packaged, skill, "SKILL.md")).text()
    if (!content.trim()) throw new Error("Packaged skill asset is empty")
    return content
  }
  const path = resolve(import.meta.dir, "..", "assets", skill, "SKILL.md")
  try {
    const file = Bun.file(path)
    if (!(await file.exists())) return ""
    return await file.text()
  } catch {
    return ""
  }
}

export interface SeedAllResult {
  readonly results: readonly SeedResult[]
  readonly absent: readonly string[]
}

/**
 * Seed every bundled skill whose mirror is present. Missing mirrors
 * are reported under `absent`; the home directory is left untouched
 * for them. Existing installed copies are never overwritten.
 */
export async function seedAll(home: string): Promise<SeedAllResult> {
  const results: SeedResult[] = []
  const absent: string[] = []
  for (const skill of BUNDLED_SKILLS) {
    const content = await bundledContent(skill)
    if (content === "") {
      absent.push(skill)
      continue
    }
    results.push(await seedSkill(home, skill, content))
  }
  return { results, absent }
}

export interface UpgradeAllResult {
  readonly results: readonly UpgradeApplyResult[]
  readonly absent: readonly string[]
  readonly identical: readonly string[]
}

/**
 * Proposal-only sweep across every bundled skill. Returns a diff per
 * skill; never writes. Callers show the diffs to the operator and
 * re-invoke `upgradeSkill` per skill with `confirm: true` only after
 * consent.
 */
export async function upgradeAll(home: string): Promise<UpgradeAllResult> {
  const results: UpgradeApplyResult[] = []
  const absent: string[] = []
  const identical: string[] = []
  for (const skill of BUNDLED_SKILLS) {
    const content = await bundledContent(skill)
    if (content === "") {
      absent.push(skill)
      continue
    }
    const result = await upgradeSkill(home, skill, content)
    if (result.identical) identical.push(skill)
    results.push(result)
  }
  return { results, absent, identical }
}

export * as SeedTemplates from "./seed-templates"
