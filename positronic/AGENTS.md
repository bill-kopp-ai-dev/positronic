# alternative-positronic — Agent Instructions

## Project identity

`alternative-positronic` é o fork **`<positronic>`**, baseado em `anomalyco/opencode`, que adiciona features para um OS agent dedicado, headless, permissivo. O produto tem evolução própria e incorpora seletivamente mudanças do OpenCode. A inspiração para o produto vem do `positronic-dev`.

A tese central:

> Linux é o OS técnico. alternative-positronic é o ambiente operacional
> cognitivo do agente. O agente é a interface primária, persistindo entre
> múltiplos projetos, com journal, memory, goals, cron, MCPs Docker-izados
> e modo permissivo por padrão.

## Decisões vigentes (leia antes de implementar)

A [ADR 0057](./docs/decisions/0057-native-agent-runtime.md) define o agente
nativo como alvo; a transição e a qualificação ainda estão pendentes. O
[índice de planos](./docs/plans/README.md) distingue o trabalho ativo da
evidência histórica Docker. A instalação Docker existente continua operacional
até uma transição autorizada. MCPs e Percival permanecem Dockerizados; a
[ADR 0055](./docs/decisions/0055-trusted-host-docker-access.md) preserva o
acesso autorizado ao Engine e os contratos da ponte host permanecem até sua
integração nativa ser qualificada. IaC específica do agente será revista
após a refatoração.

| # | Decisão | Implicação prática |
|---|---|---|
| [ADR 0001](./docs/decisions/0001-fork-strategy.md) | Incorporação seletiva do OpenCode | Avaliar mudanças das releases individualmente e ensaiar cherry-picks por SHA |
| [ADR 0002](./docs/decisions/0002-graphify-from-start.md) | Graphify desde F0 | `@positronic/memory-graphify` referencia `Graphify-Labs/graphify`; SQLite + FTS5 só como fallback |
| [ADR 0003](./docs/decisions/0003-server-mode.md) | `opencode serve` extendido, sem daemon próprio | Adicionar rotas em `packages/server/`; não criar `positronicd` |
| [ADR 0004-ter](./docs/decisions/0004-ter-mcp-local-broker.md) | Broker MCP Positronic, imagens locais, classes Global/Local | Instalação desativada por padrão; Docker Engine/CLI sem `docker mcp`; gestão pela TUI. Substitui 0004-bis. |
| [ADR 0004-quater](./docs/decisions/0004-quater-mcp-secret-file-references.md) | MCP secret files por referência de path | Arquivo existente do host, mount read-only, validação regular/non-symlink, variável `*_FILE`; sem valores literais ou alteração de instalação existente. |
| [ADR 0005](./docs/decisions/0005-project-organization.md) | Projetos em `$POSITRONIC_PROJECTS/Projects/<name>/` | Storage reusa SQLite upstream; journal em `$POSITRONIC_HOME/journals/<key>/` |
| [ADR 0006](./docs/decisions/0006-permissive-default.md) | Permissive default, `trust: "full"` por projeto | `policy.json` 4 níveis; audit log append-only |
| [ADR 0013](./docs/decisions/0013-skill-workshop.md) | Skill Workshop: staging area para skills autorais por agentes | `@positronic/skill-workshop`; `proposal.json` imutável; atomic approve/reject |
| [ADR 0018](./docs/decisions/0018-skill-management.md) | Skills management: hierarquia `/skill-*`, proteção assimétrica `--i-understand-this-is-global`, TUI robusta estilo `/projects` em `/skill-workshop` | `@positronic/skill-workshop/manage`; `assertGlobalMutationAcknowledged`; schema v2 compatível v1 |
| [ADR 0029](./docs/decisions/0029-process-exitcode-preservation.md) | Preservar o exit code não-zero atribuído por `FormatError`/`CliError`; usar `1` somente como fallback | Catch global do CLI não sobrescreve códigos específicos; sem tabela global de reasons |
| [ADR 0043](./docs/decisions/0043-core-boundary.md) | Fachada e adapters com identidade upstream preservada | Capabilities não importam internals diretamente; sem ciclos com aplicação |
| [ADR 0044](./docs/decisions/0044-build-support.md) | Monorepo e catálogo por SHA | Sync isolado, todos os arquivos auditados rastreados e origem OCI monorepo |

