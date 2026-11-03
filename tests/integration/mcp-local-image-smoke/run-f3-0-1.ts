// F3.0.1 — fixture CI MCP local sem credenciais.
//
// Variante dedicada para o aceite F3.0.1 (antigo R9). Roda em HOME temporário
// isolado do operador, com a mesma imagem `positronic-mcp-local-smoke:latest`
// publicada pelo `run.ts` original, mas reutilizada em quatro installs
// distintas via manifests `local-image` e seleção de tool por env
// (`POSITRONIC_FIXTURE_TOOL` propagado pelo `ServerConfig.env`).
//
// Fronteira:
// - nenhum segredo copiado para o repositório;
// - rede `none`, sem registry OCI privado, sem mutação em HOME real;
// - as ferramentas expostas (`ping`, `khan_get_status`, `notes_get_status`,
//   `mail_get_status`) são stubs determinísticos da fixture, não provam os
//   clients HTTP nem os providers reais das imagens Percival;
// - o percurso TUI real (W.b/F3.0.1) permanece fora desta fixture e é
//   responsabilidade do operador.

import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Client } from "../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"
import { managedStdio } from "../../../packages/opencode/src/mcp/managed-stdio"
import { assertFixtureClean } from "./lifecycle"

import { Paths } from "../../../packages/positronic-projects/src/index"
import { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"
import { make } from "../../../packages/positronic-mcp-docker/src/service"
import { Effect } from "../../../packages/opencode/node_modules/effect/dist/index.js"

type ServerFixtureId = "agentmail" | "khan-calendar" | "deep-research" | "notes"

type ServerFixture = {
  readonly id: ServerFixtureId
  readonly displayName: string
  readonly description: string
  readonly tool: string
  readonly toolResult: string
}

const SERVERS: readonly ServerFixture[] = [
  {
    id: "agentmail",
    displayName: "AgentMail (F3.0.1 fixture)",
    description: "AgentMail deterministic fixture for F3.0.1",
    tool: "mail_get_status",
    toolResult: "agentmail-fixture-ok",
  },
  {
    id: "khan-calendar",
    displayName: "Khan Calendar (F3.0.1 fixture)",
    description: "Khan Calendar deterministic fixture for F3.0.1 (network: none)",
    tool: "khan_get_status",
    toolResult: "khan-calendar-fixture-ok",
  },
  {
    id: "deep-research",
    displayName: "Deep Research (F3.0.1 fixture)",
    description: "Deep Research deterministic fixture for F3.0.1",
    tool: "ping",
    toolResult: "pong",
  },
  {
    id: "notes",
    displayName: "Notes (F3.0.1 fixture)",
    description: "Notes deterministic fixture for F3.0.1 (discardable vault)",
    tool: "notes_get_status",
    toolResult: "notes-fixture-ok",
  },
]

async function docker(args: string[]): Promise<string> {
  const proc = Bun.spawn(["docker", ...args], { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, status] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (status !== 0) throw new Error(stderr.trim() || `docker ${args[0]} failed`)
  return stdout.trim()
}

const directory = dirname(import.meta.path)
const fixtureTag = `positronic-mcp-local-smoke-f3-0-1:${new Date().toISOString().replace(/[:.]/g, "-")}`
await docker(["build", "--pull=false", "-t", fixtureTag, directory])
const imageId = await docker(["image", "inspect", fixtureTag, "--format", "{{.Id}}"])

const root = await mkdtemp(join(tmpdir(), "positronic-mcp-f3-0-1-"))
const home = join(root, "home")
const firstProject = join(root, "Projects", "first")
const secondProject = join(root, "Projects", "second")
const notesVault = join(root, "fixtures", "notes-vault")

for (const project of [firstProject, secondProject]) {
  await mkdir(join(project, ".positronic"), { recursive: true })
  await writeFile(join(project, ".positronic", "project.json"), "{}")
}
await mkdir(notesVault, { recursive: true })

const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: root })
const managed = new ManagedServers(paths)
await managed.authorizeLocalImage(imageId, 0)

type InstallOutcome = {
  id: ServerFixtureId
  tool: string
  allowed: boolean
  called: boolean
  result?: string
  removed: boolean
  errors: string[]
}

const outcomes: InstallOutcome[] = []
let runIndex = 0

