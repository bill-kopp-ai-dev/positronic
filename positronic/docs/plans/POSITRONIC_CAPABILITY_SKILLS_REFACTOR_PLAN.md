# Plan — Capability `experimental.positronic.skill.*`: refatoração da gestão de skills (F4)

- **Status:** rascunho (v1; aguardando aprovação para execução)
- **Date:** 2026-09-22
- **Owner:** `@positronic/skill-workshop` + `core` (SkillV2) + `@positronic/projects` + `SkillPlugin`
- **Capability namespace:** `experimental.positronic.skill.*` (ampliado; o sub-namespace `skill.workshop.*` continua existindo)
- **ADRs vigentes:** [0013 — Skills Workshop](../decisions/0013-skill-workshop.md), [0005 — Project organization](../decisions/0005-project-organization.md), [0006 — Permissive default](../decisions/0006-permissive-default.md)
- **Capability documents:** [`../capabilities/workshop.md`](../capabilities/workshop.md) (preservado) + novo [`../capabilities/skill.md`](../capabilities/skill.md) (a criar)
- **Plano de fase:** trabalho planejado para F4, após o aceite das dependências de F3 (em especial o installer que semeia as Global Skills). Não altera o status nem antecipa a conclusão de F3.
- **Plans irmãos:**
  - [POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) (concluído em 2026-09-21 — base da renomeação e do split global/local).
  - [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md) (instalador scaffolda `$HOME/.positronic/global-skills/skill-creator`).

## Contexto e motivação

A ADR 0013 (F2.2) introduziu o Skill Workshop com o **mínimo** necessário
para revisar skills geradas por agente: staging imutável por agente,
aprovação humana e dois destinos canônicos. O plan
`WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN` (2026-09-21) consolidou o
vocabulário (`/skill-workshop`, Global Skills, Local Skills) e o fluxo
humano de criação via meta-skill `skill-creator`.

Hoje o sistema cobre um único eixo — *propor → revisar → publicar* — e
delega todo o resto à disciplina do operador. Em operação isso deixou
três lacunas:

1. **Gestão de skills não tem superfície de comando.** Existe um seletor
   TUI `/skills` (lista e injeta como `/<name>`) e uma rota TUI
   `/skill-workshop` (revisão de staging). Não há comandos slash ou
   sub-comandos de CLI para **criar**, **editar** ou **deletar** uma skill
   já publicada. Hoje a única forma de "editar uma Global Skill" é
   abrir o arquivo em `$POSITRONIC_HOME/global-skills/<name>/SKILL.md` e
   reescrever manualmente — fora do contrato do workshop, sem trilha.

2. **Global Skills não têm proteção adicional.** O workshop exige
   aprovação humana para *publicar*, mas depois de publicada qualquer
   alteração ou remoção é silenciosa. O operador que disse
   "instala a skill global `skill-creator`" mais tarde pode apagá-la
   com um `rm -rf` e o sistema não tem como lembrar ou pedir confirmação.

3. **Workflow skills não estão batizadas.** Toda skill Positronic é, na
   prática, uma *workflow skill* (instruções procedurais para o agente
   executar tarefas agenticas), mas o schema v1 e a documentação não
   deixam isso explícito. Isso confunde quem chega de ecossistemas onde
   "skill" pode significar capability runtime, ferramenta ou hook.

Este plan endereça as três lacunas com mudanças **mínimas e
localizadas**: estende o namespace `experimental.positronic.skill.*`
(com o sub-namespace `workshop.*` preservado), introduz uma nova
superfície `/skill-*` na TUI/CLI, e adiciona um protocolo explícito de
proteção por confirmação para Global Skills. A ADR 0013 continua
vigente; este plan não a substitui, **estende** seu escopo para cobrir
gestão pós-aprovação.

## Estado atual (2026-09-22)

Implementado e aceito:

- [x] `SkillV2.Service` (`packages/core/src/skill.ts`) com
      `sources()` / `list()` consumindo `DirectorySource`, `UrlSource` e
      `EmbeddedSource`. Discovery cacheado por chave; frontmatter YAML
      com `name`, `description`, `slash`.
- [x] `SkillPlugin.Plugin` (`packages/core/src/plugin/skill.ts`)
      embute `customize-opencode` como `EmbeddedSource`.
- [x] `@positronic/skill-workshop`:
      `propose`, `list`, `inspect`, `approve`, `reject`,
      `approvedDirectories` (`packages/positronic-skill-workshop/src/service.ts`).
      Staging atômico, locks com TTL de 60s, validação rigorosa de
      frontmatter, schema v1 do `proposal.json`.
