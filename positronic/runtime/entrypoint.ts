import { isAbsolute, join, normalize } from "node:path"
import { lstat } from "node:fs/promises"
import { password, port, providers, secret } from "./common"

const product = join(import.meta.dir, "..")
const args = process.argv.slice(2)
const mode = args[0] ?? "server"

async function main() {
  // These branches must work on a read-only filesystem, without importing core.
  if (["version", "--version", "-v"].includes(mode)) {
    const metadata = await Bun.file(join(product, "build.json")).json()
    console.log(args.includes("--json") ? JSON.stringify(metadata) : `positronic ${metadata.version}`)
    return
  }
  const command = mode === "cli" ? args.slice(1) : args
  if (command[0] === "upgrade") {
    console.error("positronic: internal upgrade disabled; replace the OCI image externally by digest")
    process.exitCode = 69
    return
  }

  const home = absolute(process.env.HOME ?? "/home/positronic")
  const root = absolute(process.env.POSITRONIC_HOME ?? join(home, ".positronic"))
  absolute(process.env.POSITRONIC_PROJECTS ?? home)
  const environment: NodeJS.ProcessEnv = { ...process.env, HOME: home, POSITRONIC_HOME: root }
  for (const kind of ["DATA", "CONFIG", "STATE", "CACHE"] as const) {
    environment[`POSITRONIC_EDITOR_XDG_${kind}_HOME`] ??=
      process.env[`XDG_${kind}_HOME`] ??
      join(home, kind === "DATA" ? ".local/share" : kind === "STATE" ? ".local/state" : `.${kind.toLowerCase()}`)
    environment[`XDG_${kind}_HOME`] = join(root, "runtime", kind.toLowerCase())
  }
  environment.TMPDIR = absolute(process.env.TMPDIR ?? join(root, "runtime/tmp"))
  environment.POSITRONIC_CLI = join(product, "bin/positronic")
  environment.POSITRONIC_PROJECT_TEMPLATES_DIR = absolute(
    process.env.POSITRONIC_PROJECT_TEMPLATES_DIR ?? join(product, "share/templates/project"),
  )
  environment.POSITRONIC_SKILL_ASSETS_DIR = join(product, "share/templates/global-skills")
  environment.POSITRONIC_SEED_HELPER = join(product, "bin/positronic-seed")
  environment.OPENCODE_DISABLE_AUTOUPDATE = "true"
  environment.POSITRONIC_IMMUTABLE_RUNTIME = "true"

  // A client uses the server's image and private credential, and never seeds
  // HOME or starts another server while attaching.
  if (mode === "attach") {
    environment.OPENCODE_SERVER_PASSWORD = password()
    if (!process.execve) throw new Error("Bun execve is unavailable")
    process.execve(join(product, "bin/opencode"), [join(product, "bin/opencode"), ...args], environment)
  }

  // Validate secrets before touching HOME. Only these providers have a mapping.
  const provider = process.env.POSITRONIC_INFERENCE_PROVIDER
  if (provider !== undefined) {
    if (!Object.hasOwn(providers, provider)) throw new Error("unsupported inference provider")
    const variable = providers[provider as keyof typeof providers]
    environment[variable] = secret(
      variable,
      process.env.POSITRONIC_INFERENCE_API_KEY_FILE ?? "/run/secrets/inference_api_key",
    )
  } else if (process.env.POSITRONIC_INFERENCE_API_KEY_FILE) throw new Error("inference provider required")

  const service = mode === "server" || mode === "serve" || (mode === "cli" && command[0] === "serve")
  const serviceArgs = mode === "cli" ? command.slice(1) : args.slice(1)
  if (service) {
    if (environment.POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD !== undefined)
      environment.POSITRONIC_RUNTIME_POLICY_AUTHORITY_PID = String(process.pid)
    environment.OPENCODE_SERVER_PASSWORD = password()
    // Docker's health command gets the container environment, not our child's.
    if (serviceArgs.some((arg) => /^--(port|hostname|mdns)(=|$)/.test(arg))) {
      throw new Error("use POSITRONIC_SERVER_PORT; service hostname is 0.0.0.0")
    }
    port()
  }

  const manifest = (await Bun.file(join(product, "assets.json")).json()) as {
    source: string
    target?: string
    sha256: string
  }[]
  const assets = await Promise.all(
    manifest.map(async (entry) => {
      const bytes = await Bun.file(join(product, entry.source)).arrayBuffer()
      if (!bytes.byteLength) throw new Error("product asset is empty")
      if (new Bun.CryptoHasher("sha256").update(bytes).digest("hex") !== entry.sha256) {
        throw new Error("product asset checksum mismatch")
      }
      return { ...entry, bytes }
    }),
  )
  for (const name of ["PROJECT.md", "policy.json", "project.json", ".gitignore", "AGENTS.template.md"]) {
    if (!(await Bun.file(join(environment.POSITRONIC_PROJECT_TEMPLATES_DIR, name)).text()).trim()) {
      throw new Error("project template is empty")
    }
  }
  process.umask(0o077)
  // HOME with legacy data requires a separate, explicit compatibility gate.
  for (const legacy of ["JOURNAL.md", "journals/global/JOURNAL.md"]) {
    if (
      await lstat(join(root, legacy)).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined
        throw error
      })
    )
      throw new Error("legacy HOME requires G2 preflight")
  }
  for (const name of ["config", "config.json", "opencode.json"]) {
    if (
      await lstat(join(root, "runtime/config/opencode", name)).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined
        throw error
      })
    )
      throw new Error("alternate or legacy global config requires explicit consolidation")
  }
  const directories = [
    "",
    "identity/versions",
    "journals/global",
    "global-skills",
    ...["data", "config/opencode", "state", "cache", "tmp"].map((name) => `runtime/${name}`),
  ]
  for (const directory of directories) {
    seed(home, join(root, directory), "-")
  }
  for (const asset of assets) {
    if (asset.target) seed(home, root, asset.target, asset.bytes)
  }
  const effective = Bun.file(join(root, "runtime/config/opencode/opencode.jsonc"))
  // Syntax/schema validation belongs to the real strict config reader. It must
  // never be replaced with a corrective write over an operator's config.
  if (!(await effective.exists())) throw new Error("global configuration missing")
  environment.OPENCODE_CONFIG ??= effective.name

  const forwarded = service
    ? ["serve", "--hostname", "0.0.0.0", "--port", port(), ...serviceArgs]
    : mode === "run"
      ? args.slice(1)
      : command
  const authorityKey = service ? process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE : undefined
  if (authorityKey) {
    const launcher = join(product, "bin/positronic-deployment-authority-launch")
    const executable = join(product, "bin/opencode")
    process.execve(
      launcher,
      [launcher, "--key", absolute(authorityKey), "--", executable, ...forwarded],
      environment,
    )
  }
  // exec preserves terminal, signals and exact CLI status; --init reaps children.
  if (!process.execve) throw new Error("Bun execve is unavailable")
  process.execve(join(product, "bin/opencode"), [join(product, "bin/opencode"), ...forwarded], environment)
}

function absolute(value: string) {
  if (!isAbsolute(value) || normalize(value) !== value || value.split("/").includes("..")) {
    throw new Error("paths must be canonical and absolute")
  }
  return value
}

function seed(home: string, root: string, target: string, bytes?: ArrayBuffer) {
  const result = Bun.spawnSync([join(product, "bin/positronic-seed"), home, root, target], {
    stdin: bytes ? new Uint8Array(bytes) : new Uint8Array(),
    stdout: "pipe",
    stderr: "inherit",
  })
  if (result.exitCode !== 0) {
    console.error("positronic: seed incomplete; runtime was not started")
    process.exit(73)
  }
}

await main().catch((error: unknown) => {
  // Never print arbitrary filesystem errors, JSON payloads or secret bytes.
  const safe =
    error instanceof Error && !Object.hasOwn(error, "code") ? error.message : "cannot access a required path or secret"
  console.error(`positronic: preflight failed: ${safe}; runtime was not started`)
  process.exitCode = 78
})