## Status atual

Os registros datados abaixo descrevem o estado observado à época; para a direção e pendências atuais prevalecem ADR 0057 e o índice de planos.

- **Base entregue:** F1.1–F1.8, F2.1–F2.8 e o refactor histórico “Skills F4” (lacunas saneadas em 2026-09-22; ver `closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md` §13). Esse aceite não conclui a nova fase F5.0 de distribuição.
- **Entregue:** packages, CLI, HTTP V2, rotas TUI, broker MCP, Skills/Workshop, memória, Dream, Global Agent remoto e rebranding visual `<positronic>`, nos limites dos relatórios existentes.
- **F3.A local entregue (2026-10-19):** imagem `positronic:dev-07c54d5e6c7f`,
  seed/config/assets, health, TUI e smokes conforme o [relatório F3.A](./docs/reports/POSITRONIC_F3_DOCKER_2026-10-19.md).
  Esse registro é anterior ao corte. F3.8 revalidou a candidata monorepo `positronic:dev-b1b3eed535b8`; ver [relatório](./docs/reports/POSITRONIC_F38_FORK_PATCHED_2026-10-19.md). F3.4 e F3.8 concluídas localmente; F3.0 segue com gates próprios.
- **Issue 0015 (2026-10-20):** lifecycle MCP com ownership/CID e recuperação, fixtures sem sobras e ponte nativa systemd implantada sob a [ADR 0046](./docs/decisions/0046-mcp-execution-ownership.md). Stop/start, crash e attach foram validados naquele registro; seus gates W.b/reboot são próprios. A autoridade operacional local mudou para Docker na [migração de 2026-11-05](../docs/plans/2026-11-04-native-to-docker-migration-plan.md); a refatoração P7 qualificou CLI/socket direto e manteve a ponte host somente para VCS, policy e manutenção tipada.
- **Issue 0016 (2026-10-20):** attach nativo transmite `--dir <config.home>`, caminhos relativos usam cwd do chamador e fixtures descartam/verificam contextos exclusivos. Release corrigida instalada; contexto indevido removido com preservação dos seis MCPs pretendidos e dos containers alheios. [Relatório](./docs/reports/POSITRONIC_ISSUE_0016_2026-10-20.md). Aceite humano W.b e reboot mantêm seus gates próprios.
- **Migração nativo→Docker (2026-11-05):** a imagem aprovada foi promovida localmente por digest. `positronic-docker.service` inicia agente/reconciliador no boot e `positronic-docker-executor.service` mantém o executor MCP; os seis MCPs ativados iniciaram prontos após reboot real. `positronic-broker-native.service` está desabilitado e preservado para rollback. Bill confirmou que o launcher habitual `positronic` abriu a TUI Docker após o reboot. Veja o [plano de migração](../../docs/plans/2026-11-04-native-to-docker-migration-plan.md).
- **Próximas fases:** [F3](docs/plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md) — reestruturação/fork patched, imagem Docker, seed/HOME, skills locais e aceites herdados; [F4.0](./docs/plans/closed/POSITRONIC_F4_0_EXECUTION_PLAN.md) — arquivada em 2026-10-22; P1–P7 e G-4.0-B aprovados em 2026-10-21 com `positronic-broker-native.service` como autoridade naquele momento e boot frio revalidado após reboot real em 2026-10-22; [F5.0](./docs/plans/closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md) — encerrada administrativamente em 2026-11-24, com lacunas de distribuição, operação e IaC registradas no plano; [F6.0](./docs/plans/05-POSITRONIC_F6_0_EXECUTION_PLAN.md) — MCP App Store aberta e Native MCP Manager. A ponte host permanece para VCS, policy e manutenção tipada, enquanto Docker geral usa acesso direto no deployment local; o encerramento administrativo de F5.0 não conclui F6.0. O gate G-4.0-B, pré-requisito para aceitar o installer de F5.0, foi aprovado.
- **Em execução:** capability MCP sob a [ADR 0004-ter](./docs/decisions/0004-ter-mcp-local-broker.md) e o [plano MCP](./docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md): imagens locais, inventário v2, classes Global/Local e gestão pela TUI. O plano F5 Docker MCP Catalog/Gateway é histórico e não define o runtime do agente.
- **TUI MCP:** `/mcp` organiza Overview, Installed, Global, Local e Discover; `mcp server` oferece gestão CLI. Catalogs/Profiles F5 permanecem como superfícies arquivadas de leitura, fora do caminho de invocação.

