import { createHash } from "node:crypto"
import { spawn } from "node:child_process"
import { constants } from "node:fs"
import { link, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rm } from "node:fs/promises"
import { dirname, isAbsolute, join, relative } from "node:path"
import { tmpdir } from "node:os"
import { Schema } from "effect"
import { Paths } from "@positronic/projects"
import { ProjectRegistry } from "./project-registry"
import { Diagnostics } from "./diagnostics"

export * as Vcs from "./vcs"

import { VcsSchema } from "./vcs-schema"

export const Policy = VcsSchema.Policy
export type Policy = VcsSchema.Policy
export const Publish = VcsSchema.Publish
export type Publish = VcsSchema.Publish
export const Selection = VcsSchema.Selection
export const VcsError = VcsSchema.VcsError
type Grant = typeof VcsSchema.Repository.Type
type ProjectDiagnostic = {
  -readonly [Key in keyof typeof VcsSchema.ProjectDiagnostic.Type]: (typeof VcsSchema.ProjectDiagnostic.Type)[Key]
}

const Receipt = Schema.Struct({
  id: Schema.String,
  operation: Schema.optional(Schema.Literals(["publish", "dry-run"])),
  diagnostic: Schema.optional(Diagnostics.Detail),
  input: Publish,
  policySha256: Schema.String,
  actor: Schema.Struct({ bridge: Schema.String, uid: Schema.Number }),
  createdAt: Schema.String,
  state: Schema.Literals([
    "admitted",
    "validating",
    "publishing",
    "succeeded",
    "failed",
    "uncertain",
    "already-satisfied",
  ]),
  finishedAt: Schema.optional(Schema.String),
  code: Schema.optional(Schema.Literals(VcsSchema.Codes)),
  observedBefore: Schema.optional(VcsSchema.Oid),
  observedAfter: Schema.optional(VcsSchema.Oid),
  commits: Schema.Array(VcsSchema.Oid),
  checksSha256: Schema.optional(Schema.String),
  transportExitCode: Schema.optional(Schema.Number),
}).annotate(VcsSchema.strict)
export type Receipt = { -readonly [K in keyof typeof Receipt.Type]: (typeof Receipt.Type)[K] }
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex")
const inside = (parent: string, child: string) =>
  relative(parent, child) === "" ||
  (!relative(parent, child).startsWith("../") &&
    relative(parent, child) !== ".." &&
    !isAbsolute(relative(parent, child)))
const terminal = (job: Receipt) => !["admitted", "validating", "publishing"].includes(job.state)
const decode = <A>(schema: Schema.Decoder<A>, raw: unknown): A => {
  const value = Schema.decodeUnknownOption(schema)(raw)
  if (value._tag === "None") throw new VcsError("invalid-request")
  return value.value
}

export async function loadPolicy(
  file: string,
  home: string,
  agentRoots: readonly string[] = [],
  projectsPaths?: Paths.PositronicPaths,
) {
  await privatePath(file, false)
  const input = decode(VcsSchema.PolicyFile, decode(Schema.UnknownFromJsonString, await readFile(file, "utf8")))
  if ([home, ...agentRoots, ...input.repositories.map((repo) => repo.hostRoot)].some((root) => inside(root, file)))
    throw new VcsError("policy-denied")
  const profiles = new Map<string, typeof VcsSchema.AuthenticationProfile.Type>()
  for (const profile of input.authenticationProfiles ?? []) {
    if (
      profiles.has(profile.id) ||
      profile.githubOwners.some((owner) => owner !== owner.toLowerCase()) ||
      new Set(profile.githubOwners).size !== profile.githubOwners.length ||
      (profile.authentication.type === "ssh" && profile.githubOwners.length === 0) ||
      (profile.authentication.type === "local" && profile.githubOwners.length > 0)
    )
      throw new VcsError("policy-denied")
    profiles.set(profile.id, profile)
  }
  const defaults = input.registeredProjects
  if (defaults?.authentication.type === "profile" && !profiles.has(defaults.authentication.id))
    throw new VcsError("policy-denied")
  for (const [owner, profileId] of Object.entries(defaults?.authenticationByOwner ?? {})) {
    const profile = profiles.get(profileId)
    if (owner !== owner.toLowerCase() || !profile?.githubOwners.includes(owner)) throw new VcsError("policy-denied")
  }
  if (Object.values(defaults?.authenticationByProject ?? {}).some((profileId) => !profiles.has(profileId)))
    throw new VcsError("policy-denied")
  if (defaults && !projectsPaths) throw new VcsError("policy-denied")
  const owners = defaults && projectsPaths ? await ProjectRegistry.registered(projectsPaths) : []
  const staticRepositories = input.repositories.map((repo) => {
    const selected = resolveAuthentication(repo.authentication, repo.remote, profiles)
    if (!selected) throw new VcsError("policy-denied")
    const checks = repo.checks ?? defaults?.checks
    const checksProfile = Object.entries(input.checkProfiles ?? {}).find(
      ([, profile]) => JSON.stringify(profile) === JSON.stringify(checks),
    )?.[0]
    return decode(VcsSchema.Repository, {
      checks: defaults?.checks,
      timeoutMs: defaults?.timeoutMs,
      maxBytes: defaults?.maxBytes,
      maxFiles: defaults?.maxFiles,
      maxCommits: defaults?.maxCommits,
      ...repo,
      ...selected,
      ...(checksProfile ? { checksProfile } : {}),
      checksOrigin: repo.checks ? "repository" : "registered-default",
    })
  })
  const dynamic = defaults
    ? await Promise.all(
        owners.map(async (owner) => {
          const diagnostic: ProjectDiagnostic = { project: owner.project, state: "invalid-repository" }
          if (inside(owner.projectRoot, file)) throw new VcsError("policy-denied")
          if (
            staticRepositories.some(
              (repo) => inside(repo.hostRoot, owner.projectRoot) || inside(owner.projectRoot, repo.hostRoot),
            )
          ) {
            diagnostic.state = "static-override"
            return { diagnostic }
          }
          if (
            !(await inspectGit(owner.projectRoot, ["rev-parse", "--is-inside-work-tree"])
              .then((value) => value === "true")
              .catch(() => false))
          ) {
            diagnostic.state = "no-git"
            return { diagnostic }
          }
          const gitDirectory = join(owner.projectRoot, ".git")
          const gitInfo = await lstat(gitDirectory).catch(() => undefined)
          if (!gitInfo?.isDirectory() || gitInfo.isSymbolicLink() || (await realpath(gitDirectory)) !== gitDirectory) {
            diagnostic.state = "no-git"
            return { diagnostic }
          }
          const remote = await inspectGit(owner.projectRoot, ["config", "--local", "--get", "remote.origin.url"]).catch(
            () => undefined,
          )
          if (!remote) {
            diagnostic.state = "no-remote"
            return { diagnostic }
          }
          const githubOwner = registeredGithubOwner(remote)
          if (githubOwner) diagnostic.githubOwner = githubOwner
          const projectProfile = defaults.authenticationByProject?.[owner.project]
          const ownerProfile = githubOwner ? defaults.authenticationByOwner?.[githubOwner] : undefined
          if (
            !projectProfile &&
            githubOwner &&
            defaults.authenticationByOwner &&
            Object.keys(defaults.authenticationByOwner).length > 0 &&
            !ownerProfile
          ) {
            diagnostic.state = "owner-profile-missing"
            return { diagnostic }
          }
          const setting = projectProfile
            ? { type: "profile" as const, id: projectProfile }
            : ownerProfile
              ? { type: "profile" as const, id: ownerProfile }
              : defaults.authentication
          if (
            !registeredRemoteAllowed(
              remote,
              setting.type === "profile" ? { type: "ssh", keyFile: "", knownHostsFile: "" } : setting,
            )
          ) {
            diagnostic.state = "unsupported-remote"
            return { diagnostic }
          }
          if (setting.type === "profile") diagnostic.authenticationProfile = setting.id
          const selected = resolveAuthentication(setting, remote, profiles)
          if (!selected) {
            diagnostic.state = "authentication-incompatible"
            return { diagnostic }
          }
          if (selected.authenticationProfile) diagnostic.authenticationProfile = selected.authenticationProfile
          if (selected.authenticationRevision) diagnostic.authenticationRevision = selected.authenticationRevision
          const refs = (await inspectGit(owner.projectRoot, ["for-each-ref", "--format=%(refname)", "refs/heads/"]))
            .split("\n")
            .filter((ref) => validRef(ref))
            .toSorted()
          if (refs.length === 0) {
            diagnostic.state = "no-refs"
            return { diagnostic }
          }
          const objectFormat = await inspectGit(owner.projectRoot, ["rev-parse", "--show-object-format"])
          if (objectFormat !== "sha1" && objectFormat !== "sha256") {
            return { diagnostic }
          }
          const overrides = input.projectOverrides?.[owner.project]
          const profile = overrides?.checksProfile
          const checks =
            profile === "none" ? { type: "none" as const } : profile ? input.checkProfiles?.[profile] : defaults.checks
          if (!checks) throw new VcsError("policy-denied")
          diagnostic.state = "granted"
          return {
            diagnostic,
            repository: {
              project: owner.project,
              repository: owner.project,
              hostRoot: owner.projectRoot,
              remote,
              refs,
              objectFormat,
              ...selected,
              checks,
              checksProfile: profile ?? "host-configured",
              checksOrigin: profile ? "project-override" : "registered-default",
              timeoutMs: overrides?.timeoutMs ?? defaults.timeoutMs,
              maxBytes: overrides?.maxBytes ?? defaults.maxBytes,
              maxFiles: overrides?.maxFiles ?? defaults.maxFiles,
              maxCommits: overrides?.maxCommits ?? defaults.maxCommits,
            } satisfies Grant,
          }
        }),
      )
    : []
  const staticProjects = new Set(staticRepositories.map((repo) => repo.project))
  return decode(Policy, {
    stateDirectory: input.stateDirectory,
    maxReceipts: input.maxReceipts,
    ...(defaults ? { projectDiagnostics: dynamic.map((entry) => entry.diagnostic) } : {}),
    repositories: [
      ...staticRepositories,
      ...dynamic.flatMap((entry) =>
        entry.repository && !staticProjects.has(entry.repository.project) ? [entry.repository] : [],
      ),
    ],
  })
}

