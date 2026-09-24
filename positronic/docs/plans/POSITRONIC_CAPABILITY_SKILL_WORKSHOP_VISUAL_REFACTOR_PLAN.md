# POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN

> **Status:** concluído — implementado em 2026-09-24
> **Data:** 2026-09-24
> **Owner:** `@opencode-ai/tui` + `@positronic/skill-workshop`
> **Commit TUI:** `26b903647`
> **Entrada atual:** `/skill-workshop`
> **Nome da superfície:** Skills Navigator
> **Referência visual:** Projects Navigator (`/projects-navigator`)
> **Escopo:** refatoração visual e de apresentação; sem mudança de capability HTTP

## 1. Resumo executivo

A TUI de skills já entrega os fluxos importantes — staging, inspeção,
aprovação/rejeição, gestão de Global/Local Skills, filtro, confirmação e
edição — mas ainda tem aparência de uma interface intermediária. Nas
capturas atuais, a moldura externa já pertence ao mesmo sistema visual do
Projects Navigator; o conteúdo interno, porém, ainda é uma lista tabular
crua, cercada por uma borda clara e acompanhada por um painel de detalhe
com pouca hierarquia.

A proposta é manter os comportamentos e contratos atuais e refatorar a
composição interna para o padrão já validado pelo Projects Navigator:

- coluna de navegação estreita e estável, com `backgroundPanel` e apenas
  um divisor vertical;
- seleção por faixa de fundo + acento `┃`, em vez de depender apenas de
  uma linha cinza;
- rows de duas linhas, com nome como informação primária e metadados
  resumidos como informação secundária;
- tabs com superfície, indicador `▸` e divisor inferior;
- painel de detalhe estruturado em cabeçalho, tabs e cards semânticos;
- estados vazios, confirmações e ajuda tratados como superfícies
  intencionais, não como texto solto em uma grande área vazia;
- mesma paleta semântica, ritmo de espaçamento e chrome compartilhado do
  Projects Navigator.

O resultado esperado não é uma cópia literal de `/projects-navigator`.
É a mesma identidade visual aplicada ao domínio próprio de skills:
escopo Global/Local, operação `create|update|delete`, proposal e
conteúdo `SKILL.md`.

### 1.1 Resultado implementado

A implementação foi concluída no `packages/tui` sem alterar APIs ou
capabilities. Foram entregues o rail responsivo 34/42, modo compacto,
tabs com superfície, rows de duas linhas, markers semânticos, detalhes em
cards, content viewport, confirmações e conflitos reestilizados, help
agrupado e footer contextual. Os snapshots cobrem 80×24 e uma composição
larga 120×36; os limites responsivos são testados em 79/80/99/100.

Os testes de snapshot de Projects que dependiam de `Date.now()` também
passaram a congelar o relógio, eliminando a variação diária sem mudar a
UI de Projects.

## 2. Evidência analisada

Capturas inspecionadas em `/home/bill/Pictures`:

| Captura | Estado | Leitura principal |
|---|---|---|
| `projectsA.png` | Projects Navigator, lista | Coluna esquerda compacta; seções claras; rows de duas linhas; grande respiro sem perder a hierarquia. |
| `pojectsB.png` | Projects Navigator, detalhe | Divisor vertical único, tab bar sólida, file tree e cards com borda lateral colorida. |
| `skillA.png` | Workshop, staging sem detalhe | A lista ocupa 40% da largura, tem borda retangular branca e conteúdo em linhas corridas; o restante fica visualmente vazio. |
| `skillB.png` | Workshop, proposal aberto | O conteúdo existe, mas título, autoria, aviso, corpo e ações têm quase o mesmo peso visual. |
| `skillC.png` | Workshop, Global Skill | O preview de Markdown domina sem container, enquanto descrição, caminho e tabs aparecem como linhas independentes e pouco relacionadas. |

Também foram confrontados os componentes atuais:

