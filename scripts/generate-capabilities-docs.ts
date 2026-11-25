import { join, relative, resolve } from "node:path"

type Capability = {
  readonly name: string
  readonly description: string
  readonly invoker: string
  readonly input: string
  readonly output: string
  readonly example: string
  readonly adr: string
}

const repositoryRoot = resolve(import.meta.dir, "..")
const outputDirectory = join(repositoryRoot, "docs", "capabilities")
const check = Bun.argv.includes("--check")

const sources = [
  {
    file: "packages/positronic-projects/src/registry.ts",
    slug: "project",
    owner: "@positronic/projects",
    title: "Project registry capabilities",
    appendix:
      "\n\n### Seleção por sessão e apresentação do operador\n\nA seleção do operador (`project.open`/`project.close`) é distinta do vínculo efetivo de uma sessão. A TUI usa `GET /experimental/positronic/sessions/:sessionID/project` para ler o estado autoritativo e `POST` para selecionar uma cápsula ou fechar explicitamente em `global`, sempre com `requestID` estável e `expectedRevision`. A troca preserva o mesmo `sessionID` e histórico, atualiza `location`, `projectID`, subpath e revisão atomicamente, e só confirma o Journal depois do commit.\n\n`/project-open <name|key|path>` mantém o input quando a seleção falha; reporta `session-busy`, conflito de revisão, `project-not-found`, `project-unavailable`, `registry-unavailable` ou falha de persistência sem inventar sucesso. No Navigator originado do Chat, Enter confirma primeiro o placement da sessão e só depois abre o mesmo projeto na seleção global do operador; falha posterior é resultado parcial. Na Home do Navigator, a abertura global confirmada precede o destino local da próxima sessão. `/project-close` torna a localização global explícita na conversa e limpa apenas o destino local na Home, sem apagar a seleção global. Na Home, o destino é apenas a seleção da próxima sessão até a criação; no Chat, o indicador consulta o vínculo da sessão atual. Respostas perdidas de placement são reconciliadas pelo recibo; resposta perdida da abertura global é reconciliada pela seleção efetiva antes de reenvio, e respostas atrasadas de outro chat são descartadas.\n\nA resolução de localização usa a cápsula registrada e `ProjectV2`, inclusive worktrees válidos; cápsula removida, symlink, path fora do registry ou identidade divergente resulta em indisponibilidade explícita, sem fallback para outro projeto. Selecionar uma sessão não amplia grants, não transfere sockets a MCPs e não altera a seleção de outra sessão.\n",
  },
  {
    file: "packages/positronic-journal/src/service.ts",
    slug: "journal",
    owner: "@positronic/journal",
    title: "Project journal capabilities",
    // Preserve the existing Navigator guidance through generation.
    appendix:
      "\n\n### Apresentação do Navigator (UX, 2026-10-16)\n\nO `/journal-navigator` apresenta conteúdo Markdown somente leitura antes dos\nmetadados, com abas Content (`[`), Activity (`]`), Technical (`i`) e OKF (`o`).\nO filtro `Needs review` corresponde a `Pending Review`; a frase MOVE conserva\no destino canônico. `Ctrl+U` limpa a busca; Enter/Esc ao sair da edição a mantêm.\nFormulários usam Tab/Shift+Tab para foco e setas para valores. Layout adaptável,\ncontagens da consulta e saúde estruturada preservam autorização, paginação,\nCAS, confirmação digitada e a releitura entre Restore e qualquer efeito posterior.\nVer [guia de operação e keymap](../guides/JOURNAL_MAINTENANCE.md#journal-navigator) e\n[evidências de UX](../../positronic/docs/plans/closed/POSITRONIC_JOURNAL_NAVIGATOR_UX_EXECUTION_REPORT.md).\n\n\n### Qualidade limitada e erros (0026/0027)\n\nAppend/update retornam `contentAssessment` opcional (compatível com registros\nantigos): `no-signal|review-required`, regra `journal-quality-v1`, campos\n`body|description` e `factualVerification=not-assessed`. Suspeitas geram revisão\n`unsupported/pending` atômica e bloqueiam projeção. Um update não resolve\nrevisões automaticamente. Erros das tools mostram reason/código conhecido e\norientação, sem payload/token. Handles são copiados literalmente; retries\npreservam o payload. Ver plano de remediação 0026–0028 para evidências.\n",
    namespace: "experimental.positronic.project.journal",
    runtimeStatus:
      "Private OKF foundation (POSITRONIC_JOURNAL_OKF=1), ADRs 0023–0027. JournalAccess owns authenticated actor/session/target/policy resolution; transport inputs never supply principals or runtime delegations. Content append/update and factual synthesis require agent authority. Dream append and maintenance actions use bounded server-created delegations. The durable Memory bridge and publication/retraction barrier preserve source identity and current authorization. J-15 provides reversible lifecycle/archive/restore and compaction; semantic synthesis still requires review. J-16 coordinates due tasks on the existing Heartbeat, validates budgets and measures administrator-only disk coverage; Journal quota remains 16 MiB/bundle and 64 MiB total, while Memory/shared SQLite are observed separately. Physical purge/generation collection is disabled pending operational retention policy. G2 and production activation remain gated; no real HOME is converted automatically.",
  },
  {
    file: "packages/positronic-goal/src/service.ts",
    slug: "goal",
    owner: "@positronic/goal",
    title: "Session goal capabilities",
  },
  {
    file: "packages/positronic-schedule/src/service.ts",
    slug: "schedule",
    owner: "@positronic/schedule",
    title: "Durable schedule capabilities",
  },
  {
    file: "packages/positronic-heartbeat/src/service.ts",
    companions: [
      "packages/opencode/src/positronic/journal/dream-journal.ts",
      "packages/opencode/src/positronic/journal/maintenance-runtime.ts",
    ],
    slug: "heartbeat",
    owner: "@positronic/heartbeat",
    title: "Global heartbeat capabilities",
    namespace: "experimental.positronic.heartbeat",
    runtimeStatus:
      "One global Heartbeat definition/session per HOME. The opt-in journalize-dream task runs within that dispatcher, with explicit source-session delegation, durable completion reservations/claims/checkpoints and idempotent Journal append. Local operator CLI configures the task; public HTTP Heartbeat set/pause/resume semantics are unchanged. Dream remains independently opt-in. J-16 adds disabled-by-default daily maintenance and weekly compaction review on the same admitted Heartbeat, per-source durable dry-runs/reports, action-scoped operator delegations and effective-cadence status. Compaction proposals remain pending-agent; retention preserves originals and Memory usage is observed separately from enforced Journal quota (ADR 0027).",
  },
  {
    file: "packages/positronic-policy-hierarchy/src/service.ts",
    slug: "policy",
    owner: "@positronic/policy-hierarchy",
    title: "Scoped permission capabilities",
  },
  {
    file: "packages/positronic-mcp-docker/src/service.ts",
    companions: ["packages/opencode/src/positronic/runtime/access.ts"],
    slug: "mcp-docker",
    owner: "@positronic/mcp-docker",
    title: "Positronic MCP capabilities",
    runtimeStatus:
      "The product server composes MCP discovery and execution through the canonical Session V2 registry, including durable error content. Automated regressions cover Location and Global/Local isolation, schema validation, permissions and revocation, lifecycle, cancellation, deadlines and durable continuation using real MCP fixtures and a simulated provider. The managed fixture substitutes image inspection and OCI launch; it does not qualify a container image. Required MCP tasks are refused. See [Stage-2 §31](../../positronic/docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#31-a-007-e3--regressões-automatizadas-2026-11-04) and [ADR 0042](../../positronic/docs/decisions/0042-mcp-skills.md). A real MiniMax-M2.5 Session V2 called the qualified Calendar image through managed stdio, persisted its status result and continued with that result; this qualifies khan_get_status only. FastMCP boolean result-envelope annotations are supported without relaxing unknown-keyword rejection. The Docker deployment qualified in November 2026 used Docker CLI/Buildx/Compose through the Engine Unix socket. [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md) establishes a native agent as the target. The [archived Plan 3](../../positronic/docs/plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) records fixture results and limits for native MCP and the host bridge. The [Plan 13 record](../../positronic/docs/plans/closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução) records the installed native release observed on 2026-11-25 and degraded readiness for two MCP servers. Identify the effective deployment before operating it. Managed MCP servers remain containerized and do not receive the socket. Percival retains its own Docker infrastructure. See [ADR 0055](../../positronic/docs/decisions/0055-trusted-host-docker-access.md), the [P7/P8 record](../../positronic/docs/plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md), and [Stage-2 §32](../../positronic/docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#32-a-007-e4--llm-real-e-mcp-real-2026-11-04). Skill source, package asset and installed HOME copy are distinct: seeding preserves existing content; reviewed upgrades use a diff/hash, backup and stale-preview check. Direct Docker shell work uses the selected Engine; host recipes apply only to managed maintenance.",
    appendix:
      "\n\n### Manutenção gerenciada de imagens (0028)\n\nO CLI `positronic mcp maintenance` expõe capabilities, submit, status, cancel,\nauthorize e remove pela ponte privada. Receitas host fixam projeto, paths,\nDockerfile, plataforma, argumentos e limites. Jobs capturam snapshot, image ID\ne hashes de scan/SBOM; retry usa a mesma identidade e nunca repete mutação\napós restart incerto. O gestor preserva CAS e ownership para imagem, perfis,\nativação e rollback. Imagens derivadas de recibos concluídos podem executar\nsomente com o template host do servidor aprovado. Grants são opt-in; a ponte\nnão oferece shell/argv genérico. O acesso geral do agente ao Engine é regido\npela ADR 0055; integração nativa e continuidade da ponte dependem de qualificação\nconforme ADR 0057. Contrato e limites em ADR 0054; resultados no plano 0026–0028.\n\n### Publicação VCS (0031)\n\nO CLI `positronic mcp vcs` usa policy host independente de receitas Docker,\ncom refs exatas existentes, commits FF, CAS, hooks isolados sem secrets e\nrecibos duráveis imutáveis. Status observa o remoto; retries e reconciliação\nnão repetem efeitos incertos. SSH fica no host. A implementação é opt-in e\nD1 foi aprovada com FF obrigatório; a qualificação está no [plano 0031](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md);\na presença da API não afirma implantação. Contrato em ADR 0054.\n\n`vcs_preflight` e `positronic mcp vcs preflight` consultam requisitos do commit\nalvo e do host sem executar checks ou sondar o remoto. `ready` não garante\npublicação. A leitura exige grant e permissão por projeto/repositório/ref;\nexecutor antigo pode não oferecer a operação. `runtime_policy_get` expõe\n`checksSummary` e alternativas selecionáveis sem alterar policy. Falhas\nduráveis preservam diagnósticos opcionais e são recuperadas pelo pedido original.\nEvidência e limites no [plano VCS](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md).\n\n### Diagnóstico e policy do executor (0032)\n\nTools `runtime_policy_get`, `runtime_policy_update` e `runtime_policy_operation`\ne CLI `positronic mcp policy` compartilham o backend host. Autorização Ed25519\nvincula decisão do servidor ao escopo e payload; token da ponte não concede\nescrita. Revisão, backup, recibo e recarga protegem concorrência e recuperação.\nA skill `runtime-policy-management` orienta o uso e preserva personalizações.\nDiagnóstico de stderr publica somente classificações constantes; jobs exibem\nsnapshot seguro da receita e VCS mantém dry-runs consultáveis após restart.\nConfiguração da autoridade, limites e implantação na ADR 0054 e no [plano 0032](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md).\n\n### Referências locais de build (0033)\n\nBuild novo nomeia automaticamente sua saída e publica `imageName`, `imageId`,\n`configDigest`, `manifestDigest`, `manifestMediaType`, `localReference` e\n`imageResolution`. `imageId` é a identidade do Engine; no containerd atual pode\nser o manifesto. Só `localReference` com resolução `verified` deve alimentar\noutro build. Metadata bruta/labels/env não cruzam a ponte. Descoberta anuncia\n`imageReferences` para o suporte novo; anúncio não sonda Engine. Ausência em\nexecutor antigo significa capacidade desconhecida. Recibos antigos usam\n`legacy`, scans existentes usam `not-applicable`.\n\nDeclare IDs produtores em `operations.image.localBases` do projeto registrado\n(ou receita host estática), use seus `localReference` literais em FROM/COPY e\nconsulte `runtime_capabilities(refresh: true)` antes de submeter. O recibo\nconsumidor congela bases e scan/SBOM/gate; bases pertencem ao mesmo projeto e\no gate produtor deve ter imposto todas as severidades exigidas. Modo local\naceita apenas a gramática documentada na [§7 do plano 0033](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md#7-contrato-fixado-na-p0).\nBase ausente/divergente gera `base-unavailable`, sem inferir isso de stderr de\nregistry. Não copie imageId para manifestDigest nem faça tag manual no host.\n\n`image_remove`/CLI remove somente a referência própria elegível e retorna\n`referenceRemoved` e `contentRemoved`, que podem diferir para conteúdo com\noutras tags. O resultado fica em `image_job.removal`. Estado incerto é observado\npelo mesmo pedido, sem repetir o efeito. Dependências admitidas/ativas e\nproteções existentes bloqueiam remoção; histórico não cria lease eterno.\n\nReceitas estáticas administram `localBases` pela mesma tool/CLI assinada de\npolicy, no escopo do projeto, com revisão e reset; defaults globais recusam\nIDs de jobs. Campos pertencentes ao projeto não aceitam override duplicado.\n",
  },
  {
    file: "packages/positronic-skill-workshop/src/service.ts",
    slug: "workshop",
    owner: "@positronic/skill-workshop",
    title: "Skills Workshop capabilities",
  },
  {
    file: "packages/opencode/src/positronic/memory/access.ts",
    companions: [
      "packages/positronic-memory-graphify/src/service.ts",
      "packages/opencode/src/positronic/memory/graph-operations.ts",
      "packages/opencode/src/positronic/memory/runtime.ts",
      "packages/opencode/src/positronic/memory/recall.ts",
    ],
    slug: "memory",
    owner: "opencode MemoryAccess",
    title: "Global Memory capabilities",
    runtimeStatus:
      "MG6: global Memory is the runtime contract. Graphify is the default and SQLite is explicit; storage belongs to server HOME. Legacy project graphs/checkpoints are not discovered or imported. Application reads/writes use server-authorized global MemoryAccess; durable graph updates are exposed through Dream and global operation surfaces. Full validation is recorded in the MG6 report.",
    appendix:
      "\n\n### Proveniência e qualidade (0026)\n\n`origin.resolution=verified` identifica origem resolvida;\n`validity=valid` identifica evidência ativa. Não são verificação factual nem\nconfiança linguística. A identidade persistida permanece compatível. Notas\nJournal inelegíveis por revisão são suprimidas duravelmente no outbox, com\nretração posterior da projeção anterior e recuperação após falha do backend.\n",
  },
  {
    file: "packages/opencode/src/dream.ts",
    companions: ["packages/opencode/src/positronic/memory/dream-review.ts"],
    slug: "dream",
    owner: "opencode Dream System",
    title: "Dream System capabilities",
    runtimeStatus:
      "MG6: Dream and its coordinator are global per server HOME. Source collection is authorized and bounded; legacy project checkpoints are not imported. Full validation is recorded in the MG6 report.",
  },
  {
    file: "packages/positronic-global-agent/src/service.ts",
    slug: "agent",
    namespace: "experimental.positronic.agent",
    owner: "@positronic/global-agent",
    title: "Global Agent capabilities",
    runtimeStatus:
      "Agent Harness TUI reads/edits AGENTS, SOUL and USER through the server. Writes require the trusted local host channel (including host plugins); HTTP attach is read only. SHA-256 CAS, exact snapshots and a cross-process HOME lock protect cooperative writers. Context reloads each turn with unchanged budgets.",
  },
] as const