function resolveAuthentication(
  setting: typeof VcsSchema.AuthenticationSetting.Type,
  remote: string,
  profiles: ReadonlyMap<string, typeof VcsSchema.AuthenticationProfile.Type>,
) {
  if (setting.type !== "profile") return { authentication: setting }
  const profile = profiles.get(setting.id)
  if (!profile) return undefined
  const owner = registeredGithubOwner(remote)
  if (profile.authentication.type === "ssh" && (!owner || !profile.githubOwners.includes(owner))) return undefined
  if (profile.authentication.type === "local" && !isAbsolute(remote)) return undefined
  return {
    authentication: profile.authentication,
    authenticationProfile: profile.id,
    authenticationRevision: profile.revision,
  }
}

function registeredGithubOwner(remote: string) {
  return /^git@github\.com:([A-Za-z0-9][A-Za-z0-9-]{0,38})\/[A-Za-z0-9_.-]+\.git$/.exec(remote)?.[1]?.toLowerCase()
}

function registeredRemoteAllowed(remote: string, authentication: typeof VcsSchema.Authentication.Type) {
  if (authentication.type === "ssh") return /^git@github\.com:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.git$/.test(remote)
  return isAbsolute(remote)
}

async function inspectGit(root: string, args: string[]) {
  const child = Bun.spawn(["git", "-c", "core.fsmonitor=false", "-C", root, ...args], {
    stdout: "pipe",
    stderr: "ignore",
    timeout: 10_000,
    env: {
      PATH: process.env.PATH,
      HOME: "/nonexistent",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_OPTIONAL_LOCKS: "0",
    },
  })
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  if (code !== 0 || output.length > 16 * 1024) throw new VcsError("source-invalid")
  return output.trim()
}

/** Host-only, opt-in service. A single owner serializes admission; every remote effect also takes a kernel lock. */
export class Publisher {
  private jobs = new Map<string, Receipt>()
  private admissions = new Map<string, Promise<void>>()
  private active = new Set<Promise<void>>()
  private mirrors = new Map<string, Promise<void>>()
  private busy = false
  private observing = false
  private reconciling = false
  private closed = false
  private constructor(
    private policy: Policy,
    private home: string,
    private owner: Bun.Subprocess<"pipe", "pipe", "ignore">,
    private refresh?: () => Promise<Policy>,
    private agentRoots: readonly string[] = [],
  ) {}

  static async open(raw: Policy, home: string, refresh?: () => Promise<Policy>, agentRoots: readonly string[] = []) {
    const policy = decode(Policy, raw)
    validatePolicy(policy, [home, ...agentRoots])
    await mkdir(policy.stateDirectory, { recursive: true, mode: 0o700 })
    await privatePath(policy.stateDirectory, true)
    const owner = Bun.spawn(
      ["/usr/bin/flock", "--nonblock", join(policy.stateDirectory, "owner.lock"), "/usr/bin/cat"],
      { stdin: "pipe", stdout: "pipe", stderr: "ignore" },
    )
    const deadline = setTimeout(() => owner.kill("SIGKILL"), 3000)
    const reader = owner.stdout.getReader()
    const ready = await Promise.resolve()
      .then(async () => {
        owner.stdin.write("ready\n")
        await owner.stdin.flush()
        return reader.read()
      })
      .catch(async () => {
        if (owner.exitCode === null) owner.kill("SIGKILL")
        await owner.exited
        throw new VcsError("capacity")
      })
      .finally(() => clearTimeout(deadline))
    reader.releaseLock()
    if (ready.done) {
      await owner.exited
      throw new VcsError("capacity")
    }
    const service = new Publisher(policy, home, owner, refresh, agentRoots)
    void owner.exited.then(() => {
      service.closed = true
    })
    await service.recover().catch(async (cause) => {
      await service.close()
      throw cause
    })
    return service
  }

  async capabilities() {
    await this.current()
    return {
      version: 1,
      operations: ["status", "publish", "dry-run", "preflight"],
      maxActive: 1,
      repositories: this.policy.repositories.map((repo) => ({
        project: repo.project,
        repository: repo.repository,
        refs: repo.refs,
      })),
      projectDiagnostics: this.policy.projectDiagnostics ?? [],
    }
  }

  private async current() {
    if (this.closed) throw new VcsError("capacity")
    if (this.refresh) {
      const policy = await this.refresh()
      validatePolicy(policy, [this.home, ...this.agentRoots])
      if (policy.stateDirectory !== this.policy.stateDirectory) throw new VcsError("policy-denied")
      this.policy = policy
    }
    return this.policy
  }

  private grant(input: typeof Selection.Type) {
    const grant = this.policy.repositories.find(
      (repo) => repo.project === input.project && repo.repository === input.repository,
    )
    if (!grant) throw new VcsError("unknown-repository")
    if (!validRef(input.ref) || !grant.refs.includes(input.ref)) throw new VcsError("policy-denied")
    return grant
  }

