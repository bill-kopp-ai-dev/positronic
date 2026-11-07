import { Context, Effect, Layer, Option, Schema } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { Policy } from "@positronic/policy-hierarchy"
import { RuntimeClient } from "@positronic/mcp-docker/runtime-client"
import { VcsSchema } from "@positronic/mcp-docker/vcs-schema"
import { Projects } from "@positronic/projects"
import { ProjectRegistry } from "@positronic/mcp-docker/project-registry"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { RuntimeContracts } from "./contracts"
import { ScheduleAuthorization } from "@/schedule/authorization-context"

export * as RuntimeAccess from "./access"

export interface Actor {
  sessionID: string
  directory: string
  rules: readonly Policy.Rule[]
  messageID?: string
  callID?: string
  calls?: readonly RuntimeContracts.Call[]
  signal?: AbortSignal
  ask?: (
    permission: string,
    patterns: string[],
    directory: string,
    decision: "allow" | "ask",
  ) => Effect.Effect<void, AccessError>
}
export class AccessError extends Schema.TaggedErrorClass<AccessError>()("RuntimeAccessError", {
  code: Schema.String,
  requestId: Schema.optional(Schema.String),
}) {}
const fail = (code: string, requestId?: string) => new AccessError({ code, requestId })
const JobID = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const VcsReceipt = Schema.Struct({
  id: JobID,
  input: VcsSchema.Publish,
  state: Schema.Literals([
    "admitted",
    "validating",
    "publishing",
    "succeeded",
    "failed",
    "uncertain",
    "already-satisfied",
  ]),
  createdAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  code: Schema.optional(Schema.Literals(VcsSchema.Codes)),
  observedBefore: Schema.optional(VcsSchema.Oid),
  observedAfter: Schema.optional(VcsSchema.Oid),
  checksSha256: Schema.optional(Schema.String),
  receiptSha256: Schema.optional(Schema.String),
})