const documents = await Promise.all(
  sources.map(async (source) => {
    const path = join(import.meta.dir, "..", source.file)
    const capabilities = [
      ...parseCapabilities(await Bun.file(path).text(), source.file),
      ...("companions" in source
        ? (
            await Promise.all(
              source.companions.map(async (file) =>
                parseCapabilities(await Bun.file(join(import.meta.dir, "..", file)).text(), file),
              ),
            )
          ).flat()
        : []),
    ]
    return {
      path: join(outputDirectory, `${source.slug}.md`),
      content: renderCapabilityDocument(source, capabilities),
      capabilities,
    }
  }),
)

const allCapabilities = documents.flatMap((document) => document.capabilities)
const outputs = [
  ...documents,
  {
    path: join(outputDirectory, "README.md"),
    content: renderIndex(allCapabilities),
  },
]

const stale = await Promise.all(
  outputs.map(async (output) => {
    const current = await Bun.file(output.path)
      .text()
      .catch(() => undefined)
    return current === output.content ? undefined : output.path
  }),
)
const changed = stale.filter((path): path is string => path !== undefined)

if (check) {
  if (changed.length === 0) process.exit(0)
  console.error(
    `Capability documentation is stale:\n${changed.map((path) => `- ${relative(repositoryRoot, path)}`).join("\n")}`,
  )
  process.exit(1)
}

