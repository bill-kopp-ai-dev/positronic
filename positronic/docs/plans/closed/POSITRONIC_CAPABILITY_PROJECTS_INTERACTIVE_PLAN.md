# Plan — Capability `experimental.positronic.project.create`: criação interativa orientada por skill global

- **Status:** implementado (2026-09-21)
- **Date:** 2026-09-21
- **Owner:** `@positronic/projects` + `@positronic/skill-workshop` (skill `project-bootstrap`)
- **Capability namespace:** `experimental.positronic.project.create` (mudança de comportamento)
- **Capability vigente:** [`../capabilities/project.md`](../../../../docs/reference/capabilities/project.md)
- **Planos relacionados:**
  - [POSITRONIC_CAPABILITY_PROJECTS_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)
    (itens 1–5 já entregues; este plan é o item 6).
  - [POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md)
    (define a raiz canônica `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`).
  - [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)
    §F3.1 (instalação dos templates de identidade + skill-creator global).

## Contexto e motivação

O comando `projects create <nome>` (CLI em
`packages/opencode/src/cli/cmd/positronic-projects.ts`) e o slash
command `/project-create $ARGUMENTS` (template em
`packages/opencode/src/command/template/positronic/project-create.txt`)
hoje executam um caminho direto e determinístico: o operador informa
`<name>` (e opcionalmente `--display-name` e `--trust`) e a cápsula é
criada em
`$POSITRONIC_PROJECTS/Projects/<name>/.positronic/` com
`PROJECT.md`, `policy.json` e `project.json` copiados do
`F3.1.scaffold-project`.

O problema é que o `PROJECT.md` recém-instalado ainda é um template
genérico — permissivo, mas **vazio de contexto específico do
projeto**. O operador precisa abrir o editor logo em seguida para
preencher:

- propósito do projeto (descrição curta para `<projects>`);
- arquitetura / linguagem / comandos de teste / deploy;
- convenções (commit, branch, lint, formatter);
- MCPs do projeto (declarados em `<projectRoot>/.positronic/mcp.json`);
- preferências do operador para esse repo (linguagem, foco de revisão);
- skill local opcional (ex.: `release-notes` específico do repo).

Hoje essa customização é feita de forma tácita depois da criação, em
uma segunda (ou terceira) interação com o agente. Isso quebra a
_unidade de intenção_ — o operador pediu "criar o projeto foo" e teve
que, em sequência, "abrir o projeto foo", "preencher o PROJECT.md",
"registrar o MCP do GitHub", "abrir goal de setup", etc. Para projetos
simples (um repo pessoal) isso é fricção leve; para projetos reais
(workspace de cliente, monorepo com MCPs customizados) é fricção
significativa.

Queremos adicionar o **agente ao loop de criação**, transformando o
comando em duas fases:

1. **Fase A (determinística)** — executada hoje: `projects create
   <nome>` cria a cápsula a partir dos templates
   `F3.1.scaffold-project` (`PROJECT.md`, `policy.json`,
   `project.json`) com modos 0o600.
2. **Fase B (interativa)** — nova: o agente entra em modo de perguntas
   para coletar as customizações do projeto e gravar tudo na cápsula
   recem-instalada antes de devolver o controle ao operador.

A Fase B deve ser implementada como uma **skill global empacotada**
chamada `project-bootstrap`, registrada em
`$POSITRONIC_HOME/global-skills/project-bootstrap/SKILL.md`. Isso é
consistente com o padrão da `skill-creator` (entregue em
[`POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md`](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md))
e mantém a regra **"skills globais nunca se auto-instalam"** — a skill
só entra em vigor após o `F3.1.scaffold` ter copiado o template no
install.

## Estado atual (relevante para este plan)

- [x] `@positronic/projects` com `create()` aceitando
      `{ name, displayName?, instructions?, trust? }` e gravando os
      três arquivos da cápsula.
- [x] `F3.1.scaffold-project` (item 5 do plano de projects) copia os
      templates de `positronic/share/templates/project/` na criação.
- [x] Slash command `/project-create $ARGUMENTS` chamando
      `experimental.positronic.project.create`.
