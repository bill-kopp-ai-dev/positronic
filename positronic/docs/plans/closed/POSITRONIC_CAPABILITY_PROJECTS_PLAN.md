# Plan — Capability `experimental.positronic.project.*`

- **Status:** arquivado (2026-10-17) — itens 1, 2 e 3 concluídos; item 4 delegado a R2
- **Date:** 2026-09-20
- **Owner:** `@positronic/projects`
- **Capability namespace:** `experimental.positronic.project.*`
- **ADR vigente:** [0007 — Projects registry](../decisions/0007-projects-registry.md)
- **Capability document:** [`../capabilities/project.md`](../../../../docs/reference/capabilities/project.md)
- **Plano de fase:** [POSITRONIC_F1_EXECUTION_PLAN.md](./closed/POSITRONIC_F1_EXECUTION_PLAN.md) §F1.1
- **Pendência delegada:** ver [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](../POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) item **R2 (`orphans()`)**. R1 concluída; ver atualização do item 3 abaixo.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada contra o
> código real confirmou que os itens 1 (duplicata `/projects`) e 2
> (persistência `opened` em `state.json`) já estão entregues. Itens
> 3 (reconciliação com `Project.Service` upstream) e 4 (capability
> `experimental.positronic.project.list.orphans`) foram delegados
> para o plano residual. Este plano permanece em `closed/` como
> referência histórica da decisão.

## Contexto e motivação

A capability `project` já entrega o contrato mínimo definido na
ADR 0007 (`list`, `info`, `create`, `open`, `close`), exposto como:

- service Effect (`Projects.Service`) em
  [`packages/positronic-projects/src/registry.ts`](../../../source/opencode/packages/positronic-projects/src/registry.ts)
- CLI subcommand `opencode projects list|info|open|close|create` em
  [`packages/opencode/src/cli/cmd/positronic-projects.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-projects.ts)
- slash commands `/projects`, `/project <name>`, `/project-close`,
  `/project-create` em
  [`packages/opencode/src/command/template/positronic/`](../../../source/opencode/packages/opencode/src/command/template/positronic/)
- rota HTTP `/experimental/positronic/projects` (servidor V2)
- rota TUI `/projects` (ProjectBrowser) em
  [`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)

A rodada de validação pré-F3 trouxe à tona **inconsistências de UX**
no menu de slash commands (duas entradas com o nome `/projects`),
**gaps de cobertura** entre a ADR 0007 e o estado atual do runtime
(active set ainda process-local, sem reconciliação com o
`Project.Service` upstream) e **três melhorias de baixo custo** que
aumentam a confiança do operador antes de promovermos a feature para
F3.

Este plan é o lugar onde essas mudanças são rastreadas, em paralelo
aos F-plans (F1 já está concluído para essa capability).

## Estado atual

Itens já implementados e aceitos:

- [x] Service `Projects.Service` com `list`, `info`, `create`, `open`,
      `close`, `isOpen`, `opened`, `resolveKey` (ADR 0007 §2).
- [x] Capsule schema v1 (`project.json`, `policy.json`, `PROJECT.md`)
      com escritas atômicas e mode 0o600 (ADR 0007 §3).
- [x] Path resolution via `paths.ts` (ADR 0007 §4), rejeita paths
      relativos, escapes `..`, symlinks como raiz, diretórios fora de
      `$POSITRONIC_PROJECTS/Projects/`.
- [x] CLI subcommand `opencode projects …`.
- [x] Slash commands `/projects`, `/project <name>`, `/project-close`,
      `/project-create`.
- [x] Rota TUI `/projects` com listagem por capsule + indicador de open
      + trust.
- [x] Rota HTTP `/experimental/positronic/projects`.
- [x] Capability document [`docs/capabilities/project.md`](../../../../docs/reference/capabilities/project.md)
      regenerável via `bun run docs:capabilities`.
- [x] Testes `paths.test.ts`, `capsule.test.ts`, `registry.test.ts` em
      `packages/positronic-projects/test/`.
- [x] Templates versionados em `positronic/share/templates/project/`
      (`PROJECT.md`, `policy.json`, `project.json`) consumidos pelo
      `Capsule.createCapsule` na criação (`F3.1.scaffold-project`).
      Defaults **altamente permissivos** (`trust: full`, `default:
      allow`, `rules: []`): `<positronic>` roda como agente autônomo
      no host do operador. Fallback para os literais hard-coded quando
      o diretório de templates está ausente (fork checkout slim).
      Templates podem ser substituídos via `POSITRONIC_PROJECT_TEMPLATES_DIR`.
      Resolução: caller options > template > literal.

