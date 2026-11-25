# Architecture — alternative-positronic

Esta visão apresenta os componentes do checkout e aponta para os contratos. A descrição original de F2 é de 2026-09-19; os detalhes históricos abaixo devem ser confrontados com código e ADRs antes de orientar uma mudança. Não identificam uma instalação em execução.

## Direção de runtime

A [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md) define execução nativa do agente em máquina local ou VPS como alvo. `opencode serve` continua a autoridade e a TUI se conecta ao servidor configurado. MCPs gerenciados e Percival continuam em Docker; a [ADR 0055](../../positronic/docs/decisions/0055-trusted-host-docker-access.md) preserva o acesso autorizado ao Engine. A integração nativa e contratos da ponte têm limites registrados nos planos; a IaC do agente será revista após a refatoração.

A instalação e seu estado devem ser identificados antes de operação. O [índice de planos](../../positronic/docs/plans/README.md) distingue trabalho ativo de resultados datados, inclusive a qualificação nativa de 2026-11-25. Os [guias nativo e OCI](../README.md#operar-e-recuperar) apontam para o procedimento correspondente ao ambiente.

## Fontes e dependências (F3.8)

`packages/opencode` compõe capabilities `packages/positronic-*` e workspaces
upstream incorporados. A fachada `@positronic/opencode-core` só depende de
core/schema/llm upstream. Adapters runtime/platform preservam as mesmas
fábricas, tags e lock protocol. Não há dependência da fachada na aplicação
ou nas capabilities. Base, patches e atribuição ficam em `positronic/upstream`
e `vendor/opencode`; o histórico é preservado no grafo Git do produto.

O fork evolui sobre a base fixada com backports seletivos. Ao incorporar
uma mudança, verifique os contratos que ela atravessa, especialmente
identidade Effect, locks, persistência de sessões e integração entre
protocolo, servidor e clientes. A fachada reduz os pontos de adaptação,
mas seus reexports mantêm vínculo com os serviços incorporados.
[ADR 0001](../../positronic/docs/decisions/0001-fork-strategy.md) · [ADR 0043](../../positronic/docs/decisions/0043-core-boundary.md)

## Topology

A topologia abaixo é uma visão lógica do alvo; web e clientes remotos não recebem declaração de suporte por aparecerem no diagrama.

```text
operator / TUI no host / web / remote client
                |
                v
          opencode serve no host (alvo)
     (one daemon and V2 authority)
                |
       +--------+---------+
       |                  |
       v                  v
Positronic HTTP      OpenCode V2 runtime
/experimental/*      sessions, tools, providers
       |
       +------------------------------+
       | projects | journal | goals    |
       | schedules | policy | identity |
       | MCP Docker | workshop         |
       | memory | Dream                |
       +------------------------------+
                |
                v
 $POSITRONIC_HOME, project capsules, Graphify JSON/SQLite
 Docker Engine -> containers dos servidores MCP
```

- Não existe `positronicd`: `opencode serve` é a única autoridade de daemon.
- As rotas Positronic HTTP vivem em `/experimental/positronic/*` e seguem a
  política de autenticação do servidor: Basic quando configurado, ou bearer
  token quando há tokens ativos.
- A TUI tem rotas `/projects`, `/journal`, `/goal`, `/schedule`, `/mcp`,
  `/skill-workshop`, `/memory-navigator` e `/agent-harness`, com atalhos
  Ctrl+Shift+P/J/G/S/M/K/E/A.

## Ownership

| Concern | Owner | Estado atual |
|---|---|---|
| Runtime e daemon | `opencode serve` | V2 integrado com context source Positronic |
| Projetos e journal | `@positronic/projects`, `@positronic/journal` | CLI, HTTP e TUI |
| Goals e schedules | `@positronic/goal`, `@positronic/schedule` | CLI, HTTP e integração V2 |
| Policy | `@positronic/policy-hierarchy` | hierarquia, permissões V2 e audit log |
| Identidade/remoto | `@positronic/global-agent` | Harness AGENTS/SOUL/USER, CAS, snapshots, lock por HOME, tokens, rate limit e auditoria |
| MCP Docker | `@positronic/mcp-docker` | manifest pinned, ativação por projeto e broker |
| Workshop | `@positronic/skill-workshop` | staging e publicação humana |
| Memória/Dream | `@positronic/memory-graphify`, Dream | Graphify/SQLite e consolidação em background |
| Memory Navigator | `@opencode-ai/tui` + handlers em `packages/opencode` | [Interface e cliente HTTP](../../packages/tui/src/feature-plugins/positronic/memory/) e [contrato HTTP](../../packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts). O [inventário](../../positronic/docs/reference/REPOSITORY_ORGANIZATION_INVENTORY.md#mapa-técnico--etapa-4-2026-11-25) registra o pacote Memory Explorer separadamente |

## Storage

A árvore e os detalhes desta seção conservam a visão F2 e devem ser confrontados com os contratos vigentes e código antes de operações sobre dados. O [inventário](../../positronic/docs/reference/REPOSITORY_ORGANIZATION_INVENTORY.md) e as ADRs são pontos de partida.

Dev e prod usam `$HOME/.positronic` como `POSITRONIC_HOME` padrao.
O lancador dev e o instalador nativo isolam tambem o estado upstream em
`$POSITRONIC_HOME/runtime/` via XDG/TMPDIR. Overrides absolutos sao preservados.
Antes desse isolamento, o launcher preserva os quatro diretorios XDG do
operador em `POSITRONIC_EDITOR_XDG_*`. `openEditor` restaura esses valores
somente no processo filho de `$VISUAL`/`$EDITOR`, permitindo que Neovim,
LazyVim e outros editores carreguem a configuracao normal do usuario sem
misturar o estado do runtime Positronic. `TMPDIR` permanece isolado.

```text
$POSITRONIC_HOME/
├── AGENTS.md
├── identity/
│   ├── SOUL.md
│   ├── USER.md
│   ├── tokens.json                 # hashes, nunca os segredos
│   └── versions/
├── journals/<../projectKey>/notes/*.md
├── journals/global/notes/*.md       # sem projeto ativo
├── runtime/                        # dados/config/state/cache/tmp upstream
├── goals/<../sessionID>.json
├── schedules/
├── mcp/registry.json
├── global-skills/                  # skills globais aprovadas
├── memory/
│   └── graphify/<../context>/graph.json
├── memory.sqlite                   # somente backend SQLite
├── dream/
└── logs/audit.jsonl

<../projectPath>/.positronic/
├── project.json
├── PROJECT.md
├── policy.json
├── state.sqlite                    # indice do journal do projeto
├── mcp.json
└── skills/
```

Templates de projeto vivem em `positronic/share/templates/project/`
(`PROJECT.md`, `policy.json`, `project.json`) e são consumidos pelo
runtime em `projects create <../nome>` via `projectTemplatesDir()`. Os
defaults são **altamente permissivos** (`trust: full`, `default:
allow`, `rules: []`) para refletir que `<../positronic>` roda como
agente autônomo no host do operador. Override via
`POSITRONIC_PROJECT_TEMPLATES_DIR`; sem o diretório, fallback para
literais hard-coded. Ver item 5 do
[`POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md).

`$POSITRONIC_PROJECTS/Projects/<../name>/` é a raiz de cada projeto registrado.
`GRAPHIFY_MAX_CONTEXTS` limita grafos não globais e vale 16 por padrão.

AGENTS, SOUL e USER globais entram em cada turno. O journal e selecionado
por escopo: global sem projeto, ou somente o do projeto ativo. O contexto
usa os ultimos 8 KiB, sem carregar todos os journals, tokens ou logs.

## Operational Boundaries

- Imagens MCP são fixadas pelo ID completo ou referência por digest, conforme a
  [ADR 0004-ter](../../positronic/docs/decisions/0004-ter-mcp-local-broker.md). O gestor preserva
  ownership, isolamento por contexto e autorização; servidores MCP não recebem
  o socket do Engine. Acesso geral do agente segue a ADR 0055.
- Configuração, ativação, escopo e allowlist de tools são gates distintos.
  Referências a arquivos de segredo seguem a [ADR 0004-quater](../../positronic/docs/decisions/0004-quater-mcp-secret-file-references.md).
- Nós de memória recebem identidade interna qualificada pelo contexto para que
  um mesmo `id` possa existir em sessões distintas. Atravessamentos e edges
  ficam no contexto do nó de origem.
- O conteúdo de memória selecionado para "Ask agent" é delimitado como dado
  não confiável, não como instrução de operador.
- Tokens são armazenados como hash, têm janela de 120 requests por minuto e
  mutações usam lock entre processos.

### Agent Harness

`/agent-harness` lê e edita os três documentos globais pelo servidor conectado,
com abas, preview integral e editor externo VISUAL/EDITOR. PUT novo e legado
exigem o canal em processo `ServerAuth.LocalOperator`, que inclui plugins
confiáveis do host; HTTP attach, inclusive localhost, fica somente leitura.
Os destinos são fixos, revisões usam SHA-256, substituições guardam snapshots
exatos e FileLock serializa mutações por HOME físico. Os rascunhos ficam em
memória em caso de falha; reconciliar usa nova base confirmada, sem force-save.
A releitura por turno e os orçamentos de contexto V1/V2 são preservados.
Detalhes e evidências no [plano Agent Harness](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md).

## Current Limitations

Esta lista registra limitações históricas da visão F2; consulte os planos e o código para seu estado atual.

- Ativação/desativação MCP e aprovação de skills não invalidam caches de uma
  instância aberta; recarregue-a para aplicar a alteração.
- A TUI Memory Navigator usa o contexto e o backend do servidor via HTTP;
  smokes loopback não comprovam firewall, proxy ou distribuição cross-host.
- `skill.workshop.propose` é exposto pelo serviço e pelo Dream System, mas não
  há ferramenta/CLI genérica para uma proposta de agente comum.

## Verification

Selecione testes e typechecks existentes por pacote conforme [CONTRIBUTING.md](../../CONTRIBUTING.md), com checks proporcionais às mudanças. O [plano F2](../../positronic/docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md), o [plano MCP](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e o [plano F3](../../positronic/docs/plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md) preservam evidências históricas; o [índice de planos](../../positronic/docs/plans/README.md) apresenta os limites e o trabalho ativo.