- [x] CLI `projects create <name> [--display-name] [--trust]` em
      `packages/opencode/src/cli/cmd/positronic-projects.ts`.
- [x] Skill `skill-creator` em
      `$POSITRONIC_HOME/global-skills/skill-creator/SKILL.md`
      (descoberta automaticamente como slash command pelo
      `command/index.ts:168`).
- [x] Capability document
      [`docs/capabilities/project.md`](../../../../docs/reference/capabilities/project.md)
      regenerável via `bun run docs:capabilities`.
- [ ] **Skill `project-bootstrap` global empacotada** ← este plan.
- [ ] **Slash command `/project-create` invoca a skill depois de
      criar** ← este plan.
- [ ] **CLI `projects create` aceita modo `--skip-bootstrap` e modo
      `--bootstrap-only`** ← este plan. (Originalmente propusemos
      `--no-bootstrap`, mas o yargs consome silenciosamente qualquer
      flag `--no-X` como negacao implicita de `--X`; o flag publico
      foi renomeado para `--skip-bootstrap`. Veja §3 e o caveat no
      `positronic-projects.ts` builder.)
- [ ] **`/project-create` (sem argumentos) entra na Fase B antes da
      Fase A** ← este plan.

## Escopo

### Dentro

1. Criar a skill `project-bootstrap` em
   `positronic/share/templates/global-skills/project-bootstrap/SKILL.md`,
   espelhada para `$HOME/.positronic/global-skills/project-bootstrap/SKILL.md`
   pelo `F3.1.scaffold` (já existente).
2. Modificar o template `/project-create` em
   `packages/opencode/src/command/template/positronic/project-create.txt`
   para que:
   - quando o operador fornece `<name>` como argumento posicional,
     invoque a skill `project-bootstrap` após criar a cápsula;
   - quando o operador digita apenas `/project-create` (sem
     argumentos), a primeira pergunta da skill seja o nome do projeto
     e a Fase A só aconteça **depois** da coleta do nome.
3. Modificar a CLI `projects create` para:
   - aceitar `<name>` posicional **opcional** (default ausente, ou
     seja, `projects create` sozinho aborta com mensagem clara —
     "missing <name>" — apontando para `--bootstrap-only` ou para o
     slash command `/project-create`); o yargs é o guardiao desse
     contrato via `.check()`;
   - ganhar `--skip-bootstrap` para suprimir a Fase B;
   - ganhar `--bootstrap-only` para entrar na Fase B sem criar a
     cápsula (útil quando o operador quer reconfigurar um projeto
     existente);
   - continuar imprimindo apenas `created project <name>` (Fase A
     conclúida) — a Fase B acontece **depois** do CLI devolver o
     controle, no mesmo turno do agente.
   - **Caveat do yargs**: `--no-X` e interpretado pelo yargs como
     negacao de `--X` mesmo quando `--X` nao esta registrado, o que
     silenciosamente consumia `--no-bootstrap`. Por isso o flag
     publico e `--skip-bootstrap` (descricao acima).
4. Adicionar testes:
   - `positronic-projects/test/capsule.test.ts`: smoke
     `create → readCapsule` continua passando (Fase A inalterada).
   - `positronic-skill-workshop/test/store.test.ts` (ou novo
     `meta-skill.test.ts`): `SKILL_PROJECT_BOOTSTRAP_CONTENT` é
     exportado e o conteúdo é idêntico ao template em
     `positronic/share/templates/global-skills/`.
5. Documentação:
   - Atualizar `docs/capabilities/project.md` (regenerado) para
     mencionar a Fase B e a skill `project-bootstrap`.
   - Atualizar `TEST-GUIDE.md` seção `projects create` (L289) com a
     sequência programática das duas fases.
   - Atualizar `POSITRONIC_F3_EXECUTION_PLAN.md` §F3.1 (Definition of
     Done) para incluir "skill `project-bootstrap` instalada em
     `$POSITRONIC_HOME/global-skills/`".
   - Atualizar o item 6 do
     `POSITRONIC_CAPABILITY_PROJECTS_PLAN.md` (este plan) no
     "Status atual e histórico" quando implementado.

### Fora