  async preflight(raw: unknown) {
    const input = decode(VcsSchema.Preflight, raw)
    await this.current()
    const grant = this.grant(input)
    const expectedLength = grant.objectFormat === "sha1" ? 40 : 64
    if ([input.targetOid, input.expectedRemoteOid].some((oid) => oid.length !== expectedLength || /^0+$/.test(oid)))
      throw new VcsError("invalid-request")
    const requirements: typeof VcsSchema.Requirement.Type[] = []
    let truncated = false
    const deadline = Date.now() + 5_000
    const remainingMs = () => Math.max(1, deadline - Date.now())
    const profile = grant.checks
    const push = (requirement: typeof VcsSchema.Requirement.Type) => {
      if (requirements.length < 64) requirements.push(requirement)
      else truncated = true
    }
    const gitConfiguration = async () => {
      const result = await run(
        ["/usr/bin/git", "config", "--file", join(grant.hostRoot, ".git/config"), "--no-includes", "--get-regexp", "^(core\\.hooks[Pp]ath|include.*\\.path)$"],
        grant.hostRoot,
        { ...grant, timeoutMs: Math.min(grant.timeoutMs, 5_000) },
      ).catch(() => undefined)
      const hook = await lstat(join(grant.hostRoot, ".git/hooks/pre-push")).catch(() => undefined)
      if (!result || (result.code !== 1 && result.code !== 0))
        push({ id: "git-hook-configuration", kind: "git-config", location: "host", state: "unknown" })
      else if (result.code === 0 || hook)
        push({ id: "git-hook-configuration", kind: "git-config", location: "host", state: "blocked" })
      else push({ id: "git-hook-configuration", kind: "git-config", location: "host", state: "ready" })
    }
    if (profile.type === "none") {
      await gitConfiguration()
    } else {
      const directory = await mkdtemp(join(tmpdir(), "positronic-vcs-preflight-"))
      try {
        const source = join(directory, "source.git")
        const boundedGrant = {
          ...grant,
          timeoutMs: Math.min(grant.timeoutMs, remainingMs()),
          maxBytes: Math.min(grant.maxBytes, 32 * 1024 * 1024),
          maxFiles: Math.min(grant.maxFiles, 2_048),
        }
        await command(["/usr/bin/git", "init", "--bare", `--object-format=${grant.objectFormat}`, "--template=", source], directory, boundedGrant)
        await copyObjects(join(grant.hostRoot, ".git", "objects"), join(source, "objects"), boundedGrant, deadline)
        const commit = await run(
          ["/usr/bin/git", "--git-dir=" + source, "cat-file", "-e", `${input.targetOid}^{commit}`],
          directory,
          { ...boundedGrant, timeoutMs: Math.min(grant.timeoutMs, remainingMs()) },
        )
        if (commit.code !== 0 || commit.timedOut || commit.overflow) {
          push({ id: "target-commit", kind: "hook", location: "target-commit", state: "unknown", cause: "unclassified", path: profile.hook })
        } else {
          const entry = await run(["/usr/bin/git", "--git-dir=" + source, "ls-tree", "-z", input.targetOid, "--", profile.hook], directory, { ...boundedGrant, timeoutMs: Math.min(grant.timeoutMs, remainingMs()) })
          if (entry.code !== 0 || entry.timedOut || entry.overflow) {
            push({ id: "hook", kind: "hook", location: "target-commit", state: "unknown", cause: "unclassified", path: profile.hook })
          } else {
            const text = entry.out.toString("utf8").replace(/\0$/, "")
            const match = /^([0-7]{6}) ([^\t ]+) ([a-f0-9]+)\t(.+)$/.exec(text)
            const cause = hookRequirementCause(match?.[1], match?.[2])
            push({
              id: "hook",
              kind: "hook",
              location: "target-commit",
              state: cause ? "blocked" : "ready",
              ...(cause ? { cause } : {}),
              path: profile.hook,
            })
          }
        }
      } catch {
        push({ id: "target-commit", kind: "hook", location: "target-commit", state: "unknown", cause: "unclassified", path: profile.hook })
      } finally {
        await rm(directory, { recursive: true, force: true })
      }
      for (const path of profile.dependencies) {
        const handle = await openDependency(grant, path).catch((cause) => {
          const diagnostic = cause instanceof VcsError ? cause.diagnostic : undefined
          push({ id: path, kind: "dependency-directory", location: "host", state: "blocked", cause: diagnostic?.requirement?.cause ?? "unclassified", path })
          return undefined
        })
        if (!handle) continue
        await handle.close()
        push({ id: path, kind: "dependency-directory", location: "host", state: "ready", path })
      }
      const executable = await probeExecutable(profile.bun)
      push({ id: "bun", kind: "runtime", location: "host", state: executable.state, ...(executable.cause ? { cause: executable.cause } : {}) })
      const sandbox = await probeExecutable("/usr/bin/bwrap")
      push({ id: "bwrap", kind: "sandbox", location: "host", state: sandbox.state, ...(sandbox.cause ? { cause: sandbox.cause } : {}) })
    }
    const gitRuntime = await probeExecutable("/usr/bin/git")
    push({ id: "git", kind: "runtime", location: "host", state: gitRuntime.state, ...(gitRuntime.cause ? { cause: gitRuntime.cause } : {}) })
    const counts = {
      ready: requirements.filter((item) => item.state === "ready").length,
      blocked: requirements.filter((item) => item.state === "blocked").length,
      unknown: requirements.filter((item) => item.state === "unknown").length,
    }
    const requirementsState = counts.blocked ? "blocked" : counts.unknown || truncated ? "unknown" : "ready"
    const nextSteps = requirements.flatMap((item) => item.state !== "blocked" ? [] : item.kind === "hook" ? ["add-required-hook"] : item.kind === "dependency-directory" ? ["provision-host-dependency"] : item.kind === "runtime" || item.kind === "sandbox" ? ["repair-host-runtime"] : ["review-hook-config"])
    const checksProjection = profile.type === "hook"
      ? { type: profile.type, hook: profile.hook, dependencies: profile.dependencies }
      : { type: profile.type }
    return {
      version: 1,
      selection: { version: 1, project: input.project, repository: input.repository, ref: input.ref },
      targetOid: input.targetOid,
      expectedRemoteOid: input.expectedRemoteOid,
      observedAt: new Date().toISOString(),
      mode: "requirements-only",
      remoteHealth: "not-probed",
      executesChecks: false,
      reservesRef: false,
      effectiveChecks: { type: profile.type, profile: grant.checksProfile ?? (profile.type === "none" ? "none" : "host-configured"), origin: grant.checksOrigin ?? "repository", fingerprint: digest(JSON.stringify(checksProjection)) },
      requirements,
      environment: { network: "disabled", path: "/tools:/usr/bin", dependencies: "read-only" },
      requirementsState,
      counts,
      truncated,
      nextSteps: [...new Set(nextSteps)].slice(0, 5),
    }
  }

