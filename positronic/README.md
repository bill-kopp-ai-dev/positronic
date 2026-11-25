# alternative-positronic

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente operacional cognitivo.

`alternative-positronic` é o fork `<positronic>`, baseado em `anomalyco/opencode`, que adiciona features para um OS agent dedicado, headless, permissivo. O produto tem evolução própria, inspira-se no `positronic-dev` e incorpora seletivamente correções e funcionalidades do OpenCode.

## Status

- **Base:** F3.8 consolidou fontes e patches no monorepo. F4.0 e o gate G-4.0-B
  foram aprovados; consulte `positronic/AGENTS.md` para o estado atual das fases.
- **Operação local:** a migração desta máquina para Docker, com boot systemd,
  launcher habitual e executor MCP restrito, está registrada no
  [plano de migração](../docs/plans/2026-11-04-native-to-docker-migration-plan.md).
  O serviço nativo foi preservado para rollback e permanece desabilitado.
- **Roadmap:** F5.0 continua tratando release/distribuição geral, IaC e
  operação instalável. F6.0 continua tratando App Store aberta e Native MCP
  Manager. A qualificação do executor host local nesta migração não fecha
  essas entregas de produto.
- **Remediação concluída:** veja o [plano stage-2](../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
- **Estratégia de fork:** [ADR 0001](./docs/decisions/0001-fork-strategy.md) — avaliação ponto a ponto das releases do OpenCode e incorporação seletiva sobre a base fixada.
- **Plano atual:** [`docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md`](./docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md) — F2 (MCP, Skills Workshop, Memory Graphify, TUI) concluído; pendências delegadas a [`docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md`](./docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e [`docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md`](docs/plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md) §F3.5
- **Guia de validação:** [`../TEST-GUIDE.md`](../TEST-GUIDE.md) — instalação
  em máquina de testes, roteiro por feature e ciclo após alterações.
- **Repositório:** [`bill-kopp-ai-dev/alternative-positronic`](https://github.com/bill-kopp-ai-dev/alternative-positronic) — branch `main` contém todos os workspaces e a base upstream preservada no histórico Git. Ver [AGENTS.md](./AGENTS.md) §"Sync com upstream" para fluxo.

O Journal Navigator abre com `/journal-navigator` (aliases `/journal` e
`/journal` (alias `/journal-navigator`)`. Use `t` para escolher `global` ou chave/nome de projeto,
`1..4` para Active/Cold/Protected/Pending Review e `5` para Archived.
`/` busca no servidor; `n`/`b` paginam; `Enter`/`Tab` abrem o detalhe.
`[` mostra conteúdo, `]` ciclo de vida/revisões/auditoria e `o` documento OKF.

A manutenção usa `c` esfriar, `a` reativar, `r` sinalizar revisão, `R` resolver
ou reabrir, `p` proteger, `P` desproteger, `X` arquivar e `U` restaurar no
histórico. As ações exigem direitos atuais, motivo e revisão exata;
proteção/arquivo/restore também exigem identidade digitada. Conteúdo continua
somente leitura. `s` abre estatísticas e candidatos autorizados, `F5` atualiza
ou consulta um commit incerto, e `Esc` retorna ao contexto anterior.
Veja o [contrato e keymap](./docs/guides/JOURNAL_MAINTENANCE.md#journal-navigator)
e o [relatório J-19–J-21/G5](./docs/reports/POSITRONIC_JOURNAL_J19_J21_EXECUTION_2026-10-15.md).

## Ciclo Pré-F3

1. Execute um cenário do [`../TEST-GUIDE.md`](../TEST-GUIDE.md) e registre o
   resultado observado.
2. Corrija um problema por vez e valide o pacote afetado antes da TUI.
3. Reinicie a instância, repita o cenário e registre a evidência da correção.
4. Mantenha F3 fora do escopo até encerrar ou aceitar explicitamente os
   achados da rodada.

## Features e status

Persistencia geral do agente em `$HOME/.positronic` no dev e em prod:
`AGENTS.md`, `identity/{SOUL,USER}.md`, `journals/` e demais estados.
O lancador dev versionado em `scripts/positronic-dev.sh` isola o estado
upstream em `runtime/` dentro dessa raiz. Identidade e instrucoes globais
entram no contexto mesmo sem projeto; journals sao selecionados por escopo.
Capsulas/indices continuam em `<projeto>/.positronic/`. Nao ha migracao
automatica do estado dev antigo. Ver
[plano de persistencia](./docs/plans/closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md).

Projetos usam `$HOME/Projects/<nome>` por padrao em dev e prod, sem
duplicar `Projects`. `POSITRONIC_PROJECTS`, quando explicito, continua sendo
o pai do registry `Projects/`. O instalador F3 deve preservar esse contrato
do runtime; nao ha migracao automatica de projetos existentes. Detalhes no
[plano individual de paths](./docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md).

Herdadas do `positronic-dev` mas implementadas como extensões da base upstream:

| Feature                            | Pacote                           | Fase      | Fork maduro para reuso                                                                  |
| ---------------------------------- | -------------------------------- | --------- | --------------------------------------------------------------------------------------- |
| Projects registry (multi-projeto)  | `@positronic/projects`           | F1.1      | service, CLI, HTTP V2 e TUI                                                             |
| Journal OKF global/por projeto     | `@positronic/journal` + `packages/tui` | J-18–J-21 | notas autorizadas, Navigator paginado, manutenção com CAS e saúde; G5 em HOME isolado |
| `/goal` long-running objectives    | `@positronic/goal`               | F1.3      | store, CLI, HTTP V2 e integração V2                                                     |
| Cron tasks / scheduler             | `@positronic/schedule`           | F1.4      | store, CLI, HTTP V2 e dispatcher                                                        |
| Session heartbeat                  | `@positronic/heartbeat`          | HB0–HB4   | instrução recorrente opt-in por sessão, CLI, HTTP e TUI                                |
| Permissive mode (trust-by-default) | `@positronic/policy-hierarchy`   | F1.5      | hierarquia, audit log e integração V2                                                   |
| Global agent                       | `@positronic/global-agent`       | F1.6/F2.6 | context source, SOUL/USER, snapshots, tokens e auditoria                                |
| Capability documentation           | `docs/capabilities/`             | F1.7      | gerada a partir de TSDoc                                                                |
| MCP Docker                         | `@positronic/mcp-docker`         | F2.1      | registry pinned, broker e ativação por projeto                                          |
| Skills Workshop                    | `@positronic/skill-workshop`     | F2.2      | staging, aprovação humana e discovery de skills aprovadas                               |
| Memory Graphify                    | `@positronic/memory-graphify`    | F2.3      | Graphify JSON por contexto e fallback SQLite FTS5                                       |
| Dream System                       | `packages/opencode/src/dream.ts` | F2.4      | consolidação em background e sinais para o Workshop                                     |
| Memory Navigator                  | `@opencode-ai/tui` + serviço Explorer | MN0–MN6 | rota `/memory-navigator`, status, grafo, detalhe, operações e toggle Dream             |
| Rotas TUI consolidadas             | `packages/tui`                   | F2.7/HB4  | `/projects`, `/journal-navigator` (alias `/journal`), `/goal-workshop`, `/schedule-workshop`, `/heartbeat-monitor`, `/mcp`, `/skill-workshop`, `/memory-navigator`, `/agent` |

O slash conversacional `/schedule-workshop` orienta a abrir a rota TUI pelo
atalho `Ctrl+Shift+S` ou pela paleta. `/schedule` continua sendo o alias de
`/schedule-list` para listagem na conversa; `/heartbeat-monitor` permanece
disponível como rota dedicada.

Veja [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md) para o survey completo de forks maduros.

## Filosofia

**Reusa, não reinventa.** Para cada feature:

1. Existe na base incorporada? → reusa pelos workspaces locais. Para uma mudança de release posterior, avalia o backport pela ADR 0001.
2. Existe em fork/plugin maduro? → embed com atribuição
3. Existe em positronic-dev? → adapta conceito (não código)
4. Não existe em nenhum lugar? → implementa no escopo autorizado e registra uma ADR se a mudança for arquitetural

## Stack herdado da base upstream (não reinventar)

- Effect runtime + Schema
- Drizzle ORM + SQLite (com WAL)
- MCP SDK (`@modelcontextprotocol/sdk`)
- PTY (`bun-pty` + `@lydell/node-pty`)
- OpenTUI (`@opentui/core`/`solid`/`keymap`)
- Permission engine
- Skill discovery + `SKILL.md` format
- Session history + snapshot + reconnect
- Server (`opencode serve`) + HTTP API via Hono

## Estrutura e desenvolvimento

O monorepo contém todos os workspaces em `packages/`; a aplicação está em
`packages/opencode`, a fachada em `packages/opencode-core` e as capabilities
em `packages/positronic-*`. O catálogo auditável fica em `positronic/upstream`.
O histórico/metadados upstream são preservados; o runtime não usa submódulo.

```bash
git clone git@github.com:bill-kopp-ai-dev/alternative-positronic.git
cd alternative-positronic
./positronic/scripts/positronic-setup-fork.sh
bun run check
bun --cwd packages/opencode test test/f1-v2-integration.test.ts
python3 positronic/scripts/positronic-fork.py catalog
./positronic/scripts/positronic-check-fork.sh --json
./positronic/scripts/positronic-sync-upstream.sh --commit <SHA-upstream> --directory /tmp/positronic-sync
```

O `sync` ensaia um commit por SHA sobre a base fixada, em checkout isolado.
Correções autocontidas podem entrar por cherry-pick. Mudanças acopladas a
outros contratos do upstream podem ser portadas e validadas pelos
consumidores afetados. Uma troca integral da base é uma migração própria.
[ADR 0001](./docs/decisions/0001-fork-strategy.md)

## Documentos de leitura obrigatória

1. [`AGENTS.md`](./AGENTS.md) — convenções de engenharia
2. [`../TEST-GUIDE.md`](../TEST-GUIDE.md) — instalação e ciclo de validação pré-F3
3. [`docs/architecture/ARCHITECTURE.md`](./docs/architecture/ARCHITECTURE.md) — topologia e ownership (v0.3)
4. [`docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md`](./docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md) — implementação F2 e aceite operacional (delegate para [MCP plan](./docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e [F3 plan](docs/plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md) §F3.5)
5. [`docs/decisions/0001-fork-strategy.md`](./docs/decisions/0001-fork-strategy.md) — como avaliamos e incorporamos mudanças do OpenCode
6. [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md) — forks maduros para reuso

## Governança de capabilities e plans

Este repo segue **duas convenções paralelas** para manter o ciclo
"implementar capability → registrar contrato → melhorar comportamento"
auditável e reversível.

### 1. Capabilities — fonte de verdade dos contratos

Toda capability Positronic vive em **`positronic/docs/capabilities/`**, um
arquivo markdown por namespace (`project.md`, `journal.md`, `goal.md`,
etc.) com a tabela de capabilities + schemas de input/output, exemplos e
vínculo de ADR.

- **Quem edita:** apenas o agente, via
  `bun run docs:capabilities` (regenera a partir das
  tags TSDoc `@capability`/`@input`/`@output`/`@example`/`@adr` nas
  interfaces Effect). Não editar os arquivos manualmente — eles começam
  com `<!-- Generated by … -->` e o CI quebra se drift for detectado
  (`bun run docs:capabilities:check`).
- **Quando regenerar:** toda vez que uma capability nova for adicionada,
  renomeada, ou tiver input/output/example alterados em qualquer
  package `@positronic/*` ou em `packages/opencode/src/system-context/`.
- **Schema de versionamento:** capabilities não versionam sozinhas — a
  versão vive na ADR correspondente. Mudança de comportamento = ADR nova
  ou ADR atualizada; capabilities apenas refletem o estado atual do
  contrato.

Lista atual e tabela mestra estão em
[`docs/capabilities/README.md`](./docs/capabilities/README.md).

### 2. Plans — planejamento de mudanças em capabilities

Melhorias, refactors e novos comportamentos de uma capability são
**planejados e rastreados** em arquivos individuais dentro de
**`positronic/docs/plans/`**, no formato
`POSITRONIC_CAPABILITY_<NAME>_PLAN.md`. Cada plan detalha motivação,
escopo, definição de pronto, plano de testes e rollback.

- **Quem cria:** o agente, sempre que for implementar ou melhorar uma
  capability, antes de tocar código.
- **Quem consome:** o operador (decisão de prioridade) e o próprio
  agente (checklist de execução).
- **Relação com F-plans:** os plans F0–F3 continuam existindo e
  descrevem fases; os plans por capability são **filhos** dessas fases,
  vivem ao lado deles e são atualizados independentemente.
- **Status:** o plan passa por `rascunho → em aprovação → em execução →
  concluído`; status é atualizado ao final de cada etapa.

Índice e convenções detalhadas estão em
[`docs/plans/README.md`](./docs/plans/README.md).

### Regra de ciclo

> Mudança em código de capability → plan individual atualizado ou criado
> → `bun run docs:capabilities` regenerado → ADR tocada se comportamento
> mudar → commit com `feat/fix/refactor(positronic-<pkg>): …`.

Não commitar código de capability sem antes atualizar o plan
correspondente. Não commitar mudança de contrato (signature, schema)
sem ADR nova ou atualizada.

## Licença

MIT — ver [`LICENSE`](../LICENSE).

## Imagem OCI de referência

O contexto de build é o monorepo. O wrapper
`scripts/positronic-docker-build.py` exige catálogo auditado e worktree limpo
para candidato; não trate build diagnóstico com `--allow-dirty` como release.
Checkout, CI, imagem OCI, controlador de update e release nativa fixam Bun
1.4.2. As bases Debian da imagem estão por digest em `Dockerfile` e no
registro do wrapper. O build nativo confirma a mesma versão em
`scripts/positronic-native-build.py`.
`compose/core.compose.yml` é a referência OCI atual. O conteúdo F3.A anterior
ao monorepo é histórico, não uma instrução de build corrente.