await Promise.all(outputs.map((output) => Bun.write(output.path, output.content)))

function parseCapabilities(source: string, filename: string): readonly Capability[] {
  const comments = [...source.matchAll(/\/\*\*([\s\S]*?)\*\/\s*readonly\s+\w+/g)]
  const capabilities = comments.flatMap((match) => {
    const lines = match[1].split("\n").map((line) => line.replace(/^\s*\*\s?/, "").trim())
    const tags = new Map(
      lines.flatMap((line) => {
        const tag = line.match(/^@(capability|invoker|input|output|example|adr)\s+(.+)$/)
        return tag ? [[tag[1], tag[2]]] : []
      }),
    )
    if (!tags.has("capability")) return []
    const required = ["capability", "invoker", "input", "output", "example", "adr"] as const
    const missing = required.filter((tag) => !tags.has(tag))
    if (missing.length > 0) {
      throw new Error(`${filename}: ${tags.get("capability")} is missing @${missing.join(", @")}`)
    }
    return [
      {
        name: tags.get("capability")!,
        description: lines.filter((line) => line !== "" && !line.startsWith("@")).join(" "),
        invoker: tags.get("invoker")!,
        input: tags.get("input")!,
        output: tags.get("output")!,
        example: tags.get("example")!,
        adr: tags.get("adr")!,
      },
    ]
  })
  const duplicates = capabilities.filter(
    (capability, index) => capabilities.findIndex((item) => item.name === capability.name) !== index,
  )
  if (duplicates.length > 0) throw new Error(`${filename}: duplicate capability ${duplicates[0].name}`)
  return capabilities
}