  async submit(raw: unknown) {
    const input = decode(Publish, raw)
    const id = digest(JSON.stringify([input.project, input.repository, input.sessionID, input.requestId]))
    if (!this.jobs.has(id)) await this.current()
    const existing = this.jobs.get(id)
    if (existing) {
      if (existing.operation === "dry-run" || JSON.stringify(existing.input) !== JSON.stringify(input))
        throw new VcsError("request-conflict")
      return this.status(id)
    }
    const grant = this.grant(input)
    if (
      [input.expectedRemoteOid, input.targetOid].some(
        (oid) => oid.length !== (grant.objectFormat === "sha1" ? 40 : 64) || /^0+$/.test(oid),
      )
    )
      throw new VcsError("invalid-request")
    if (this.busy || this.jobs.size >= this.policy.maxReceipts) throw new VcsError("capacity")
    this.busy = true
    const job: Receipt = {
      id,
      input,
      policySha256: digest(JSON.stringify(grant)),
      actor: { bridge: "authenticated-executor", uid: process.getuid!() },
      createdAt: new Date().toISOString(),
      state: "admitted",
      commits: [],
    }
    this.jobs.set(id, job)
    const admission = this.persist(job)
    this.admissions.set(id, admission)
    await admission.catch((cause) => {
      this.closed = true
      throw cause
    })
    this.admissions.delete(id)
    const work = this.execute(job, grant).finally(() => {
      this.busy = false
    })
    // Errors after remote intent remain durable and are recovered as uncertain; never replay the effect.
    void this.track(work).catch(() => {
      this.closed = true
    })
    return structuredClone(job)
  }