- `projects/frame.tsx` — chrome externo já compartilhado;
- `projects/chrome.tsx` — `Card`, `SectionHeader`, `KeyChip`, badges e
  acento de seleção;
- `projects/layout.tsx` e `projects/browse.tsx` — referência de proporção,
  rows e foco;
- `skills/layout.tsx`, `browse.tsx`, `tabs.tsx` e `detail.tsx` — pontos de
  intervenção da proposta.

### 2.1 Nota de nomenclatura

O código atualmente registra a rota, slash command e keybind como
`skill-workshop` (`/skill-workshop`), enquanto o título renderizado é
“Skills Navigator”. O plano funcional anterior e alguns wireframes ainda
usam `/skills-navigator`. Esta proposta adota o comportamento real e a
terminologia usada pelo operador: **comando `/skill-workshop`, superfície
Skills Navigator**. Uma eventual renomeação de comando deve ser decidida
separadamente e não deve entrar escondida em uma refatoração estética.

## 3. Diagnóstico visual

### 3.1 O que já funciona e deve ser preservado

- `Frame` externo com header, breadcrumb, body e footer.
- Cor primária laranja aplicada ao título e ao contexto ativo.
- Três contextos fáceis de entender: `staging`, `global` e `local`.
- Separação funcional entre list e detail.
- Counts nas tabs e agrupamento de proposals por escopo.
- Conteúdo real em Markdown, frontmatter e meta.
- Footer contextual e help overlay.
- Fluxos de segurança para mutações globais e deletes.

### 3.2 Problemas observados

| Problema | Evidência nas capturas | Efeito |
|---|---|---|
| Coluna esquerda proporcional demais | `skillA/B/C`: `width="40%"` vira um painel muito largo em terminais grandes | A lista parece vazia e o detalhe perde área útil. |
| Borda dominante | Retângulo branco envolvendo toda a lista | A moldura compete com header, tabs e seleção. |
| Rows sem hierarquia | `staged <name> by <agent> [scope] <op>` em uma única linha | Leitura lenta; nome, autor, escopo e ação disputam atenção. |
| Seleção fraca | Apenas fundo cinza; sem acento lateral e sem distinção clara de foco | Difícil saber qual pane está ativo. |
| Tabs “textuais” | Colchetes na tab ativa, sem superfície nem separador | Parecem filtros provisórios, não navegação principal. |
| Painel de proposal plano | Título, autoria, alerta, conteúdo e ações em sequência | Risco e ação não se destacam do conteúdo. |
| Detalhe de skill cru | Descrição/caminho soltos e Markdown direto no background | Falta um cabeçalho de objeto e uma superfície de leitura. |
| Metadados no lugar errado | Caminho absoluto aparece truncado na lista | Ruído na navegação; informação cabe melhor no detalhe. |
| Footer sobrecarregado | Sequência longa de comandos em texto contínuo | Baixa escaneabilidade e truncamento em larguras menores. |
| Empty state genérico | “Select a skill…” centralizado em área muito grande | Não orienta a próxima ação nem reforça o contexto ativo. |

### 3.3 Diferença essencial para o Projects Navigator

Projects tem uma árvore de arquivos e vários blocos operacionais. Skills
tem uma coleção mais simples e um documento principal. Portanto:

- o painel esquerdo de skills deve ser tão compacto quanto o de projects;
- o painel direito de skills deve privilegiar leitura de documento;
- cards devem organizar resumo, risco e metadados, sem transformar cada
  parágrafo do `SKILL.md` em um card;
- o staging precisa comunicar “mudança proposta”, não apenas “outro tipo
  de skill”.

## 4. Princípios de design

1. **Uma identidade, dois domínios.** Reusar tokens e primitives do
   Projects Navigator, especializando apenas badges e conteúdos de skill.
2. **Nome antes de path.** A lista serve para escolher; detalhes técnicos
   ficam no painel direito.
3. **Estado por forma e cor.** Nenhum estado depende apenas de cor:
   seleção usa `┃`, escopo usa `G/L`, operação usa texto e ícone.
