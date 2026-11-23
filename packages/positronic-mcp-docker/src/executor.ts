import { connect, createServer, type Socket } from "node:net"
import { spawn } from "node:child_process"
import { chmod, lstat, readFile, rm } from "node:fs/promises"
import { timingSafeEqual, type KeyObject } from "node:crypto"
import { isAbsolute, join, relative } from "node:path"
import { Schema } from "effect"
import { Paths } from "@positronic/projects"
import { ManagedServers } from "./managed"
import { MaintenanceJobs } from "./maintenance"
import { Vcs } from "./vcs"
import { RuntimePolicy } from "./runtime-policy"
import { RuntimePolicySchema } from "./runtime-policy-schema"
import { PolicyBootstrap } from "./policy-bootstrap"
import { DeploymentTransport } from "./deployment-transport"
import { DeploymentAuthorization } from "./deployment-authorization"
import { UpdateLedger } from "./update-ledger"

const Header = Schema.Struct({
  version: Schema.Literal(1),
  token: Schema.String,
  operation: Schema.String,
  args: Schema.Array(Schema.Unknown),
})
const Acquisition = Schema.Tuple([Schema.Array(Schema.String), Schema.String])
const Identity = Schema.Tuple([Schema.String])

/** No arbitrary Docker argv crosses this boundary. */
export async function startExecutor(options: {
  socket: string
  token: string
  paths: Paths.PositronicPaths
  commands: readonly (readonly string[])[]
  maintenance?: MaintenanceJobs.Policy
  maintenanceRefresh?: () => Promise<MaintenanceJobs.Policy>
  vcs?: Vcs.Policy
  vcsRefresh?: () => Promise<Vcs.Policy>
  deployment?: DeploymentTransport.Service
  policyAdministration?: {
    directory: string
    publicKey: KeyObject
    maintenanceFile?: string
    vcsFile?: string
    bootstrap?: { container: string; keyFile: string }
  }
}) {
  if (process.env.POSITRONIC_MCP_EXECUTOR_SOCKET) throw new Error("Executor cannot delegate to another executor")
  const token = Buffer.from(options.token)
  if (token.length < 32) throw new Error("Executor credential too short")
  const managed = new ManagedServers(options.paths)
  const maintenance = options.maintenance
    ? await MaintenanceJobs.Maintenance.open(
        options.maintenance,
        managed,
        options.paths.home,
        options.maintenanceRefresh,
      )
    : undefined
  const leases = new Map<
    string,
    Map<
      string,
      {
        execution: Awaited<ReturnType<ManagedServers["execution"]>>
        timer: ReturnType<typeof setTimeout>
        attached: boolean
        socket?: Socket
        child?: ReturnType<typeof spawn>
      }
    >
  >()
  const release = async (run: string, holder?: string) => {
    const lease = leases.get(run)
    if (!lease) return
    const ids = holder ? [holder] : [...lease.keys()]
    for (const id of ids) {
      const one = lease.get(id)
      if (!one) continue
      lease.delete(id)
      clearTimeout(one.timer)
      one.child?.kill("SIGTERM")
      one.socket?.destroy()
      await one.execution.close()
    }
    if (!lease.size) leases.delete(run)
  }
  await managed.recoverExecutions()
  const admin = options.policyAdministration
  if (admin?.bootstrap) {
    const key = relative(admin.directory, admin.bootstrap.keyFile)
    if (key === ".." || key.startsWith("../") || isAbsolute(key))
      throw new RuntimePolicySchema.PolicyError("policy-denied")
  }
  if (
    admin &&
    [
      options.paths.home,
      join(options.paths.projects, "Projects"),
      ...(options.maintenance?.recipes.map((recipe) => recipe.hostRoot) ?? []),
      ...(options.vcs?.repositories.map((repo) => repo.hostRoot) ?? []),
    ].some((root) => {
      const path = relative(root, admin.directory)
      return path === "" || (path !== ".." && !path.startsWith("../") && !isAbsolute(path))
    })
  )
    throw new RuntimePolicySchema.PolicyError("policy-denied")
  const policy = admin
    ? await RuntimePolicy.Store.open({
        directory: admin.directory,
        publicKey: admin.publicKey,
        ...(admin.maintenanceFile && maintenance && options.maintenanceRefresh
          ? {
              maintenance: {
                file: admin.maintenanceFile,
                load: async (file: string) => {
                  const loaded = await MaintenanceJobs.loadPolicy(file, options.paths.home, options.paths)
                  await MaintenanceJobs.validatePolicy(loaded, options.paths.home)
                  return {
                    stateDirectory: loaded.stateDirectory,
                    targets: loaded.recipes.map((recipe) => ({
                      project: recipe.project,
                      target: recipe.id,
                      values: {
                        ...MaintenanceJobs.effectiveRecipe(recipe),
                        projectConfigurationFields: recipe.projectConfigurationFields,
                      },
                    })),
                  }
                },
                reload: () => maintenance.capabilities(),
              },
            }
          : {}),
        ...(admin.vcsFile && options.vcs && options.vcsRefresh
          ? {
              vcs: {
                file: admin.vcsFile,
                load: async (file: string) => {
                  const loaded = await Vcs.loadPolicy(
                    file,
                    options.paths.home,
                    [join(options.paths.projects, "Projects")],
                    options.paths,
                  )
                  Vcs.validatePolicy(loaded, [options.paths.home, join(options.paths.projects, "Projects")])
                  return {
                    stateDirectory: loaded.stateDirectory,
                    targets: loaded.repositories.map((repo) => ({
                      project: repo.project,
                      target: repo.repository,
                      values: {
                        checks: repo.checks,
                        timeoutMs: repo.timeoutMs,
                        maxFiles: repo.maxFiles,
                        maxBytes: repo.maxBytes,
                        maxCommits: repo.maxCommits,
                      },
                    })),
                  }
                },
                reload: () => vcs!.capabilities(),
                validateUpdate: async (file, selection) => {
                  const loaded = await Vcs.loadPolicy(
                    file,
                    options.paths.home,
                    [join(options.paths.projects, "Projects")],
                    options.paths,
                  )
                  const grants =
                    selection.scope === "defaults"
                      ? loaded.repositories
                      : loaded.repositories.filter(
                          (repo) => repo.project === selection.project && repo.repository === selection.target,
                        )
                  await Promise.all(grants.map((grant) => Vcs.validateChecks(grant, loaded.stateDirectory)))
                },
              },
            }
          : {}),
      })
    : undefined
  const delivery = admin?.bootstrap
    ? await PolicyBootstrap.Delivery.open({
        ...admin.bootstrap,
        directory: admin.directory,
        publicKey: admin.publicKey,
      })
    : undefined
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    let pending = Buffer.alloc(0)
    socket.setTimeout(10_000, () => socket.destroy())
    socket.on("error", () => {})
    const header = (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk])
      if (pending.length > 1024 * 1024) return socket.destroy()
      const end = pending.indexOf(10)
      if (end < 0) return
      socket.off("data", header)
      socket.pause()
      void dispatch(pending.subarray(0, end).toString(), pending.subarray(end + 1)).catch((cause) => {
        socket.end(
          JSON.stringify({
            ok: false,
            ...(cause instanceof RuntimePolicySchema.PolicyError ||
            cause instanceof MaintenanceJobs.MaintenanceError ||
            cause instanceof Vcs.VcsError ||
            cause instanceof DeploymentAuthorization.DeploymentDenied ||
            cause instanceof DeploymentTransport.DeploymentError
              ? { code: cause.code }
              : cause instanceof UpdateLedger.Conflict
                ? { code: "deployment-conflict" }
              : {}),
            ...(cause instanceof Vcs.VcsError && cause.admitted ? { admitted: true } : {}),
            ...(cause instanceof Vcs.VcsError && cause.diagnostic ? { diagnostic: cause.diagnostic } : {}),
          }) + "\n",
        )
        socket.resume()
      })
    }
    socket.on("data", header)
    async function dispatch(line: string, remainder: Buffer) {
      const decoded = Schema.decodeUnknownSync(Header)(JSON.parse(line))
      const supplied = Buffer.from(decoded.token)
      if (supplied.length !== token.length || !timingSafeEqual(supplied, token)) throw new Error("Unauthorized")
      const operation = decoded.operation
      const args = decoded.args
      // Header admission is bounded separately from authenticated VCS work.
      // A dry-run includes isolated project checks and can exceed ten seconds.
      if (operation.startsWith("vcs-")) socket.setTimeout(operation === "vcs-dry-run" ? 3_600_000 : 60_000)
      if (operation === "attach") {
        const parsed = Schema.decodeUnknownSync(Schema.Union([
          Schema.Tuple([Schema.String]),
          Schema.Tuple([Schema.String, Schema.String]),
        ]))(args)
        const run = parsed[0]
        const holder = parsed[1]
        const lease = leases.get(run)
        const one = holder ? lease?.get(holder) : lease?.size === 1 ? [...(lease?.values() ?? [])][0] : undefined
        if (!lease || !one || one.attached) throw new Error("Unknown or attached lease")
        one.attached = true
        one.socket = socket
        clearTimeout(one.timer)
        socket.setTimeout(0)
        const child = spawn(one.execution.command[0]!, one.execution.command.slice(1), {
          stdio: ["pipe", "pipe", "pipe"],
        })
        one.child = child
        child.stderr.resume()
        child.stdin.on("error", () => {})
        child.on("error", () => socket.destroy())
        socket.once("close", () => {
          child.kill("SIGTERM")
          void release(run, holder ?? one.execution.holder).catch(() => console.error("MCP executor cleanup-pending"))
        })
        child.once("exit", () => socket.end())
        socket.write('{"ok":true}\n')
        if (remainder.length) child.stdin.write(remainder)
        socket.pipe(child.stdin)
        child.stdout.pipe(socket)
        socket.resume()
        return
      }
      const value = await (async () => {
        if (operation.startsWith("deployment-")) {
          if (!options.deployment) throw new DeploymentTransport.DeploymentError("deployment-unavailable")
          const action = operation.slice(11)
          if (args.length !== 1 || !["submit", "status", "reconcile"].includes(action)) throw new DeploymentTransport.DeploymentError("deployment-invalid-request")
          return options.deployment.execute(action as "submit" | "status" | "reconcile", args[0])
        }
        if (operation === "capabilities" && args.length === 0) {
          const images = maintenance ? await maintenance.capabilities().catch(() => null) : null
          return {
            version: 1,
            maintenance: images,
            vcs: vcs ? await vcs.capabilities().catch(() => null) : null,
            policy: policy?.capabilities() ?? null,
            ...(maintenance ? { maintenanceResolution: images ? "resolved" : "reload-failed" } : {}),
          }
        }
        if (operation.startsWith("policy-")) {
          if (!policy) throw new RuntimePolicySchema.PolicyError("policy-unavailable")
          const action = operation.slice(7)
          if (args.length !== 1 || !["get", "update", "status"].includes(action))
            throw new RuntimePolicySchema.PolicyError("invalid-request")
          return await policy.execute(action as "get" | "update" | "status", args[0])
        }
        if (operation.startsWith("vcs-")) {
          if (!vcs) throw new Vcs.VcsError("vcs-unavailable")
          if (operation === "vcs-capabilities" && args.length === 0) return vcs.capabilities()
          if (args.length !== 1) throw new Vcs.VcsError("invalid-request")
          if (operation === "vcs-preflight") return vcs.preflight(args[0])
          if (operation === "vcs-publish") return vcs.submit(args[0])
          if (operation === "vcs-dry-run") return vcs.dryRun(args[0])
          if (operation === "vcs-observe") return vcs.observe(args[0])
          const [id] = Schema.decodeUnknownSync(Identity)(args)
          if (operation === "vcs-status") return vcs.status(id)
          if (operation === "vcs-reconcile") return vcs.reconcile(id)
          throw new Vcs.VcsError("invalid-request")
        }
        if (operation.startsWith("maintenance-")) {
          if (!maintenance) throw new MaintenanceJobs.MaintenanceError("maintenance-unavailable")
          if (operation === "maintenance-submit" && args.length === 1) return maintenance.submit(args[0])
          if (operation === "maintenance-scan" && args.length === 1) return maintenance.scanExisting(args[0])
          const [id] = Schema.decodeUnknownSync(Identity)(args)
          if (operation === "maintenance-status") return maintenance.status(id)
          if (operation === "maintenance-cancel") return maintenance.cancel(id)
          if (operation === "maintenance-authorize") return maintenance.authorize(id)
          if (operation === "maintenance-remove") return maintenance.remove(id)
          throw new MaintenanceJobs.MaintenanceError("maintenance-unavailable")
        }
        if (operation === "recover" && args.length === 0) return managed.recoverExecutions()
        if (operation === "legacy" && args.length === 0) return managed.legacyServers()
        if (operation === "images" && args.length === 0) return managed.localImages()
        if (operation === "acquire") {
          const [command, directory] = Schema.decodeUnknownSync(Acquisition)(args)
          const desired = await managed.effective(directory)
          const saved = Object.entries(desired).find(
            ([, item]) => JSON.stringify(item.command) === JSON.stringify(command),
          )
          if (!saved) throw new Error("Command differs from enabled saved profile")
          if (
            !options.commands.some((approved) => JSON.stringify(approved) === JSON.stringify(command)) &&
            !maintenance?.allows(command, options.commands, saved[0])
          )
            throw new MaintenanceJobs.MaintenanceError("policy-denied")
          const execution = await managed.execution(command, directory)
          const timer = setTimeout(() => {
            void release(execution.run, execution.holder).catch(() => console.error("MCP executor cleanup-pending"))
          }, 30_000)
          const lease = leases.get(execution.run) ?? new Map()
          lease.set(execution.holder, { execution, timer, attached: false })
          leases.set(execution.run, lease)
          return { run: execution.run, container: execution.container, holder: execution.holder }
        }
        const [id] = Schema.decodeUnknownSync(Identity)(args)
        if (operation === "image") {
          if (!/^sha256:[a-f0-9]{64}$/.test(id) && !/^[^\s@]+@sha256:[a-f0-9]{64}$/.test(id))
            throw new Error("Unpinned image")
          const child = Bun.spawn(["docker", "image", "inspect", id, "--format", "{{json .}}"], {
            stdout: "pipe",
            stderr: "ignore",
            timeout: 10_000,
          })
          const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
          if (code !== 0) throw new Error("Image unavailable")
          return Schema.decodeUnknownSync(
            Schema.Struct({ Id: Schema.String, RepoDigests: Schema.optional(Schema.Array(Schema.String)) }),
          )(JSON.parse(output))
        }
        if (operation === "pull") return managed.acquire(id)
        const parsed = Schema.decodeUnknownSync(Schema.Union([
          Schema.Tuple([Schema.String]),
          Schema.Tuple([Schema.String, Schema.String]),
        ]))(args)
        const run = parsed[0]
        const holder = parsed[1]
        if (operation === "close") return release(run, holder)
        const one = holder ? leases.get(run)?.get(holder) : leases.get(run)?.values().next().value
        if (operation === "observe") return one?.execution.observe() ?? "container-not-running"
        if (operation === "memory") return one?.execution.memory() ?? { status: "unavailable", reason: "not-observed" }
        throw new Error("Unsupported operation")
      })()
      socket.end(JSON.stringify({ ok: true, value }) + "\n")
      // Consume the peer's EOF after the framed reply; a paused Unix socket
      // otherwise retains its connection until the inactivity deadline.
      socket.resume()
    }
  })
  const previous = await lstat(options.socket).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code !== "ENOENT") throw cause
  })
  if (previous) {
    if (!previous.isSocket() || previous.uid !== process.getuid!())
      throw new Error("Executor socket already exists with unexpected ownership")
    const abandoned = await new Promise<boolean>((resolve) => {
      const probe = connect(options.socket)
      probe.setTimeout(1000, () => {
        probe.destroy()
        resolve(false)
      })
      probe.once("connect", () => {
        probe.destroy()
        resolve(false)
      })
      // Bun 1.3 reports ENOENT for an abandoned Unix socket whose inode
      // still exists. The unchanged inode/type/owner check below fences it.
      probe.once("error", (cause: NodeJS.ErrnoException) =>
        resolve(cause.code === "ECONNREFUSED" || cause.code === "ENOENT"),
      )
    })
    const current = await lstat(options.socket)
    if (!abandoned || current.ino !== previous.ino || current.dev !== previous.dev)
      throw new Error("Executor socket already exists; inspect previous owner")
    await rm(options.socket)
  }
  const vcs = options.vcs
    ? await Vcs.Publisher.open(options.vcs, options.paths.home, options.vcsRefresh, [
        join(options.paths.projects, "Projects"),
      ])
    : undefined
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(options.socket, resolve)
  }).catch(async (cause) => {
    await vcs?.close()
    throw cause
  })
  const deliver = () =>
    delivery
      ?.tick()
      .catch(() =>
        console.error("Policy authority delivery requires inspection; no credential retransmission to the same boot"),
      )
  const deliveryTimer = delivery ? setInterval(deliver, 5000) : undefined
  void deliver()
  await chmod(options.socket, 0o600)
  return {
    close: async () => {
      if (deliveryTimer) clearInterval(deliveryTimer)
      await delivery?.close()
      await maintenance?.close()
      await vcs?.close()
      await Promise.all([...leases.keys()].map((run) => release(run)))
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
      await rm(options.socket, { force: true })
    },
  }
}

