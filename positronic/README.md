# alternative-positronic

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente operacional cognitivo.

`alternative-positronic` é o fork `<positronic>`, baseado em `anomalyco/opencode`, que adiciona features para um OS agent dedicado, headless, permissivo. Inspirado pelo `positronic-dev` (projeto irmão construído do zero) mas implementado como fork real para reuso de updates upstream.

## Status

- **Fase:** validação interativa pré-F3. F1.1--F2.8 estão implementadas,
  incluindo o rebranding visual `<positronic>`, mas o aceite operacional de
  F2 está em andamento.
- **Objetivo imediato:** testar e ajustar Projects, Journal, Goal, Schedule,
  MCP Docker, Skill Workshop, Memory Navigator e Global Agent em ciclos curtos
  com evidência reproduzível.
- **Próxima etapa:** F3 permanece planejada para installer, systemd user,
  release pipeline, marketplace e clientes remotos. Ela só começa após a
  conclusão ou aceite explícito dos achados pré-F3.
- **Estratégia de fork:** [ADR 0001](./docs/decisions/0001-fork-strategy.md) — cherry-pick modular sob demanda, com `source/opencode/` versionado como **submódulo git** deste repo.
- **Plano atual:** [`docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md`](./docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md) — F2 (MCP, Skills Workshop, Memory Graphify, TUI) concluído; pendências delegadas a [`docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md`](./docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e [`docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md`](./docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md) §F3.5
- **Guia de validação:** [`../TEST-GUIDE.md`](../TEST-GUIDE.md) — instalação
  em máquina de testes, roteiro por feature e ciclo após alterações.
- **Repositório:** [`bill-kopp-ai-dev/alternative-positronic`](https://github.com/bill-kopp-ai-dev/alternative-positronic) — branch `main` contém a voz Positronic + `.gitmodules` apontando para `fork-tracking-main`, que carrega os packages F1/F2. Ver [AGENTS.md](./AGENTS.md) §"Sync com upstream" para fluxo.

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
Veja o [contrato e keymap](./docs/JOURNAL_MAINTENANCE.md#journal-navigator)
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

1. Existe no upstream? → reusa via `@opencode-ai/*`
2. Existe em fork/plugin maduro? → embed com atribuição
3. Existe em positronic-dev? → adapta conceito (não código)
4. Não existe em nenhum lugar? → implementa com ADR assinado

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

## Estrutura

Este repo tem **duas camadas**:

- **`positronic/`** — voz do projeto: ADRs, planos, capabilities, scripts de
  fork, config permissiva, AGENTS.md, este README. Tudo aqui é Positronic;
  toda alteração Positronic vive aqui.
- **`source/opencode/`** — submódulo git que carrega o fork tracking do
  base upstream com os 11 packages Positronic. Esse submódulo segue a
  branch `fork-tracking-main` no próprio repo (não no upstream direto), e
  adiciona uma camada de sync para puxar o que o `anomalyco/opencode`
  evoluir.

```
alternative-positronic/                      (origin/main)
├── .gitmodules                              # source/opencode → fork-tracking-main
├── .github/workflows/                       # CI sanity (root)
├── LICENSE                                  # MIT
├── README.md                                # visão geral do fork
├── TEST-GUIDE.md                            # instalação e validação pré-F3
├── package.json                             # workspaces → source/opencode/packages/*
├── opencode.jsonc                           # config permissivo
├── source/opencode/                         # SUBMÓDULO @ fork-tracking-main
│   ├── .git/                                # (gerado) metadados do submódulo
│   ├── packages/positronic-*                # 11 packages F1/F2 (código Positronic)
│   ├── packages/opencode/                   # CLI + servidor V2 do upstream
│   └── ...                                  # restante do fork tracking
└── positronic/                              # voz Positronic (este repo)
    ├── AGENTS.md                            # convenções de engenharia
    ├── README.md                            # este arquivo
    ├── opencode.example.jsonc               # template de config permissivo
    ├── docs/
    │   ├── ARCHITECTURE.md                  # topologia (v0.2)
    │   ├── decisions/                       # ADRs 0001-0017
    │   ├── plans/                           # planos F0–F3
    │   ├── capabilities/                    # contratos de capability F1/F2
    │   ├── reference/                       # positronic-dev-notes
    │   └── research/                        # OPENCODE_FORKS_RESEARCH
    └── scripts/                             # positronic-setup-fork.sh, -sync-upstream.sh, etc.
```

## Como começar

```bash
# 1. Clonar este repo E o submódulo (uma linha por vez)
git clone git@github.com:bill-kopp-ai-dev/alternative-positronic.git
cd alternative-positronic
git submodule update --init --recursive

# 2. Configurar remotes e branches do fork tracking
./positronic/scripts/positronic-setup-fork.sh

# 3. Instalar dependências e validar o runtime
cd source/opencode
bun install
bun --cwd packages/opencode typecheck

# 4. Gerenciar os serviços F1/F2 pelo CLI (a partir de source/opencode/)
opencode projects list
opencode journal note list <project> --server http://127.0.0.1:4096
opencode goal status --session <session-id>
opencode schedule list
opencode heartbeat status
opencode mcp-docker registry
opencode skill-workshop list
opencode dream status
opencode token list

# 5. (Opcional) Sync com upstream sob demanda (do fork tracking)
./positronic/scripts/positronic-sync-upstream.sh
```

## Atualizando o submódulo

Quando alguém empurra novos commits para `origin/fork-tracking-main`:

```bash
# da raiz deste repo
git submodule update --remote source/opencode
git add source/opencode
git commit -m "chore(repo): bump source/opencode submodule"
```

Para validar alterações locais no fork tracking antes de propagar:

```bash
cd source/opencode
# edite normalmente
git add -p && git commit
git push origin main:fork-tracking-main
# depois atualize a referência do submódulo do repo raiz
cd ../.. && git submodule update --remote source/opencode && git commit -am "chore(repo): bump submodule"
```

## Documentos de leitura obrigatória

1. [`AGENTS.md`](./AGENTS.md) — convenções de engenharia
2. [`../TEST-GUIDE.md`](../TEST-GUIDE.md) — instalação e ciclo de validação pré-F3
3. [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — topologia e ownership (v0.3)
4. [`docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md`](./docs/plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md) — implementação F2 e aceite operacional (delegate para [MCP plan](./docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e [F3 plan](./docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md) §F3.5)
5. [`docs/decisions/0001-fork-strategy.md`](./docs/decisions/0001-fork-strategy.md) — como sincronizamos com upstream (via submódulo)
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
  `cd source/opencode && bun run docs:capabilities` (regenera a partir das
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

MIT — ver [`LICENSE`](./LICENSE).

## Imagem Docker candidata local

O build, os entrypoints `run`/`server`/`version`, os mounts e os secrets da
etapa F3.A estão documentados em [docker-runtime.md](./docs/docker-runtime.md).
A imagem local usa o gitlink fixado; F3.8 adapta sua origem ao monorepo.