4. **Poucas bordas.** Divisores estruturais; cards com borda lateral;
   evitar caixas completas em torno de grandes áreas.
5. **Densidade controlada.** Rows compactos de duas linhas; detalhe com
   espaço suficiente para leitura.
6. **Foco visível.** O cursor permanece visível nas duas panes, mas o
   acento forte pertence apenas à pane focada.
7. **Segurança visual.** Global mutation, delete e conflito recebem tom
   semântico e texto explícito, sem depender do footer.
8. **Tema primeiro.** Usar somente tokens de `api.theme.current`; nenhum
   RGB ou nome de cor hardcoded.

## 5. Arquitetura visual proposta

### 5.1 Estrutura geral

Em terminais largos, trocar o split `40% / 60%` por uma coluna de
navegação com largura estável, seguindo Projects:

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ ❮ Skills Navigator › Staging › release-notes          [? help · esc]    │
├──────────────────────────────────────────────────────────────────────────┤
│ ┌─ navegação: 42 col ─────────┬─ detalhe: restante ────────────────────┐ │
│ │ ▸ STAGING 5  GLOBAL 2 LOCAL 0│ PROPOSAL · UPDATE · GLOBAL             │ │
│ │──────────────────────────────│────────────────────────────────────────│ │
│ │ ▼ GLOBAL SKILL (2)           │ ┃ REVIEW REQUIRED                      │ │
│ │ ┃ ~ release-notes            │ ┃ Global changes require confirmation. │ │
│ │     by httpapi-exercise      │                                        │ │
│ │   + api-helper               │ ┃ CHANGE                               │ │
│ │     by agent-builder         │ ┃ name     release-notes                │ │
│ │                              │ ┃ author   httpapi-exercise             │ │
│ │ ▼ LOCAL SKILL (3)            │ ┃ target   Global Skills                │ │
│ │   + project-guide            │                                        │ │
│ │     by bootstrap-agent       │ ┃ CONTENT                              │ │
│ │                              │ ┃ # Release notes …                     │ │
│ └──────────────────────────────┴────────────────────────────────────────┘ │
├──────────────────────────────────────────────────────────────────────────┤
│ staging · 5 proposals       list focus    ↵ inspect · a approve · x reject│
└──────────────────────────────────────────────────────────────────────────┘
```

Regras:

- desktop/largo: `width={42}`, `minWidth={34}`, `maxWidth={48}`;
- fundo da navegação: `backgroundPanel`;
- somente `border={["right"]}` com `borderActive ?? primary`;
- detalhe com `paddingLeft={2}` e sem caixa externa;
- tabs primárias passam a pertencer ao topo da coluna esquerda;
- tabs de conteúdo pertencem ao topo do painel direito.

### 5.2 Navegação primária

Substituir tabs com colchetes por uma tab bar compacta:

```text
 ▸ STAGING 5    GLOBAL 2    LOCAL 0
 ─────────────────────────────────
```

- ativa: `TextAttributes.BOLD`, `primary`, `backgroundElement`, prefixo
  `▸`;
- inativa: `textMuted`, sem background;
- count sempre visível, mas sem parênteses para reduzir ruído;
- divider inferior `borderSubtle`;
- click e atalhos `1/2/3` continuam inalterados;
- `STAGING` recebe `warning` apenas quando houver proposals; count zero
  continua muted.

### 5.3 Rows de skills instaladas

Cada item usa duas linhas e elimina o path da lista:

```text
┃ G project-bootstrap
    Configure a new Positronic project…

  G skill-creator
    Create or update Codex skills…
```

- `┃` forte quando list tem foco; muted/invisível quando detail tem foco;
- `G` usa `primary`; `L` usa `accent ?? success`;
- nome em bold;
- segunda linha mostra description truncada; fallback `no description`;
- path completo aparece apenas em `META`;
- row selecionado usa `backgroundElement`;
- uma linha vazia não é necessária entre rows; `paddingBottom={1}` cria o
  mesmo ritmo da lista de projects.

### 5.4 Rows de staging

Proposal precisa destacar operação antes da autoria:

```text
┃ ~ release-notes
    update · global · by httpapi-exercise
  + api-helper
    create · global · by agent-builder
  − old-helper
    delete · local · by cleanup-agent