- Auto-instalar a skill `project-bootstrap` no F3.1.scaffold é uma
  **mudança estrutural** porque o F3.1 hoje só copia identidade
  (`AGENTS.md`, `SOUL.md`, `USER.md`) e journals. A skill
  `project-bootstrap` vai entrar como item adicional da Definition
  of Done do F3.1 e como tarefa do item 6 (este plan), mas a
  implementação concreta (extensão do `F3.1.scaffold` para cobrir
  `global-skills/<name>/SKILL.md`) será feita em um commit separado
  que respeita a paridade dev/prod já garantida pelo
  `positronic-dev.sh` (`POSITRONIC_HOME=$HOME/.positronic`).
- Adicionar uma capability `experimental.positronic.project.bootstrap`
  nova. A skill é um cidadão de primeira classe do prompt, não uma
  capability HTTP; manter o registro de capabilities focado no
  capability contract.
- Persistir um "rascunho de bootstrap" se a Fase B for interrompida
  no meio. A skill é por turno: se o operador fechar a sessão, perde
  o estado. Fica como item de follow-up (item 7 deste plan).
- Internacionalizar a skill. Por enquanto, o conteúdo da skill é em
  inglês (consistente com `skill-creator`); a Fase B fala a língua
  do operador via `USER.md` locale (regra 6 de `AGENTS.md`).

## Mudanças propostas

### 1. Skill `project-bootstrap` global

**Path versionado:**
[`positronic/share/templates/global-skills/project-bootstrap/SKILL.md`](../../share/templates/global-skills/project-bootstrap/SKILL.md)
(novo).

**Path instalado:**
`$POSITRONIC_HOME/global-skills/project-bootstrap/SKILL.md` (0o600).
Copiado pelo `F3.1.scaffold` (a ser estendido) e pelo
`positronic-dev.sh` (`mkdir -p
"$POSITRONIC_HOME/global-skills/project-bootstrap"` já existe).

**Conteúdo proposto (resumo da skill):**

- **Trigger**: "Configure the newly-created or selected project by
  collecting operator preferences and persisting them into the
  project's capsule."
- **Frontmatter**: `name: project-bootstrap`, `description` dizendo
  quando aplicar.
- **Inputs explícitos** (lidos via prompt para o operador):
  1. **Display name** (default = nome do diretório; o operador pode
     customizar);
  2. **Description** (uma linha que vai para `project.json.description`
     e aparece no `<projects>` listing);
  3. **Trust level** (`full | minimal | default`; default `full` —
     consistente com `F3.1.scaffold-project`);
  4. **Stack primário** (livre; vai para `PROJECT.md` seção "Stack";
     ex.: `bun + effect + opencode`);
  5. **Comandos de verificação** (ex.: `bun test`,
     `bun run typecheck`; vão para `PROJECT.md` seção "Verify");
  6. **MCPs do projeto** (lista; cada um vira entrada em
     `<projectRoot>/.positronic/mcp.json` usando
     `experimental.positronic.mcp.set` ou equivalente);
  7. **Lint / formatter** (opcional; vão para `PROJECT.md` seção
     "Conventions");
  8. **Local Skills** (opcional; cada `name` vira uma skill local
     via `experimental.positronic.skill.workshop.propose` com
     `scope: "project"`).
- **Comportamento**:
  - Ler o estado atual da cápsula com
    `experimental.positronic.project.info` (caminho:
    `<projectRoot>/.positronic/`).
  - Perguntar **um item por vez**, em ordem, sem repetir perguntas
    para as quais o operador já respondeu nesta sessão.
  - Se o operador digitar `/project-create` sem `<name>`, a primeira
    pergunta **deve ser** "Qual é o nome do projeto?" — e só então
    disparar a Fase A (`projects create <name>`) **dentro do mesmo
    turno**, antes de continuar com as perguntas.
  - Persistir cada resposta com a capability apropriada
    (`updateInstructions`, `updatePolicy`,
    `skill.workshop.propose`, etc.) — **nunca** editar
    `PROJECT.md`/`policy.json` via `write` cru.
  - **Não iniciar goal, journal, schedule, ou memory** — esses são
    comandos separados do operador.
  - Ao final, listar o que foi alterado e sugerir o próximo passo
    (`/project <name>`, `/journal <name>`, `/goal create`).
