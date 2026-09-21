# Plan — Capability `experimental.positronic.skill.workshop.*`: renomeação, Global Skills, Local Skills e fluxo humano de criação

- **Status:** em rascunho
- **Date:** 2026-09-21
- **Owner:** `@positronic/skill-workshop` (+ coordenação com `@positronic/projects`, `SkillPlugin`, `core`)
- **Capability namespace:** `experimental.positronic.skill.workshop.*`
- **ADR vigente:** [0013 — Skills Workshop](../decisions/0013-skill-workshop.md)
- **Capability document atual:** [`../capabilities/workshop.md`](../capabilities/workshop.md)
- **Plano de fase:** [POSITRONIC_F2_EXECUTION_PLAN.md](./POSITRONIC_F2_EXECUTION_PLAN.md) §F2.2 — Skills Workshop (entregue); este plan é o filho "pós-F2" da capability.
- **Referências externas estudadas:**
  - [HKUDS/nanobot — `nanobot/skills/skill-creator/SKILL.md`](https://raw.githubusercontent.com/HKUDS/nanobot/main/nanobot/skills/skill-creator/SKILL.md)
  - [NousResearch/hermes-agent — Skills Hub (catálogo de 686 skills)](https://hermes-agent.nousresearch.com/docs/skills/)
  - Padrão de skill factory do ecossistema Hermes (cf. `hermes-skill-factory`).

## Contexto e motivação

A capability de workshop entregue em F2.2 já cumpre o seu papel mínimo:
manter skills propostas por agentes em staging imutável e exigir aprovação
humana antes da publicação. A TUI lista, inspeciona, aprova e rejeita, e o
operador pode usar a CLI `positronic workshop …`. Tudo isso é descrito pela
ADR 0013 e exercitado em [`TEST-GUIDE.md`](../../../TEST-GUIDE.md).

Em operação, porém, três fricções ficaram evidentes:

1. **Naming opaco.** O subcomando `/workshop` (slash + `Ctrl+Shift+K`) e o
   CLI `positronic workshop …` não deixam claro para o operador que o objeto
   sendo manipulado é uma **skill**. O usuário lê "workshop" e precisa
   conhecer o jargão da ADR para entender o que está aprovando. Projetos
   vizinhos (`nanobot`, `hermes-agent`) usam o termo "skill" como cidadão de
   primeira classe; faz sentido alinhar.

2. **Global Skills sem raiz canônica.** A ADR 0013 define dois destinos
   finais: `$POSITRONIC_HOME/skills/<name>/SKILL.md` (escopo global) e
   `<projectPath>/.positronic/skills/<name>/SKILL.md` (escopo de projeto).
   O primeiro está implicitamente dentro do `$POSITRONIC_HOME` mas nunca foi
   batizado de "global" no filesystem, o que dificulta explicar ao operador
   "minhas skills globais vivem aqui". Hoje, na prática, esse caminho não é
   criado por nenhum helper — só aparece após a primeira aprovação, o que
   confunde o usuário na primeira inspeção do diretório.

3. **Falta o fluxo humano de criação.** Tanto `nanobot` quanto `hermes-agent`
   resolvem o problema "quero que o agente crie uma skill para mim" através
   de uma **meta-skill**: uma skill empacotada cujo único propósito é
   orientar o agente a produzir outras skills padronizadas. Em `nanobot`,
   isso é o built-in `skill-creator`; em `hermes-agent`, plugins como
   `hermes-skill-factory` desempenham o mesmo papel. Em ambos os projetos
   o humano dispara a meta-skill, o agente propõe, o humano revisa e
   aprova — exatamente o pipeline de três saltos do nosso workshop, mas
   com um ponto de entrada explícito do lado do operador.

Este plan endereça os três itens sem reescrever a arquitetura de F2: a
ADR 0013 continua válida em essência, apenas ganha novos sub-comandos,
novos caminhos canônicos e uma nova meta-skill empacotada no repositório.

## Estado atual

- [x] Service `SkillWorkshop.Service` com `propose`, `list`, `inspect`,
      `approve`, `reject` (`packages/positronic-skill-workshop/src/service.ts`).
- [x] `WorkshopStore` com staging atômico, locks, validação de frontmatter
      e schema v1 (`packages/positronic-skill-workshop/src/store.ts`).
- [x] CLI `positronic workshop {list,inspect,approve,reject}` em
      `packages/opencode/src/cli/cmd/positronic-workshop.ts`.
- [x] Rota TUI `/workshop` (`Ctrl+Shift+K`) em
      `packages/tui/src/feature-plugins/positronic/routes.tsx`.
- [x] Capability document regenerável
      (`docs/capabilities/workshop.md`) e ADR 0013 aceita.
- [x] Testes `store.test.ts` em `packages/positronic-skill-workshop/test/`.

Fora do escopo atual (gaps que este plan ataca):

- [ ] Slash/CLI unificado em torno do nome "skill".
- [ ] Diretório canônico de Global Skills (`$POSITRONIC_HOME/global-skills/`)
      criado proativamente pelo instalador/runtime.
- [ ] Local Skills (escopo de projeto) batizadas e
      roteadas explicitamente.
- [ ] Slash/CLI/rota para o humano pedir ao agente que componha uma skill.
- [ ] Meta-skill empacotada `skill-creator` com template padronizado.

## Escopo

### Dentro

1. **Renomear `/workshop` e `positronic workshop …` para `skill-workshop`.**
   O capability namespace (`experimental.positronic.skill.workshop.*`) já
   é explícito; só falta alinhar o vocabulário de UX. Manteremos aliases de
   compatibilidade `positronic workshop …` por uma versão, marcados como
   deprecated, para não quebrar scripts de operador.

2. **Introduzir `Global Skills` no caminho canônico
   `$POSITRONIC_HOME/global-skills/`.** Atualizar `approvedDirectories()` e o
   destino do `approve` quando `scope === "global"`. O instalador F3 e o
   bootstrap do runtime criam o diretório proativamente (mode `0o700`).

3. **Introduzir `Local Skills` como sinônimo explícito de "skill de
   projeto".** O destino continua
   `<projectPath>/.positronic/skills/<name>/SKILL.md` mas o operador passa
   a ver o termo "Local Skill" na UI/CLI. Não há mudança de caminho.

4. **Novo slash/CLI/rota para "pedir uma skill ao agente":**
   `/skill-workshop:request`, `positronic skill-workshop request …`, e rota
   TUI `/skill-workshop/request`. Esse comando abre uma conversa dedicada
   com a meta-skill `skill-creator` carregada; o agente usa os tools do
   `SkillWorkshop.Service` para propor; o humano revisa em
   `/skill-workshop`.

5. **Empacotar a meta-skill `skill-creator`** em
   `packages/positronic-skill-workshop/assets/skill-creator/SKILL.md`,
   inspirada no `nanobot/skills/skill-creator/SKILL.md` e ajustada ao nosso
   schema v1 (frontmatter com `name` slug + `description` + corpo).

### Fora

- Mudar o schema v1 do `proposal.json` ou o formato `SKILL.md` (F3).
- Marketplace público, busca semântica ou auto-aprovação (deferidos).
- Substituir o daemon `opencode serve` (ADR 0003) por outro runtime.
- Mover Global Skills para fora de `$POSITRONIC_HOME` (proposta rejeitada
  em ADR 0013 — "Alternatives Considered").

## Mudanças propostas

### 1. Renomear `/workshop` → `/skill-workshop` e `workshop …` → `skill-workshop …`

**Problema:** a UX diz "workshop"; o capability namespace diz
`skill.workshop`. Operador fica em dúvida sobre o objeto da aprovação.

**Solução proposta:**

- Slash command: `/skill-workshop` (substitui `/workshop`). Manter
  `/workshop` como alias deprecado que exibe um banner de migração.
- Keybind: `Ctrl+Shift+K` continua valendo para `/skill-workshop`. Não
  mudamos a tecla.
- CLI: subcomando raiz `positronic skill-workshop {list,inspect,approve,
  reject,request}` (substitui `positronic workshop …`). Manter
  `positronic workshop …` como alias deprecado que encaminha para os novos
  sub-comandos e imprime um aviso único na primeira invocação.
- Capability namespace permanece
  `experimental.positronic.skill.workshop.*` (não confundir: "workshop"
  aqui é o **sistema**, e "skill" é o **objeto** — por isso mantemos o
  namespace e renomeamos apenas a UX).

**Tarefas:**

- [ ] Atualizar `command/template/positronic/workshop.txt` →
      `skill-workshop.txt`, e o registro em
      `packages/opencode/src/command/index.ts`
      (`Positronic.WORKSHOP` → `Positronic.SKILL_WORKSHOP`).
- [ ] Adicionar alias `workshop` que aponta para o mesmo template com
      banner de deprecation.
- [ ] Renomear `positronic-workshop.ts` →
      `positronic-skill-workshop.ts`, mantendo o alias no
      `index.ts` da CLI.
- [ ] Renomear a rota TUI `routes.tsx` (`workshop` → `skill-workshop`).
- [ ] Atualizar `TEST-GUIDE.md` para usar `skill-workshop`; deixar
      referência cruzada ao nome antigo.
- [ ] Atualizar `positronic/docs/capabilities/workshop.md` (mantém o nome
      do arquivo; é gerado) e o `POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`
      referenciar pelo nome novo.

**ADR tocada:** [0013](../decisions/0013-skill-workshop.md) — adicionar
§"Vocabulary" explicando a escolha de manter `skill.workshop` no
namespace e expor apenas `skill-workshop` na UX.

### 2. Diretório canônico `$POSITRONIC_HOME/global-skills/`

**Problema:** o destino global atual é `$POSITRONIC_HOME/skills/<name>/`.
Operadores novos não entendem por que "skills do agente global" não estão
declaradas como "global-skills" no filesystem.

**Solução proposta:**

- Mudar o destino global para
  `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`.
- `paths.globalSkillDirectory(home, name)` passa a retornar esse novo
  caminho. Manter o caminho antigo apenas como **fallback de leitura**:
  `WorkshopStore.listApproved(home)` lê os dois diretórios e deduplica por
  `name` (preferindo `global-skills/` quando há colisão). Escrita é
  apenas no novo.
- O instalador F3 (`scripts/positronic-bootstrap.sh`) cria
  `$POSITRONIC_HOME/global-skills/` proativamente com mode `0o700`. Idem
  para o bootstrap do `opencode serve` no `init()` do service.
- TUI/CLI usam o termo **"Global Skill"** consistente em todas as
  superfícies; o caminho só aparece no log de auditoria do approve.

**Tarefas:**

- [ ] Atualizar `paths.ts` (`globalSkillDirectory` → novo caminho).
- [ ] Atualizar `WorkshopStore.approve` (e `Service.approvedDirectories`)
      para emitir/ler o novo caminho.
- [ ] Adicionar `WorkshopStore.listApproved(): Effect<readonly string[]>`
      para o discovery do runtime (não substitui a fonte upstream, apenas
      expõe o diretório).
- [ ] Criar helper `ensureGlobalSkillsHome(home)` idempotente e chamá-lo
      no `init()` do service e no instalador.
- [ ] Atualizar `TEST-GUIDE.md` ("Destinos de publicacao") e a ADR 0013
      §"Decision" com o novo caminho.
- [ ] Smoke: criar uma Global Skill via `/skill-workshop:request`,
      aprovar, conferir o arquivo em
      `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`.

**ADR tocada:** [0013](../decisions/0013-skill-workshop.md) — atualizar
o bloco de decisão para apontar para `$POSITRONIC_HOME/global-skills/`.

### 3. Local Skills (sem renomear o diretório, mas batizando o termo)

**Problema:** hoje dizemos "skill de projeto" no texto, mas o operador não
tem como pedir "uma Local Skill nova" pelo mesmo fluxo das globais.

**Solução proposta:**

- Manter o caminho `<projectPath>/.positronic/skills/<name>/SKILL.md`
  intacto (decisão da ADR 0005 — `.positronic/` é a cápsula do projeto).
- Padronizar o termo **"Local Skill"** na CLI, TUI, slash commands e
  capability document. Não criar subdiretório extra.
- `Service.approvedDirectories(projectPath)` continua retornando o caminho
  atual; adicionamos uma label `scope: "local"` (em vez de `scope:
  "project"`) nos outputs do `list`/`inspect` para a UI exibir
  consistentemente. O schema persistido em `proposal.json` mantém
  `scope: "project"` por compatibilidade; a UI traduz.

**Tarefas:**

- [ ] Atualizar `ProposalSummary` para incluir `scopeLabel: "Global
      Skill" | "Local Skill"`. Campo derivado, não persistido.
- [ ] CLI: `positronic skill-workshop list` mostra `Global Skill` /
      `Local Skill` como coluna humana; `--format json` mantém o shape
      atual.
- [ ] TUI: o card da rota `/skill-workshop` mostra o label.
- [ ] Capability document: nota de tradução `scope: "project"` →
      "Local Skill".

**ADR tocada:** nenhuma (mudança puramente cosmética).

### 4. Comando humano para pedir a criação de uma skill

**Problema:** o operador precisa saber que existe um fluxo; hoje só existe
o caminho agente → workshop. Falta o caminho humano → agente → workshop.

**Solução proposta:**

- Novo subcomando CLI `positronic skill-workshop request [global|local]
  [nome-sugerido]`:
  - Abre uma sessão dedicada do TUI/prompt com a meta-skill
    `skill-creator` pré-carregada.
  - A sessão é roteada para o agente Global Agent (não para o sub-agente
    do projeto) — o agente escreve um esboço de skill, valida o
    frontmatter localmente e chama `SkillWorkshop.Service.propose(…)`
    passando `scope` correto.
  - O resultado aparece imediatamente em `/skill-workshop` para o
    humano revisar.
- Slash command correspondente `/skill-workshop:request [global|local]
  [nome-sugerido]` e entrada no popup de slash.
- Rota TUI `/skill-workshop/request` (sub-rota) com formulário simples:
  título curto, escopo (Global Skill / Local Skill), projeto (se Local),
  descrição em linguagem natural. Ao confirmar, dispara o mesmo fluxo.
- A meta-skill `skill-creator` é empacotada como asset read-only do
  package (próximo item). Ela é **sempre read-only** no runtime: o
  humano não pode aprovar um proposta que tenha sido gerada por uma
  skill cujo caminho de origem é `packages/.../skill-creator/SKILL.md` —
  o que importa é a auditoria, não a procedência. Na verdade, o que
  vamos reforçar é que **toda** skill precisa de aprovação humana; a
  meta-skill só padroniza a forma.

**Tarefas:**

- [ ] Implementar `SkillWorkshop.Service.request(input)` que:
    - aceita `{ scope, global, projectPath?, name?, description }`,
    - carrega o conteúdo da meta-skill `skill-creator`,
    - invoca o agente Global Agent em uma sessão dedicada
      (`SessionV2` com `metadata.skill_workshop_request: true`),
    - aguarda a chamada `propose(…)` correspondente,
    - retorna o `Proposal` recém-criado.
- [ ] Expor via CLI `positronic skill-workshop request …` e slash
  `/skill-workshop:request`.
- [ ] Implementar a rota TUI `/skill-workshop/request` com formulário
  mínimo e botão "Disparar".
- [ ] Atualizar a ADR 0013 com a nova capability
  `experimental.positronic.skill.workshop.request` (`operator-only`,
  `invoker: human-via-tui`).
- [ ] Atualizar `docs/capabilities/workshop.md` (regenerável).

**ADR tocada:** [0013](../decisions/0013-skill-workshop.md) — adicionar
§"Human-initiated creation" descrevendo o novo método e o invariante
"toda skill, mesmo gerada por meta-skill, exige aprovação humana".

### 5. Empacotar a meta-skill `skill-creator`

**Problema:** sem meta-skill, o agente Global Agent não tem guidance
padronizado para escrever uma boa skill. Replicar o conteúdo de `nanobot`
ou escrever um do zero.

**Solução proposta:**

- Criar
  `packages/positronic-skill-workshop/assets/skill-creator/SKILL.md`
  com frontmatter v1 (`name: skill-creator`, `description: "Use ONLY
  when the user asks to create a new Global Skill or Local Skill …"`,
  corpo explicando o formato, as regras de naming e o fluxo de três
  saltos: humano pede → agente propõe via
  `SkillWorkshop.Service.propose` → humano aprova em
  `/skill-workshop`).
- Carregar esse arquivo via
  `Bun.file(import.meta.dir + "/assets/skill-creator/SKILL.md")` no
  `Service.request` (item 4). O arquivo é read-only no build (chmod via
  bun bundler não é necessário; basta não oferecer um sub-comando que
  escreva nele).
- Estrutura do corpo, alinhada ao `nanobot/skills/skill-creator/SKILL.md`
  mas reduzida ao que o nosso agente Global Agent precisa:
  1. Quando ativar esta meta-skill (gatilhos).
  2. Anatomia de uma skill Positronic (`name`, `description`,
     `<projectPath>/.positronic/skills/<name>/SKILL.md` ou
     `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`).
  3. Regras de naming (`^[a-z0-9][a-z0-9-]{0,62}$`).
  4. Quando escolher Global vs Local.
  5. Como chamar `SkillWorkshop.Service.propose(…)` (assinatura exata,
     sem ambiguidade).
  6. O que **não** fazer (não publicar direto, não criar arquivos no
     destino final, não pular o workshop).
- Adicionar teste de sanidade em `skill-creator.test.ts`: garantir que o
  asset carregado satisfaz `validateSkillContent("skill-creator", …)`,
  ou seja, a meta-skill também passa pelo validador que ela ensina.

**Tarefas:**

- [ ] Escrever `assets/skill-creator/SKILL.md` (~400 linhas, com seções
      bem demarcadas).
- [ ] Exportar `SKILL_CREATOR_CONTENT` em
      `packages/positronic-skill-workshop/src/meta-skill.ts` e testá-lo.
- [ ] Documentar em ADR 0013 §"Skill format" apontando para o asset.
- [ ] Smoke: `/skill-workshop:request global minha-skill` carrega a
      meta-skill na sessão, propõe, e a proposta aparece em
      `/skill-workshop`.

**ADR tocada:** [0013](../decisions/0013-skill-workshop.md) — adicionar
§"Skill format" e §"Meta-skill" descrevendo a meta-skill empacotada.

## Naming consolidado (referência rápida)

| Onde | Antes | Depois |
|---|---|---|
| Slash command | `/workshop` | `/skill-workshop` (+ alias deprecado `/workshop`) |
| CLI raiz | `positronic workshop …` | `positronic skill-workshop …` (+ alias deprecado) |
| TUI route | `/workshop` | `/skill-workshop` |
| Slash novo | — | `/skill-workshop:request [global\|local] [nome]` |
| CLI novo | — | `positronic skill-workshop request …` |
| Diretório global | `$POSITRONIC_HOME/skills/` | `$POSITRONIC_HOME/global-skills/` |
| Diretório local | `<projectPath>/.positronic/skills/` | (mantido, agora chamado "Local Skills") |
| Termo UI para global | "skill global" | "Global Skill" |
| Termo UI para projeto | "skill de projeto" | "Local Skill" |
| Capability namespace | `experimental.positronic.skill.workshop.*` | (mantido) |

## Plano de testes

Comandos exatos (rodar dentro de `source/opencode/`):

```bash
# Sanidade do package
bun --cwd packages/positronic-skill-workshop test

# Typecheck focado
./positronic/scripts/positronic-typecheck.sh

# Regenerar capabilities e validar drift
bun run docs:capabilities
bun run docs:capabilities:check

# Smoke manual do CLI
positronic skill-workshop list
positronic skill-workshop inspect <agent> <proposal>
positronic skill-workshop approve <agent> <proposal>
positronic skill-workshop reject <agent> <proposal> <motivo>
positronic skill-workshop request global minha-skill
positronic skill-workshop request local --project /home/bill/Projects/demo minha-skill
positronic workshop list   # alias deprecado — deve emitir aviso
```

Cenário manual end-to-end:

1. Subir `bun dev` em tmux. Validar que o popup de slash mostra
   `/skill-workshop` e **uma única vez** `/workshop` (alias deprecado).
2. Em uma sessão sem projeto ativo, disparar
   `/skill-workshop:request global release-notes`. Confirmar que a
   meta-skill `skill-creator` aparece no system prompt da nova sessão.
3. Pedir ao agente uma skill chamada `release-notes` em escopo Global.
   Validar que aparece um `Proposal` novo em
   `/skill-workshop` (lista), com `scope: "global"` e label
   "Global Skill".
4. Inspecionar (`Ctrl+I` ou `inspect`), aprovar, conferir o arquivo
   `$POSITRONIC_HOME/global-skills/release-notes/SKILL.md`.
5. Repetir 2–4 com `request local …` para uma Local Skill de
   `alternative-positronic`. Conferir
   `<projectPath>/.positronic/skills/<name>/SKILL.md`.
6. Rejeitar uma terceira proposta; conferir `decisionNote` em
   `proposal.json` e que o material continua em staging.
7. Reiniciar a TUI, validar que Global Skills aprovadas estão no
   índice de skills do runtime.

## Definition of Done

- [ ] Item 1 implementado: `/skill-workshop`, `positronic skill-workshop`,
      rota TUI e aliases deprecados funcionando.
- [ ] Item 2 implementado: `$POSITRONIC_HOME/global-skills/` canônico,
      bootstrap idempotente, fallback de leitura do caminho antigo
      registrado.
- [ ] Item 3 implementado: label "Global Skill" / "Local Skill" em CLI,
      TUI e capability document.
- [ ] Item 4 implementado: `request` exposto em CLI/slash/TUI, com
      invocação do agente Global Agent e criação da `Proposal`.
- [ ] Item 5 implementado: meta-skill `skill-creator` empacotada e
      testada.
- [ ] ADR 0013 atualizada com as novas seções.
- [ ] `bun run docs:capabilities:check` passa sem drift.
- [ ] `./positronic/scripts/positronic-typecheck.sh` passa.
- [ ] Smoke manual do cenário end-to-end concluído e registrado como
      comentário neste plan (com data e commit hash).
- [ ] `TEST-GUIDE.md` atualizado para usar `skill-workshop` e refletir
      o novo caminho `global-skills/`.

## Rollback / plano B

- **Itens 1, 3 e 5 são wiring/cosmética.** Rollback = reverter commit.
- **Item 2 (mover `$POSITRONIC_HOME/skills/` →
  `global-skills/`)** tem fallback de leitura no caminho antigo; se
  causar regressão, basta reverter a constante em
  `paths.globalSkillDirectory` e o runtime continua lendo os dois.
  Arquivos já aprovados em `global-skills/` ficam órfãos — o instalador
  F3 oferece um script de migração única
  (`scripts/migrate-global-skills.sh`) que move o conteúdo preservando
  permissões. Idem para a Local Skills, mas aí não há mudança de
  caminho.
- **Item 4 (`request`).** Se a invocação da meta-skill for instável,
  esconder o sub-comando atrás de uma flag experimental e exigir
  `POSITRONIC_EXPERIMENTAL_SKILL_REQUEST=1`. A flag deve ser removida
  na F3 quando o runtime amadurecer.

## Status atual e histórico

- **2026-09-21** — Plan criado. Itens 1--5 em `em rascunho`.