```

Mapa semântico:

| Operação | Ícone | Token |
|---|---:|---|
| `create` | `+` | `success ?? primary` |
| `update` | `~` | `warning ?? primary` |
| `delete` | `−` | `error ?? text` |

Os headers `GLOBAL SKILL` e `LOCAL SKILL` continuam usando
`SectionHeader`, com padding lateral e count. `status=staged` não precisa
ser repetido em cada row porque a tab já define esse estado.

### 5.5 Detalhe de skill instalada

O cabeçalho apresenta identidade e contexto antes das tabs:

```text
G  project-bootstrap                              GLOBAL SKILL
   Configure a new Positronic R&D project…         modified 2h ago

▸ SKILL.md    FRONTMATTER    META                  1/2/3 view
──────────────────────────────────────────────────────────────
┃ CONTENT
┃ # Project bootstrap
┃
┃ Turn a new project capsule into…
```

- nome em bold/primary;
- badge de escopo alinhado à direita;
- description em `textMuted`, limitada a duas linhas;
- idade humana no cabeçalho; timestamp/path bruto somente em `META`;
- tab bar idêntica à de Projects (`▸`, background ativo, border bottom);
- `SKILL.md` e `FRONTMATTER` dentro de um scrollbox com uma borda lateral
  sutil, sem caixa completa;
- `META` usa cards `IDENTITY`, `LOCATION` e `FILE`, aproveitando `Card`;
- conteúdo Markdown continua sendo `<code filetype="markdown">`.

### 5.6 Detalhe de proposal

Separar o painel em três zonas:

1. **Cabeçalho:** operação, nome, escopo e autor.
2. **Review card:** consequência da aprovação e frase exigida quando
   global.
3. **Content viewport:** conteúdo proposto, ocupando o espaço flexível.

Wireframe:

```text
~  release-notes                              UPDATE · GLOBAL
   proposed by httpapi-exercise

┃ REVIEW REQUIRED
┃ Approving stages a Global Skill mutation.
┃ phrase: update global skill release-notes

┃ PROPOSED CONTENT
┃ ---
┃ name: release-notes
┃ description: …
┃ ---
┃ …

[a approve]  [x reject]  [esc back]
```

- Global: `Card tone="warn"`;
- Local: `Card tone="info"` com texto de publicação direta no projeto;
- delete: card de risco em `danger`;
- ações permanecem no footer contextual; o chip local no detalhe serve
  como reforço visual, não cria bindings novos.

### 5.7 Empty, loading e error states

Substituir texto central genérico por um bloco curto e contextual:

```text
                         No skill selected
                  ↑/↓ choose · ↵ open details