## Workflow do agente

### Autoridade e processo enxuto

Bill Kopp (`bill.kopp.dev@gmail.com`) e o unico owner das aplicacoes e da
infraestrutura IaC da Positronic Bean Labs, o unico colaborador humano e o unico
decisor, aprovador e signatario. Website: `labs.positronicbean.com`, ainda em
desenvolvimento. Agentes sao apoio tecnico, nao novos owners ou aprovadores.
A politica "Lean Single-Owner Workflow" do `AGENTS.md` da raiz rege este guia e
prevalece sobre exigencias processuais historicas dos planos.

- Uma instrucao explicita de Bill autoriza o escopo solicitado; registrar uma
  vez, sem reabrir a mesma decisao em cada pacote, plano ou checkout.
- Revisao tecnica do delta e verificacoes aplicaveis cabem ao agente; nao exigir
  assinatura ou aceite separado de Bill para cada ADR, teste ou lote ja autorizado.
  Nova decisao so para conflito real, risco nao aceito ou mudanca de escopo.
- Usar o plano ativo como registro tecnico principal; resumos apontam para ele.
  Atualizar ADRs/capabilities quando o contrato mudar, sem relatorios duplicados.
- Reusar evidencias validas e executar somente checks pertinentes ao delta.
  Mudanca apenas documental nao exige build, smoke de runtime ou auditoria global.
- Preferir defaults suportados e configuracao unica, sem confirmacoes repetidas
  para ajustes comuns. Nao remover controles de secrets, dados ou privilegios.
- Intervencao manual indispensavel: parar e informar Bill com a acao exata.
  Publicacao, instalacao ou mutacao de runtime precisam estar no escopo autorizado.

### Antes de implementar features grandes

1. Identifique em qual fase a feature vive (F1–F6), usando os planos ativos; “Skills F4” e “F5 Catalog/Gateway” arquivados são registros históricos distintos
2. Revise os ADRs vigentes para ver se conflita
3. Se houver conflito real de arquitetura ou política, alinhe a decisão com Bill uma vez e atualize o ADR; mudanças já autorizadas não exigem novo aceite
4. Consulte [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md) quando a feature justificar pesquisa de reuso; não repetir pesquisa para correções rotineiras
5. Importe código maduro quando viável (com atribuição)
6. Execute testes pertinentes; smoke manual apenas quando necessário para verificar o comportamento afetado

### Estilo de código

**Reusa convenções upstream** (`AGENTS.md` na raiz):

- TypeScript strict
- Effect-based services
- Bun runtime
- Drizzle ORM + SQLite
- Solid + OpenTUI para UI
- Zero `try/catch` (use `Effect.try` / `Effect.catch`)
- Sem aliases em imports
- Sem `any`
- Namespace exports (`export * as Foo from "./foo"`)

**Convenções nossas** (diferenças do upstream):

- Packages em `packages/positronic-*/` (não `packages/opencode-*/`)
- Naming: `@positronic/<feature>` para todos
- Toda capability nova: prefix `experimental.positronic.<namespace>.*`
- Toda permission nova: registrada em `Permission.V1.Rule`
- Commit: conventional commits com scope `positronic-<pkg>` quando relevante

### Testes

- Não rodar tests da raiz (rule do upstream)
- Rodar tests do diretório do package: em `packages/positronic-goals`, usar `bun test test/`
- Integration tests em `tests/integration/`
- Architecture check: `bun run check:arch` quando a mudança afetar fontes incorporadas, catálogo ou fronteiras de dependência; não exigir para edição apenas documental

### Reuso antes da implementação

Para cada feature, nesta ordem:

1. Existe na base incorporada? → reusa pelos workspaces locais. Se existe em uma release posterior, avalia a incorporação pela ADR 0001.
2. Existe em fork/plugin maduro? → ver [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md); embed com atribuição
3. Existe em positronic-dev? → ver [`docs/reference/positronic-dev-notes.md`](./docs/reference/positronic-dev-notes.md); adaptar conceito (não código)
4. Não existe em nenhum lugar? → implementar no escopo autorizado; criar/atualizar ADR apenas nos casos arquiteturais abaixo, sem assinatura separada para decisão já registrada