export function make(
  authorize: Policy.Interface["authorize"],
  projectDirectory: (project: string) => Effect.Effect<string | undefined>,
) {
  const discover = RuntimeClient.discovery()
  const directoryFor = (actor: Actor, target: string) =>
    Effect.gen(function* () {
      if (target === "*") return actor.directory
      const [project] = target.split("/")
      // Permission scope is always the registered host project. OCI recipe roots
      // are execution inputs and may differ because of the deployment mapping.
      return yield* projectDirectory(project)
    })
  const decision = (actor: Actor, name: RuntimeContracts.Name, permission: string, pattern: string, target: string) =>
    Effect.gen(function* () {
      const directory = yield* directoryFor(actor, target)
      if (!directory) return "deny" as const
      const schedule = Option.getOrUndefined(yield* Effect.serviceOption(ScheduleAuthorization))
      return yield* authorize({
        permission,
        pattern,
        projectPath: directory,
        sessionID: actor.sessionID,
        ...(actor.callID ? { callID: actor.callID } : {}),
        inheritedRules: actor.rules,
        ...(schedule
          ? {
              scheduleID: schedule.scheduleID,
              scheduleRunID: schedule.runID,
              scheduleRules: schedule.grants.map((grant) => ({
                permission: grant.permission,
                pattern: grant.pattern,
                action: "allow" as const,
              })),
            }
          : {}),
      }).pipe(
        Effect.map((result) => result.action),
        Effect.catch(() => Effect.succeed("deny" as const)),
      )
    })

  // Canonical CLI resources retain the existing shell policy boundary. No command is executed.
  const checks = (name: RuntimeContracts.Name, target: string, action?: string, shell?: readonly string[]) => [
    { permission: name, pattern: target },
    ...(shell
      ? shell.map((pattern) => ({ permission: "bash", pattern }))
      : name === "runtime_capabilities"
        ? []
        : [
            {
              permission: "bash",
              pattern: `positronic mcp ${name.startsWith("vcs_") ? "vcs" : "maintenance"} ${
                action ??
                {
                  vcs_status: "status",
                  vcs_publish: "publish",
                  vcs_operation: "status",
                  image_build: "submit",
                  image_scan: "scan",
                  image_job: "status",
                  image_authorize: "authorize",
                  image_remove: "remove",
                }[name]
              } --project ${target.split("/")[0]} ${
                name.startsWith("vcs_")
                  ? `--repository ${target.split("/")[1]} --branch ${target.split("/").slice(2).join("/")}`
                  : `--recipe ${target.split("/")[1]}`
              }`,
            },
          ]),
  ]
  const allowed = (actor: Actor, name: RuntimeContracts.Name, target: string, action?: string) =>
    Effect.gen(function* () {
      const entries = checks(name, target, action)
      const states = yield* Effect.forEach(entries, (check) =>
        decision(actor, name, check.permission, check.pattern, target),
      )
      const schedule = Option.getOrUndefined(yield* Effect.serviceOption(ScheduleAuthorization))
      return states.includes("deny") ||
        (schedule &&
          states.some((state, index) => state === "ask" && entries[index]?.permission !== "bash"))
        ? ("deny" as const)
        : states.includes("ask")
          ? ("ask" as const)
          : ("allow" as const)
    })
  const requirePermission = (
    actor: Actor,
    name: RuntimeContracts.Name,
    target: string,
    action?: string,
    shell?: readonly string[],
  ) =>
    Effect.gen(function* () {
      for (const check of checks(name, target, action, shell)) {
        const state = yield* decision(actor, name, check.permission, check.pattern, target)
        const schedule = Option.getOrUndefined(yield* Effect.serviceOption(ScheduleAuthorization))
        if (state === "deny" || (schedule && state === "ask" && check.permission !== "bash")) {
          if (schedule) schedule.state.blocked = { action: "deny", permission: check.permission }
          return yield* fail("permission-denied")
        }
        if (schedule && state === "ask" && check.permission === "bash") continue
        if (!actor.ask) return yield* fail("permission-context-unavailable")
        const directory = yield* directoryFor(actor, target)
        if (!directory) return yield* fail("project-not-resolved")
        yield* actor.ask(check.permission, [check.pattern], directory, state)
        if (schedule) schedule.state.hadAuthorizedTool = true
      }
    })
  const requests = (actor: Actor) =>
    (actor.calls ?? []).flatMap((call) => {
      if (call.rejected) return []
      const command = Schema.decodeUnknownOption(RuntimeContracts.Command)({ name: call.name, input: call.input })
      if (
        command._tag === "None" ||
        (command.value.name !== "vcs_publish" && command.value.name !== "image_build" && command.value.name !== "image_scan")
      )
        return []
      if (command.value.input.retryOf || (command.value.name === "vcs_publish" && command.value.input.dryRun)) return []
      return [{ ...call, command: command.value, requestId: RuntimeContracts.requestId(actor.sessionID, call) }]
    })
  const targetOf = (command: Extract<RuntimeContracts.Command, { name: "vcs_publish" | "image_build" | "image_scan" }>) =>
    command.name === "vcs_publish"
      ? `${command.input.project}/${command.input.repository}/${command.input.ref}`
      : `${command.input.project}/${command.input.recipe}`

  const capabilities = (actor: Actor, refresh = false, project?: string, offset = 0) =>
    Effect.gen(function* () {
      const state = yield* Effect.tryPromise({
        try: () => discover(actor.directory, refresh, project),
        catch: () => fail("executor-unavailable"),
      })
      const repositories = state.vcs.state === "available" ? state.vcs.grants.repositories : []
      const recipes = state.images.state === "available" ? state.images.grants.recipes : []
      const vcs =
        state.vcs.state === "available"
          ? {
              ...state.vcs,
              grants: {
                ...state.vcs.grants,
                repositories: yield* Effect.forEach(
                  repositories.slice(offset, offset + 24),
                  (repo) =>
                    Effect.gen(function* () {
                      const refs = yield* Effect.forEach(repo.refs.slice(0, 24), (ref) =>
                        Effect.gen(function* () {
                          const target = `${repo.project}/${repo.repository}/${ref}`
                          return {
                            ref,
                            status: yield* allowed(actor, "vcs_status", target),
                            publish: yield* allowed(actor, "vcs_publish", target),
                          }
                        }),
                      )
                      return {
                        project: repo.project,
                        repository: repo.repository,
                        refs,
                        truncated: repo.refs.length > 24,
                      }
                    }),
                ),
                offset,
                truncated: offset + 24 < repositories.length,
              },
            }
          : state.vcs
      const images =
        state.images.state === "available"
          ? {
              ...state.images,
              grants: {
                ...state.images.grants,
                recipes: yield* Effect.forEach(
                  recipes.slice(offset, offset + 24),
                  (recipe) =>
                    Effect.gen(function* () {
                      const target = `${recipe.project}/${recipe.recipe}`
                      return {
                        ...recipe,
                        build: yield* allowed(actor, "image_build", target),
                        scan: yield* allowed(actor, "image_scan", target),
                        authorize: yield* allowed(actor, "image_authorize", target),
                        remove: yield* allowed(actor, "image_remove", target),
                      }
                    }),
                ),
                offset,
                truncated: offset + 24 < recipes.length,
              },
            }
          : state.images
      const recent = yield* Effect.forEach(requests(actor).slice(-20), (entry) =>
        Effect.gen(function* () {
          const permission = yield* allowed(
            actor,
            entry.command.name === "vcs_publish" ? "vcs_operation" : "image_job",
            targetOf(entry.command),
          )
          return {
            requestId: entry.requestId,
            tool: entry.name,
            target: targetOf(entry.command),
            responseRecorded: entry.completed,
            permission,
            ...(permission === "deny" ? {} : { next: entry.name === "vcs_publish" ? "vcs_operation" : "image_job" }),
          }
        }),
      )
      const registeredProject = project ? yield* projectDirectory(project) : undefined
      const selectedProject = project
        ? {
            project,
            registered: registeredProject !== undefined,
            vcs:
              state.vcs.state === "available"
                ? {
                    state: repositories.length ? "announced" : "no-target-announced",
                    observedAt: state.vcs.observedAt,
                  }
                : state.vcs,
            images:
              state.images.state === "available"
                ? {
                    state: recipes.length ? "announced" : "no-target-announced",
                    observedAt: state.images.observedAt,
                    recipes: recipes.map((recipe) => ({
                      recipe: recipe.recipe,
                      buildAvailable: recipe.buildAvailable,
                      buildIssue: recipe.buildIssue,
                      scanGate: recipe.scanGate,
                    })),
                  }
                : state.images,
          }
        : undefined
      return {
        ...state,
        vcs,
        images,
        ...(selectedProject ? { selectedProject } : {}),
        requests: recent.filter((entry) => entry !== undefined),
        note: "Host grants are announcements, not proof of remote/Engine health. Credentials and Engine remain on host. Recover uncertain effects by requestId; never blindly resubmit.",
      }
    })
  const summary = (actor: Actor) =>
    Effect.gen(function* () {
      if ((yield* allowed(actor, "runtime_capabilities", "*")) === "deny") return undefined
      const state = yield* capabilities(actor)
      const vcs =
        state.vcs.state === "available" &&
        state.vcs.grants.repositories.some((repo) =>
          repo.refs.some((ref) => ref.status !== "deny" || ref.publish !== "deny"),
        )
      const images =
        state.images.state === "available" &&
        state.images.grants.recipes.some((recipe) => recipe.build !== "deny" || recipe.scan !== "deny")
      if (!vcs && !images) return undefined
      return `Host-mediated runtime capabilities announced: ${[vcs ? "Git publication" : "", images ? "Docker image build/scan/SBOM" : ""].filter(Boolean).join(", ")}. Consult runtime_capabilities for exact registered project targets, applicability, effective session permissions, availability and recovery handles. In a global session, select a registered project explicitly; the active directory, repository name and OCI recipe root do not substitute for project identity. Host project paths define permission scope while mapped OCI roots define image execution context. SSH credentials and Docker Engine remain on the host; missing container binaries do not establish unavailability. Use native tools for authorized operations. After lost responses inspect the earlier request; never blindly resubmit.`
    }).pipe(
      Effect.timeout("2 seconds"),
      Effect.catch(() => Effect.succeed(undefined)),
    )

  const execute = (name: RuntimeContracts.Name, input: unknown, actor: Actor) =>
    Effect.gen(function* () {
      const invoke = <A>(operation: string, args: readonly unknown[], schema: Schema.Decoder<A>, requestId?: string) =>
        bridgeCall(operation, args, schema, requestId, actor.signal)
      const parsed = Schema.decodeUnknownOption(RuntimeContracts.Command)({ name, input })
      if (parsed._tag === "None") return yield* fail("invalid-input")
      const command = parsed.value
      if (command.name === "runtime_capabilities") {
        yield* requirePermission(actor, name, "*")
        return yield* capabilities(actor, command.input.refresh, command.input.project, command.input.offset)
      }
      const prior = requests(actor)
      if (command.name === "vcs_status") {
        yield* requirePermission(
          actor,
          name,
          `${command.input.project}/${command.input.repository}/${command.input.ref}`,
        )
        return yield* invoke(
          "vcs-observe",
          [{ version: 1, ...command.input }],
          Schema.Struct({
            remoteOid: VcsSchema.Oid,
            observedAt: Schema.String,
            graph: Schema.Literal("unavailable"),
            ahead: Schema.Null,
            behind: Schema.Null,
          }),
        )
      }
      if (command.name === "vcs_publish" || command.name === "image_build" || command.name === "image_scan") {
        const target = targetOf(command)
        const call = actor.calls?.find(
          (entry) => entry.messageID === actor.messageID && entry.callID === actor.callID && entry.name === name,
        )
        if (!call) return yield* fail("durable-call-required")
        const stored = Schema.decodeUnknownOption(RuntimeContracts.Command)({ name, input: call.input })
        if (stored._tag === "None" || JSON.stringify(stored.value) !== JSON.stringify(command))
          return yield* fail("request-conflict")
        const state = yield* Effect.tryPromise({
          try: () => discover(actor.directory, true, command.input.project),
          catch: () => fail("executor-unavailable"),
        })
        const directory =
          command.name !== "vcs_publish" && state.images.state === "available"
            ? state.images.grants.recipes.find(
                (recipe) => recipe.project === command.input.project && recipe.recipe === command.input.recipe,
              )?.agentRoot
            : actor.directory
        if (!directory) return yield* fail("recipe-not-announced")
        const payload = RuntimeContracts.payload(command, directory)!
        const ownId = RuntimeContracts.requestId(actor.sessionID, call)
        const retry = command.input.retryOf
          ? prior.find((entry) => entry.requestId === command.input.retryOf)
          : undefined
        if (
          command.input.retryOf &&
          (!retry ||
            retry.command.name !== command.name ||
            JSON.stringify(RuntimeContracts.payload(retry.command, directory)) !== JSON.stringify(payload))
        )
          return yield* fail("request-conflict", command.input.retryOf)
        const requestId = retry?.requestId ?? ownId
        const job = RuntimeContracts.hash([
          command.input.project,
          command.name === "vcs_publish" ? command.input.repository : command.input.recipe,
          actor.sessionID,
          requestId,
        ])
        const shell =
          command.name === "vcs_publish"
            ? `positronic mcp vcs publish --project ${command.input.project} --repository ${command.input.repository} --branch ${command.input.ref} --expected-remote ${command.input.expectedRemoteOid} --commit ${command.input.targetOid} --session ${actor.sessionID} --request-id ${requestId}${command.input.dryRun ? " --dry-run" : ""}`
            : command.name === "image_build"
              ? `positronic mcp maintenance submit --project ${command.input.project} --recipe ${command.input.recipe} --session ${actor.sessionID} --request-id ${requestId} --directory ${quote(directory)}`
              : `positronic mcp maintenance scan --project ${command.input.project} --recipe ${command.input.recipe} --image-id ${command.input.imageId} --session ${actor.sessionID} --request-id ${requestId}`
        yield* requirePermission(actor, name, target, undefined, [shell])
        const alias =
          command.name === "vcs_publish"
            ? `git push origin ${command.input.ref.slice("refs/heads/".length)}`
            : command.name === "image_build"
              ? `docker build ${quote(directory)}`
              : `trivy image ${command.input.imageId}`
        if ((yield* decision(actor, name, "bash", alias, target)) === "deny") return yield* fail("permission-denied")
        const interrupted = prior.findLast((entry) => entry.requestId !== ownId && targetOf(entry.command) === target)
        if (!retry && interrupted && !interrupted.completed && !command.input.newIntent)
          return yield* fail("inspect-prior-request", interrupted.requestId)
        if (!retry && interrupted) {
          const old = interrupted.command.input
          const id = RuntimeContracts.hash([
            old.project,
            "repository" in old ? old.repository : old.recipe,
            actor.sessionID,
            interrupted.requestId,
          ])
          const status =
            interrupted.command.name === "vcs_publish"
              ? yield* invoke("vcs-status", [id], VcsReceipt, interrupted.requestId)
              : yield* invoke("maintenance-status", [id], RuntimeClient.ImageJob, interrupted.requestId)
          if (!["succeeded", "failed", "cancelled", "already-satisfied"].includes(status.state))
            return yield* fail("inspect-prior-request", interrupted.requestId)
        }
        if (retry)
          return {
            requestId,
            resubmitted: false,
            result:
              command.name === "vcs_publish"
                ? yield* invoke("vcs-status", [job], VcsReceipt, requestId)
                : yield* invoke("maintenance-status", [job], RuntimeClient.ImageJob, requestId),
          }
        const request = { ...payload, sessionID: actor.sessionID, requestId }
        if (command.name === "vcs_publish" && command.input.dryRun)
          return {
            requestId,
            dryRun: true,
            result: yield* invoke(
              "vcs-dry-run",
              [request],
              Schema.Struct({
                valid: Schema.Literal(true),
                checksSha256: Schema.String,
                reservesRef: Schema.Literal(false),
                commits: Schema.Array(VcsSchema.Oid),
              }),
              requestId,
            ),
          }
        return {
          requestId,
          result:
            command.name === "vcs_publish"
              ? yield* invoke("vcs-publish", [request], VcsReceipt, requestId)
              : command.name === "image_build"
                ? yield* invoke("maintenance-submit", [request], RuntimeClient.ImageJob, requestId)
                : yield* invoke("maintenance-scan", [request], RuntimeClient.ImageJob, requestId),
        }
      }
      const entry = prior.find((entry) => entry.requestId === command.input.requestId)
      if (!entry || (command.name === "vcs_operation") !== (entry.command.name === "vcs_publish"))
        return yield* fail("request-not-found")
      if ((command.name === "image_authorize" || command.name === "image_remove") && entry.command.name !== "image_build")
        return yield* fail("request-not-found")
      const action =
        command.name === "vcs_operation" || command.name === "image_job"
          ? command.input.action
          : command.name === "image_authorize"
            ? "authorize"
            : "remove"
      const selection = entry.command.input
      const id = RuntimeContracts.hash([
        selection.project,
        "repository" in selection ? selection.repository : selection.recipe,
        actor.sessionID,
        entry.requestId,
      ])
      yield* requirePermission(actor, name, targetOf(entry.command), action, [
        command.name === "vcs_operation"
          ? `positronic mcp vcs status --job ${id}${action === "reconcile" ? " --reconcile" : ""}`
          : `positronic mcp maintenance ${action} ${id}`,
      ])
      if (command.name === "vcs_operation" && action === "reconcile")
        return {
          requestId: entry.requestId,
          result: yield* invoke(
            "vcs-reconcile",
            [id],
            Schema.Struct({
              id: JobID,
              attribution: Schema.String,
              resubmitted: Schema.Literal(false),
              safeToPublishFrom: Schema.NullOr(VcsSchema.Oid),
            }),
            entry.requestId,
          ),
        }
      if (command.name === "image_authorize" || command.name === "image_remove")
        return {
          requestId: entry.requestId,
          result:
            command.name === "image_authorize"
              ? yield* invoke(
                  "maintenance-authorize",
                  [id],
                  Schema.Struct({ imageId: Schema.String, serverId: Schema.String }),
                  entry.requestId,
                )
              : yield* invoke("maintenance-remove", [id], Schema.Struct({ removed: Schema.String }), entry.requestId),
        }
      return {
        requestId: entry.requestId,
        result:
          command.name === "vcs_operation"
            ? yield* invoke("vcs-status", [id], VcsReceipt, entry.requestId)
            : yield* invoke(`maintenance-${action}`, [id], RuntimeClient.ImageJob, entry.requestId),
      }
    })
  return { capabilities, summary, execute }
}