function renderCapabilityDocument(source: (typeof sources)[number], capabilities: readonly Capability[]): string {
  if (capabilities.length === 0) throw new Error(`${source.file}: no @capability TSDoc tags found`)
  const adrs = [...new Set(capabilities.flatMap((capability) => capability.adr.split(/[,\s]+/)))]
  const namespace =
    "namespace" in source
      ? source.namespace
      : adrs.length === 1
        ? capabilities[0].name.split(".").slice(0, -1).join(".")
        : capabilities.every((capability) => capability.name.startsWith("experimental.positronic.mcp."))
          ? "experimental.positronic.mcp"
          : "experimental.positronic"
  const sourcePath = relative(outputDirectory, join(import.meta.dir, "..", source.file))
  return (
    [
      "<!-- Generated by `bun scripts/generate-capabilities-docs.ts`; do not edit directly. -->",
      `# ${source.title}`,
      "",
      `Owner: \`${source.owner}\``,
      `Registry namespace: \`${namespace}.*\``,
      adrs.length === 1
        ? `ADR: [${adrs[0]}](../../positronic/docs/decisions/${adrs[0]}-${adrSlug(adrs[0])}.md)`
        : `ADRs: ${adrs.map((adr) => `[${adr}](../../positronic/docs/decisions/${adr}-${adrSlug(adr)}.md)`).join(", ")}`,
      `Source: [\`${source.file}\`](${sourcePath})`,
      `Runtime status: ${"runtimeStatus" in source ? source.runtimeStatus : "Effect service contract. Operator actions are surfaced through the Positronic CLI where implemented."}`,
      "",
      ...capabilities.flatMap((capability) => [
        `## \`${capability.name}\``,
        "",
        capability.description,
        "",
        `- **Quem invoca:** ${capability.invoker
          .split(", ")
          .map((value) => `\`${value}\``)
          .join(", ")}`,
        `- **Schema de input:** \`${capability.input}\``,
        `- **Schema de output:** \`${capability.output}\``,
        ...(adrs.length > 1
          ? [
              `- **ADR:** ${capability.adr
                .split(/[,\s]+/)
                .map((adr) => `[${adr}](../../positronic/docs/decisions/${adr}-${adrSlug(adr)}.md)`)
                .join(", ")}`,
            ]
          : []),
        "",
        "```ts",
        capability.example,
        "```",
        "",
      ]),
    ].join("\n") + ("appendix" in source ? source.appendix : "")
  )
}