## Escopo

### Dentro

1. Resolver a inconsistência do menu de slash commands: o comando
   `/projects` aparece duas vezes no popup de autocomplete da TUI —
   uma como ação de navegação da rota (descrição "Open projects") e
   outra como slash command (descrição "list projects under
   $POSITRONIC_PROJECTS/Projects/"). Decidir e implementar a
   separação entre **rota TUI** e **slash command**.
2. Persistir o active set além do ciclo de vida do processo
   (ADR 0007 §6 "Consequences" — diferido de F1.1 para F1.x).
   Salvar `opened` em `$POSITRONIC_HOME/state.json` e rehidratar no
   boot do `opencode serve`.
3. Reconciliar com o upstream `Project.Service` quando uma sessão
   abre um worktree: hoje o registry positronic e o upstream podem
   divergir sobre "qual projeto está ativo". Padronizar via
   `OPENCODE_PROJECT` e expor o estado conjunto via
   `experimental.positronic.project.opened`.
4. Adicionar capability **`experimental.positronic.project.list.orphans`**:
   listar paths abaixo de `$POSITRONIC_PROJECTS/Projects/` que não
   têm capsule válida (úteis para limpeza). ADR nova ou extensão da
   ADR 0007.

### Fora

- Adicionar campos ao `ProjectSummary` (mantemos o schema v1 até F3).
- Criar TUI route dedicada para `create` (criar pelo slash command
  `/project-create` continua sendo o caminho oficial).
- Implementar file-watcher para o diretório `Projects/` (deferido —
  scan sob demanda é suficiente).
- Substituir `OPENCODE_PROJECT` por um mecanismo de descoberta (F3).

## Mudanças propostas

### 1. Separar rota TUI `/projects` do slash command `/projects`

**Problema:** o popup de slash commands mostra o nome `/projects`
duas vezes, com descrições divergentes. Causa: a rota TUI está
registrada como slash command no registry de comandos da TUI.

**Solução proposta:**

- Manter `/projects` como **rota TUI** (`api.route.navigate("projects")`).
- Renomear o slash command para **`/projects-list`** (description:
  "list projects under $POSITRONIC_PROJECTS/Projects/"), evitando
  conflito de nome e mantendo o comportamento de listagem textual.
- Atualizar o template `projects.txt` e o registro em
  `command/index.ts` (`Positronic.PROJECTS` → `Positronic.PROJECTS_LIST`).
- Atualizar a TUI route para usar a keybind `positronic.projects.open`
  (já existe) sem depender do slash command.

**Tarefas:**

- [ ] Decidir entre manter `/projects` como rota e renomear o slash
      command, **ou** manter o slash command e remover a entrada de
      rota do menu de autocomplete.
- [ ] Implementar a escolha em `packages/opencode/src/command/index.ts`
      e `packages/tui/src/feature-plugins/positronic/`.
- [ ] Atualizar o template correspondente em
      `packages/opencode/src/command/template/positronic/`.
- [ ] Regenerar `docs/capabilities/project.md` (verificar se algum
      `@example` mudou) com `bun run docs:capabilities`.
- [ ] Smoke test no popup de slash commands da TUI: cada nome
      aparece exatamente uma vez.

**ADR tocada:** nenhuma (mudança puramente de UX / wiring, contrato
inalterado).

### 2. Persistir `opened` em `$POSITRONIC_HOME/state.json`

**Problema:** o active set é process-local — reiniciar `opencode serve`
perde a marcação de projeto ativo. Operador precisa reabrir manualmente.

**Solução proposta:**

- Criar `packages/positronic-projects/src/state.ts` (já existe —
  verificar wiring) com `loadOpened()` / `saveOpened(summary[])` em
  `$POSITRONIC_HOME/state.json` (mode 0o600, escrita atômica).
- Chamar `saveOpened()` no `open()` / `close()` após mutação do Map.
- Chamar `loadOpened()` no `init()` do service para rehidratar o Map.
- Garantir que o upstream `OPENCODE_PROJECT` continua sendo respeitado
  e tem precedência sobre o estado persistido (compatibilidade).

**Tarefas:**

- [ ] Auditar `packages/positronic-projects/src/state.ts` (existe ou
      precisa ser criado?).
- [ ] Adicionar/atualizar testes em `state.test.ts`.
- [ ] Documentar o arquivo em `state.json` na ADR 0007 §6 (atualizar
      ADR para refletir o deferimento sendo cumprido).
- [ ] Smoke test: `opencode projects open demo`, reiniciar `opencode
      serve`, verificar que `opencode projects opened` retorna
      `demo`.
- [ ] Validar interação com `OPENCODE_PROJECT`.

**ADR tocada:** [0007](../decisions/0007-projects-registry.md) §6 —
atualizar para "Active project é persistido em
`$POSITRONIC_HOME/state.json` e rehidratado no boot".

### 3. Reconciliar com `Project.Service` upstream

**Concluído em 2026-10-17 como R1**, com aprovação explícita do operador.
A [ADR 0007 §6](../../decisions/0007-projects-registry.md#6-active-project-tracking)
revisada supersede a ordem anterior. A seleção efetiva é
`sessão > OPENCODE_PROJECT válido > estado válido > nada`, isolada por
execução Effect e independente da seleção persistida do operador.

- [x] Hook real identificado em `SystemContextRegistry.registerTurn().load()`
      na extensão Positronic; o resolver compartilhado é
      `ProjectV2.Service.resolve()`, também usado por `Project.Service`.
- [x] Reconciliação implementada em `RegistryImpl.withSession()` e aplicada
      ao contexto V2 e legado, sem persistir escolhas transitórias.
- [x] Integração com sessões V2 reais e worktree Git real; clone com mesmo
      ID não herda capsule, e sessões concorrentes permanecem isoladas.
- [x] ADR 0007 §6 atualizada com contrato ratificado e supersedência formal.

O callback hipotético de abertura, a capability `project.resolve` e métodos
`SessionV2.start`/`Project.bootstrap` sugeridos originalmente não foram
usados: o carregamento de contexto por turno é o ponto existente adequado.
A leitura HTTP/CLI de `opened` continua apresentando a seleção do operador;
`opened()` dentro de `withSession()` apresenta o snapshot da sessão.

Evidências e limites no
[relatório R1](../../reports/POSITRONIC_PROJECT_RECONCILIATION_R1_2026-10-17.md).

### 4. Capability `project.list.orphans`

**Problema:** capsules inválidas (path órfão, JSON corrompido) ficam
invisíveis para o operador. Hoje o `list()` reporta-as inline via
`issue`, mas não há um comando dedicado para varrer e listar.

**Solução proposta:**

- Adicionar método `orphans(): Effect<readonly {projectRoot, issue}[]>`
  na interface `Projects.Interface`.
- Adicionar capability `experimental.positronic.project.list.orphans`
  no registry.
- Expor via CLI `opencode projects orphans`.
- (Opcional) slash command `/projects-orphans` com sugestão de
  `opencode projects delete <name>` para limpeza.

**Tarefas:**

- [ ] Implementar `orphans()` em `registry.ts`.
- [ ] Adicionar testes em `registry.test.ts`.
- [ ] Adicionar entrada no CLI `positronic-projects.ts`.
- [ ] Atualizar `@example` no TSDoc e regenerar capabilities.
- [ ] Atualizar `docs/capabilities/README.md` e `project.md`.

**ADR tocada:** [0007](../decisions/0007-projects-registry.md) §2
(atualizar API do service) — provavelmente merece **ADR 0018**
própria se o comportamento divergir materialmente.

## Plano de testes

Comandos exatos (a rodar dentro de `source/opencode/`):

```bash
# Sanidade geral do package
bun --cwd packages/positronic-projects test

# Typecheck focado
./positronic/scripts/positronic-typecheck.sh

# Regenerar capabilities e validar drift
bun run docs:capabilities
bun run docs:capabilities:check

# Smoke manual do CLI
opencode projects list
opencode projects info alternative-positronic
opencode projects open alternative-positronic
opencode projects opened
opencode projects close alternative-positronic
opencode projects orphans      # item 4

# Smoke manual via slash commands na TUI
# (subir `bun dev` em tmux, exercitar /projects e /project <name>)
```

Cenário manual end-to-end:

1. Subir `bun dev` em tmux.
2. Validar que o popup de slash commands mostra `/projects` apenas
   uma vez (item 1).
3. Criar `demo2` via `/project-create demo2`, abrir via
   `/project demo2`, fechar via `/project-close demo2`.
4. Reiniciar `bun dev`, validar que `demo2` continua marcado como
   aberto se foi aberto **e** não foi fechado (item 2).
5. Em uma sessão V2 com `OPENCODE_PROJECT` apontando para outro
   path, validar que o registry positronic reflete a escolha do
   upstream (item 3).
6. Criar manualmente um diretório órfão em
   `$POSITRONIC_PROJECTS/Projects/_broken/` sem capsule e rodar
   `opencode projects orphans` (item 4).

## Definition of Done

- [x] Item 1 implementado e validado no popup de slash commands.
      **Resolvido por refatoração 2026-09-23** (ver ADR 0007
      §"Consequences" linhas 226-241): os 3 comandos hoje
      (`/projects`, `/projects-navigator`, `/projects-list`) têm
      descrições e propósitos distintos — a duplicata idêntica
      citada neste plan deixou de existir.
- [x] Item 2 implementado, com testes e ADR 0007 §6 atualizada.
      **Resolvido em 2026-10-17** (auditoria dos itens em aberto).
      `positronic-projects/src/state.ts` provê
      `readActiveState`/`writeActiveState` (atomic write mode 0o600,
      schema v1); `RegistryImpl.open/close/restore` persistem e
      reidratam em `$POSITRONIC_HOME/state.json`; `restore()` é
      invocado no boot do Global Agent
      (`positronic-global-agent/src/service.ts` contexto). ADR 0007
      §6 atualizada nesta mesma auditoria.
- [ ] Item 3 implementado, com testes de integração e ADR 0007 §6
      atualizada. **Owner pendente** (depende de padronização de
      chaves com upstream). Sem data alvo.
- [ ] Item 4 implementado, com capability nova registrada e
      documentada (regeneração de `docs/capabilities/project.md`).
      **Owner pendente** (parcialmente coberto por `ProjectListItem.issue`
      em `registry.ts` `list()`; falta o método dedicado `orphans()`
      + CLI `projects orphans` + slash opcional). Sem data alvo.
- [x] `bun run docs:capabilities:check` passa sem drift.
      Cap doc já reflete os 4 capabilities entregues.
- [ ] `./positronic/scripts/positronic-typecheck.sh` passa.
      Não revalidado nesta auditoria.
- [ ] Smoke manual do cenário end-to-end concluído e registrado
      como comentário neste plan (com data e commit hash). Itens
      manuais que continuam aplicáveis: 3 (reconciliação upstream)
      e 4 (`orphans`).
- [x] ADR 0018 criada (se item 4 exigir) ou ADR 0007 atualizada e
      commitada. ADR 0007 §6 atualizada para refletir
      persistência em `state.json` (não mais "process-local").

> Itens 1 e 2 concluídos em 2026-10-17 (auditoria dos itens em
> aberto). Itens 3 e 4 continuam `[ ]` aguardando owner + data
> alvo. Promover para `[x]` somente após commit de entrega
> específico. Última auditoria: 2026-10-17.

## Rollback / plano B

- Itens 1 e 4 são wiring/contrato — rollback = reverter o commit.
- Itens 2 e 3 envolvem persistência: se o carregamento de
  `state.json` falhar ou corromper, o `init()` deve fazer fallback
  para "active set vazio" e logar warning. Não pode quebrar boot do
  servidor.
- ADR 0007 §6 hoje diz explicitamente "active set é process-local";
  o rollback para essa frase é aceitável se a persistência
  apresentar problemas em produção.

## Status atual e histórico

- **2026-09-20** — Plan criado. Itens 1--4 em `em execução` (todos
  ainda não iniciados).
- **2026-09-21** — Item 5 (F3.1.scaffold-project) concluído:
  templates versionados em `positronic/share/templates/project/`,
  `Capsule.createCapsule` resolve instruções/política/config via
  `projectTemplatesDir()` com fallback para os literais; testes em
  `capsule.test.ts` (`seeds the capsule from F3.1.scaffold-project
  install templates when present`, `capsule overrides: caller options
  win over the F3 templates`); defaults permissivos `trust: full`,
  `default: allow`, `rules: []`.
- **2026-09-21** — Item 6 (criação interativa via skill global
  `project-bootstrap`) planejado em
  [POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md](./POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md)
  e implementado: skill versionada em
  `positronic/share/templates/global-skills/project-bootstrap/SKILL.md`,
  asset embarcado em
  `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md`,
  `SKILL_PROJECT_BOOTSTRAP_CONTENT` exportado por
  `@positronic/skill-workshop` (com testes em `meta-skill.test.ts`),
  `/project-create $ARGUMENTS` agora entrega o conteúdo da skill junto
  com o template da Fase A em `command/index.ts`. CLI
  `projects create` ganhou `--skip-bootstrap` e `--bootstrap-only`
  (mutuamente exclusivos) e imprime dica para `/project <name>` no
  caminho headless. `F3.1` DoD atualizado para incluir a skill
  `project-bootstrap` na lista do install scaffold.