for (const fixture of SERVERS) {
  runIndex += 1
  const id = `f3-0-1-${fixture.id}-${runIndex}`

  // Kahn Calendar: provider atual confinado a `network: none`, sem dependência
  // externa. As demais mantêm o mesmo alvo da fixture para preservar a
  // cobertura nominal dos quatro IDs no broker.
  const mounts = fixture.id === "notes" ? [{ source: notesVault, target: "/vault", readonly: false }] : []

  const outcome: InstallOutcome = {
    id: fixture.id,
    tool: fixture.tool,
    allowed: false,
    called: false,
    removed: false,
    errors: [],
  }
  await (async () => {
    const installed = await managed.install({
      id,
      displayName: fixture.displayName,
      description: fixture.description,
      version: "f3-0-1",
      scope: "local",
      source: { type: "local-image", imageId },
    })
    if (installed.activated) throw new Error(`${id} should be installed but not yet activated`)

    const preview = await managed.previewTransition({
      id: installed.id,
      targetScope: "local",
      expectedServerRevision: installed.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(firstProject), projectRoot: firstProject }],
      activateWhenReady: false,
      saveDisabledDraft: true,
    })
    if (preview.blockers.length) throw new Error(`${id}: ${preview.blockers.join("; ")}`)

    const applied = await managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID())

    // A configuração precisa ser persistida explicitamente para propagar
    // `env.POSITRONIC_FIXTURE_TOOL` ao container — o `preview` inicial não tem
    // um `basis` (server novo) e portanto não grava config. A revisão atual do
    // config é `0` porque o `applyTransition` acima não chegou a escrever um
    // config de fato para o destino (apenas o snapshot em `manifest`).
    const configInput = {
      network: "none" as const,
      mounts,
      env: { POSITRONIC_FIXTURE_TOOL: fixture.tool },
      allowedTools: [fixture.tool],
    }
    await managed.saveConfig(installed.id, firstProject, configInput, 0)
    await managed.activate(installed.id, true, applied.server.revision)

    // Garantir isolamento entre projetos locais: `secondProject` permanece
    // sem visibilidade do servidor recém-instalado.
    if (Object.keys(await managed.effective(secondProject)).length) {
      throw new Error(`${id} leaked into the unassigned project`)
    }

    const command = (await Effect.runPromise(make(paths).activeConfigs(firstProject)))[id]?.command
    if (!command || !command.includes("--pull=never") || command.at(-1) !== imageId) {
      throw new Error(`${id}: local-image command is not pinned`)
    }

    const client = new Client({ name: "positronic-fixture-f3-0-1", version: "f3-0-1" })
    const transport = managedStdio({ command: command[0]!, args: [...command.slice(1)] }, managed)
    try {
      await client.connect(transport)
      const listed = await client.listTools()
      const toolNames = listed.tools.map((tool) => tool.name)
      if (!toolNames.includes(fixture.tool)) {
        throw new Error(`${id}: tool discovery missing ${fixture.tool}; tools=${toolNames.join(",")}`)
      }

      await managed.authorize(firstProject, installed.id, fixture.tool)
      outcome.allowed = true
      const result = await client.callTool({ name: fixture.tool, arguments: {} })
      outcome.called = true
      const text = result.content[0]
      if (text?.type !== "text" || text.text !== fixture.toolResult) {
        throw new Error(`${id}: unexpected tool result ${JSON.stringify(result.content)}`)
      }
      outcome.result = fixture.toolResult
    } finally {
      await client.close().finally(() => transport.close())
    }
  })().catch((cause) => outcome.errors.push(cause instanceof Error ? cause.message : String(cause)))
  await managed
    .inspect(id)
    .then(async (current) => {
      await managed.delete(id, current.revision, id)
      outcome.removed = true
    })
    .catch(() => outcome.errors.push("Installation cleanup failed; retain fixture HOME"))
  outcomes.push(outcome)
}
const cleanup = await assertFixtureClean(managed, home).catch((cause) => ({ error: cause.message }))
const success =
  outcomes.every((outcome) => outcome.removed && outcome.called && !outcome.errors.length) && !("error" in cleanup)
if (success && process.env.POSITRONIC_MCP_SMOKE_KEEP !== "1") await rm(root, { recursive: true, force: true })
if (!success) process.exitCode = 1

console.log(
  JSON.stringify(
    {
      fixtureTag,
      imageId,
      backend: "local-image",
      cleanup,
      success,
      ...(!success ? { retainedSmokeDirectory: root } : {}),
      runs: outcomes,
    },
    null,
    2,
  ),
)