  async status(id: string) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw new VcsError("invalid-request")
    const job = this.jobs.get(id)
    if (!job) throw new VcsError("job-not-found")
    await this.admissions.get(id)
    if (!terminal(job)) return structuredClone(job)
    const bytes = await readFile(join(this.policy.stateDirectory, id, "receipt.json")).catch(
      (cause: NodeJS.ErrnoException) => {
        if (cause.code !== "ENOENT") throw cause
      },
    )
    if (!bytes)
      return decode(
        Receipt,
        decode(Schema.UnknownFromJsonString, await readFile(join(this.policy.stateDirectory, id, "job.json"), "utf8")),
      )
    await this.mirror(job, digest(bytes)).catch(() => {})
    return { ...structuredClone(job), receiptSha256: digest(bytes) }
  }

  async observe(raw: unknown) {
    const input = decode(Selection, raw)
    if (this.observing) throw new VcsError("capacity")
    this.observing = true
    return this.track(
      (async () => {
        await this.current()
        const grant = this.grant(input)
        const directory = join(this.policy.stateDirectory, `observe-${crypto.randomUUID()}`)
        await mkdir(directory, { mode: 0o700 })
        return this.remote(grant, input.ref, directory).then(
          async (oid) => {
            await rm(directory, { recursive: true, force: true })
            return {
              ...input,
              remoteOid: oid,
              observedAt: new Date().toISOString(),
              graph: "unavailable",
              ahead: null,
              behind: null,
            }
          },
          async (cause) => {
            await rm(directory, { recursive: true, force: true })
            throw cause
          },
        )
      })().finally(() => {
        this.observing = false
      }),
    )
  }

  async reconcile(id: string) {
    if (this.reconciling) throw new VcsError("capacity")
    this.reconciling = true
    return this.track(
      this.reconcileJob(id).finally(() => {
        this.reconciling = false
      }),
    )
  }

  private async reconcileJob(id: string) {
    const job = await this.status(id)
    if (job.operation === "dry-run") throw new VcsError("invalid-request")
    if (!terminal(job)) throw new VcsError("capacity")
    if (
      (await readdir(join(this.policy.stateDirectory, id))).filter((name) =>
        /^observation-[a-f0-9]{64}\.json$/.test(name),
      ).length >= 64
    )
      throw new VcsError("capacity")
    const observation = await this.observe({
      version: 1,
      project: job.input.project,
      repository: job.input.repository,
      ref: job.input.ref,
    })
    const record = {
      id,
      receiptSha256: digest(await readFile(join(this.policy.stateDirectory, id, "receipt.json"))),
      observation,
      attribution: "not-established-by-observation",
      resubmitted: false,
      safeToPublishFrom: observation.remoteOid === job.input.expectedRemoteOid ? null : observation.remoteOid,
    }
    const data = JSON.stringify(record)
    const file = join(this.policy.stateDirectory, id, `observation-${digest(data)}.json`)
    const handle = await open(file, "wx", 0o600)
    await handle.writeFile(data).finally(async () => {
      await handle.sync()
      await handle.close()
    })
    await syncDirectory(dirname(file))
    if (record.safeToPublishFrom) {
      await link(file, join(this.policy.stateDirectory, id, `safe-from-${record.safeToPublishFrom}`)).catch(
        (cause: NodeJS.ErrnoException) => {
          if (cause.code !== "EEXIST") throw cause
        },
      )
      await syncDirectory(dirname(file))
    }
    return record
  }

  async dryRun(raw: unknown) {
    const input = decode(Publish, raw)
    const id = digest(JSON.stringify([input.project, input.repository, input.sessionID, input.requestId]))
    const existing = this.jobs.get(id)
    if (existing) {
      if (existing.operation !== "dry-run" || JSON.stringify(existing.input) !== JSON.stringify(input))
        throw new VcsError("request-conflict")
      const receipt = await this.status(id)
      if (receipt.code) throw new VcsError(receipt.code, receipt.diagnostic, true)
      return {
        valid: receipt.state === "succeeded",
        input,
        observedRemoteOid: receipt.observedBefore,
        commits: receipt.commits,
        checksSha256: receipt.checksSha256,
        reservesRef: false,
        id,
        state: receipt.state,
      }
    }
    await this.current()
    const grant = this.grant(input)
    if (
      [input.expectedRemoteOid, input.targetOid].some(
        (oid) => oid.length !== (grant.objectFormat === "sha1" ? 40 : 64) || /^0+$/.test(oid),
      )
    )
      throw new VcsError("invalid-request")
    if (this.busy || this.jobs.size >= this.policy.maxReceipts) throw new VcsError("capacity")
    this.busy = true
    const job: Receipt = {
      id,
      input,
      operation: "dry-run",
      policySha256: digest(JSON.stringify(grant)),
      actor: { bridge: "authenticated-executor", uid: process.getuid!() },
      createdAt: new Date().toISOString(),
      state: "admitted",
      commits: [],
    }
    this.jobs.set(id, job)
    const admission = this.persist(job)
    this.admissions.set(id, admission)
    await admission.catch((cause) => {
      this.closed = true
      throw cause
    })
    this.admissions.delete(id)
    const directory = join(this.policy.stateDirectory, id)
    const work = (async () => {
      job.state = "validating"
      await this.persist(job)
      job.observedBefore = await this.remote(grant, input.ref, directory)
      if (job.observedBefore !== input.expectedRemoteOid) throw new VcsError("remote-ref-changed")
      await this.requireReconciled(input)
      const frozen = await this.freeze(grant, input, directory)
      job.commits = frozen.commits
      job.checksSha256 = frozen.checksSha256
      job.state = "succeeded"
    })()
      .catch((cause) => {
        job.state = "failed"
        job.code = cause instanceof VcsError ? cause.code : "source-invalid"
        job.diagnostic = cause instanceof VcsError ? cause.diagnostic : undefined
      })
      .then(async () => {
        job.finishedAt = new Date().toISOString()
        await this.finish(job)
        if (job.code) throw new VcsError(job.code, job.diagnostic, true)
        return {
          valid: true,
          input,
          observedRemoteOid: job.observedBefore!,
          commits: job.commits,
          checksSha256: job.checksSha256!,
          reservesRef: false,
          id,
          state: job.state,
        }
      })
      .finally(async () => {
        this.busy = false
        await Promise.all(
          ["source.git", "transport.git", "checks"].map((name) =>
            rm(join(directory, name), { recursive: true, force: true }),
          ),
        )
      })
    return this.track(work)
  }

  private async execute(job: Receipt, grant: Grant) {
    const directory = join(this.policy.stateDirectory, job.id)
    await (async () => {
      await this.requireReconciled(job.input)
      job.state = "validating"
      await this.persist(job)
      job.observedBefore = await this.remote(grant, job.input.ref, directory)
      if (job.observedBefore === job.input.targetOid) {
        job.state = "already-satisfied"
        return
      }
      if (job.observedBefore !== job.input.expectedRemoteOid) throw new VcsError("remote-ref-changed")
      const frozen = await this.freeze(grant, job.input, directory)
      job.commits = frozen.commits
      job.checksSha256 = frozen.checksSha256
      await this.current()
      if (digest(JSON.stringify(this.grant(job.input))) !== job.policySha256) throw new VcsError("policy-denied")
      job.state = "publishing"
      await this.persist(job)
      // Exact lease supplies CAS only. freeze has independently proved FF on immutable private objects.
      const result = await this.transport(grant, job.input.ref, directory, [
        "--git-dir=" + join(directory, "transport.git"),
        "push",
        "--porcelain",
        "--no-follow-tags",
        `--force-with-lease=${job.input.ref}:${job.input.expectedRemoteOid}`,
        "--",
        grant.remote,
        `${job.input.targetOid}:${job.input.ref}`,
      ])
      job.transportExitCode = result.code
      if (result.timedOut || result.overflow) throw new VcsError("result-uncertain")
      if (result.code !== 0) {
        // Porcelain and diagnostics are interpreted privately; no raw server text crosses the bridge.
        if (
          /stale info|cannot lock ref|is at [a-f0-9]+ but expected/.test(result.err.toString() + result.out.toString())
        )
          throw new VcsError("remote-ref-changed")
        if (/Permission denied|Authentication failed/.test(result.err.toString()))
          throw new VcsError("authentication-failed")
        if (/\[remote rejected\]|\[rejected\]/.test(result.out.toString())) throw new VcsError("remote-rejected")
        throw new VcsError("result-uncertain")
      }
      if (/^=\t/m.test(result.out.toString())) throw new VcsError("remote-ref-changed")
      job.state = "succeeded"
      job.observedAfter = await this.remote(grant, job.input.ref, directory).catch(() => undefined)
    })().catch((cause) => {
      job.diagnostic = cause instanceof VcsError ? cause.diagnostic : undefined
      job.code =
        cause instanceof VcsError ? cause.code : job.state === "publishing" ? "result-uncertain" : "source-invalid"
      job.state =
        job.state === "publishing" && ["result-uncertain", "timeout"].includes(job.code) ? "uncertain" : "failed"
    })
    job.finishedAt = new Date().toISOString()
    await this.finish(job)
    // Uncertain publication objects are deliberately retained for operator reconciliation.
    if (job.state !== "uncertain")
      await Promise.all(
        ["source.git", "transport.git", "checks"].map((name) =>
          rm(join(directory, name), { recursive: true, force: true }),
        ),
      )
  }

  private async freeze(grant: Grant, input: Publish, directory: string) {
    let stage: (typeof Diagnostics.Detail.Type)["reason"] = "root"
    return (async () => {
      await sourceRoot(grant.hostRoot)
      const source = join(directory, "source.git")
      await command(
        ["/usr/bin/git", "init", "--bare", `--object-format=${grant.objectFormat}`, "--template=", source],
        directory,
        grant,
      )
      // Read files, never source Git configuration. Gitdir pointers, alternates, refs/replace and grafts are not imported.
      stage = "objects"
      await copyObjects(join(grant.hostRoot, ".git", "objects"), join(source, "objects"), grant)
      stage = "commit"
      await git(source, ["cat-file", "-e", `${input.targetOid}^{commit}`], directory, grant)
      stage = "fsck"
      await git(source, ["fsck", "--strict", "--no-reflogs", "--no-dangling", input.targetOid], directory, grant)
      stage = "tree"
      const tree = (await git(source, ["ls-tree", "-r", "-l", "-z", input.targetOid], directory, grant))
        .toString()
        .split("\0")
        .filter(Boolean)
      if (
        tree.length > grant.maxFiles ||
        tree.reduce((size, entry) => size + Number(entry.match(/^\d+ \w+ [a-f0-9]+\s+(\d+)\t/)?.[1] ?? 0), 0) >
          grant.maxBytes
      )
        throw new VcsError("capacity")
      stage = "ancestry"
      const ancestor = await run(
        [
          "/usr/bin/git",
          "--git-dir=" + source,
          "merge-base",
          "--is-ancestor",
          input.expectedRemoteOid,
          input.targetOid,
        ],
        directory,
        grant,
      )
      if (ancestor.code !== 0) throw new VcsError(ancestor.code === 1 ? "non-fast-forward" : "source-invalid")
      stage = "commits"
      const commits = (
        await git(source, ["rev-list", "--reverse", `${input.expectedRemoteOid}..${input.targetOid}`], directory, grant)
      )
        .toString()
        .trim()
        .split("\n")
        .filter(Boolean)
      if (commits.length > grant.maxCommits) throw new VcsError("capacity")
      stage = "pack"
      const pack = await git(
        source,
        ["pack-objects", "--stdout", "--revs"],
        directory,
        grant,
        Buffer.from(`${input.targetOid}\n`),
        grant.maxBytes,
      )
      const transport = join(directory, "transport.git")
      await command(
        ["/usr/bin/git", "init", "--bare", `--object-format=${grant.objectFormat}`, "--template=", transport],
        directory,
        grant,
      )
      stage = "index"
      await git(transport, ["index-pack", "--stdin", "--strict"], directory, grant, pack)
      if (grant.checks.type === "none") {
        // This host grant is only for projects without a pre-push hook. A newly added hook needs a hook grant.
        const config = await run(
          [
            "/usr/bin/git",
            "config",
            "--file",
            join(grant.hostRoot, ".git/config"),
            "--no-includes",
            "--get-regexp",
            "^(core\\.hooks[Pp]ath|include.*\\.path)$",
          ],
          directory,
          grant,
        )
        if (config.code !== 1 || (await Bun.file(join(grant.hostRoot, ".git/hooks/pre-push")).exists()))
          throw new VcsError("policy-denied")
        return {
          commits,
          checksSha256: digest(
            JSON.stringify({
              targetOid: input.targetOid,
              grantSha256: digest(JSON.stringify(grant)),
              checks: "no-project-hook",
              validated: true,
            }),
          ),
        }
      }
      stage = "sandbox-or-check-failed"
      const profile = grant.checks
      const checks = join(directory, "checks")
      await command(
        ["/usr/bin/git", "init", `--object-format=${grant.objectFormat}`, "--template=", checks],
        directory,
        grant,
      )
      await git(join(checks, ".git"), ["index-pack", "--stdin", "--strict"], directory, grant, pack)
      await command(["/usr/bin/git", "-C", checks, "checkout", "--detach", input.targetOid], directory, grant)
      const hook = join(checks, profile.hook)
      const info = await lstat(hook).catch((cause: NodeJS.ErrnoException) => {
        throw new VcsError("checks-failed", {
          reason: cause.code === "ENOENT" ? "hook-missing" : "hook-invalid",
          stage: "checks",
          expectedPath: profile.hook,
          requirement: { kind: "hook", id: "pre-push-hook", cause: requirementCause(cause) },
        })
      })
      const cause = hookRequirementCause(
        info.isSymbolicLink() ? "120000" : info.isFile() ? (info.mode & 0o111 ? "100755" : "100644") : "other",
        info.isFile() ? "blob" : "other",
      ) ?? ((await realpath(hook)) === hook ? undefined : "path-mismatch")
      if (cause)
        throw new VcsError("checks-failed", {
          reason: "hook-invalid", stage: "checks", expectedPath: profile.hook,
          requirement: { kind: "hook", id: "pre-push-hook", cause },
        })
      const hookSha256 = digest(await readFile(hook))
      const dependencies: Awaited<ReturnType<typeof open>>[] = []
      await (async () => {
        for (const path of profile.dependencies) {
          dependencies.push(await openDependency(grant, path))
        }
      })().catch(async (cause) => {
        await Promise.all(dependencies.map((handle) => handle.close()))
        throw cause instanceof VcsError ? cause : new VcsError("checks-failed", { reason: "dependency-unavailable", stage: "checks" })
      })
      const bun = await open(profile.bun, constants.O_RDONLY | constants.O_NOFOLLOW).catch(async (cause: NodeJS.ErrnoException) => {
        await Promise.all(dependencies.map((handle) => handle.close()))
        throw new VcsError("checks-failed", {
          reason: "executable-unavailable", stage: "checks",
          requirement: { kind: "runtime", id: "bun", cause: requirementCause(cause) },
        })
      })
      const bunInfo = await bun.stat()
      const bunCause = !bunInfo.isFile() ? "not-regular-file" : !(bunInfo.mode & 0o111) ? "not-executable" : (await realpath(`/proc/self/fd/${bun.fd}`)) !== profile.bun ? "path-mismatch" : undefined
      if (bunCause) {
        await Promise.all([...dependencies, bun].map((handle) => handle.close()))
        throw new VcsError("checks-failed", {
          reason: "executable-unavailable", stage: "checks",
          requirement: { kind: "runtime", id: "bun", cause: bunCause },
        })
      }
      const result = await run(
        [
          "/usr/bin/bwrap",
          "--unshare-all",
          "--die-with-parent",
          "--new-session",
          "--cap-drop",
          "ALL",
          "--ro-bind",
          "/usr",
          "/usr",
          "--symlink",
          "usr/bin",
          "/bin",
          "--symlink",
          "usr/lib",
          "/lib",
          "--symlink",
          "usr/lib",
          "/lib64",
          "--proc",
          "/proc",
          "--dev",
          "/dev",
          "--tmpfs",
          "/tmp",
          "--dir",
          "/home/checks",
          "--dir",
          "/tools",
          "--ro-bind-fd",
          String(3 + dependencies.length),
          "/tools/bun",
          "--bind",
          checks,
          "/workspace",
          ...profile.dependencies.flatMap((path, index) => [
            "--ro-bind-fd",
            String(3 + index),
            join("/workspace", path),
          ]),
          "--chdir",
          "/workspace",
          "--clearenv",
          "--setenv",
          "HOME",
          "/home/checks",
          "--setenv",
          "PATH",
          "/tools:/usr/bin",
          "--setenv",
          "GIT_CONFIG_NOSYSTEM",
          "1",
          "--setenv",
          "GIT_CONFIG_GLOBAL",
          "/dev/null",
          "--",
          `/workspace/${profile.hook}`,
          "policy",
          grant.remote,
        ],
        directory,
        grant,
        Buffer.from(`${input.ref} ${input.targetOid} ${input.ref} ${input.expectedRemoteOid}\n`),
        undefined,
        {},
        [...dependencies, bun].map((handle) => handle.fd),
      ).finally(() => Promise.all([...dependencies, bun].map((handle) => handle.close())))
      if (result.code !== 0 || result.timedOut || result.overflow)
        throw new VcsError("checks-failed", {
          reason: result.timedOut ? "timeout" : result.overflow ? "output-limit" : "sandbox-or-check-failed",
          stage: "checks",
          exitCode: result.code,
        })
      return {
        commits,
        checksSha256: digest(
          JSON.stringify({
            targetOid: input.targetOid,
            grantSha256: digest(JSON.stringify(grant)),
            hookSha256,
            exitCode: result.code,
          }),
        ),
      }
    })().catch((cause) => {
      if (cause instanceof VcsError && cause.diagnostic) throw cause
      throw new VcsError(cause instanceof VcsError ? cause.code : "source-invalid", { stage, reason: stage })
    })
  }

  private async transport(grant: Grant, ref: string, directory: string, args: string[]) {
    const environment = await transportEnvironment(grant).catch((cause) => {
      throw cause instanceof VcsError ? cause : new VcsError("authentication-failed")
    })
    const lock = join(this.policy.stateDirectory, `ref-${digest(JSON.stringify([grant.remote, ref]))}.lock`)
    const result = await run(
      ["/usr/bin/flock", "--nonblock", "--conflict-exit-code", "75", lock, "/usr/bin/git", ...args],
      directory,
      grant,
      undefined,
      1024 * 1024,
      environment,
    )
    if (result.code === 75) throw new VcsError("capacity")
    return result
  }

  private async remote(grant: Grant, ref: string, directory: string) {
    const result = await this.transport(grant, ref, directory, [
      "ls-remote",
      "--exit-code",
      "--refs",
      "--",
      grant.remote,
      ref,
    ])
    if (result.timedOut) throw new VcsError("timeout")
    if (result.code !== 0 || result.overflow) {
      if (/Permission denied|Authentication failed/.test(result.err.toString()))
        throw new VcsError("authentication-failed")
      throw new VcsError(result.code === 2 ? "policy-denied" : "transport-unavailable")
    }
    const line = result.out.toString().trim().split("\t")
    if (line[1] !== ref || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(line[0])) throw new VcsError("transport-unavailable")
    return line[0]
  }

  private async persist(job: Receipt) {
    const directory = join(this.policy.stateDirectory, job.id)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await durable(join(directory, "job.json"), JSON.stringify(job))
    await syncDirectory(this.policy.stateDirectory)
  }

  private async requireReconciled(input: Publish) {
    for (const previous of this.jobs.values()) {
      if (
        previous.state !== "uncertain" ||
        previous.input.project !== input.project ||
        previous.input.repository !== input.repository ||
        previous.input.ref !== input.ref
      )
        continue
      if (
        !(await Bun.file(
          join(this.policy.stateDirectory, previous.id, `safe-from-${input.expectedRemoteOid}`),
        ).exists())
      )
        throw new VcsError("result-uncertain")
    }
  }

  private async finish(job: Receipt) {
    const directory = join(this.policy.stateDirectory, job.id)
    const data = JSON.stringify(job)
    const temporary = join(directory, "terminal.tmp")
    await durable(temporary, data)
    // link is create-if-absent, unlike rename: a terminal receipt is never overwritten.
    await link(temporary, join(directory, "receipt.json"))
    await syncDirectory(directory)
    await rm(temporary)
    await this.persist(job)
    await this.mirror(job, digest(data)).catch(() => {})
  }

  private mirror(job: Receipt, receiptSha256: string) {
    const current = this.mirrors.get(job.id)
    if (current) return current
    const pending = this.writeMirror(job, receiptSha256).finally(() => this.mirrors.delete(job.id))
    this.mirrors.set(job.id, pending)
    return pending
  }

  private async writeMirror(job: Receipt, receiptSha256: string) {
    // A crash between append and marker may duplicate an event: consumers deduplicate by receipt ID/hash.
    const marker = join(this.policy.stateDirectory, job.id, "audit-mirrored")
    if (await Bun.file(marker).exists()) return
    const event =
      JSON.stringify({
        ts: job.finishedAt,
        capability:
          job.operation === "dry-run"
            ? "experimental.positronic.mcp.vcs.dry-run"
            : "experimental.positronic.mcp.vcs.publish",
        id: job.id,
        receiptSha256,
        project: job.input.project,
        repository: job.input.repository,
        ref: job.input.ref,
        expectedRemoteOid: job.input.expectedRemoteOid,
        targetOid: job.input.targetOid,
        result: job.state,
        code: job.code,
      }) + "\n"
    // Immutable receipt is the canonical host audit; this is only the existing manager's summary stream.
    const file = join(this.home, "logs", "audit.jsonl")
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    const handle = await open(
      file,
      constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      0o600,
    )
    await (async () => {
      if (!(await handle.stat()).isFile() || (await realpath(`/proc/self/fd/${handle.fd}`)) !== file)
        throw new VcsError("policy-denied")
      await handle.writeFile(event)
      await handle.sync()
    })().finally(() => handle.close())
    await durable(marker, receiptSha256)
  }

  private async recover() {
    for (const entry of await readdir(this.policy.stateDirectory, { withFileTypes: true })) {
      if (!/^[a-f0-9]{64}$/.test(entry.name)) continue
      if (!entry.isDirectory() || entry.isSymbolicLink()) throw new VcsError("policy-denied")
      const directory = join(this.policy.stateDirectory, entry.name)
      const final = await Bun.file(join(directory, "receipt.json")).exists()
      const job = decode(
        Receipt,
        decode(
          Schema.UnknownFromJsonString,
          await readFile(join(directory, final ? "receipt.json" : "job.json"), "utf8"),
        ),
      )
      if (
        job.id !== entry.name ||
        job.id !==
          digest(JSON.stringify([job.input.project, job.input.repository, job.input.sessionID, job.input.requestId]))
      )
        throw new VcsError("policy-denied")
      this.jobs.set(job.id, job)
      if (final) continue
      const recovered: Receipt = {
        ...job,
        state: job.state === "publishing" ? "uncertain" : "failed",
        code: job.state === "publishing" ? "result-uncertain" : "source-invalid",
        finishedAt: new Date().toISOString(),
      }
      this.jobs.set(job.id, recovered)
      await this.finish(recovered)
    }
  }

  async close() {
    this.closed = true
    await Promise.allSettled([...this.active])
    this.owner.stdin.end()
    await this.owner.exited
  }

  private track<A>(work: Promise<A>) {
    const settled = work
      .then(
        () => {},
        () => {},
      )
      .finally(() => this.active.delete(settled))
    this.active.add(settled)
    return work
  }
}

