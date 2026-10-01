import { Effect } from "effect"
import { ContainerInfo, McpDockerError, type Manifest } from "./schema"

export interface DockerRunner {
  readonly run: (args: readonly string[]) => Promise<string>
}

export class ContainerBroker {
  constructor(private readonly runner: DockerRunner = dockerRunner) {}

  pull(manifest: Manifest): Effect.Effect<{ imageID: string }, McpDockerError> {
    const self = this
    return Effect.gen(function* () {
      yield* self.run(["pull", manifest.runtime.image])
      const imageID = yield* self.run(["image", "inspect", "--format", "{{.Id}}", manifest.runtime.image])
      return { imageID }
    })
  }

  up(manifest: Manifest): Effect.Effect<ContainerInfo, McpDockerError> {
    const name = `positronic-mcp-${manifest.id}-${crypto.randomUUID().slice(0, 8)}`
    return this.run([
      "run",
      "--pull=never",
      "--detach",
      "--rm",
      "--init",
      "--name",
      name,
      "--label",
      `positronic.mcp=${manifest.id}`,
      ...dockerArguments(manifest),
      manifest.runtime.image,
    ]).pipe(Effect.map((id) => ({ id, manifestID: manifest.id, image: manifest.runtime.image, status: "running", names: [name] })))
  }

  down(containerID: string): Effect.Effect<void, McpDockerError> {
    return this.owned(containerID).pipe(Effect.flatMap(() => this.run(["rm", "--force", containerID])), Effect.asVoid)
  }

  logs(containerID: string, tail = 200): Effect.Effect<string, McpDockerError> {
    if (!Number.isInteger(tail) || tail < 0 || tail > 1000) {
      return Effect.fail(new McpDockerError({ reason: "docker", message: "log tail must be an integer from 0 to 1000" }))
    }
    return this.owned(containerID).pipe(Effect.flatMap(() => this.run(["logs", "--tail", String(tail), containerID])))
  }

  list(): Effect.Effect<readonly ContainerInfo[], McpDockerError> {
    return this.run(["ps", "--filter", "label=positronic.mcp", "--format", "{{json .}}"]).pipe(
      Effect.flatMap((output) =>
        Effect.try({
          try: () =>
            output
              .split("\n")
              .filter(Boolean)
              .map((line) => JSON.parse(line) as { ID: string; Image: string; Status: string; Names: string; Labels: string })
              .map((container) => ({
                id: container.ID,
                manifestID: label(container.Labels, "positronic.mcp") ?? "unknown",
                image: container.Image,
                status: container.Status,
                names: container.Names.split(",").filter(Boolean),
              })),
          catch: (cause) => new McpDockerError({ reason: "docker", message: `invalid docker ps response: ${message(cause)}` }),
        }),
      ),
    )
  }

  command(manifest: Manifest): readonly string[] {
    return ["run", "--pull=never", "--rm", "--init", "--interactive", ...dockerArguments(manifest), manifest.runtime.image]
  }

  private run(args: readonly string[]): Effect.Effect<string, McpDockerError> {
    return Effect.tryPromise({
      try: () => this.runner.run(args),
      catch: (cause) => new McpDockerError({ reason: "docker", message: message(cause) }),
    }).pipe(Effect.map((output) => output.trim()))
  }

  private owned(containerID: string): Effect.Effect<void, McpDockerError> {
    if (!containerID.trim()) return Effect.fail(new McpDockerError({ reason: "docker", message: "container id must not be empty" }))
    return this.list().pipe(
      Effect.flatMap((containers) =>
        containers.some((container) => container.id === containerID)
          ? Effect.void
          : Effect.fail(new McpDockerError({ reason: "not-found", message: `broker-owned container not found: ${containerID}` })),
      ),
    )
  }
}

function dockerArguments(manifest: Manifest): string[] {
  return [
    "--network",
    manifest.network ?? "bridge",
    ...(manifest.mounts?.flatMap((mount) => ["--mount", `type=bind,src=${mount.source},dst=${mount.target}${mount.readonly ? ",readonly" : ""}`]) ?? []),
    ...(manifest.secrets?.flatMap((secret) => ["--env", secret.envName]) ?? []),
  ]
}

function label(labels: string, name: string): string | undefined {
  return labels.split(",").find((label) => label.startsWith(`${name}=`))?.slice(name.length + 1)
}

const dockerRunner: DockerRunner = {
  run: async (args) => {
    const process = Bun.spawn(["docker", ...args], { stdout: "pipe", stderr: "pipe" })
    const [stdout, stderr, code] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text(), process.exited])
    if (code !== 0) throw new Error(stderr.trim() || `docker ${args[0]} exited with status ${code}`)
    return stdout
  },
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * as Broker from "./broker"