```

Estados por tab:

- staging vazio: `No staged proposals` + `New proposals from agents appear here.`;
- global vazio: `No Global Skills installed`;
- local vazio: `No Local Skills in this project`;
- sem seleção: instrução de navegação;
- loading/error continuam usando os componentes existentes, envolvidos
  por uma superfície `Card` quando estiverem no detail;
- erro nunca é mascarado como coleção vazia.

### 5.8 Confirmações, conflito e help

Manter overlays, mas dar a eles a mesma gramática dos cards:

- largura limitada entre 56 e 72 colunas;
- borda ativa apenas no contorno do modal; interior organizado com cards;
- título em bold/primary;
- `danger` para delete, `warn` para mutação global e conflito;
- frase esperada em bloco próprio, sem competir com a descrição;
- input com `backgroundElement` e estado de validação abaixo;
- ações em `KeyChip` no rodapé do modal;
- help agrupado por `NAVIGATION`, `ACTIONS` e `VIEW`, em vez de lista
  única de atalhos.

### 5.9 Footer

Preservar as três zonas do `Frame`, mas reduzir o texto apresentado:

| Zona | Conteúdo |
|---|---|
| esquerda | coleção e count: `staging · 5 proposals` |
| centro | foco/estado: `list focus`, `detail focus`, `filter: api` |
| direita | somente ações válidas no contexto atual |

Exemplo para staging/list:

```text
staging · 5 proposals          list focus      ↵ inspect · a approve · x reject · ? help
```

Comandos universais menos frequentes podem permanecer no help. Em
larguras estreitas, priorizar na ordem: ação primária, cancel/close,
movimento, help, refresh.

## 6. Tokens e primitives

### 6.1 Reuso obrigatório

Reusar de `projects/chrome.tsx`:

- `SelectionAccent`;
- `Card`;
- `SectionHeader`;
- `Divider`;
- `KeyChip`;
- `StatusBadge`.

Adicionar primitives genéricas somente quando houver pelo menos dois
consumidores claros:

- `ScopeBadge` (`global|local`);
- `OperationBadge` (`create|update|delete`);
- `EmptyState`;
- `ObjectHeader` ou `PaneHeader`, se projects também puder adotá-lo sem
  regressão visual.

Se o uso for exclusivo de skills, manter o componente em `skills/` e
não inflar `projects/chrome.tsx`. Em uma etapa futura, o módulo pode ser
movido para `positronic/chrome.tsx`; essa reorganização não é requisito
para o resultado visual.

### 6.2 Mapa de cores

| Papel | Token |
|---|---|
| identidade / seleção ativa | `primary` |
| escopo local / informação secundária ativa | `accent ?? success ?? primary` |
| sucesso / create | `success ?? primary` |
| atenção / update / global gate | `warning ?? primary` |
| destrutivo / delete / erro | `error ?? text` |
| metadado | `textMuted` |
| painel lateral | `backgroundPanel` |
| row/tab selecionado | `backgroundElement` |
| divisor | `borderSubtle ?? textMuted` |

## 7. Responsividade

O visual precisa continuar útil no baseline de testes `80x24` e ganhar
qualidade no terminal largo das capturas (`1896x1030`).

| Largura | Composição |
|---|---|
| `>= 100` colunas | split completo; navegação 42 colunas, limitada a 34–48 |
| `80–99` colunas | navegação 34 colunas; descriptions truncadas; footer reduzido |
| `< 80` colunas | modo compacto: pane focada ocupa a largura; `tab` alterna list/detail |

O modo compacto pode ser entregue depois do visual largo caso a API do
renderer não exponha largura reativa de forma estável. Ainda assim, nenhum
snapshot em `80x24` pode cortar nome, input de confirmação ou ação
primária.

## 8. Mudanças por arquivo

| Arquivo | Mudança proposta |
|---|---|
| `skills/layout.tsx` | Split fixo, painel esquerdo temático, tabs dentro da navegação, footer curto, empty states contextuais. |
| `skills/tabs.tsx` | Tab bar com boxes, `▸`, bold, background ativo e divider. |
| `skills/browse.tsx` | Rows de duas linhas, `SelectionAccent`, scope/operation marker, remoção do path da lista. |
| `skills/detail.tsx` | Object header, tab bar alinhada a projects, cards de proposal/meta e viewport de conteúdo. |
| `skills/confirm.tsx` | Modal hierárquico, card de risco, input e key chips. |
| `skills/edit.tsx` | Status/conflict cards usando tons semânticos. |
| `skills/filter.tsx` | Campo de busca integrado ao header da lista e rows idênticos ao browse. |
| `projects/chrome.tsx` | Somente primitives realmente compartilhados; sem regressão no Projects Navigator. |
| testes `skills-*.test.tsx` | Snapshots dos estados visuais e asserts de tokens/estrutura/foco. |
| `skills/README.md` e `skills-TUI-layout.md` | Atualizar preview, anatomia e screenshots esperados após implementação. |

Não alterar neste trabalho:

- endpoints `experimental.positronic.skill.*`;
- pacote `@positronic/skill-workshop`;
- regras de confirmação global;
- semântica de approve/reject/edit/delete;
- contrato de `proposal.json`;
- keybindings existentes, salvo remoção de duplicatas visuais no footer.

## 9. Plano de execução

### Etapa 1 — fundação visual

- aplicar painel esquerdo com largura estável e divisor único;
- reestilizar tabs primárias;
- adicionar foco visual list/detail;
- manter os dados e handlers atuais intactos.

**Aceite:** a silhueta geral já se parece com `pojectsB.png`, sem a borda
retangular branca de `skillA.png`.

### Etapa 2 — rows e navegação

- implementar rows de duas linhas para installed skills e proposals;
- aplicar markers de scope/operação e acento de seleção;
- mover path para o detalhe;
- alinhar filtro ao mesmo renderer de rows.

**Aceite:** nome e estado podem ser identificados em uma varredura visual
rápida; nenhuma row vira uma frase longa.

### Etapa 3 — detalhe de skill

- implementar object header;
- alinhar detail tabs ao Projects Navigator;
- criar viewport para Markdown/frontmatter;
- decompor `META` em cards.

**Aceite:** `skillC.png` deixa de parecer um dump de arquivo e passa a ter
identidade, navegação e área de leitura claramente separadas.

### Etapa 4 — staging e estados críticos

- compor cabeçalho e cards de proposal;
- diferenciar create/update/delete;
- refatorar confirm, reject, delete e conflict overlays;
- aplicar empty/loading/error states.

**Aceite:** em `skillB.png`, risco, conteúdo e ação podem ser distinguidos
sem ler todas as linhas.

### Etapa 5 — footer, responsividade e polimento

- reduzir footer por contexto;
- validar 80x24, 100x30 e terminal largo;
- ajustar truncamento, scroll e alturas mínimas;
- revisar consistência de mouse, teclado e foco.

**Aceite:** nenhuma ação primária some; não há overlap, wrap destrutivo ou
grande painel desperdiçado pela proporção de 40%.

## 10. Plano de testes

### 10.1 Automatizados

Executar de `source/opencode/packages/tui/`:

```bash
bun test test/feature-plugins/positronic/skills-browse.test.tsx
bun test test/feature-plugins/positronic/skills-wireframes.test.tsx
bun test test/feature-plugins/positronic/skills-keymap.test.ts
bun test test/feature-plugins/positronic/skills-actions.test.ts
bun test test/feature-plugins/positronic/projects-frame.test.tsx
bun test test/feature-plugins/positronic/projects-wireframes.test.tsx
```

Adicionar/pinar snapshots para:

1. staging com grupos Global/Local e seleção focada;
2. staging com proposal global create/update/delete;
3. Global Skill em `SKILL.md`, `FRONTMATTER` e `META`;
4. Local Skill com descrição ausente;
5. list focus versus detail focus;
6. filter com e sem resultados;
7. empty/loading/error;
8. confirmação global, delete local, rejection e conflito;
9. layouts 80x24 e 120x36;
10. conteúdo longo: nome, agent ID, description e path.

Os testes de Projects são obrigatórios porque os primitives visuais são
compartilhados.

### 10.2 Smoke manual

1. Abrir `/projects-navigator` e `/skill-workshop` no mesmo tema.
2. Capturar ambos no mesmo tamanho de terminal.
3. Confirmar alinhamento de header/footer, largura da navegação, divisor,
   acento de seleção, tabs, cards e tokens.
4. Navegar por mouse e teclado entre as três tabs.
5. Testar staging global/local, approve/reject e frase global.
6. Abrir Global e Local Skill nas três detail tabs.
7. Redimensionar para 80, 100 e 160 colunas.
8. Validar tema escuro padrão e ao menos um tema de baixo contraste.

### 10.3 Checklist de comparação visual

- [x] A coluna esquerda de skills tem a mesma presença visual da coluna
      de projects.
- [x] Não existe borda completa branca em torno da lista.
- [x] A seleção é reconhecível sem depender da cor.
- [x] Tabs primárias e detail tabs parecem parte do mesmo sistema.
- [x] Paths não competem com nomes na lista.
- [x] Proposal global comunica risco antes da ação.
- [x] Conteúdo Markdown tem viewport e hierarquia próprias.
- [x] Empty state orienta a próxima ação.
- [x] Footer não parece uma linha de documentação comprimida.
- [x] Projects Navigator permanece visual e funcionalmente inalterado.

## 11. Definition of Done

- [x] `/skill-workshop` preserva todos os fluxos existentes.
- [x] Split largo usa navegação 42 colunas, com limites 34–48, e não 40%.
- [x] Painel esquerdo usa `backgroundPanel` e um único divisor direito.
- [x] Skills e proposals usam rows de duas linhas com acento de seleção.
- [x] Scope e operation têm representação textual/simbólica e semântica.
- [x] Tabs primárias e secundárias reutilizam a gramática visual de
      Projects.
- [x] Detalhes de installed skill e proposal possuem hierarquia clara.
- [x] Confirm/error/conflict usam tons semânticos consistentes.
- [x] Footer é contextual e cabe no baseline 80x24.
- [x] Snapshots cobrem estados principais em duas larguras.
- [x] Testes de skills e regressão de projects estão verdes.
- [x] `skills/README.md` e `skills-TUI-layout.md` refletem o resultado.
- [x] Novas capturas do renderer e wireframes comparáveis demonstram coerência com
      `/projects-navigator`.

## 12. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Alterar shared chrome quebra projects | Mudanças aditivas; rodar snapshots de projects em cada etapa. |
| Rows de duas linhas reduzem itens visíveis | Manter padding compacto e scrollbox; priorizar legibilidade sobre densidade extrema. |
| Badges demais criam ruído | Um marker primário por row; metadados completos apenas no detalhe. |
| Footer ainda trunca em 80 colunas | Ordem explícita de prioridade e variante compacta. |
| Responsividade aumenta o escopo | Entregar primeiro split fixo 34–48; compact mode isolado na Etapa 5. |
| Cores variam por tema | Fallbacks definidos e símbolos/texto sempre presentes. |

## 13. Rollback

A refatoração deve ser entregue em commits por etapa. Como não há mudança
de API nem de estado persistido, rollback consiste em reverter os commits
visuais em ordem inversa. Primitives novos devem ser aditivos; nenhum
componente compartilhado existente deve mudar de assinatura sem default
compatível.

## 14. Decisões para aprovação

Esta proposta recomenda:

1. manter `/skill-workshop` como comando de entrada no escopo deste
   trabalho;
2. manter “Skills Navigator” como nome visual da superfície;
3. fazer do Projects Navigator a referência de chrome e densidade;
4. usar coluna esquerda fixa de 42 colunas em terminais largos;
5. limitar a mudança a apresentação e responsividade, sem capability nova;
6. tratar modo compacto `<80` como parte da etapa final, não como bloqueio
   das melhorias principais.

Nenhuma nova ADR é necessária: trata-se de refinamento visual dentro das
decisões já estabelecidas pelas ADRs 0013 e 0018.

## 15. Histórico

| Data | Estado | Mudança |
|---|---|---|
| 2026-09-24 | rascunho | Análise das cinco capturas e proposta visual. |
| 2026-09-24 | aprovado | Operador aprovou a execução integral. |
| 2026-09-24 | concluído | UI, responsividade, snapshots, regressão e documentação implementados em `26b903647`. |

## 16. Referências

- [ADR 0013 — Skills Workshop](../decisions/0013-skill-workshop.md)
- [ADR 0018 — Skill management](../decisions/0018-skill-management.md)
- [Plano funcional do Skills Navigator](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
- [Wireframes atuais de skills](../TUIs/skills-TUI-layout.md)
- [Plano do Projects Navigator](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
- [Layout do Projects Navigator](../TUIs/projects-TUI-layout.md)