/** Validate host-provisioned profiles without executing project code or contacting the remote. */
export async function validateChecks(grant: Grant, directory: string) {
  if (grant.checks.type === "none") {
    const result = await run(
      [
        "/usr/bin/git",
        "config",
        "--file",
        join(grant.hostRoot, ".git/config"),
        "--no-includes",
        "--get-regexp",
        "^(core\\.hooks[Pp]ath|include.*\\.path)$",
      ],
      directory,
      grant,
    )
    if (result.code !== 1 || (await Bun.file(join(grant.hostRoot, ".git/hooks/pre-push")).exists()))
      throw new VcsError("policy-denied")
    return
  }
  const executable = await lstat(grant.checks.bun)
  if (!executable.isFile() || !(executable.mode & 0o111) || (await realpath(grant.checks.bun)) !== grant.checks.bun)
    throw new VcsError("policy-denied")
  for (const dependency of grant.checks.dependencies) {
    const path = join(grant.hostRoot, dependency)
    const info = await lstat(path)
    if (!info.isDirectory() || info.isSymbolicLink() || (await realpath(path)) !== path)
      throw new VcsError("policy-denied")
  }
}

function requirementCause(cause: NodeJS.ErrnoException): typeof Diagnostics.RequirementCause.Type {
  return cause.code === "ENOENT" ? "missing"
    : cause.code === "EACCES" || cause.code === "EPERM" ? "permission-denied"
      : cause.code === "ENOTDIR" ? "not-directory"
        : cause.code === "ELOOP" ? "symlink-rejected"
          : "unclassified"
}

