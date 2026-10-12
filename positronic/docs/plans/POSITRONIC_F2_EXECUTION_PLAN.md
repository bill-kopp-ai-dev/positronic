# Plano F2 — MCP Docker + Skills Workshop + Memory Graphify + Global Agent completo + TUI Routes

- **Status:** implementação F2.1--F2.8 entregue; aceite operacional do DoD F2 pendente
- **Date:** 2026-09-18
- **Revisão:** 2026-10-12 — [auditoria de desenvolvimento](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md)
- **Phase:** F2
- **Depends:** F1 completa

## Goal

Robustez e features "agent-resident": MCP Docker gerenciado, Skills Workshop, memory declarativa via Graphify, Global Agent completo (daemon unificado), TUI estendido com Memory Explorer.

## Quick start

```bash
# Em ~/.bashrc ou ~/.zshrc, adicione o alias:
alias positronic='opencode'

# Entry point de desenvolvimento (binário opencode ou launcher local):
positronic projects list
positronic journal append demo -b "ship it"
positronic goal create demo --session ses_001 --objective "..."
positronic schedule add poll --cron "*/5 * * * *" --trigger wake_session --session ses_001 --prompt "ping"
# (sem subcomando = sobe a TUI; os slugs atuais estão em tui/src/feature-plugins/positronic/routes.tsx)
positronic
```

O binário continua sendo `opencode` (build do fork `anomalyco/opencode`); o alias é apenas conveniência para destacar a voz Positronic no shell do operador. Não há plano para um binário `<positronic>` separado — toda integração passa pelo `opencode serve` estendido (ADR 0003).

## Filosofia

- **MCP Docker-first** — a gestão vigente usa broker Positronic e imagens
  locais (ADR 0004-ter); F5 Docker Catalog/Gateway é histórico
- **Skills com gate humano** — workshop staging area; nunca auto-promove a registry
- **Graphify como memória declarativa** — `graph.json` local compatível com
  Graphify (ADR 0014), sem depender de API externa de CRUD; SQLite + FTS5
  é backend alternativo
- **Dream system é background loop** — consolidação periódica, não intervenção
- **Multi-interface unificada** — o servidor expõe APIs e autenticação;
  cliente remoto dedicado e experiência Web/Mobile Positronic ainda precisam
  de aceite na F3.5

## Cherry-pick map

