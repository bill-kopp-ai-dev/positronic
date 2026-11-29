# ADR 0018 — Skills management (hierarquia `/skill-*`, proteção assimétrica e TUI)

- **Status:** Accepted
- **Date:** 2026-09-22
- **Phase:** F4
- **Deciders:** operador + agente
- **Companions:** [ADR 0013](./0013-skill-workshop.md), [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)

## Context

A capacidade de skills evoluiu para dois objetos com regimes diferentes:

- **Global Skills** (`$POSITRONIC_HOME/global-skills/<name>/SKILL.md`) são
  instaladas uma vez e usadas por todo agente instalado. São mutações
  com efeito durável no host.
- **Local Skills** (`<projectRoot>/.positronic/skills/<name>/SKILL.md`)
  são instaladas uma vez por projeto e ficam confinadas ao projeto.

Hoje a única superfície do operador é `/skill-workshop` (revisão de
staging), com atalhos auxiliares. Falta:

1. Uma hierarquia `/skill-*` que cubra **listar**, **mostrar**,
   **criar**, **editar** e **deletar** skills globais e locais.
2. Uma proteção assimétrica: Local Skills podem ser editadas/removidas
   em fluxo direto; Global Skills exigem confirmação explícita do
   operador a cada aprovação. O guard deve ser uniforme entre slash,
   CLI, TUI e HTTP.
3. Uma TUI robusta anexada à rota `/skill-workshop`, análoga à
   `/projects`, com três abas (`Staging`, `Global`, `Local`) e ações
   consistentes.

## Decision

Quatro decisões compõem a F4:

1. **Hierarquia `/skill-*`**. Os cinco comandos canônicos são
   `/skill-list`, `/skill-show`, `/skill-create`, `/skill-edit`,
   `/skill-delete`. `/skill-workshop` permanece como entrada canônica
   de **revisão de staging**; `/skill-workshop:request` permanece como
   alias deprecado por uma versão de `/skill-create` com meta-skill
   embarcada. O grupo CLI paralelo é `positronic skill {list, show,
   create, edit, delete}`. O grupo `positronic skill-workshop` mantém-se
   para revisão de staging.

2. **Proteção `--i-understand-this-is-global`**. Toda aprovação de uma
   mutação Global (criação, update via proposta, delete via proposta)
   exige confirmação textual ou flag explícita. A confirmação na TUI é
   a frase exata `create global skill <name>`, `update global skill
   <name>` ou `delete global skill <name>` (case-sensitive). No CLI, é a
   flag `--i-understand-this-is-global` em `positronic
   skill-workshop approve`. O guard é **centralizado no service layer**
   em `assertGlobalMutationAcknowledged({ scope, acknowledgement })`,
   que retorna `WorkshopError({ reason: "forbidden-global-action" })` se
   a aprovação muta uma Global Skill sem confirmação. Esse é o último
   portão — slash, CLI, TUI e HTTP não conseguem pular.

3. **TUI anexada à rota `/skill-workshop`**. A rota mantém o atalho
   `Ctrl+Shift+K` e o comando `positronic.skill-workshop.open`. A view
   simples atual é substituída por `SkillsLayout` (estrutura espelhada
   de `projects/`), com três abas, split-pane, browse, filter, detail,
   edit (Local: direto; Global: cria proposta), confirm-global e
   bindings declarativos.

4. **Reuso da confirmação no service layer + schema v2 compatível**. O
   `proposal.json` evolui para v2 com `operation: "create" | "update" |
   "delete"` e `acknowledgeGlobal?: boolean`. O decoder interpreta
   propostas v1 como `create`. `approve` publica, substitui ou remove
   atomicamente conforme a operação. `SkillManage.Service` ganha as
   capacidades `list`, `show`, `edit` e `delete` sobre o destino final
   (Local: direto; Global: sempre via proposta).

## Vocabulary

### Approval recovery and revisions (2026-11-29)

Workshop update and delete proposals record a SHA-256 revision of the
canonical skill directory, including supporting files and symlink targets.
Approval rechecks that revision under the skill lock before recording an
approval intention and applying the effect. Older staged update/delete
proposals without a revision remain readable but must be restaged; v1 create
proposals remain approvable. A persisted intention is reconciled by retrying
the same approval and note; rejection cannot replace an in-progress approval.
Delete renames the directory to a proposal-specific tombstone so retry can
distinguish an applied removal from an absent destination. An interrupted
cleanup may leave that tombstone for inspection. The locks coordinate
participating writers; filesystem editors that ignore them are not protected
by a universal atomic compare-and-swap.

- **Global Skill**: `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`.
- **Local Skill**: `<projectRoot>/.positronic/skills/<name>/SKILL.md`.
- **Staged proposal**: `$POSITRONIC_HOME/agents/<agent-id>/workshop/
  <proposal-id>/`. v1 = create; v2 = create/update/delete.
- **Asymmetric protection**: Local Skills são operadas em fluxo direto;
  Global Skills exigem confirmação textual/flag explícita em toda
  aprovação.

## Consequences

- Operador descobre, mostra, cria, edita e deleta skills pelos comandos
  `/skill-*` e pelo grupo CLI `positronic skill …`.
- Descoberta de `SKILL.md` não registra um slash command. Skills ficam
  disponíveis ao agente pela tool `skill`, listagem e contexto
  `available_skills`; um comando humano que precise carregar uma skill deve
  ser registrado explicitamente em configuração ou por outra superfície
  intencional. A mudança remove os slash commands antigos criados somente
  pela descoberta; clientes ACP também recebem apenas comandos registrados.
- Nenhuma mutação global é executada sem confirmação textual/flag
  uniforme em slash, CLI, TUI e HTTP — guard no service layer.
- TUI robusta com a mesma ergonomia da `/projects`, três abas e ações
  por escopo.
- Schema v2 compatível v1 — staging existente continua legível.
- Helpers de seed/upgrade resolvem o destino Global como o arquivo
  `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`; upgrades retornam o diff
  antes de qualquer escrita, exigem o hash observado no preview para aplicar,
  preservam uma cópia de backup e recusam conteúdo que mudou desde a revisão.
  O seed da instalação nunca substitui uma skill existente.

## Alternatives Considered

- Manter `/skill-workshop` como única entrada: rejeitada, pois não cobre
  as diretrizes 1, 2 e 3 (listar diretamente, mostrar, editar/deletar
  Local direto, TUI robusta).
- Criar rota paralela `/skills`: rejeitada, duplica atalho.
- Allowlist de Global Skills editáveis: rejeitada, aumenta superfície
  de manutenção sem ganho real.
- Guard somente no handler HTTP: rejeitada, deriva de validação entre
  pontos de entrada.

## References

- [ADR 0013](./0013-skill-workshop.md) — workshop base
- [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)
- [POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