function hookRequirementCause(mode?: string, type?: string): typeof Diagnostics.RequirementCause.Type | undefined {
  if (!mode) return "missing"
  if (mode === "120000") return "symlink-rejected"
  if (type !== "blob" || !["100644", "100755"].includes(mode)) return "not-regular-file"
  if (mode !== "100755") return "not-executable"
}

async function openDependency(grant: Grant, path: string) {
  const actual = join(grant.hostRoot, path)
  const handle = await open(actual, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW).catch((cause: NodeJS.ErrnoException) => {
    throw new VcsError("checks-failed", {
      reason: "dependency-unavailable",
      stage: "checks",
      expectedPath: path,
      requirement: { kind: "dependency-directory", id: path, cause: requirementCause(cause) },
    })
  })
  if ((await realpath(`/proc/self/fd/${handle.fd}`).catch(() => undefined)) !== actual) {
    await handle.close()
    throw new VcsError("checks-failed", {
      reason: "dependency-unavailable",
      stage: "checks",
      expectedPath: path,
      requirement: { kind: "dependency-directory", id: path, cause: "path-mismatch" },
    })
  }
  return handle
}

async function probeExecutable(path: string) {
  const info = await lstat(path).catch((cause: NodeJS.ErrnoException) => ({ cause }))
  if ("cause" in info) return { state: "blocked" as const, cause: requirementCause(info.cause) }
  if (!info.isFile()) return { state: "blocked" as const, cause: "not-regular-file" as const }
  if (!(info.mode & 0o111)) return { state: "blocked" as const, cause: "not-executable" as const }
  const resolved = await realpath(path).catch(() => undefined)
  return resolved === path
    ? { state: "ready" as const }
    : { state: "blocked" as const, cause: "path-mismatch" as const }
}