function renderIndex(capabilities: readonly Capability[]): string {
  return [
    "<!-- Generated by `bun scripts/generate-capabilities-docs.ts`; do not edit directly. -->",
    "# Capability documentation",
    "",
    "Documentação dos contratos de capability declarados pelo `alternative-positronic`.",
    "",
    "Os arquivos por namespace são gerados a partir das tags TSDoc `@capability`, `@invoker`, `@input`, `@output`, `@example` e `@adr` nas interfaces Effect. A ADR fornece o vínculo de decisão exibido em cada documento. As tags documentam contratos de service; não registram tools, permissões V2 ou rotas HTTP por si só.",
    "",
    "A [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md) define a execução nativa do agente como direção. Os contratos aqui descritos não comprovam integração, desempenho ou estado de uma instalação. Servidores MCP e Percival continuam em Docker; a integração e a estratégia IaC têm limites registrados nos [planos](../../positronic/docs/plans/README.md). Identifique a instalação e consulte o [guia aplicável](../README.md#operar-e-recuperar) antes de operá-la.",
    "",
    "## Capabilities",
    "",
    "| Capability | Invocador | Documento |",
    "|---|---|---|",
    ...capabilities.map((capability) => {
      const slug = capability.name.includes(".project.journal.")
        ? "journal"
        : capability.name.includes(".mcp.") || capability.name.includes(".docker.")
          ? "mcp-docker"
          : capability.name.includes(".skill.workshop.")
            ? "workshop"
            : capability.name.split(".")[2]
      return `| \`${capability.name}\` | ${capability.invoker} | [${slug}.md](./${slug}.md) |`
    }),
    "",
    "## Regeneração",
    "",
    "```bash",
    "bun run docs:capabilities",
    "bun run docs:capabilities:check",
    "```",
    "",
    "## Manutenção",
    "",
    "Os arquivos deste diretório são **gerados**, não editados manualmente:",
    "",
    "- O cabeçalho `<!-- Generated by … -->` no topo de cada arquivo é o sinal",
    "  para o agente de que o conteúdo é derivado das tags TSDoc nos packages",
    "  `@positronic/*` e em `packages/opencode/src/system-context/`.",
    "- O comando `bun run docs:capabilities:check` é o guard de CI: ele compara",
    "  o conteúdo gerado com o conteúdo versionado e falha em drift. Nunca",
    "  deve ser silenciado com `// allow-docs-drift` — a divergência sempre",
    "  indica que algo precisa ser regenerado ou que uma tag está faltando.",
    "- Quando uma capability é adicionada, renomeada, ou tem seu contrato",
    "  (`@input` / `@output` / `@example` / `@invoker` / `@adr`) alterado, o",
    "  diff em `docs/capabilities/` é a evidência esperada no PR. Sem diff",
    "  aqui, o PR não está completo.",
    "- Mudanças **de comportamento** (não de contrato) vivem em uma ADR —",
    "  atualize a ADR referenciada e mantenha a capability descrevendo apenas",
    "  a interface atual, não o histórico.",
    "",
    "## Mudanças planejadas",
    "",
    "Para melhorias, refactors e novos comportamentos de uma capability",
    "existente, abra ou atualize o plan individual correspondente em",
    "[`../../positronic/docs/plans/`](../../positronic/docs/plans/) com o nome",
    "`POSITRONIC_CAPABILITY_<NAME>_PLAN.md`. A capability em si só muda",
    "quando o código do contrato é tocado; o plan descreve o trabalho",
    "pendente e o status. Detalhes em",
    "[`../../positronic/docs/plans/README.md`](../../positronic/docs/plans/README.md).",
    "",
    "`@positronic/global-agent` produz um payload de contexto e é descrito na [ADR 0012](../../positronic/docs/decisions/0012-global-agent.md).",
    "",
  ].join("\n")
}

function adrSlug(adr: string): string {
  return (
    {
      "0007": "projects-registry",
      "0008": "journal",
      "0009": "goals",
      "0010": "schedules",
      "0011": "policy-hierarchy",
      "0004": "mcp-docker-direct",
      "0004-bis": "mcp-docker-catalog",
      "0004-ter": "mcp-local-broker",
      "0013": "skill-workshop",
      "0014": "memory-graphify",
      "0015": "dream-system",
      "0017": "global-agent-runtime",
      "0019": "heartbeat",
      "0020": "schedule-run-authorization",
      "0021": "memory-dream-runtime",
      "0022": "global-memory-evidence",
      "0023": "journal-okf-foundation",
      "0024": "journal-memory-source",
      "0025": "dream-journal-dispatch",
      "0026": "journal-maintenance-policy",
      "0027": "journal-cadence-disk",
      "0052": "pblabs-mcp-index-as-metadata-source",
      "0053": "trusted-vps-mcp-policy",
      "0054": "oci-mcp-executor",
      "0055": "trusted-host-docker-access",
    }[adr] ??
    (() => {
      throw new Error(`Unknown ADR ${adr}`)
    })()
  )
}