if (import.meta.main) {
  process.umask(0o077)
  const paths = Paths.resolvePositronicPaths()
  const projectsRoot = join(paths.projects, "Projects")
  const deploymentLedger = process.env.POSITRONIC_DEPLOYMENT_LEDGER_DIR
  const deploymentPublicKey = process.env.POSITRONIC_DEPLOYMENT_PUBLIC_KEY_FILE
  const deploymentControllerUnit = process.env.POSITRONIC_DEPLOYMENT_CONTROLLER_UNIT
  const deploymentConfigured = [deploymentLedger, deploymentPublicKey, deploymentControllerUnit].some(Boolean)
  if (deploymentConfigured && (!deploymentLedger || !deploymentPublicKey || !deploymentControllerUnit))
    throw new Error("deployment authority configuration is incomplete")
  const deploymentConfig = deploymentLedger && deploymentPublicKey && deploymentControllerUnit
    ? { ledger: deploymentLedger, publicKey: deploymentPublicKey, controllerUnit: deploymentControllerUnit }
    : undefined
  const deployment = deploymentConfig
    ? new DeploymentTransport.Service(
        deploymentConfig.ledger,
        await DeploymentTransport.loadPublicKey(deploymentConfig.publicKey),
        async () => {
          if (!/^[a-zA-Z0-9_.@:-]+\.service$/.test(deploymentConfig.controllerUnit))
            throw new DeploymentTransport.DeploymentError("deployment-unavailable")
          const systemctl = process.env.POSITRONIC_SYSTEMCTL ?? "/usr/bin/systemctl"
          if (!isAbsolute(systemctl)) throw new DeploymentTransport.DeploymentError("deployment-unavailable")
          const child = Bun.spawn([systemctl, "--user", "start", "--no-block", deploymentConfig.controllerUnit], {
            stdin: "ignore", stdout: "ignore", stderr: "ignore",
          })
          if (await child.exited !== 0) throw new DeploymentTransport.DeploymentError("deployment-unavailable")
        },
      )
    : undefined
  const executor = await startExecutor({
    socket: process.env.POSITRONIC_EXECUTOR_LISTEN!,
    token: (await readFile(process.env.POSITRONIC_EXECUTOR_TOKEN_FILE!, "utf8")).trim(),
    paths,
    commands: Schema.decodeUnknownSync(Schema.Array(Schema.Array(Schema.String)))(
      JSON.parse(await readFile(process.env.POSITRONIC_EXECUTOR_POLICY_FILE!, "utf8")),
    ),
    deployment,
    maintenance: process.env.POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE
      ? await MaintenanceJobs.loadPolicy(process.env.POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE, paths.home, paths)
      : undefined,
    maintenanceRefresh: process.env.POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE
      ? () => MaintenanceJobs.loadPolicy(process.env.POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE!, paths.home, paths)
      : undefined,
    policyAdministration:
      process.env.POSITRONIC_EXECUTOR_POLICY_ADMIN_DIRECTORY &&
      process.env.POSITRONIC_EXECUTOR_POLICY_AUTHORITY_PUBLIC_KEY_FILE
        ? {
            directory: process.env.POSITRONIC_EXECUTOR_POLICY_ADMIN_DIRECTORY,
            publicKey: await RuntimePolicy.loadPublicKey(
              process.env.POSITRONIC_EXECUTOR_POLICY_AUTHORITY_PUBLIC_KEY_FILE,
              process.env.POSITRONIC_EXECUTOR_POLICY_ADMIN_DIRECTORY,
            ),
            maintenanceFile: process.env.POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE,
            vcsFile: process.env.POSITRONIC_EXECUTOR_VCS_POLICY_FILE,
            ...(process.env.POSITRONIC_EXECUTOR_POLICY_AUTHORITY_CONTAINER &&
            process.env.POSITRONIC_EXECUTOR_POLICY_AUTHORITY_PRIVATE_KEY_FILE
              ? {
                  bootstrap: {
                    container: process.env.POSITRONIC_EXECUTOR_POLICY_AUTHORITY_CONTAINER,
                    keyFile: process.env.POSITRONIC_EXECUTOR_POLICY_AUTHORITY_PRIVATE_KEY_FILE,
                  },
                }
              : {}),
          }
        : undefined,
    vcs: process.env.POSITRONIC_EXECUTOR_VCS_POLICY_FILE
      ? await Vcs.loadPolicy(process.env.POSITRONIC_EXECUTOR_VCS_POLICY_FILE, paths.home, [projectsRoot], paths)
      : undefined,
    vcsRefresh: process.env.POSITRONIC_EXECUTOR_VCS_POLICY_FILE
      ? () => Vcs.loadPolicy(process.env.POSITRONIC_EXECUTOR_VCS_POLICY_FILE!, paths.home, [projectsRoot], paths)
      : undefined,
  })
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => {
      void executor.close().then(
        () => process.exit(0),
        () => process.exit(1),
      )
    })
}