| Pacote novo | Fork/plugin fonte | Fase |
|---|---|---|
| `@positronic/mcp-docker` | próprio (broker local; ADR 0004-ter vigente) | F2 |
| `@positronic/skill-workshop` | próprio (estende `skill` discovery do OpenCode) | F2 |
| `@positronic/memory-graphify` | embed patterns de [`code3hr/cyxcode`](https://github.com/code3hr/cyxcode) (19⭐ MIT) — `/remember`, `/dream`, recall, drift detection | F2 |
| `@positronic/memory-explorer` | próprio (TUI route) | F2 |
| `@positronic/global-agent` (ampliado) | mesma inspiração de F1.6 + identidade e bearer tokens; cliente remoto é aceite F3 | F2 |

(Continuações de F1: skeleton do global-agent é completado em F2.6.)

## Entregas F2

### F2.1 — MCP Docker (`@positronic/mcp-docker`)

**Estado atual:** runtime e gestão do broker local implementados; aceite
operacional ponta a ponta da TUI e das transições de escopo pendente.
O modelo inicial de manifests/ativações foi substituído pelo
[plano MCP v2](./POSITRONIC_CAPABILITY_MCP_PLAN.md) e pela
[ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md).

- Inventário v2 em `$POSITRONIC_HOME/mcp/registry.json`, com imagem Docker
  local, ativação inicialmente desabilitada, escopo Global/Local e
  configurações globais ou por projeto.
- Broker com validação de imagem/configuração, allowlist e rechecagem
  de autorização antes da invocação da tool; gestão por CLI, HTTP e `/mcp`.
- [Transição de escopo](./POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md)
  e [editor guiado](./POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) implementados;
  reinstalação dos servidores do bench e smoke de reconexão continuam abertos.
- Superfícies `mcp.catalog.*` e `mcp.profile.*` herdadas da exploração F5
  são leitura/compatibilidade; não são o runtime de invocação do agente.
  Não prometer `docker.pull/up/down/logs` como capabilities instaladas
  somente porque constaram da hipótese F2.1.

### F2.2 — Skills Workshop (`@positronic/skill-workshop`)

**Estado:** concluída. Propostas ficam em staging por agente, passam por
aprovação/rejeição atômica e apenas skills aprovadas participam do discovery.

- Estende `Skill.Service` upstream
- Staging area: `$POSITRONIC_HOME/agents/<id>/workshop/`
- Capabilities:
  - `skill.workshop.propose` (agent)
  - `skill.workshop.list/inspect/approve/reject` (operator-only)
- Approval workflow: agent → staging → operator → registry
- Skills Globais aprovadas em `$POSITRONIC_HOME/global-skills/` e Locais
  em `<projectPath>/.positronic/skills/`; gestão e revisão evoluíram na
  [F4](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)

### F2.3 — Memory Graphify (`@positronic/memory-graphify`)

**Estado:** concluída. Memory graph declarativa com grafos `graph.json`
compatíveis com Graphify por contexto, isolamento global/projeto/sessão,
limite de contextos e fallback SQLite+FTS5.

O [`GraphifyAdapter`](../../../source/opencode/packages/positronic-memory-graphify/src/graphify-adapter.ts)
faz CRUD local em `graph.json`, não HTTP para um processo Graphify.
Portanto o aceite "Graphify rodando" abaixo deve ser lido como
persistência e leitura de um contexto real no formato acordado pela
[ADR 0014](../decisions/0014-memory-graphify.md); integração MCP externa
precisaria de um critério próprio.

- Interface `MemoryGraph` (retrieve/upsert/delete/traverse)
- `GraphifyAdapter` (backend primário)
- `SqliteAdapter` (fallback)
- Config: `experimental.positronic.memory.backend = "graphify" | "sqlite"`
- Multi-context: 1 graph por projeto + 1 global
- `GRAPHIFY_MAX_CONTEXTS=16` default

### F2.4 — Dream System

**Estado:** concluida. Loop scoped por instancia, consolidacao LLM com fallback
local, escrita declarativa em MemoryGraph, sinais staged para o Workshop,
sugestoes cross-project e status duravel em CLI/HTTP para a superficie TUI.

- Background loop (a cada N horas)
- Pipeline: sessions antigas → LLM summary → entity extraction → graph write
- Detecção de fricção repetida → sinaliza skill workshop
- Detecção de padrões cross-project → sugere promoção a global
- Status durável em CLI/HTTP; confirmar o comando/rota TUI efetivo antes
  de anunciar `/dream status` como superfície operacional

### F2.5 — Memory Explorer (`@positronic/memory-explorer`)

**Estado:** concluida. View-model read-only sobre `MemoryGraph` com grafo,
lista, timeline, busca, expansao de vizinhos no contexto isolado e prompt
explicito para discutir o no selecionado. A rota TUI `/memory` abre no projeto
atual e alterna os scopes global/projeto/sessao.

- TUI route `/memory/<scope>` — Graph view, List view, Timeline
- Neighbor expansion
- Search
- "Ask agent about this node"

### F2.6 — Global Agent completo (`@positronic/global-agent`)

**Estado atual:** identidade global, leitura de SOUL por turno, snapshots de
edição e tokens bearer com hash persistido, rate limit e auditoria
implementados. `opencode serve` expõe auth HTTP/WS; um cliente TUI remoto
Positronic e a UI Web/Mobile com estas features não estão aceitos em F2.

Complementa o skeleton de F1.6 com:
- **Transporte para clientes**: reusar as APIs e o WebSocket upstream,
  sem presumir que a TUI remota ou uma PWA Positronic estejam prontas;
  validar clientes e autenticação fim a fim em F3.5.
- **Authorization surface**:
  - `opencode token create` / `revoke` / `list` (binário do fork)
  - Bearer tokens com rate limiting
  - Audit log de acessos remotos
- **SOUL.md runtime**:
  - Carregado em toda conversa (não só setup)
  - Watch para hot-reload (mudou SOUL.md → reativa sem restart)
  - Versionamento básico em `$POSITRONIC_HOME/identity/`
- Capabilities:
  - `agent.identity.read` (auto-injected, exibe SOUL)
  - `agent.identity.edit` (operator-only)

### F2.7 — TUI routes consolidadas

**Estado atual:** TUI Positronic integrada via feature plugin em
[`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx),
incluindo as rotas `projects` (slash `/projects-navigator`), `journal`,
`goal-workshop`, `schedule-workshop`, `heartbeat-monitor`, `mcp`,
`skill-workshop` e `agent`. `memory` é adicionada pela mesma extensão.
Os slugs `/goal`, `/schedule` e `/workshop` da proposta original não
equivalem automaticamente a rotas TUI: `/goal` e `/schedule-add`, por
exemplo, são comandos conversacionais. Consultar bindings no plugin
antes de atualizar material de treinamento ou atalhos.

### F2.8 — Rebranding visual: OpenCode → `<positronic>`

**Estado:** concluída. Sub-tarefa de polish visual após F2.7 — não adiciona capabilities, apenas substitui referências
visíveis ao nome "OpenCode" pela marca `<positronic>` na superfície do operador
(TUI, CLI, docs e mensagens).

#### Princípios

- **Renomear a marca, não o produto.** O binário continua `opencode` (ADR 0003:
  estender o upstream, não substituí-lo). Nomes de pacote `@opencode-ai/*`,
  imports e contratos HTTP/WS permanecem como estão.
- **Rebranding é cosmético.** Nenhuma mudança de comportamento, schema, rota ou
  capability. Apenas strings voltadas ao operador humano.
- **Cobertura total onde o operador lê.** Toda string que aparece em tela,
  terminal, log de erro amigável ou documento público deve usar `<positronic>`.

#### Escopo

| Categoria | O que mudar | O que **não** mudar |
|---|---|---|
| TUI splash/logo | `packages/tui/src/logo.ts` (wordmark) + cópia em `packages/tui/src/util/presentation.ts` | binário, `bin/opencode` |
| TUI copy | Diálogos de permissão, hints (`/help`, tips), mensagens de atenção, epílogo de sessão | keybinds internos, IDs de route |
| CLI copy | Mensagens de erro, `--help`, exemplos em `Run <cmd>` | nomes de subcomando (`projects`, `journal`, ...) |
| Server | `Installation` metadata exibida no footer da TUI | provider IDs (`opencode`, `opencode-go`) em runtime |
| Themes | Renomear assets e entries default para `positronic` se forem tratados como user-facing | `$schema: https://opencode.ai/theme.json` (contrato upstream) |
| Docs web | Páginas `packages/web/src/content/docs/**` que exibem "OpenCode" ao operador | exemplos de CLI que continuam sendo `opencode ...` |
| README raiz + AGENTS | Referências à marca quando visíveis ao leitor | imports técnicos (`@opencode-ai/sdk`) |

#### Entregas concretas

1. **Wordmark da TUI** — `packages/tui/src/{logo.ts, util/presentation.ts}`:
   - Logo principal legível em fonte proporcional (não 3-row block-art) —
     candidatos: variante de `Colossal`, `Bigfig`, `Big Money-nw`, ou texto
     estilizado com theme tokens.
   - `wordmark()` em `presentation.ts` espelhando o mesmo artefato.
   - Validar render em terminal com fonte ≥ 16 cells; rejeitar fontes que
     quebrem glyphs em < 14 cells.
2. **Copy review** — grep recursivo por `opencode`/`OpenCode`/openCode nas
   strings exibidas (excluindo `node_modules`, `dist`, `dist-effect`,
   `.git`, `patches/` e `source/opencode/packages/{sdk,plugin}/src/**`):
   - `packages/tui/src/**/*.tsx` (tips, dialogs, footer, status, help)
   - `packages/tui/src/**/*.ts` (keymap, util/error.ts, util/presentation.ts)
   - `packages/opencode/src/cli/**` (help text, error messages)
   - `packages/web/src/content/docs/**` (markdown visível)
3. **Theme defaults** — `packages/tui/src/theme/index.ts`:
   - Expor entry `positronic` como alias primário quando o asset for apenas
     cosmético (preservar `opencode` para retrocompatibilidade por 1 release).
4. **Docs Positronic** — raiz do repo:
   - `README.md`: ajustar referências visíveis onde fala do produto.
   - `positronic/README.md`, `positronic/AGENTS.md`: idem.
5. **Smoke visual** — `bun run dev` em `packages/opencode` e capturar:
   - Splash inicial mostra `<positronic>` (não "openCode")
   - `/help` não cita "OpenCode" em copy user-facing
   - `permission` dialog cita `<positronic>` no texto "This will allow ... until X is restarted"
    - Sessão encerrada imprime epílogo com a nova marca

#### Plano de fechamento

1. Executar o smoke manual completo: splash, `/help`, diálogo de permission e
   epílogo de sessão, em terminal padrão e em largura reduzida.
2. Rodar o grep de regressão das superfícies user-facing e registrar exceções
   técnicas permitidas (URLs, IDs, paths, binário e contratos upstream).
3. Após aprovação visual, marcar o DoD F2.8 e atualizar o status global da F2.

#### Out of scope (defer)

- Rebrand de package names (`@opencode-ai/*`) — contrato upstream, fora do
  escopo do fork.
- Rebrand do nome do binário (`opencode`) — ADR 0003 veda; quebraria plugins
  e integrações externas.
- Rebrand de provider IDs internos (`opencode`, `opencode-go` em
  `routes/session/index.ts`) — identificadores runtime, não copy.
- Rebrand de identificadores de plugin (`.opencode/`, `opencode-plain-text`)
  até existir plano de migração para `.positronic/` coordenado com a
  comunidade upstream.

#### Definition of Done (F2.8)

- [x] Wordmark legível aprovado em terminal padrão e estreito (12 cells)
- [x] Zero ocorrências de `OpenCode`/`openCode` em strings visíveis ao
      operador (smoke grep + review manual)
- [x] Tip strings, dialog copy e help text alinhados com `<positronic>`
- [x] Themes expõem entry `positronic` sem quebrar o alias `opencode`
- [x] README raiz + `positronic/AGENTS.md` revisados
- [x] `bun run typecheck` verde em `packages/tui` e `packages/opencode`
- [x] Nenhuma regression em capabilities, rotas ou schema (rebranding é
      puramente textual)

#### Riscos específicos

- **R-Alt-08** — Fonte escolhida pode não renderizar uniformemente entre
  terminais (especialmente Windows Terminal, Alacritty, kitty, foot). Mitigação:
  critério mínimo de compatibilidade em cells, fallback para texto simples se
  nenhuma fonte atender.
- **R-Alt-09** — Substituir `OpenCode` por `<positronic>` em texto de
  permissões pode soar estranho gramaticalmente. Revisão manual copy-by-copy
  para garantir fluidez.
- **R-Alt-10** — Upstream pode reintroduzir referências "OpenCode" em cherry-pick
  futuro. Mitigação: script de smoke grep no `check:fork` (`positronic-check-fork.sh`)
  que falha se a regressão voltar.

## Definition of Done (F2)

- [x] Quatro packages novos presentes e integrados: mcp-docker,
      skill-workshop, memory-graphify e memory-explorer; global-agent
      **ampliado** a partir do package F1
- [ ] Broker local v2 com pelo menos dois servidores reais ativados,
      tools invocadas e revogação demonstrada no runtime atual
- [ ] Skill Workshop com pelo menos 1 skill aprovada end-to-end
- [ ] Um contexto `graph.json` compatível com Graphify populado e lido em
      smoke; SQLite/FTS5 verificado como alternativa
- [ ] Dream System detectando pelo menos 1 padrão em projeto demo
- [x] Memory Explorer integrado à TUI com view-model read-only
- [ ] Memory Explorer navegável em smoke de terminal com dados reais
- [x] Identidade e autenticação bearer no servidor implementadas
- [ ] Experiência remota TUI/Web autenticada demonstrada; clientes
      completos permanecem em F3.5
- [x] Rebranding visual (F2.8) — TUI, CLI e docs exibem `<positronic>` em vez de `OpenCode` nas superfícies user-facing
- [ ] Cobertura do audit log para cada invocação `mcp.*` e `memory.*`
      confirmada com cenários reais; a presença de serviço ou tag TSDoc
      não comprova auditoria de toda capability
- [ ] `bun run check` e testes focados verdes no checkout de aceite
- [x] ADRs dos conceitos F2 publicadas (0013--0017);
      registrar a substituição da ADR 0004 pela 0004-ter

> Os itens `[x]` identificam implementação documental/código verificada
> na auditoria de 2026-10-12, não execução de novos testes nesta revisão.
> Smokes e gates sem evidência recente permanecem `[ ]`. A
> [visão de estado](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md)
> detalha os trabalhos paralelos e limites.

## Riscos / Pendências

- **R-Alt-05** — O CRUD em `graph.json` local não pressupõe Graphify
  externo; qualquer integração MCP externa precisa de aceite separado.
- **R-Alt-06** — Dream System roda como background process. Validar que não bloqueia shutdown.
- **R-Alt-07** — WebSocket bridge pode introduzir nova attack surface. Mitigação: bearer tokens + audit.
- **R-Alt-08** — Instalação e transição MCP v2 ainda exigem smoke no
  [bench](./POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md).