### Incorporação seletiva do OpenCode

A [ADR 0001](./docs/decisions/0001-fork-strategy.md) rege a triagem sob demanda.
Avalie o benefício para o Positronic, as dependências e os contratos
afetados. Faça cherry-pick de commits autocontidos e porte mudanças que
exijam adaptação. Registre origem por SHA e evidência da regressão no
registro técnico do trabalho. Uma troca integral da base é uma migração de
escopo próprio.

## Estrutura do repositório

Monorepo autocontido: aplicação em `packages/opencode/`, capabilities em
`packages/positronic-*`, fachada `packages/opencode-core`, adapters
`packages/runtime` e `packages/platform`. Workspaces upstream incorporados
mantêm nomes técnicos, exports, licenças e dependências nativas. Metadados
originais ficam em `vendor/opencode`; não executar seus workflows/hooks.
Catálogo e procedência: `positronic/upstream/`. A fonte não depende de
`source/opencode`; esse caminho em relatórios anteriores é histórico.

## Variáveis de ambiente

| Nome | Default | Função |
|---|---|---|
| `POSITRONIC_HOME` | `$HOME/.positronic` | raiz do estado global |
| `POSITRONIC_PROJECTS` | `$HOME` | pai do registry; resultado `$HOME/Projects/<name>` em dev e prod |
| `POSITRONIC_OPENCODE_PORT` | sem efeito nesta build | variável histórica ainda sem leitor; `opencode serve` usa `--port`, `server.port` ou porta aleatória (`0`) |
| `GRAPHIFY_MAX_CONTEXTS` | `16` | contextos simultâneos no Graphify |
| `GRAPHIFY_ENDPOINT` | `http://localhost:8742` | endpoint do Graphify |
| `OPENCODE_PROJECT` | n/a | fallback de contexto Positronic: nome/key/path; sessão > env > state (ADR 0007 §6) |
| `EXPERIMENTAL_POSITRONIC` | `true` | força ativação sem checar flag no config |

Dev e prod compartilham `$HOME/.positronic`: `AGENTS.md` global na raiz,
SOUL/USER em `identity/` e journals em `journals/global/` ou por projectKey.
O lancador dev versionado e `scripts/positronic-dev.sh`; o comando local
deve delegar a ele. Estado upstream fica em `$POSITRONIC_HOME/runtime/`.
Capsulas continuam nos projetos. Memoria segue a ADR 0022: storage global em
`$POSITRONIC_HOME/memory`, sem discovery/importacao dos grafos experimentais locais.
HTTP, CLI, tools, recall e Navigator usam o contrato global com autorizacao por
evidencia; requests mutantes antigos sao recusados. Dream usa um coordenador por
HOME. MG6 validou Graphify/SQLite, inicializacao limpa, restart e superficies;
resultados e a falha TUI preexistente estao no relatorio MG6. Validacao Docker
com volume fica para depois da primeira versao estavel. Nao mover bancos ou
identidade existentes automaticamente. Contexto global e relido mesmo sem
projeto ativo.

## Comandos e publicação

```bash
./positronic/scripts/positronic-setup-fork.sh
bun run check:arch
bun run docs:capabilities:check
./positronic/scripts/positronic-typecheck.sh
bun --cwd packages/opencode test test/f1-v2-integration.test.ts
python3 positronic/scripts/positronic-fork.py catalog
python3 positronic/scripts/positronic-fork.py verify
python3 positronic/scripts/positronic-fork.py replay --directory /tmp/positronic-replay
./positronic/scripts/positronic-sync-upstream.sh --commit <SHA-upstream> --directory /tmp/positronic-sync
```

O comando `sync` ensaia um commit resolvível localmente sobre a base fixada,
em diretório vazio. Faz fetch, cherry-pick e reaplica o catálogo. Valide o
delta com os checks pertinentes antes de incorporar o backport ao produto.
Revise a fachada, os adapters e o changelog quando seus contratos mudarem.

O hook `.githooks/pre-push` valida Bun e roda typecheck de runtime, capabilities,
adapters, core, schema, plugin e consumidores SDK. Instale-o com
`git config core.hooksPath .githooks`. O wrapper também cobre OCI runtime.
O workflow da raiz verifica catálogo, documentação, tipos e fronteiras.