function bridgeCall<A>(
  operation: string,
  args: readonly unknown[],
  schema: Schema.Decoder<A>,
  requestId?: string,
  signal?: AbortSignal,
) {
  return Effect.tryPromise({
    try: (interruption) =>
      RuntimeClient.call(operation, args, schema, signal ? AbortSignal.any([signal, interruption]) : interruption),
    catch: (error) => fail(RuntimeClient.errorCode(error), requestId),
  })
}
function quote(value: string) {
  return /^[A-Za-z0-9_./-]+$/.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'"
}
export interface Interface {
  /**
   * Discovers sanitized host grants, session policy and recoverable native requests without probing remote health.
   * @capability experimental.positronic.mcp.runtime.discover
   * @invoker agent, runtime
   * @input authenticated Actor; refresh?: boolean
   * @output bounded VCS/image announcements, selected-project announcement/applicability diagnostics, effective permission states, timestamps and prior request handles
   * @example yield* runtime.capabilities(actor, true)
   * @adr 0054
   */
  readonly capabilities: ReturnType<typeof make>["capabilities"]
  readonly summary: ReturnType<typeof make>["summary"]
  /**
   * Executes the nine native runtime tools over the existing authenticated host bridge, preserving session ownership and permissions.
   * @capability experimental.positronic.mcp.runtime.tools
   * @invoker agent
   * @input strict native tool input and server-owned invocation/history Actor
   * @output sanitized remote observation, host receipt or image job; recoverable requestId; no arbitrary argv
   * @example yield* runtime.execute("image_job", { requestId, action: "status" }, actor)
   * @adr 0054
   */
  readonly execute: ReturnType<typeof make>["execute"]
}
export class Service extends Context.Service<Service, Interface>()("@positronic/RuntimeAccess") {}
const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const policy = yield* Policy.Service
    const projects = yield* Projects.Service
    const fs = yield* FSUtil.Service
    return make(policy.authorize, (project) =>
      Effect.gen(function* () {
        const listed = yield* projects.owners().pipe(Effect.catch(() => Effect.succeed([])))
        const owners = ProjectRegistry.identify(listed)
        const keyed = owners.filter((owner) => owner.projectKey === project)
        if (keyed.length === 1) return keyed[0]?.projectRoot
        if (keyed.length > 1) return undefined
        const named = owners.filter((owner) => owner.project === project)
        return named.length === 1 ? named[0]?.projectRoot : undefined
      }).pipe(
        Effect.provideService(FSUtil.Service, fs),
        Effect.catch(() => Effect.succeed(undefined)),
      ),
    )
  }),
)
export const node = makeGlobalNode({ service: Service, layer, deps: [Policy.node, Projects.node, FSUtil.node] })