function validRelative(path: string) {
  return !isAbsolute(path) && !path.split("/").some((part) => part === ".." || part === "" || part === ".")
}
function validRef(ref: string) {
  return (
    !ref.endsWith("/") &&
    !ref.endsWith(".") &&
    !ref.includes("..") &&
    !ref.includes("//") &&
    !ref.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"))
  )
}
async function privatePath(path: string, directory: boolean) {
  const info = await lstat(path)
  if (
    !isAbsolute(path) ||
    (await realpath(path)) !== path ||
    info.uid !== process.getuid!() ||
    info.mode & 0o077 ||
    (directory ? !info.isDirectory() : !info.isFile())
  )
    throw new VcsError("policy-denied")
}
async function sourceRoot(root: string) {
  const info = await lstat(root)
  if ((await realpath(root)) !== root || !info.isDirectory() || info.uid !== process.getuid!() || info.mode & 0o022)
    throw new VcsError("source-invalid")
  for (const name of [".git", ".git/objects", ".git/objects/info"]) {
    const path = join(root, name)
    const info = await lstat(path)
    if ((await realpath(path)) !== path || !info.isDirectory() || info.uid !== process.getuid!())
      throw new VcsError("source-invalid")
  }
  for (const name of [
    ".git/objects/info/alternates",
    ".git/objects/info/http-alternates",
    ".git/commondir",
    ".git/shallow",
  ])
    if (await Bun.file(join(root, name)).exists()) throw new VcsError("source-invalid")
}
export function validatePolicy(policy: Policy, agentRoots: readonly string[]) {
  const roots = [...agentRoots, ...policy.repositories.map((repo) => repo.hostRoot)]
  if (
    !isAbsolute(policy.stateDirectory) ||
    roots.some((root) => inside(root, policy.stateDirectory)) ||
    new Set(policy.repositories.map((repo) => `${repo.project}:${repo.repository}`)).size !== policy.repositories.length
  )
    throw new VcsError("policy-denied")
  for (const repo of policy.repositories) {
    if (
      !isAbsolute(repo.hostRoot) ||
      repo.refs.length === 0 ||
      repo.refs.some((ref) => !validRef(ref)) ||
      (repo.checks.type === "hook" &&
        (!validRelative(repo.checks.hook) ||
          repo.checks.dependencies.some((path) => !validRelative(path) || !path.endsWith("node_modules")))) ||
      (repo.authentication.type === "ssh"
        ? !/^git@github\.com:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.git$/.test(repo.remote) ||
          roots.some((root) => inside(root, repo.authentication.type === "ssh" ? repo.authentication.keyFile : ""))
        : !isAbsolute(repo.remote))
    )
      throw new VcsError("policy-denied")
  }
}
async function copyObjects(source: string, destination: string, grant: Grant, deadline = Number.MAX_SAFE_INTEGER) {
  const total = { bytes: 0, files: 0 }
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (Date.now() >= deadline) throw new VcsError("timeout")
    if (entry.name === "info") continue
    if (!entry.isDirectory() || !/^(?:[a-f0-9]{2}|pack)$/.test(entry.name)) throw new VcsError("source-invalid")
    const parent = join(source, entry.name)
    if ((await realpath(parent)) !== parent) throw new VcsError("source-invalid")
    await mkdir(join(destination, entry.name), { recursive: true, mode: 0o700 })
    for (const file of await readdir(parent, { withFileTypes: true })) {
      if (Date.now() >= deadline) throw new VcsError("timeout")
      if (!file.isFile()) throw new VcsError("source-invalid")
      if (
        entry.name === "pack" &&
        (/\.(rev|bitmap|keep|promisor|mtimes)$/.test(file.name) ||
          file.name === "multi-pack-index" ||
          file.name.startsWith("tmp_"))
      )
        continue
      if (
        !(entry.name === "pack"
          ? /^pack-[a-f0-9]{40,64}\.(pack|idx)$/.test(file.name)
          : /^[a-f0-9]{38}(?:[a-f0-9]{24})?$/.test(file.name))
      )
        throw new VcsError("source-invalid")
      const path = join(parent, file.name)
      const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      await (async () => {
        const info = await handle.stat()
        if (!info.isFile() || (await realpath(`/proc/self/fd/${handle.fd}`)) !== path)
          throw new VcsError("source-invalid")
        total.bytes += info.size
        total.files++
        if (total.bytes > grant.maxBytes || total.files > grant.maxFiles) throw new VcsError("capacity")
        const bytes = Buffer.alloc(info.size)
        if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== info.size) throw new VcsError("source-invalid")
        await Bun.write(join(destination, entry.name, file.name), bytes)
      })().finally(() => handle.close())
    }
  }
}
async function transportEnvironment(grant: Grant) {
  if (grant.authentication.type === "local") return { GIT_ALLOW_PROTOCOL: "file" }
  await privatePath(grant.authentication.keyFile, false)
  const hosts = await lstat(grant.authentication.knownHostsFile)
  if (
    !hosts.isFile() ||
    hosts.uid !== process.getuid!() ||
    hosts.mode & 0o022 ||
    (await realpath(grant.authentication.knownHostsFile)) !== grant.authentication.knownHostsFile
  )
    throw new VcsError("policy-denied")
  if (grant.authentication.agentSocket && !(await lstat(grant.authentication.agentSocket)).isSocket())
    throw new VcsError("policy-denied")
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'"
  return {
    GIT_ALLOW_PROTOCOL: "ssh",
    GIT_SSH_COMMAND: [
      "/usr/bin/ssh",
      "-F",
      "/dev/null",
      "-oBatchMode=yes",
      "-oStrictHostKeyChecking=yes",
      "-oIdentitiesOnly=yes",
      "-oForwardAgent=no",
      "-oProxyCommand=none",
      "-oControlMaster=no",
      "-oControlPath=none",
      `-oIdentityFile=${grant.authentication.keyFile}`,
      `-oUserKnownHostsFile=${grant.authentication.knownHostsFile}`,
    ]
      .map(quote)
      .join(" "),
    ...(grant.authentication.agentSocket ? { SSH_AUTH_SOCK: grant.authentication.agentSocket } : {}),
  }
}
async function git(directory: string, args: string[], cwd: string, grant: Grant, input?: Buffer, limit?: number) {
  return command(["/usr/bin/git", "--git-dir=" + directory, ...args], cwd, grant, input, limit)
}
async function command(argv: string[], cwd: string, grant: Grant, input?: Buffer, limit?: number) {
  const result = await run(argv, cwd, grant, input, limit)
  if (result.timedOut) throw new VcsError("timeout")
  if (result.overflow) throw new VcsError("capacity")
  if (result.code !== 0) throw new VcsError("source-invalid")
  return result.out
}
function run(
  argv: string[],
  cwd: string,
  grant: Grant,
  input?: Buffer,
  limit = 1024 * 1024,
  extra: Record<string, string> = {},
  descriptors: readonly number[] = [],
) {
  return new Promise<{ code: number; out: Buffer; err: Buffer; timedOut: boolean; overflow: boolean }>(
    (resolve, reject) => {
      const child = spawn(argv[0], argv.slice(1), {
        cwd,
        detached: true,
        stdio: ["pipe", "pipe", "pipe", ...descriptors],
        env: {
          PATH: "/usr/bin:/bin",
          HOME: cwd,
          LANG: "C",
          LC_ALL: "C",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CEILING_DIRECTORIES: cwd,
          GIT_TERMINAL_PROMPT: "0",
          GIT_ASKPASS: "/usr/bin/false",
          GIT_NO_REPLACE_OBJECTS: "1",
          GIT_OPTIONAL_LOCKS: "0",
          ...extra,
        },
      })
      const output: Buffer[] = [],
        error: Buffer[] = []
      const state = { bytes: 0, timedOut: false, overflow: false }
      const kill = () => {
        if (child.pid)
          void Promise.resolve()
            .then(() => process.kill(-child.pid!, "SIGKILL"))
            .catch(() => child.kill("SIGKILL"))
      }
      const timer = setTimeout(() => {
        state.timedOut = true
        kill()
      }, grant.timeoutMs)
      child.on("error", () => {
        clearTimeout(timer)
        reject(new VcsError("transport-unavailable"))
      })
      child.stdout!.on("data", (chunk: Buffer) => {
        state.bytes += chunk.length
        if (state.bytes > limit) {
          state.overflow = true
          kill()
          return
        }
        output.push(chunk)
      })
      child.stderr!.on("data", (chunk: Buffer) => {
        state.bytes += chunk.length
        if (state.bytes > limit) {
          state.overflow = true
          kill()
          return
        }
        error.push(chunk)
      })
      child.stdin!.on("error", () => {})
      child.stdin!.end(input)
      child.on("close", (code) => {
        clearTimeout(timer)
        resolve({
          code: code ?? -1,
          out: Buffer.concat(output),
          err: Buffer.concat(error),
          timedOut: state.timedOut,
          overflow: state.overflow,
        })
      })
    },
  )
}
async function durable(path: string, value: string) {
  const temporary = `${path}.${crypto.randomUUID()}.tmp`
  const handle = await open(temporary, "wx", 0o600)
  await handle.writeFile(value).finally(async () => {
    await handle.sync()
    await handle.close()
  })
  await rename(temporary, path)
  await syncDirectory(dirname(path))
}
async function syncDirectory(path: string) {
  const handle = await open(path, "r")
  await handle.sync().finally(() => handle.close())
}