Há um único checkout e publicação em `origin/main`, quando solicitada por Bill.
Não exigir PR ou novo aceite para commit/push já autorizados; adicionar somente
os arquivos da tarefa:

```bash
git add <arquivos-da-tarefa>
git commit -m "type(scope): summary"
git push origin main
git ls-remote origin refs/heads/main
```

No agente OCI, preferir `runtime_capabilities`, `vcs_status`, `vcs_publish`
e `vcs_operation` para publicação autorizada. A descoberta informa alvos,
permissões e handles recuperáveis da sessão; ausência de Docker CLI/SSH no
container não determina ausência da ponte host. Builds Docker gerais usam o shell;
manutenção de imagens usa o pipeline tipado (`image_job` e CLI) para recibos,
scan/SBOM e autorização. Autorizar digest não promove servidor;
remoção exige intenção e policy aplicável. Após falha de transporte, consultar
o pedido anterior sem reenviar efeitos. Ver o [plano de descoberta](./docs/plans/closed/POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md).

O fallback suportado continua `positronic mcp vcs`: consultar
`capabilities` e `status`, fixar OIDs completos, submeter `publish` com
`--project`, `--repository`, `--branch`, `--expected-remote`, `--commit`,
`--session` e `--request-id` estável. Retry reutiliza o mesmo pedido e recibo;
resultado incerto exige reconciliação. Chaves SSH permanecem no host. O
[plano 0031](./docs/plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md)
registra os grants e a qualificação, sem autorizar publicação não solicitada.

Conferir o SHA remoto após push. O branch `fork-tracking-main` preserva
histórico anterior; não recebe novas alterações do monorepo. Não fazer push
de commits do produto para esse branch. O histórico original é alcançável
pelos pais Git do corte F3.8; refs locais `refs/positronic/archive/*` fornecem
checkpoints adicionais de recuperação. A independência não exige mover HOME.

## Quando NÃO criar ADR

- Adicionar uma capability trivial (sempre que possível, reusa namespace existente)
- Corrigir typo em código
- Atualizar versão de dep (sem mudança semântica)
- Adicionar test case

## Quando criar/atualizar ADR

- Adicionar namespace de capability novo (`docker.*`, `git.*`, etc.)
- Mudar schema de storage
- Mudar política default
- Introduzir dep externa significativa
- Divergir de uma decisão anterior (Superseded)

## Limites de Fase (não implementar antes)

| Fase | Features permitidas |
|---|---|
| F0 | Setup, ADRs, scripts sync, docs fundacionais, **zero código de runtime** ✅ entregue |
| F1 | `@positronic/projects`, `@positronic/journal`, `@positronic/goal`, `@positronic/schedule`, `@positronic/policy-hierarchy`, `@positronic/global-agent` (skeleton) |
| F2 | `@positronic/mcp-docker`, `@positronic/skill-workshop`, `@positronic/memory-graphify`, `@positronic/memory-explorer` |
| F3 | Reestruturação fork patched, imagem Docker/seed/HOME, gerência local de skills, correções de runtime/fixtures C08–C12 e aceites herdados F3.0 |
| F4.0 | Reconciliação do core com a IaC reformulada e prova do agente em container persistente com boot real; concluída, gate G-4.0-B aprovado em 2026-10-21 |
| F5.0 | Release/distribuição geral, IaC/install/upgrade, operação instalável/doctor/backup/audit, remoto, site, G-R7/G-R15; sem dependência da App Store/Native MCP Manager F6.0. A migração local de uma instalação não encerra estes gates. |
| F6.0 | MCP App Store aberta, catálogo/imagens curadas e Native MCP Manager. O socket Docker direto foi qualificado localmente sob ADR 0055; o executor host permanece para VCS, policy e manutenção tipada, sem fechar a fase F6.0. |

Não antecipe features de fase posterior sem alinhamento explícito.

For Docker MCP operations, this repository uses the Positronic `/mcp` TUI and `positronic mcp server` interface documented by the [`mcp-docker-workflow` skill](share/templates/global-skills/mcp-docker-workflow/SKILL.md). Never apply Percival manager/API commands or edit its registry/config directly. Identify server and image by ID, reread revisions before mutation, and preserve backups/data. Stdio has no HTTP health endpoint; verify MCP handshake and a safe tool call.