- [x] CLI `positronic skill-workshop {list,inspect,approve,reject}` +
      alias deprecado `positronic workshop …`
      (`packages/opencode/src/cli/cmd/positronic-workshop.ts`).
- [x] Slash commands: `/skill-workshop` (revisão) e
      `/skill-workshop:request [global|local] [name]` (criação
      assistida via meta-skill `skill-creator`)
      (`packages/opencode/src/command/template/positronic/skill-workshop*.txt`).
- [x] TUI `/skills` via `DialogSkill` + keybind `prompt.skills`
      (`packages/tui/src/component/dialog-skill.tsx`,
      `packages/tui/src/component/prompt/index.tsx`,
      `packages/tui/src/config/keybind.ts`).
- [x] Rota HTTP `GET /experimental/positronic/workshop`
      (`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
      + `handlers/positronic.ts`).
- [x] Dream System publica sinais de fricção em staging
      (`packages/opencode/src/dream.ts` →
      `SkillWorkshop.propose({ agentID: "dream-system", scope: "project" })`).
- [x] Templates versionados em
      `positronic/share/templates/global-skills/{skill-creator,project-bootstrap}/SKILL.md`,
      copiados para `$POSITRONIC_HOME/global-skills/` pelo installer F3.
- [x] Capability document regenerável em
      [`docs/capabilities/workshop.md`](../capabilities/workshop.md).
- [x] ADR 0013 aceita.

Fora do escopo atual (gaps que este plan ataca):

- [ ] Slash/CLI para criar, editar, deletar e listar skills já
      publicadas (não apenas em staging).
- [ ] Mecanismo explícito de proteção para Global Skills que exija
      confirmação consciente.
- [ ] Vocabulário "workflow skill" explícito na documentação e no
      schema (não muda o runtime, só a comunicação).
- [ ] Capability document unificado em `docs/capabilities/skill.md`
      cobrindo descoberta, workshop e gestão pós-aprovação.
- [ ] ADR nova ou extensão da 0013 fixando a hierarquia `/skill-*` e
      o protocolo de proteção.
- [ ] TUI robusta estilo `/projects` (com Frame, Tabs, Browse, Tree,
      Detail, Filter, Edit, Confirm) para gestão de skills, anexada
      à rota `/skill-workshop` existente (decisão 2026-09-22, ver §
      "Decisão TUI").

## Diretrizes (do briefing do operador, 2026-09-22)

Estas diretrizes orientam todas as decisões deste plan; cada item da
seção "Mudanças propostas" cita qual diretriz atende.

1. **Todas as skills são *workflow skills*.** Conteúdo procedural para
   o agente executar tarefas agenticas; no contexto `<positronic>`,
   funcionam como **memória programática**. Não introduzimos outras
   classes ("capability skills", "tool skills") neste plan.
2. **Existem exatamente duas classes:**
   - **Global Skill** — vive em
     `$POSITRONIC_HOME/global-skills/<name>/`. Afeta o agente global,
     todos os projetos.
   - **Local Skill** — vive em
     `<projectPath>/.positronic/skills/<name>/`. Afeta **apenas** o
     projeto; é a memória programática do projeto.
   As classes têm **comportamentos distintos**: Global é mais difícil
   de criar/editar/deletar; Local é fluente.
3. **Origem das skills:**
   - **Global** — criadas durante a instalação (instalador F3 copia
     `share/templates/global-skills/*` para
     `$POSITRONIC_HOME/global-skills/`) **ou** por solicitação do
     operador (passando pelo workshop). **Não** são criadas pelo Dream.
   - **Local** — criadas durante o `projects create` (downstream, ainda
     não implementado — virá via download de um repositório privado
     definido em F3.x), **ou** por solicitação do operador, **ou** pelo
     Dream (`dream-system` propõe Local Skills de fricção repetida).
4. **Ações do operador via TUI/CLI** (cada uma com comando próprio):
   - Solicitar criação de uma skill.
   - Editar uma skill existente.
   - Deletar uma skill existente.
5. **Ações do operador via TUI direta (futuro):** acessar, editar e
   deletar skills sem passar por slash command (UI dedicada).
6. **Proteção assimétrica:** ações em Global Skills devem ser mais
   difíceis que ações em Local Skills. Mecanismo escolhido em
   iteração com o operador: **flag de confirmação explícita** na
   superfície de comando. Detalhes no item 2 de "Mudanças propostas".

## Escopo

### Dentro

1. **Hierarquia `/skill-*` na TUI e CLI.** Substituir
   `/skill-workshop:request` (atual ponto de entrada para criação
   assistida) por `/skill-create [global|local] [nome-sugerido]`, e
   introduzir `/skill-list`, `/skill-edit <name>`, `/skill-delete
   <name>`, `/skill-show <name>`. Preservar `/skill-workshop` (revisão
   de staging) e `/skills` (seletor/paleta).
2. **Capability `experimental.positronic.skill.*` ampliada.** Sub-
   capabilities novas (`skill.list`, `skill.show`, `skill.edit`,
   `skill.delete`) convivem com `skill.workshop.*`. O namespace do
   workshop fica como está.
3. **Mecanismo de confirmação explícita para Global Skills.** Toda
   publicação que crie, substitua ou remova uma Global Skill exige uma
   flag `--i-understand-this-is-global` (CLI) ou uma confirmação textual
   adicional via TUI. Local Skills não exigem essa confirmação extra.
4. **Manter `positronic-workshop.ts` como CLI de revisão** e criar
   `positronic-skill.ts` como CLI de gestão. O primeiro continua dono de
   `skill-workshop {list,inspect,approve,reject}`; o segundo registra o
   grupo `skill {list,show,create,edit,delete}`. O alias deprecado
   `workshop` permanece limitado à compatibilidade do workshop.
5. **Capability document unificado** em `docs/capabilities/skill.md`
   (gerado), cobrindo descoberta, workshop e gestão. O documento
   existente `workshop.md` é preservado como referência histórica e
   linkado do novo.
6. **ADR nova (0018)** que estende a 0013 com a hierarquia `/skill-*`
   e o protocolo de proteção por confirmação.
7. **Atualizar o README do package `@positronic/skill-workshop`** para
   refletir a nova fronteira do módulo.

### Fora

- Alterar o formato de `SKILL.md`. O `proposal.json` evolui para v2 de
  forma compatível com leitura de propostas v1, pois revisões e remoções
  aprováveis exigem registrar sua operação de modo auditável.
- TUI dedicada de gestão **separada** da rota `/skill-workshop`
  (acesso/editar/deletar sem slash command e sem passar pela rota
  canônica). Mencionada na diretriz 5 como trabalho futuro; este
  plan entrega a TUI estilo `/projects` **anexada à rota
  `/skill-workshop` existente**, que já cobre a maior parte da
  diretriz 5 via as abas `Staging` / `Global` / `Local`.
- Auto-aprovação de skills (rejeitada por ADR 0013 §"Alternatives
  Considered").
- Marketplace público (F3.4).
- File-watcher em `global-skills/` ou `.positronic/skills/`
  (re-discovery já é manual via reload do service).
- Reescrever o meta-skill `skill-creator` (já está alinhada às
  diretrizes 1–3; apenas o nome do slash command muda).

## Mudanças propostas

### 1. Hierarquia `/skill-*` (diretrizes 4, 5)

**Problema:** o operador precisa de uma superfície unificada de gestão
de skills. Hoje a única porta de entrada para criar uma skill é
`/skill-workshop:request` (criação assistida via meta-skill), e não há
forma slash-driven de listar, editar ou deletar skills já publicadas.

**Solução proposta:** introduzir cinco slash commands sob o prefixo
`/skill-`, cada um com correspondente na CLI:

| Slash | CLI | Ação | Origem |
|---|---|---|---|
| `/skill-list [global\|local]` | `positronic skill list [--scope global\|local]` | Lista skills publicadas (Global e/ou Local do projeto ativo). | este plan |
| `/skill-show <name> [global\|local]` | `positronic skill show <name> [--scope global\|local]` | Exibe metadados e `SKILL.md` da skill publicada. | este plan |
| `/skill-create [global\|local] [name]` | `positronic skill create <name> --scope global\|local --file <SKILL.md>` | No slash, carrega a meta-skill `skill-creator`; na CLI, envia um arquivo já validado para staging. Ambos dependem de aprovação no workshop. | este plan |
| `/skill-edit <name> [global\|local]` | `positronic skill edit <name> --scope global\|local [--file <SKILL.md>]` | Local é editada diretamente; Global cria uma proposta de revisão no workshop. | este plan |
| `/skill-delete <name> [global\|local]` | `positronic skill delete <name> --scope global\|local` | Local é removida; Global cria uma proposta de remoção, que só se efetiva na aprovação. | este plan |

**Preservados:**

- `/skills` (paleta de seleção TUI; keybind `prompt.skills`).
- `/skill-workshop` (revisão de propostas em staging).
- `positronic skill-workshop {list,inspect,approve,reject}` (revisão
  via CLI; alinha com o ADR 0013 e o plan anterior).
- `/skill-workshop:request` como alias deprecado de `/skill-create`
  por uma versão, para não quebrar o fluxo F2.2 já documentado.

**Tarefas:**

- [ ] Adicionar templates em
      `packages/opencode/src/command/template/positronic/skill-{list,
      show, create, edit, delete}.txt`.
- [ ] Adicionar `Positronic.SKILL_LIST`, `SKILL_SHOW`,
      `SKILL_CREATE`, `SKILL_EDIT`, `SKILL_DELETE` em
      `packages/opencode/src/command/index.ts`.
- [ ] Reaproveitar `SKILL_CREATOR_CONTENT` em `SKILL_CREATE` (já
      injetado por `skill-workshop:request`).
- [ ] Atualizar popup de slash (`prompt/index.tsx`) para apresentar
      `/skill-create` como canônico e marcar
      `/skill-workshop:request` como deprecado.
- [ ] Atualizar `TEST-GUIDE.md` com a nova hierarquia.
- [ ] **TUI robusta estilo `/projects`** anexada à rota
      `/skill-workshop` com três abas (`Staging` / `Global` /
      `Local`). Ver §"Decisão TUI" para mapeamento detalhado dos
      componentes, rotas HTTP adicionais, wireframes e plano de
      testes.

**ADR tocada:** 0018 (nova).

### 2. Mecanismo de proteção por confirmação explícita (diretriz 6)

**Problema:** hoje qualquer pessoa com acesso ao `$POSITRONIC_HOME` pode
editar ou deletar uma Global Skill silenciosamente. O workshop exige
aprovação para *publicar*, mas não para *modificar uma vez publicada*.

**Solução adotada:** confirmação textual explícita, aplicada na
**aprovação que muta o destino global**. A CLI exige a flag
`--i-understand-this-is-global`; a TUI exige um prompt explícito que
mostre:

1. O nome exato da skill.
2. O caminho absoluto da skill afetada.
3. A operação que será executada (edit/delete).
4. Uma frase de confirmação digitada pelo operador (`delete global
   skill-creator`).

**Comportamento esperado:**

| Operação | Local Skill | Global Skill |
|---|---|---|
| `/skill-show` | OK | OK |
| `/skill-list` | OK | OK |
| `/skill-create` | Proposal → approve | Proposal → approve; a aprovação exige confirmação global |
| `/skill-edit` | Edita diretamente | Cria proposta de revisão; a aprovação exige confirmação global |
| `/skill-delete` | Remove sem confirmação extra | Cria proposta de remoção; a aprovação exige confirmação global |

**Detalhe importante para mutações globais:** editar e remover nunca
sobrescrevem ou apagam diretamente. Elas criam propostas `update` ou
`delete`, com o snapshot pertinente, e somente `skill-workshop approve`
altera o destino. Isso requer `proposal.json` v2 com `operation`
(`create`, `update`, `delete`); propostas v1 são interpretadas como
`create` para preservar staging existente. A aprovação global recebe a
confirmação e preserva a invariante da ADR 0013 de autoridade humana.

**Tarefas:**

- [ ] Adicionar `operation` ao schema v2 e um decoder compatível para
      v1; `approve` deve publicar, substituir ou remover atomicamente
      conforme a operação.
- [ ] Definir `acknowledgeGlobal` no input de `workshop.approve` e
      aplicá-lo no service layer para toda proposta global.
- [ ] TUI: ao aprovar uma proposta global, mostrar diálogo de
      confirmação textual adequado a create, update ou delete.
- [ ] CLI: `skill-workshop approve` valida a flag; ausência dela
      retorna erro claro com hint de como proceder.
- [ ] Cobertura de teste para criação, revisão e remoção globais, além
      dos caminhos locais sem confirmação extra.

**ADR tocada:** 0018 (nova) — §"Proteção de Global Skills".

### 3. Reorganização do CLI (capacities `skill.*` e `skill.workshop.*`)

**Problema:** hoje `positronic-workshop.ts` mistura dois namespaces
distintos: a revisão de workshop (sub-comandos `list`, `inspect`,
`approve`, `reject`) e o futuro de gestão pós-aprovação
(`show`, `edit`, `delete`, `list-approved`).

**Solução proposta:** manter `positronic-workshop.ts` como CLI de
**workshop** (revisão de staging), e introduzir
`positronic-skill.ts` como CLI de **gestão** (CRUD sobre skills
publicadas). Os dois compartilham o `Service` mas têm comandos
distintos e yargs separados.

**Estrutura final de comandos:**

```text
positronic skill list [--scope global|local]
positronic skill show <name> [--scope global|local]
positronic skill create <name> --scope global|local --file <SKILL.md>
positronic skill edit <name> --scope global|local [--file <SKILL.md>]
positronic skill delete <name> --scope global|local

positronic skill-workshop list [--agent] [--status]
positronic skill-workshop inspect <agent> <proposal>
positronic skill-workshop approve <agent> <proposal> [--i-understand-this-is-global]
positronic skill-workshop reject <agent> <proposal> <reason>

# Deprecated aliases
positronic workshop …
```

**Tarefas:**

- [ ] Criar `packages/opencode/src/cli/cmd/positronic-skill.ts` com
      `PositronicSkillCommand` raiz e sub-comandos.
- [ ] Estender `positronic-workshop.ts` somente para encaminhar a
      confirmação exigida por `approve`; seus sub-comandos e alias de
      compatibilidade permanecem os mesmos.
- [ ] Mapear capabilities novas em
      `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
      e handlers correspondentes.

**ADR tocada:** 0018 (nova).

### 4. Capability document unificado `docs/capabilities/skill.md`

**Problema:** o documento atual `workshop.md` cobre apenas a revisão
de staging. Após o plan, temos duas superfícies (`skill.*` e
`skill.workshop.*`) que precisam de documentação gerada no mesmo
formato das outras capabilities.

**Solução proposta:** introduzir `skill.md` cobrindo:

- `experimental.positronic.skill.list`
- `experimental.positronic.skill.show`
- `experimental.positronic.skill.edit`
- `experimental.positronic.skill.delete`
- `experimental.positronic.skill.workshop.*` (re-derivado)

`/skill-create` e `positronic skill create` são superfícies de UX: a
criação continua sendo a capability existente
`experimental.positronic.skill.workshop.propose`, seguida de
`workshop.approve`. Não se deve documentar uma capability `skill.create`
que não existe como contrato Effect independente.

Manter `workshop.md` como stub que aponta para `skill.md` para evitar
links quebrados em plans antigos.

**Tarefas:**

- [ ] Atualizar o gerador `bun scripts/generate-capabilities-docs.ts`
      para agrupar os contratos de `service.ts` e `manage.ts` em um
      único `skill.md`; o índice deve apontar tanto `skill.*` quanto
      `skill.workshop.*` para esse arquivo. Gerar `workshop.md` apenas
      como stub de compatibilidade para links históricos.
- [ ] Rodar `bun run docs:capabilities:check` até passar sem drift.

**ADR tocada:** nenhuma (cosmético).

### 5. ADR 0018 — extensão da 0013

**Problema:** a 0013 cobre apenas o ciclo propose → approve → publish.
A gestão pós-aprovação é uma extensão natural, mas precisa de ADR
própria para registrar a hierarquia `/skill-*` e o protocolo de
proteção por confirmação.

**Solução proposta:** criar `docs/decisions/0018-skill-management.md`
com:

- Contexto: o plan F4 e as três lacunas.
- Decisão:
  1. Estender o namespace `experimental.positronic.skill.*` com
     sub-capabilities de gestão.
  2. Adotar hierarquia `/skill-*` na TUI/CLI.
  3. Adotar confirmação explícita para escrita/deleção em Global
     Skills; edição de Global Skills sempre passa pelo workshop
     (cria proposta).
- Consequências: fluxo humano permanece o gargalo de autoridade
  para Global Skills; Local Skills ganham ergonomia; nenhuma
  mudança no formato de `SKILL.md` ou no runtime de descoberta; o
  `proposal.json` v2 preserva leitura de propostas v1.
- Alternatives considered: allowlist de `protected: true`,
  combinação de ambos — registrados como rejeitados com motivo.

**Tarefas:**

- [ ] Escrever `docs/decisions/0018-skill-management.md` no padrão
      das outras ADRs.
- [ ] Atualizar `positronic/AGENTS.md` tabela de decisões vigentes.

### 6. Atualização do `@positronic/skill-workshop` README

**Problema:** o README atual trata o workshop como o sistema inteiro
de skills. Após F4, há uma fronteira clara entre workshop e gestão.

**Solução proposta:** atualizar
`packages/positronic-skill-workshop/README.md` com:

- Seção "Workshop" (revisão de staging — atual conteúdo).
- Seção "Gestão" (referência ao namespace `skill.*` e à ADR 0018).
- Seção "Diretrizes" (workflow skills; Global vs Local).

**Tarefas:**

- [ ] Reescrever o README com a nova estrutura.
- [ ] Referenciar `docs/capabilities/skill.md` e `docs/decisions/0018-skill-management.md`.

### 7. Atualização do TEST-GUIDE.md

**Problema:** o TEST-GUIDE atual documenta o workshop (aprovado no
plan anterior). O plan F4 adiciona cinco novos comandos slash e a
proteção por flag; o TEST-GUIDE precisa refletir isso.

**Solução proposta:** adicionar uma seção "Gestão de Skills (F4)"
após a seção existente de Skill Workshop, com:

- Tabela dos novos comandos slash e seus equivalentes CLI.
- Cenário end-to-end: criar uma Local Skill, aprovar via workshop,
  editar a Local Skill sem confirmação extra, criar uma proposta de
  revisão Global, verificar que a aprovação sem confirmação falha e
  aprová-la com a confirmação explícita.

**Tarefas:**

- [ ] Estender TEST-GUIDE.md com a nova seção.
- [ ] Atualizar o índice de comandos (linha ~228 do TEST-GUIDE).

## Decisão TUI (2026-09-22)

A TUI robusta estilo `/projects` (com `Frame`, `Tabs`, `Browse`, `Tree`,
`Detail`, `Filter`, `Edit`, `Confirm`) será **anexada à rota `/skill-workshop`
existente** — em vez de criar uma rota paralela.

**Por quê:**

- O atalho `Ctrl+Shift+K` já mapeia `positronic.skill-workshop.open`
  (`source/opencode/packages/tui/src/config/keybind.ts`).
- O slash `/skill-workshop` já é o ponto de entrada canônico para
  revisão de staging. Estender a rota é mais coerente do que criar uma
  nova rota `/skills` (que duplicaria o atalho e confundiria o
  operador).
- O padrão `/projects` é uma **única rota com abas** (Project / Trust
  / Workspace). A nova TUI de skills segue o mesmo princípio: uma
  única rota com três abas — `Staging` / `Global` / `Local`.

**Estrutura da TUI (mapeamento com `/projects`):**

| Componente `/projects` | Equivalente para Skills (F4) |
|---|---|
| `Frame` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx`) | Reaproveitado (`Frame`, `useCloseRoute`) |
| `Layout` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/layout.tsx`) | `SkillsLayout` |
| `Tabs` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/tabs.tsx`) | `Staging` / `Global` / `Local` |
| `Browse` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/browse.tsx`) | `SkillsBrowse` (lista filtrada pela aba ativa) |
| `Tree` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/tree.tsx`) | `SkillsTree` (Local Skills do projeto ativo) |
| `Detail` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/detail.tsx`) | `SkillDetail` (`SKILL.md` + metadados + ações) |
| `Filter` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/filter.tsx`) | `SkillFilter` (busca por nome/descrição) |
| `Edit` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/edit.tsx`) | `SkillEdit` (Local: edita direto; Global: cria proposta de edição no workshop) |
| `Confirm` (`source/opencode/packages/tui/src/feature-plugins/positronic/projects/confirm.tsx`) | `SkillConfirm` (dialog textual para aprovação de mutação Global) |

**Layout proposto da aba `SkillDetail` para Global Skills:**

1. Cabeçalho com nome, descrição e label `Global Skill`.
2. Metadados: caminho absoluto (`$POSITRONIC_HOME/global-skills/<name>/SKILL.md`), data de aprovação, agentID que propôs.
3. Corpo do `SKILL.md` em markdown renderizado.
4. Barra de ações: `Edit` (gera proposta de revisão no workshop), `Delete` (gera proposta de remoção). A confirmação textual é exigida ao aprovar a proposta global.
5. Botão `Back` → volta para a aba ativa no `SkillsBrowse`.

**Layout proposto da aba `SkillDetail` para Local Skills:**

1. Cabeçalho com nome, descrição e label `Local Skill`.
2. Metadados: caminho absoluto (`<projectRoot>/.positronic/skills/<name>/SKILL.md`), projeto ativo, agentID que propôs.
3. Corpo do `SKILL.md`.
4. Barra de ações: `Edit` (edita direto), `Delete` (sem confirmação extra).

**Novas rotas HTTP necessárias para alimentar a TUI:**

| Rota | Capability | Quem chama |
|---|---|---|
| `GET /experimental/positronic/skill/list` | `skill.list` | `SkillsBrowse` em todas as abas |
| `GET /experimental/positronic/skill/show?scope=&name=` | `skill.show` | `SkillDetail` |
| `POST /experimental/positronic/skill/delete` | `skill.delete` | Ação de `Delete` (Global: cria proposta) |
| `POST /experimental/positronic/skill/edit` | `skill.edit` | Ação de `Edit` (Global: cria proposta no workshop) |

**Testes:** snapshots `__snapshots__/skills-{wireframes,frame,tabs,
browse,tree,detail,filter,edit,confirm}.test.tsx.snap` seguindo o
padrão de `projects-*`.

**Wireframes/TUI plan:** ao iniciar a implementação, criar
`positronic/docs/TUIs/SKILLS_TUI_PLAN.md` espelhando
`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`, com layout ASCII das
três abas.

## Naming consolidado (referência rápida)

| Onde | Antes (F3) | Depois (F4) |
|---|---|---|
| Slash — criar | `/skill-workshop:request` | `/skill-create` (canônico; alias deprecado por uma versão) |
| Slash — listar publicados | (não existia) | `/skill-list` |
| Slash — ver publicado | (não existia) | `/skill-show` |
| Slash — editar publicado | (não existia) | `/skill-edit` |
| Slash — deletar publicado | (não existia) | `/skill-delete` |
| Slash — revisar staging | `/skill-workshop` | (mantido) |
| Slash — paleta TUI | `/skills` | (mantido) |
| CLI raiz — gestão | (não existia) | `positronic skill …` |
| CLI raiz — workshop | `positronic skill-workshop …` | (mantido) |
| Capability doc | `workshop.md` | `skill.md` unificado (+ stub `workshop.md`) |
| ADR vigente | 0013 | 0013 + 0018 (extensão) |
| Flag de proteção global | (não existia) | `--i-understand-this-is-global` |
| Termo de classe | "skill global" / "Local Skill" | **Global Skill** / **Local Skill** (mantido) |
| Vocabulário | "skill" (genérico) | "workflow skill" (explícito em docs) |

## Plano de testes

Comandos exatos (rodar dentro de `source/opencode/`):

```bash
# Sanidade do package
bun --cwd packages/positronic-skill-workshop test

# Typecheck focado
../../positronic/scripts/positronic-typecheck.sh

# Regenerar capabilities e validar drift
bun run docs:capabilities
bun run docs:capabilities:check

# Smoke manual do CLI
positronic skill list
positronic skill list --scope global
positronic skill list --scope local
positronic skill show skill-creator --scope global
positronic skill create release-notes --scope local --file ./release-notes/SKILL.md
positronic skill edit release-notes             # Local — sem flag
positronic skill edit skill-creator --scope global --file ./skill-creator/SKILL.md  # cria proposta
positronic skill delete release-notes           # Local — sem flag → OK
positronic skill delete skill-creator --scope global  # cria proposta

# Workshop continua igual
positronic skill-workshop list
positronic skill-workshop inspect <agent> <proposal>
positronic skill-workshop approve <agent> <proposal> --i-understand-this-is-global  # obrigatório se a proposta for Global
```

Cenário manual end-to-end:

1. Subir `bun dev` em tmux. Confirmar que o popup de slash mostra
   `/skill-create`, `/skill-list`, `/skill-show`, `/skill-edit`,
   `/skill-delete` e (preservados) `/skill-workshop` e `/skills`.
2. Disparar `/skill-create local release-notes`. Confirmar que a
   meta-skill `skill-creator` aparece na sessão atual.
3. Pedir ao agente uma skill `release-notes` de escopo Local.
   Confirmar a proposta em `/skill-workshop`.
4. Inspecionar e aprovar. Confirmar arquivo em
   `<projectRoot>/.positronic/skills/release-notes/SKILL.md`.
5. `/skill-list` deve listar a Local Skill aprovada.
6. `/skill-edit release-notes local` (Local) — edita sem confirmação extra.
7. `/skill-edit skill-creator global` — cria proposta de revisão em
   `/skill-workshop`, sem sobrescrever diretamente.
8. Aprovar a proposta global sem confirmação — deve falhar; aprová-la
   com `--i-understand-this-is-global` (ou confirmar na TUI) deve
   publicar a revisão.
9. `/skill-show skill-creator global`
   reflete a nova versão.
10. `/skill-delete skill-creator global` — cria proposta de remoção.
11. Aprovar sem confirmação deve falhar; aprovar com confirmação deve
    remover o diretório.
12. `/skill-list global` — não mostra mais `skill-creator`.

## Definition of Done

- [ ] ADR 0018 publicada e indexada em `positronic/AGENTS.md`.
- [ ] Itens 1, 2, 3, 4, 6, 7 da seção "Mudanças propostas"
      implementados e revisados.
- [ ] `bun run docs:capabilities:check` passa sem drift; `skill.md`
      gerado e `workshop.md` aponta para ele.
- [ ] Testes unitários cobrindo:
  - `skill.edit` em Global Skill → cria proposta `update` em staging,
    não sobrescreve diretamente.
  - `skill.delete` em Global Skill → cria proposta `delete` em staging,
    não remove diretamente.
  - `workshop.approve` de proposta Global sem confirmação → erro claro.
  - `workshop.approve` de proposta Global com confirmação → publica,
    substitui ou remove conforme a operação.
  - `skill.edit` e `skill.delete` em Local Skill → procedem sem
    flag.
- [ ] Smoke reproduzível do cenário end-to-end concluído.
- [ ] `TEST-GUIDE.md` atualizado com a seção "Gestão de Skills
  (F4)".
- [ ] TUI robusta estilo `/projects` implementada na rota
  `/skill-workshop` com três abas (`Staging` / `Global` / `Local`)
  e snapshots de teste correspondentes. Ver §"Decisão TUI".
- [ ] `positronic/docs/TUIs/SKILLS_TUI_PLAN.md` criado espelhando o
  plan de TUI de projects, com wireframes das três abas.
- [ ] Release notes da F4 mencionando: nova hierarquia `/skill-*`,
  flag de proteção global, TUI robusta anexada ao `/skill-workshop`,
  capability document unificado.

## Rollback / plano B

- **Hierarquia `/skill-*` (item 1) é puramente aditiva.** Rollback =
  reverter o commit; nenhum estado persistente muda.
- **Proteção por confirmação (item 2) é guard de serviço e UX.** Se a mensagem de
  erro ou o prompt da TUI causar friction indevida, manter a flag
  mas reduzir a fricção (ex.: aceitar `--yes` como atalho, registrar
  warning em log). Rollback completo = reverter commit; a edição
  destrutiva volta a ser silenciosa.
- **Reorganização do CLI (item 3) é refator.** Rollback = reverter
  commit; nenhuma flag exposta ao operador muda de nome.
- **Capability document unificado (item 4)** regenera a partir do
  código; rollback = rodar o gerador sem o novo módulo.
- **ADR 0018 é documental.** Rollback = mover para "Superseded" e
  escrever 0019 explicando o motivo.
- **Em caso de regressão grave no item 2 (proteção global)**, temos
  a opção de mover a trava para um allowlist `protected: true` (uma
  das alternativas rejeitadas) sem reescrever a hierarquia `/skill-*`.
  O custo é manter as duas ADRs e migrar os frontmatters.

## Status atual e histórico

- **2026-09-22** — Plan criado (v1, rascunho). Reflete o briefing do
  operador sobre workflow skills, classes Global/Local, hierarquia
  `/skill-*` e proteção por confirmação explícita.
- **2026-09-22** — Decisão registrada: TUI robusta estilo `/projects`
  será **anexada à rota `/skill-workshop` existente** com três abas
  (`Staging` / `Global` / `Local`). Reaproveita `Frame`,
  `useCloseRoute`, e mapeia os demais componentes de
  `packages/tui/src/feature-plugins/positronic/projects/` para
  `SkillsLayout`, `SkillsBrowse`, `SkillsTree`, `SkillDetail`,
  `SkillFilter`, `SkillEdit`, `SkillConfirm`. Plano de TUI será
  detalhado em `positronic/docs/TUIs/SKILLS_TUI_PLAN.md` quando a
  implementação começar.
- **Próxima etapa:** revisão pelo operador → mover para
  `em aprovação` → implementar itens 1–7 em PRs separados.

## Referências

- [ADR 0013 — Skills Workshop](../decisions/0013-skill-workshop.md)
- [ADR 0005 — Project organization](../decisions/0005-project-organization.md)
- [ADR 0006 — Permissive default](../decisions/0006-permissive-default.md)
- [Plan WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md)
- [Plan F3 — Installer + Release + Marketplace](./POSITRONIC_F3_EXECUTION_PLAN.md)
- [HKUDS/nanobot — `skill-creator`](https://github.com/HKUDS/nanobot)
- [NousResearch/hermes-agent — Skill factory](https://hermes-agent.nousresearch.com/docs/skills/)
- `packages/positronic-skill-workshop/src/service.ts`
- `packages/core/src/skill.ts`
- `packages/core/src/plugin/skill.ts`
- `packages/opencode/src/command/index.ts`
- `packages/opencode/src/cli/cmd/positronic-workshop.ts`
- `packages/tui/src/component/dialog-skill.tsx`
- `packages/tui/src/component/prompt/index.tsx`
