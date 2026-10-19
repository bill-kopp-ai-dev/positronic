import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { Effect, Schema } from "effect"

const execute = promisify(execFile)

export class DockerMcpCliError extends Schema.TaggedErrorClass<DockerMcpCliError>()("DockerMcpCliError", {
  reason: Schema.Literals(["unavailable", "timeout", "output-limit", "command-failed"]),
  command: Schema.Array(Schema.String),
  message: Schema.String,
}) {}

export interface Runner {
  readonly run: (args: readonly string[]) => Promise<string>
}

export class DockerMcpAdapter {
  constructor(private readonly runner: Runner = { run: runDocker }) {}

  run(args: readonly string[]): Effect.Effect<string, DockerMcpCliError> {
    const command = ["docker", "mcp", ...args]
    return Effect.tryPromise({
      try: () => this.runner.run(["mcp", ...args]),
      catch: (cause) => error(command, cause),
    })
  }

  available(): Effect.Effect<boolean, DockerMcpCliError> {
    return this.run(["--help"]).pipe(Effect.map((output) => /(?:Usage:\s+docker mcp\b|Docker MCP Gateway)/i.test(output)))
  }
  catalogList() { return this.run(["catalog", "list"]) }
  catalogListJson() { return this.run(["catalog", "list", "--format", "json"]) }
  catalogShow(reference: string) { return this.run(["catalog", "show", reference]) }
  catalogDigest(reference: string) { return this.run(["catalog", "show", reference, "--format", "json", "--yq", ".digest"]) }
  catalogServers(reference: string) { return this.run(["catalog", "server", "ls", reference]) }
  catalogServersJson(reference: string) { return this.run(["catalog", "server", "ls", reference, "--format", "json"]) }
  catalogInspect(reference: string, server: string) { return this.run(["catalog", "server", "inspect", reference, server, "--format", "json"]) }
  catalogPull(reference: string) { return this.run(["catalog", "pull", reference]) }
  profileList() { return this.run(["profile", "list"]) }
  profileListJson() { return this.run(["profile", "list", "--format", "json"]) }
  profileCreate(profile: string) { return this.run(["profile", "create", "--name", profile, "--id", profile]) }
  profileShow(profile: string) { return this.run(["profile", "show", profile]) }
  profileShowJson(profile: string) { return this.run(["profile", "show", profile, "--format", "json"]) }
  profileDelete(profile: string) { return this.run(["profile", "remove", profile]) }
  profileAdd(profile: string, uri: string) { return this.run(["profile", "server", "add", profile, "--server", uri]) }
  profileRemove(profile: string, server: string) { return this.run(["profile", "server", "remove", profile, "--name", server]) }
  profileDisableAll(profile: string, server: string) { return this.run(["profile", "tools", profile, "--disable-all", server]) }
  profileEnableTool(profile: string, server: string, tool: string) { return this.run(["profile", "tools", profile, "--enable", `${server}.${tool}`]) }
  profileDisableTool(profile: string, server: string, tool: string) { return this.run(["profile", "tools", profile, "--disable", `${server}.${tool}`]) }
}

async function runDocker(args: readonly string[]): Promise<string> {
  const result = await execute("docker", [...args], {
    timeout: 15_000,
    maxBuffer: 1024 * 1024,
    encoding: "utf8",
    killSignal: "SIGTERM",
  })
  return result.stdout
}

function error(command: string[], cause: unknown): DockerMcpCliError {
  const info = cause as { code?: string | number; killed?: boolean; message?: string; stderr?: string }
  const missing = `${info.message ?? ""}\n${info.stderr ?? ""}`
  const reason = info.code === "ENOENT" || /(?:not a docker command|unknown command: docker mcp)/i.test(missing)
    ? "unavailable"
    : info.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
      ? "output-limit"
      : info.killed
        ? "timeout"
        : "command-failed"
  // Docker stderr may contain credentials or command arguments. Never return it.
  return new DockerMcpCliError({ reason, command, message: `Docker MCP ${reason}` })
}

export * as Adapter from "./adapter"