- **Quando NÃO usar**: projeto já configurado, edição pontual de
  uma capability existente, re-configuração pequena (use
  `--display-name`, `--trust` ou `positronic project instructions
  edit`).

### 2. Slash command `/project-create` atualizado

**Arquivo:**
[`packages/opencode/src/command/template/positronic/project-create.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/project-create.txt)
(modificado).

**Novo fluxo programático**:

1. O operador digita `/project-create` ou `/project-create <name>`
   (com ou sem flags `--display-name`, `--trust`).
2. O template do slash command:
   - Se `<name>` foi fornecido, chama
     `experimental.positronic.project.create` (Fase A) imediatamente
     com os argumentos parseados.
   - Se `<name>` **não** foi fornecido, **delega tudo** para a skill
     `project-bootstrap`, cuja primeira pergunta é "Qual é o nome do
     projeto?". A skill então executa a Fase A **dentro do mesmo
     turno** (chamando `experimental.positronic.project.create`
     antes de continuar as perguntas da Fase B).
   - Em ambos os casos, após a Fase A, **delega à skill
     `project-bootstrap`** para conduzir a Fase B interativa.
3. Em erro de validação (nome vazio, path que escapa de `Projects/`,
   já existe, etc.), a skill não deve ser invocada — o operador recebe
   o erro do registry verbatim (mesmo comportamento atual).

### 3. CLI `projects create`

**Arquivo:**
[`packages/opencode/src/cli/cmd/positronic-projects.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-projects.ts)
(modificado).

**Mudanças:**

- `--name` e posicional **opcional** no yargs (`command: "create [name]"`,
  sem `demandOption`). A `.check()` no yargs falha com mensagem clara
  quando o operador roda `projects create` sem nome e sem
  `--bootstrap-only` (apontando o caminho para `--bootstrap-only` ou
  para o slash command `/project-create`).
- Adicionar `--skip-bootstrap` (boolean, default `false`). Quando
  `true`, o CLI executa apenas a Fase A e devolve o controle; a Fase
  B não dispara automaticamente. **Nao** usar `--no-bootstrap`: o
  yargs consome silenciosamente flags `--no-X` como negacao de `--X`.
- Adicionar `--bootstrap-only` (boolean, default `false`, mutuamente
  exclusivo com `--skip-bootstrap` via `.check()`). Quando `true`, o
  CLI imprime uma mensagem instruindo o operador a digitar
  `/project-create` no turno atual — não tenta invocar a skill (o
  CLI roda em modo headless). `--bootstrap-only` exige que `<name>`
  esteja ausente; o `.check()` falha com mensagem clara quando ambos
  aparecem.
- Quando **nenhuma** flag de bootstrap é passada (default
  `bootstrap: true`), o CLI imprime a linha "created project <name>"
  e em seguida imprime uma **dica** ao operador: "Run `/project
  <name>` to switch into the new project, then the agent will offer
  to bootstrap it via the project-bootstrap skill." (a skill é
  invocada no turno do agente, não no CLI headless).

**Importante**: o CLI **não invoca** a skill — a Fase B acontece no
turno do agente (modo interativo). O CLI só imprime a dica. Isso
preserva o invariante "CLI nunca conversa com o operador".

### 4. Capability document regenerado

Atualizar o TSDoc de
[`projects.create`](../../../source/opencode/packages/positronic-projects/src/registry.ts#L70-L81)
para mencionar a Fase B opcional via skill `project-bootstrap`. Não
muda a assinatura da capability, então o
[`docs/capabilities/project.md`](../../../../docs/reference/capabilities/project.md)
regenera sem diff.

### 5. Definition of Done do F3.1

Em [`POSITRONIC_F3_EXECUTION_PLAN.md`](./POSITRONIC_F3_EXECUTION_PLAN.md),
§F3.1 Definition of Done, adicionar checkbox:

```
- [x] F3.1.scaffold copia também `global-skills/skill-creator/SKILL.md`
      e `global-skills/project-bootstrap/SKILL.md` em
      `$POSITRONIC_HOME/global-skills/<name>/`, com modos 0o700/0o600,
      idempotente, validado em HOME temporário.
```

> Implementação concreta do estendimento do `F3.1.scaffold` para
> cobrir global-skills vive em outro commit/PR (item separado
> porque mexe em paths de identidade), mas é pré-requisito para
> este plan entrar em produção. Em dev, o operador já tem a skill
> instalada (criada por este plan em
> `$HOME/.positronic/global-skills/project-bootstrap/`).

## Plano de testes

Comandos exatos (rodar em `source/opencode/`):

```bash
# Skill content is exposed by the runtime and matches the template
bun --cwd packages/positronic-skill-workshop test

# CLI smoke: Fase A continua determinística
bun --cwd packages/opencode test/cli/positronic-projects.test.ts

# Slash command template regerou sem drift
bun run docs:capabilities
bun run docs:capabilities:check

# Typecheck completo
./positronic/scripts/positronic-typecheck.sh

# Manual: subir `bun dev` em tmux, exercitar
#   /project-create                       (entra em modo skill)
#   /project-create foo                   (cria + skill)
#   /project-create foo --display-name Foo --trust minimal
# opencode projects create foo --skip-bootstrap
# opencode projects create foo --bootstrap-only
# opencode projects create foo            (default: cria + dica)
# opencode projects create                (deve falhar com "missing <name>")
# opencode projects create --bootstrap-only  (deve imprimir a dica bootstrap-only)
```

Cenário manual end-to-end:

1. Subir `bun dev` em tmux em `$HOME/Projects/_smoke_bootstrap`.
2. Digitar `/project-create`. Verificar que o agente **não** cria
   nada ainda e faz a primeira pergunta "Qual é o nome do
   projeto?".
3. Responder "demo". Verificar que:
   - a Fase A rodou (`$HOME/Projects/demo/.positronic/` existe,
     `policy.json` permissivo, `PROJECT.md` populado pelo template
     `F3.1.scaffold-project`);
   - a Fase B começa com a segunda pergunta ("Display name?").
4. Responder `Demo App`, `Demo project for testing`, `full`,
   `bun + effect`, `bun test`, **omitir** MCPs, **omitir** Local
   Skills.
5. Verificar que `PROJECT.md` ganhou seção "Stack", "Verify";
   `project.json.description` = "Demo project for testing";
   `policy.trust` = "full".
6. Rodar `bun test` no novo projeto (sanidade).
7. Repetir com `opencode projects create demo2 --no-bootstrap`:
   nenhum arquivo é tocado além da Fase A, nenhuma skill dispara.
8. Repetir com `/project-create demo3 --display-name "Demo 3"
   --trust minimal`: o operador deve poder responder perguntas
   restantes na Fase B, e ao final, `policy.trust` deve estar
   "minimal" (override persistido pela skill em `updatePolicy`).

## Definition of Done

- [ ] Skill `project-bootstrap` existe em
      `positronic/share/templates/global-skills/project-bootstrap/SKILL.md`
      com frontmatter válido (`name: project-bootstrap`,
      `description` discriminante) e o corpo documenta entradas,
      comportamento e ordem das perguntas.
- [ ] Skill empacotada em runtime via
      `SKILL_PROJECT_BOOTSTRAP_CONTENT` em
      `@positronic/skill-workshop`, análoga à
      `SKILL_CREATOR_CONTENT`.
- [ ] Slash command `/project-create` (com ou sem `<name>`) delega
      para a skill após a Fase A (ou inicia na Fase B se `<name>`
      ausente).
- [ ] CLI `projects create` aceita `--skip-bootstrap` e
      `--bootstrap-only` (mutuamente exclusivos); `<name>` é opcional
      mas a `.check()` aborta com "missing <name>" se ausente sem
      `--bootstrap-only`; default continua
      imprimindo "created project" + dica para `/project`.
- [ ] Capability document `docs/capabilities/project.md`
      regenera sem diff; `bun run docs:capabilities:check` verde.
- [ ] `positronic-typecheck.sh` passa nos 12 pacotes Positronic.
- [ ] Testes em `@positronic/projects` e `@positronic/skill-workshop`
      verdes (sem regressão; testes novos são smoke do
      empacotamento).
- [ ] Cenário manual end-to-end (7 passos acima) registrado como
      comentário neste plan, com data e commit hash.
- [x] F3.1.scaffold estendido para copiar `global-skills/<name>/`
      em `$POSITRONIC_HOME/` (item separado, mas pré-requisito para
      o rollout prod). Ver Definition of Done do F3.
      Implementação atual em
      [`positronic/scripts/positronic-dev.sh`](../../scripts/positronic-dev.sh)
      (`seed_global_skills`).

## Rollback / plano B

- A Fase B é estritamente aditiva — a Fase A continua funcionando
  exatamente como hoje. `--skip-bootstrap` na CLI e `<name>` explícito
  no slash command + ignorar a skill são caminhos de rollback
  imediato.
- Se a skill `project-bootstrap` falhar em runtime (frontmatter
  inválido, missing template), o `command/index.ts:168` simplesmente
  não a registra como slash command; `/project-create` continua
  funcionando como hoje (Fase A pura). A skill carrega com erro é
  logada no startup do `Skill.Service`, igual à `skill-creator`.
- Se o operador preferir uma UX puramente declarativa, basta ele
  pular o slash command após o CLI e editar
  `<projectRoot>/.positronic/PROJECT.md` direto. O `F3.1.scaffold`
  não sobrescreve arquivos existentes do operador.

## Riscos

- **R-Int-01** — A skill pode tentar editar `PROJECT.md` via
  `write` em vez de `updateInstructions`, sobrescrevendo sem
  querer. Mitigação: a skill é explícita sobre "use sempre as
  capabilities `updateInstructions`/`updatePolicy`".
- **R-Int-02** — A skill pode iniciar goals / schedules sem o
  operador pedir. Mitigação: a skill declara explicitamente "não
  invoque `/goal`, `/schedule` ou `/journal` — comandos separados".
- **R-Int-03** — Em `/project-create` sem args, o operador pode
  achar que a Fase A já rolou e cancelar a sessão antes da Fase B.
  Mitigação: a skill **só** executa a Fase A após confirmar o nome
  (não antes), e imprime a Fase A explícita ("project `demo` was
  created") imediatamente após criá-la, antes da próxima pergunta.
- **R-Int-04** — Tentar usar a skill em um projeto que já tem
  `PROJECT.md` populado pode sobrescrever trabalho do operador. A
  skill deve detectar via `info` se já existe
  `description`/`displayName`/`trust` e perguntar "quer
  reconfigurar? (s/n)" antes de prosseguir.

## Status atual e histórico

- **2026-09-21** — Plan criado (item 6 do
  `POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`).
- **2026-09-21** — Implementado: skill versionada em
  `positronic/share/templates/global-skills/project-bootstrap/SKILL.md`;
  asset embarcado em
  `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md`;
  `SKILL_PROJECT_BOOTSTRAP_CONTENT` exportado por
  `@positronic/skill-workshop`; slash command
  `/project-create $ARGUMENTS` agora entrega o conteúdo da skill junto
  com o template da Fase A em `command/index.ts`; CLI
  `projects create` ganhou `--skip-bootstrap` e `--bootstrap-only`
  (mutuamente exclusivos) e imprime dica para `/project <name>` no
  caminho headless.
- **2026-09-21** — Auditoria de bugs: flag pública `--no-bootstrap`
  renomeada para `--skip-bootstrap` (yargs consome `--no-X` como
  negação de `--X` mesmo sem `--X` registrado); `<name>` agora é
  posicional opcional com `.check()` que aborta com "missing <name>"
  quando ausente sem `--bootstrap-only`; `meta-skill.ts` agora
  carrega os assets de forma tolerante (warning + string vazia em vez
  de throw fatal); skill body e template do slash deixam de prometer
  `experimental.positronic.mcp.set` (capability inexistente) e
  listam apenas capabilities que existem hoje; 2 novos testes
  verdes no `meta-skill.test.ts` blindando esses invariantes.
  Pendência futura: estender o `F3.1.scaffold` para copiar
  `global-skills/project-bootstrap/SKILL.md` em
  `$POSITRONIC_HOME/global-skills/` (item 6 da Definition of Done
  do F3).