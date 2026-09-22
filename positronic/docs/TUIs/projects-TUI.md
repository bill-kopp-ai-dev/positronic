# TUI para gestão de projetos — pesquisa e análise de possibilidades

- **Status:** rascunho / discovery
- **Date:** 2026-09-21
- **Owner:** `@positronic/projects` + `@opencode-ai/tui`
- **Capability namespace alvo:** `experimental.positronic.project.*` (já
  existe) — esta TUI é uma camada de apresentação que consome as mesmas
  capabilities do CLI / slash command / HTTP.
- **Stack de UI:** `@opentui/solid` (mesma stack que o resto da TUI do
  opencode, ver [`ARCHITECTURE.md`](../ARCHITECTURE.md) §Topology).

## 0. Preview conceitual

O serviço externo de geração de imagem (endpoint
`coresg-normal.trae.ai/api/ide/v1/text_to_image`) está retornando
apenas o placeholder estático
(`{"code":1001,"message":"Authentication failed"}` no redirect
interno → `https://lf-cdn.trae.ai/obj/trae-ai-image-sg/page_image/default.jpeg`).
Por isso, registramos a **representação ASCII fiel** abaixo em vez
de uma imagem JPG. Ela espelha exatamente o split-pane proposto no
§7.

```text
Positronic Projects                                       q close
┌──────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                     │
│ / filter...                                              │
├──────────────────────────────────────────────────────────┤
│ * alternative-positronic [full]      ~/Projects/alterna.. │
│   demo                  [minimal]   ~/Projects/demo       │
│   client-x              [default]   ~/Projects/client-x   │
│ ! _broken               [orphan]    ~/Projects/_broken    │
│   archived              [full]      ~/Projects/archived   │
│                                                            │
│   ... (scroll)                                             │
├────────────────────────┬─────────────────────────────────┤
│ alternative-positronic │ # alternative-positronic         │
│ trust: full            │                                  │
│ description: ...       │ ## Stack                          │
│ opened: yes (2h ago)   │ - bun + effect + opencode          │
│ journal: 3 entries     │ - typescript                       │
│ goals: 1 active        │ - sqlite (drizzle)                 │
│ mcp: github, supabase  │                                  │
│                        │ ## Verify                          │
│ [o open] [c close]     │ bun test                            │
│ [e edit] [d delete]    │ bun run typecheck                    │
│ [/ filter] [? help]    │                                      │
│                        │ ## Conventions                       │
│                        │ - prettier via bun                   │
│                        │ - one commit per capability          │
│                        │                                      │
├────────────────────────┴─────────────────────────────────┤
│ ↑/↓ move | enter open | / filter | c close | n new | ? help│
└────────────────────────────────────────────────────────────┘
```

Notas:

- O split real será calculado pelo Yoga via
  `<box flexDirection="row">` com `flexBasis`/`flexGrow` ajustáveis.
- O tema respeitará `api.theme.current.{text,textMuted,accent}` em
  vez das cores fixas desta arte.
- A barra de tabs `<tab_select>` (Projects / Orphans / Active /
  Recent) tem apenas `Projects` ativo na v1.
- O rodapé com keybinds contextuais muda conforme o modo (`browse`
  vs `filter` vs projeto selecionado).

Para referência futura (caso o serviço de imagem volte a funcionar),
o placeholder estático do serviço fica arquivado em
[`projects-TUI-preview-placeholder.jpeg`](./projects-TUI-preview-placeholder.jpeg)
mas não deve ser usado na documentação.

## 1. Contexto e motivação

Hoje o operador gerencia projetos pelo agente com slash commands
(`/projects-list`, `/project-open <name>`, `/project-close`,
`/project-create`, `/projects-clone`, `/projects-navigator`) e por
subcomandos CLI (`opencode projects list|info|open|close|create|clone|orphans`).
A rota TUI `/projects` em
[`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
existe, mas é uma listagem **read-only** com `<For>` em texto plano
(`ProjectsView`, linhas 120–137).

A motivação para construir uma **TUI dedicada** é:

1. **Hierarquia + ações + detalhe** em uma única tela, sem ter que
   alternar entre slash command e listagem textual.
2. **Operação de baixo risco**: criar, abrir, fechar, clonar e
   configurar via teclado com confirmação inline; o `/projects-list`
   textual exige o agente no loop para confirmar.
3. **Inspirar com workflows de projetos reais** (monorepo com
   múltiplos worktrees, MCPs por projeto, journal ativo) — uma TUI
   pode mostrar status composto sem fricção.

## 2. Restrições / invariants já firmados

Antes de explorar bibliotecas e exemplos externos, há restrições
**estruturais** que delimitam a solução:

- **Stack obrigatório:** `@opentui/solid` (a TUI já é Solid). Nada de
  React, Ratatui, Textual, Bubble Tea, Blessed, Ink. Só OpenTUI.
- **Local de registro:** a rota TUI **`/projects`** **já existe** e é
  registrada por `positronic-routes` plugin. A nova UI deve **substituir
  o conteúdo atual** de `ProjectsView`, não criar uma nova rota.
  Convenção das rotas positronic: `positronic.routes.<name>` na keymap,
  keybind configurável via `positronic.routes` gather.
- **Comunicação com o daemon:** o caminho oficial é a API HTTP
  `/experimental/positronic/projects/*` (já existente, consumida hoje
  pelo `ProjectsView` via `api.request(path)`).
- **Sem mudanças nas capabilities HTTP**: a TUI consome as mesmas
  rotas que o slash command e o CLI já exercitam. Não devemos
  estender `experimental.positronic.project.*` apenas para servir a
  TUI; se a TUI precisar de um agregado (ex.: `list + status +
  journal_last_modified`), criar uma capability nova e versionar via
  ADR.
- **Estado da sessão:** o "active project" é o `OPENCODE_PROJECT`
  upstream (reconciliado pelo item 3 do
  [`POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`](../plans/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)).
  A TUI não deve ter uma cópia local — usar `experimental.positronic.project.opened`.
- **Sem dependência do agente**: a TUI deve funcionar sem prompt do
  agente no loop. Inversão: o agente não deve ser necessário para
  criar/fechar/abrir; isso é o valor da TUI.
- **Estilo:** seguir o componente `Frame` das rotas existentes
  (`title` + "q close" no canto, `<box flexDirection="column">`); tema
  via `api.theme.current.{text,textMuted}`.
- **Testing:** `testRender` da Solid (`@opentui/solid/test-render`)
  com `setup.captureCharFrame()` e `mockMouse`/`mockInput` (ver
  [`opentui.com/docs/bindings/solid`](https://opentui.com/docs/bindings/solid#testing)).

## 3. O que a OpenTUI oferece nativamente

A OpenTUI v0.2.2 (commit atual, 2026-05) já entrega o material
primário que vamos precisar — ver
[`opentui.com/docs/components`](https://opentui.com/docs/components).
A escolha de qual componente caça qual requisito é a decisão de
design.

### 3.1 Componentes centrais para esta TUI

| Componente OpenTUI | Para que serve na nossa TUI | Onde encaixa |
|---|---|---|
| `<box>` com `flexDirection: "column"`, `flexGrow`, `border`, `padding` | Layout raiz + painéis | Já usado em `Frame` (rotas.tsx:98) |
| `<scrollbox>` | Lista de projetos (potencialmente N=centenas) com scroll | Painel esquerdo |
| `<select>` ou lista customizada | Seleção com highlight + keybinds de movimento | Lista de projetos |
| `<input>` | Busca/filtro (ex.: digitar `/` para filtrar) | Header da lista |
| `<tab_select>` | Tabs de seção (Projects / Orphans / Recent / Active) | Sub-navegação |
| `<text>` com `attributes={TextAttributes.BOLD}` e cores | Coluna de status `*`/` `, `full`/`minimal`/`default`, `open` | Indicadores |
| `<textarea>` | Editar `PROJECT.md` (`instructions`) — ou delegar a `$EDITOR` | Painel direito, modo "edit" |
| `<code>` ou `<markdown>` | Preview do `PROJECT.md` no painel direito | Painel direito, modo "view" |
| `<ascii_font>` | Título "Projects" grande (opcional, branding) | Header |
| `<diff>` | Mostrar `git status`/`PROJECT.md diff` quando relevantes | Painel direito |
| `useKeyboard`, `useSelectionHandler`, `onResize`, `useTerminalDimensions` | Hooks já conhecidos (rotas positronic já usam via `useBindings`) | Em todo lugar |
| `Portal` | Modal de confirmação (ex.: "Close project foo?") | Modal overlay |
| `<line_number>` (gutter) | Side-by-side diff em modo "edit" | Painel direito |
| `writeSolidToScrollback` | Log de operações (criado/fechado) | Footer |

### 3.2 Específico do Solid (que vamos usar)

- `<Dynamic component={...}>` para alternar entre
  `<select>`/`<input>`/`<textarea>` baseado em modo (`browse|filter|edit`).
- `createResource(() => request(...))` (já usado em `ProjectsView`)
  com `refetch` quando o operador executa uma ação (open/close/create).
- `createSignal`/`createMemo` para: filtro atual, seleção atual,
  modo (`browse|filter|edit|confirm`), draft de instruções.
- `onCleanup` para dispose de subscriptions (keybinds além do
  `useBindings` da rota).

### 3.3 Estilo visual sugerido

Linhas divisórias via `<box border>` em pares adjacentes (`single`,
`rounded`, ou `double`); cores via `api.theme.current.{text,textMuted,accent}`.
Indicadores `*` (open) e `!` (issue/órfão) — convenção já existente
em `routes.tsx:128-130`.

## 4. Inspiração da galeria OpenTUI (`opentui.com/packages/`)

| Pacote | O que sugere para nós | Pegar / descartar |
|---|---|---|
| [`critique`](https://opentui.com/packages/critique) — diff viewer para code review | Layout em painéis (lista + conteúdo lado a lado), keybinds vim-like, mouse drag para seleção | **Pegar** o layout split-pane e a navegação por teclado. **Descartar** o tema escuro obrigatório |
| [`ghui`](https://opentui.com/packages/ghui) — PR review para GitHub | Lista filtrável + painel de detalhe com tabs (conversação / checks / files) | **Pegar** o pattern "lista + tabs no detalhe". Muito útil para "Projetos / Orphans / Recentes" |
| [`surp`](https://opentui.com/packages/surp) — Supabase client | Sidebar de projetos Supabase + painel de tabelas/SQL/edge functions | **Pegar** o pattern de "projetos como raiz da navegação". Equivalente exato ao nosso caso |
| [`opendocker`](https://opentui.com/packages/opendocker) — Docker monitor | Lista de containers com status real-time (running/exited) + log viewer | **Pegar** o pattern de "indicador de status colorido" e log streaming (futuro: journal streaming) |
| [`hunk`](https://opentui.com/packages/hunk) — code review com annotations | Diff side-by-side com gutter de line numbers + anotações | **Pegar** o pattern de `<line_number>` se a TUI mostrar `PROJECT.md` em modo edit |
| [`gloomberb`](https://opentui.com/packages/gloomberb) — finance terminal | Dashboard multi-painel com métricas agregadas | **Pegar** o pattern de "agregados no topo" (resumo: N abertos, M confiança mínima, K órfãos) |
| [`tfm`](https://opentui.com/packages/tfm-tui) — file manager | Mouse-first com previews de imagem, drag & drop | **Descartar**: o mouse-first não bate com nossa cultura keyboard-first |
| [`OpenCode`](https://opentui.com/packages/opencode) — a TUI que estamos estendendo | Dialogs, keymaps, prompts | **Pegar** patterns já nossos (`Frame`, `useBindings`, `api.route.navigate`) — não reinventar |
| [`create-tui`](https://opentui.com/packages/create-tui) | Generator de projetos TUI | Útil quando alguém quiser bifurcar esta UI standalone (futuro) |

## 5. Inspiração de awesome-tuis / awesometui

**Referências priorizadas** (alinhadas em 2026-09-21): LazyVim e
lazygit. Perfil detalhado em §5.1 e §5.2. A tabela abaixo dá um
overview dos demais candidatos da galeria que valem a pena ter
como fallback ou referência secundária.

| TUI | Categoria | Lição |
|---|---|---|
| [`lazygit`](https://github.com/jesseduffield/lazygit) | Development | **Referência canônica** de "lista + painéis + keybinds vim-like". A coluna da esquerda tem `s`/`t`/`p`/`?`; navegação por números (`1`-`5`); confirmação em linha sem modal separado | **Pegar** o modelo de "modo por linha" e o footer com keybinds contextuais. **Descartar**: o visual vermelho |
| [`gitui`](https://github.com/extrawurst/gitui) | Development | Status colorido, painéis com `border`, sidebar de arquivos | **Pegar**: o estilo de "status indicator + filename" é exatamente nosso "trust + displayName" |
| [`lazyjournal`](https://github.com/Lifailon/lazyjournal) | Logs | Painel de journal scrollável + filtro | **Pegar**: pattern de filtro incremental `/` |
| [`k9s`](https://github.com/derailed/k9s) | Kubernetes | **Referência** de "lista viva" com auto-refresh; keybinds `:` para command palette | **Pegar**: command palette estilo vim |
| [`dbee`](https://github.com/murat-cileli/dbee) | Database | Layout split-pane com SQL editor + resultado tabular | **Pegar**: `<code>` + tabular para modo "view PROJECT.md" |
| [`gh-dash`](https://github.com/dlvhdr/gh-dash) | GitHub | Multi-coluna, cards de PR com status | **Pegar**: cards ao invés de lista tabular quando há poucos projetos (<20) |
| [`lazydocker`](https://github.com/jesseduffield/lazydocker) | Docker | Mouse-first opcional, status streaming | **Pegar**: status streaming para o journal |
| [`wtf`](https://github.com/senorprogrammer/wtf/) | Dashboard | Widgets configuráveis | **Descartar**: muito widgets; não é nosso caso |
| [`harlequin`](https://github.com/tconbeer/harlequin) | SQL IDE | Sidebar de databases + tabs de tabelas + editor SQL | **Pegar**: pattern de tabs (`Projects / Orphans / Active`) |
| [`mise`](https://github.com/jdx/mise) | Dev tools | Lista filtrada com fuzzy match | **Pegar**: filtro fuzzy com `<input>` |
| [`posting`](https://github.com/darrenburns/posting) | HTTP client | Layout de request/response + keybinds | **Pegar**: pattern de "ação primária + secundária" no detalhe |

### 5.1 LazyVim — referência primária

[github.com/LazyVim/LazyVim](https://github.com/LazyVim/LazyVim) —
27.5k stars, 330 contribuidores, release v16.0.1 em 2026-09-08.
Distribuição Neovim baseada em
[lazy.nvim](https://github.com/folke/lazy.nvim).

**Por que escolhemos como referência:**

- **Dashboard com lista de "recents"** — o `:LazyVim` e o startup
  dashboard mostram projetos/buffers recentes num layout de cards.
  É exatamente o "lista + painel de detalhe" que queremos.
- **Sistema de keybinds organizado** — `L/`, `Lspace`, `Le`, etc.,
  agrupados por prefixo. Inspira nosso namespace
  `positronic.projects.view`.
- **Heirarquia de UI consistente** — sidebar esquerda + buffer
  central + statusline + tabline. Mostra como uma TUI rica convive
  com múltiplos painéis sem brigar pelo espaço.
- **Theme/colorscheme padronizado** — sem cores hard-coded, sempre
  puxando do tema. Inspira `api.theme.current.*` em toda a TUI.
- **Configuração extensível via arquivos** — `lua/lazyvim/config/`
  tem defaults; `~/.config/nvim/lua/plugins/*.lua` permite ao
  operador sobrepor. Inspira o modelo de "defaults permissivos +
  operador pode editar PROJECT.md/policy.json".
- **Lazy-loading agressivo** — eventos disparam abertura de buffers;
  sem eager-load. Inspira `createResource` com refetch sob demanda
  no painel direito.

**O que NÃO copiar:**

- A estética Nerd Font (icons, glyphs). Vamos usar apenas texto
  ASCII (`*`, `!`, `/`, etc.) — consistente com as rotas positronic
  já existentes.
- O sistema de plugins em Lua — irrelevante para OpenTUI Solid.
- O Exrc, init.vim, etc. — não tem equivalente.

**Pegar concretamente para a TUI:**

| Padrão LazyVim | Equivalente na TUI |
|---|---|
| Dashboard com recents | Sidebar com `<scrollbox>` listando projetos por `createdAt` |
| Statusline (`:)` quando OK, `:(` quando erro) | Footer de keybinds com indicador de status |
| `<leader>L` para Lazy (plugins) | `positronic.projects.view` namespace (keybinds internos ao view) |
| `<leader>e` para explorer de arquivos | Tecla `e` no painel direito → spawn `$EDITOR` no arquivo da cápsula |
| Tabline com nome do buffer | `<tab_select>` no painel direito (`PROJECT.md` / `policy.json` / `journal`) |
| `l`/`g` para linhas (não `j`/`k`) | Usamos `↑`/`↓` por consistência com a convenção da TUI opencode |

### 5.2 lazygit — referência primária

[github.com/jesseduffield/lazygit](https://github.com/jesseduffield/lazygit)
— 78.8k stars, 7.5k+ commits. Go + [gocui](https://github.com/jroimartin/gocui)
(foi migrado para tview depois). Licença MIT.

**Por que escolhemos como referência:**

- **Multi-painel canônico**: status / files / branches / log / stash
  / reflog / remotes / working tree, todos ao mesmo tempo via split
  flexível. Mostra como escalar de 1 painel para 8 sem perder a
  hierarquia visual.
- **Modo por linha**: cada painel tem sua "linha principal" com
  keybinds da seção (`s` = stage, `d` = delete, etc.). Quando o
  operador está em um painel, os keybinds do footer mudam para
  aquela seção. Inspira **footer contextual** (decisão de v1).
- **Confirmação inline `[Y/n]`**: ao pressionar `D` (delete), a
  própria linha vira um prompt `Delete branch foo? [Y/n]`. Sem
  modal. **Pegar exatamente** para a v1.
- **Command palette `:` + `?`**: `:stashed`, `:files`, etc., abre
  qualquer view por nome. `?` mostra help contextual. **Pegar** o
  pattern do `:`, mas a v1 já decidiu por **footer contextual sem
  modal de help** — fica como follow-up.
- **Status streaming**: indicators `*` (modificado), `+` (added),
  `?` (untracked) com refresh automático. **Pegar** o pattern de
  "indicator + status" para os projetos (`*` open, `!` órfão).
- **Navegação por números** (`1`-`5`): switch direto entre painéis.
  **Considerar** como follow-up para a v2 se houver mais painéis.
- **Ações compostas**: `space` para marcar, `a` para `stage all`,
  `S` para `stash`, etc. **Pegar** o pattern de "ação primária + ação
  composta" no detalhe do projeto.
- **Edit file com `$EDITOR`**: ao editar um commit, lazygit spawn
  `$EDITOR` para a mensagem. **Confirma nosso caminho** para editar
  `PROJECT.md`/`policy.json`.

**O que NÃO copiar:**

- **O vermelho** no tema padrão (vai contra a paleta `text`/`textMuted`
  da opencode).
- **A complexidade de 8 painéis simultâneos** — a v1 fica em 2
  (lista + detalhe); 3+ painéis fica para v2.
- **O sistema de custom commands via config.yml** — temos o slash
  command system do opencode, não vale duplicar.
- **O splash screen de donation** — sem paralelo na nossa TUI.

**Pegar concretamente para a TUI:**

| Padrão lazygit | Equivalente na TUI |
|---|---|
| Painel esquerdo com lista + indicadores | `<scrollbox>` com `*` (open) / `!` (órfão) / espaço (inactive) |
| Painel direito com arquivos modificados | Painel direito com `<markdown>` (PROJECT.md) / `<code>` (policy.json) |
| Footer com keybinds da seção | `<useBindings>` adicional namespace `positronic.projects.view` |
| Confirmação inline `[Y/n]` | Confirmar `close project foo? [Y/n]` na própria linha do painel direito |
| `space` para marcar, `a` para ação composta | `space` para marcar projeto, `a` para "abrir todos marcados" (v2) |
| `:stashed` etc. command palette | `:` para command palette (v2 — follow-up) |
| Status refresh automático (polling 10s) | Refresh sob demanda com tecla `r` (decisão de v1; polling fica para v2) |
| Edit file com `$EDITOR` | Tecla `e` spawna `$EDITOR` no arquivo da cápsula (§13) |

## 6. Padrões recorrentes que valem a pena considerar

Identifiquei **8 padrões** que aparecem repetidamente em TUIs de
qualidade:

1. **Split-pane persistente**: lista à esquerda, detalhe à direita.
   `critique`, `ghui`, `gitui`, `dbee`, `harlequin`. **Vamos adotar.**
2. **Lista filtrável incremental**: `/` abre input no topo, filtra em
   tempo real. `lazyjournal`, `mise`, `lazygit`. **Vamos adotar.**
3. **Modo vs. comando**: lazygit/k9s usam `:` para command palette;
   outros usam tabs visíveis. Para esta TUI inicial, **tabs visíveis**
   (`<tab_select>`) é mais descobrível.
4. **Confirmação inline**: lazygit mostra `[Y/n]` na própria linha, sem
   modal. Para `close` de projeto, isso é melhor que `<Portal>`.
5. **Auto-refresh da lista**: `k9s`, `opendocker` fazem polling. **Não
   vamos adotar** ainda — a lista é estática por turno; refresh sob
   demanda com `r`.
6. **Footer com keybinds contextuais**: `gitui`, `lazygit`. **Vamos
   adotar** — substituir o "q close" atual por uma linha de atalhos.
7. **Mouse opcional**: `tfm`, `opendocker` usam mouse, mas a maioria
   dos TUIs de qualidade é keyboard-first. **Mouse opcional** para
   cliques na lista (delegando a `<select>` que já tem suporte).
8. **Preview de configuração**: `dbee`, `posting` mostram preview do
   recurso selecionado no painel direito. **Vamos adotar** — painel
   direito mostra `PROJECT.md` + `policy.json` + `state.sqlite` info.

## 7. Proposta de layout (wireframes)

Os wireframes detalhados por estado (`browse`, `filter`, `confirm
close`, `edit`, `journal`, `loading`) foram movidos para o arquivo
dedicado [projects-TUI-layout.md](./projects-TUI-layout.md).

**Resumo do split-pane v1** (ASCII art consolidada também em
[projects-TUI-preview.txt](./projects-TUI-preview.txt)):

```text
Positronic Projects                                       q close
┌──────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                     │  ← <tab_select>
├────────────────────────┬─────────────────────────────────┤
│ * alternative-posi...  │ alternative-positronic           │
│   demo                 │ trust: full                      │
│   client-x             │ opened: yes (since 2h ago)       │
│ ! _broken              │ mcp: github, supabase            │
│   archived             ├─────────────────────────────────┤
│                        │ [PROJECT.md]  policy.json  journal│
│                        │ # alternative-positronic         │
│                        │ ## Stack                          │
│                        │ - bun + effect + opencode          │
│                        │ ## Verify                          │
│                        │ bun test                            │
├────────────────────────┴─────────────────────────────────┤
│ ↑/↓ move | enter open | / filter | c close | n new | ? help│
└────────────────────────────────────────────────────────────┘
```

**Restrições respeitadas** (detalhadas em [§7 do
projects-TUI-layout.md](./projects-TUI-layout.md#7-restrições-de-design-consolidadas)):

- Stack: 100% `@opentui/solid`.
- Não cria rota nova — substitui `ProjectsView` em `routes.tsx`.
- Não cria capability HTTP nova; o painel direito consome
  `experimental.positronic/project/info` e
  `experimental.positronic/journal/<key>`.
- Inspiração primária: **LazyVim** (sidebar + tabline + statusline)
  e **lazygit** (modo por linha + confirmação inline + footer
  contextual). Ver §5.1 e §5.2.
- `<select>` da OpenTUI já é focusable, suporta mouse e
  setas — não reinventamos.

Os **estados** (`browse`, `filter`, `confirm close`, `edit`,
`journal`, `loading`) vivem no arquivo separado.

## 8. Capacidades do OpenTUI que **não** vamos usar (e por quê)

- **`<image>`** — sem imagens nas cápsulas. Seria útil para um avatar
  do projeto, mas hoje o schema v1 não tem isso.
- **`<embedded-terminal>`** — não há razão para embedar PTY dentro da
  TUI de projetos; é território da rota `/session`.
- **`<three>` (Three.js WebGPU)** — irrelevante.
- **`FrameBuffer` direto** — só se o `<scrollbox>` não aguentar
  performance (improvável).
- **`@opentui/qrcode`** — útil para projetos com `remote url`, mas
  isso é follow-up.
- **`@opentui/spinner`** — só durante ações bloqueantes
  (create/clone); loading do `<select>` já é feedback suficiente.
- **`@opentui/tex`** — não há matemática nas cápsulas.
- **ASCII font no header** — fica visualmente barulhento na rota
  simples. Fica como follow-up opcional.

## 9. Capacidades externas (não-OpenTUI) — não vamos adotar

Listadas apenas para documentar que foram consideradas:

- **Ratatui** (Rust) — incompatível com nossa stack Solid.
- **Textual** (Python) — incompatível.
- **Bubble Tea** (Go) — incompatível.
- **Ink** (React) — TUI já é Solid.
- **Blessed** (Node, defasado) — incompatível.
- **tview** (Go) — incompatível.

## 10. Riscos e follow-ups

- **Risco de scope creep**: a tentação de fazer "gerenciamento
  completo de worktrees" + "git log do projeto" + "diff do
  PROJECT.md" rapidamente extrapola. **Mitigação:** limitar v1 a
  `list + select + open + close + create (delegando para slash command
  na primeira iteração)`.
- **Performance com N>200 projetos**: o `<For>` em Solid + scroll do
  `<scrollbox>` da OpenTUI escala, mas o `request("/experimental/positronic/projects")`
  pode ficar lento. **Mitigação:** primeira chamada carrega o
  mínimo (`name`, `displayName`, `trust`, `open`, `projectRoot`); o
  painel direito carrega o resto sob demanda via `info`.
- **Conflito de keybinds**: a keymap `positronic.routes` já tem
  bindings para `positronic.projects-navigator.open` (decisão
  2026-09-21; era `positronic.projects.open`). Não devemos colidir.
  **Mitigação:** o plugin da TUI estende o `useBindings` da rota
  adicionando bindings específicos do view (`o`, `c`, `n`, `/`, `?`),
  todos no namespace `positronic.projects.view`.
- **Tema**: usar somente `api.theme.current.*`. Sem cores hard-coded.

## 11. Decisões para a v1 (alinhadas em 2026-09-21)

### Revisão de viabilidade (2026-09-21)

O plano formal revisado em
[POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](./POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
é a fonte de verdade para contratos de implementação. Ele confirmou que a
rota `projects-navigator` já existe no submódulo, que `ProjectSummary` não
carrega o conteúdo de arquivos e que os subcomandos CLI de edição citados nos
rascunhos não existem. Portanto, v1 precisa de três endpoints novos: tree,
leitura de arquivo e escrita condicional por mtime. A TUI edita uma cópia
temporária local com o helper compartilhado `openEditor` (que suspende/retoma o
renderer) e persiste pelo HTTP autenticado; ela não assume que `projectRoot`
está no filesystem do cliente.

O servidor valida todo `relpath` (sem absoluto, `..`, NUL ou symlink), mantém
`.git/`, `node_modules/`, `dist/` e `.cache/` como hard exclusions e retorna
409 em conflito de mtime. O trust gate continua sendo proteção de UX; não é a
fronteira de autorização HTTP.

**Referências primárias**: [LazyVim](https://github.com/LazyVim/LazyVim)
(sidebar + tabline + statusline + lazy-loading) e
[lazygit](https://github.com/jesseduffield/lazygit) (modo por linha +
confirmação inline + footer contextual + `$EDITOR` para edit). Ver
§5.1 e §5.2.

- **Escopo da v1**: **Browse + open + close + create via slash + edit
  de `PROJECT.md` e `policy.json` via `$EDITOR` externo + tree de
  arquivos do `projectRoot` + edit de arquivo arbitrário do tree via
  `$EDITOR`**. A TUI não implementa create inline — a tecla `n`
  delega ao slash command `/project-create` (que já tem a Fase A
  determinística + Fase B interativa via skill `project-bootstrap`).
  Edit do `PROJECT.md` é via `$EDITOR` (delegado pela tecla `e` no
  painel direito); edit do `policy.json` idem; edit de arquivo
  arbitrário do tree também via `$EDITOR` (§1B + §4.1 do arquivo
  de layout). Edição inline (`<textarea>` da OpenTUI) fica fora
  da v1.
- **Arquivos editáveis na v1**: **`PROJECT.md`** + **`policy.json`**
  + **qualquer arquivo do `projectRoot`** (sujeito a `policy.trust`,
  ver tabela §4.1 do arquivo de layout).
  `project.json` (displayName/description) e `.gitignore` ficam
  fora — continuam sendo editados via slash/CLI/skill.
- **File tree**: painel esquerdo vira **tree do `projectRoot`** quando
  um projeto é selecionado (estilo LazyVim neo-tree + NvimTree).
  Indicadores `+`/`-` (pasta), `*` (modified), `(sense)`
  (sensitive). Keybinds `l`/`h` (expand/colapsa), `R` (refresh),
  `H` (toggle hidden), `I` (toggle gitignored), `f` (filter). Volta
  para a lista de projetos com `esc`/`q`/`h` no root.
- **Endpoint HTTP novo na v1**:
  `GET /experimental/positronic/projects/:name/tree?depth=N&includeHidden=bool`.
  Respeita gitignore no servidor; anota `(sense)` server-side via
  `policy.sensitivePaths`. Detalhes em §1B do arquivo de layout.
- **Entry point da TUI (decisão 2026-09-21)**: **`/projects-navigator`**.
  Era `/projects` antes; mudamos para evitar ambiguidade com
  `/projects <name>` (alias deprecated de `/project-open`). Ver
  Story 1.5 do plano formal.
- **Help**: **footer contextual**, sem modal. Rodapé mostra os
  atalhos disponíveis no contexto atual (modo `browse` vs modo
  `filter` vs projeto selecionado). Padrão `lazygit`/`gitui`.
- **Open conflict**: **sempre fechar o anterior**. Consistente com a
  semântica atual de `OPENCODE_PROJECT` (single-active upstream). O
  `OPENCODE_PROJECT` tem precedência; o registry positronic
  reconcilia (item 3 do
  [`POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`](../plans/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)).
- **Reload após edição**: **silencioso**. A TUI refaz
  `GET /experimental/positronic/projects/:keyOrName` automaticamente
  após o `$EDITOR` sair com exit 0 + `updateInstructions`/
  `updatePolicy` retornar OK. Sem prompt, sem modal, sem toast.

## 12. Próximos passos (sugestão)

1. Substituir `ProjectsView` em `routes.tsx` por uma versão com
   `<tab_select>` + `<scrollbox>` + `<select>` (sem tabs na v1 — só
   `Projects`).
2. Adicionar `<input>` no topo com bind `/` para entrar em modo
   filtro; `Esc` volta para a lista.
3. Painel direito consome `experimental.positronic/project/info` para
   o item selecionado (refetch em `onSelectionChange`).
4. Footer de keybinds contextuais via `useBindings` adicional
   (namespace `positronic.projects.view`).
5. Smoke test no `bun dev` em tmux; testes em
   `packages/tui/test/positronic/projects.test.tsx` com
   `testRender` da `@opentui/solid`.

---

## 13. Visualizar e editar arquivos da cápsula `.positronic/`

> **Histórico de discovery — não implementar literalmente.** As subseções
> abaixo registram a hipótese inicial de delegar a edição a subcomandos de CLI.
> A auditoria posterior mostrou que eles não existem e que a TUI pode estar
> conectada a um servidor cujo `projectRoot` não está no disco local. O plano
> formal revisado substitui essa hipótese por `GET`/`PUT projectFile`, mtime
> condicional e o helper compartilhado `openEditor`; use-o para qualquer
> implementação ou teste. Esta seção é mantida apenas para preservar a análise
> de UX que levou à decisão.

A cápsula de cada projeto vive em `<projectRoot>/.positronic/` e tem
três arquivos canônicos + um `.gitignore`:

| Arquivo | Schema | Mutation já existente | Editável v1? |
|---|---|---|---|
| `PROJECT.md` (instructions) | texto livre, 8 KiB hard-cap | `Capsule.updateInstructions` (atomic, 0o600) | **Sim** |
| `policy.json` | `ProjectPolicy` (`trust`, `default`, `rules[]`) | `Capsule.updatePolicy` (atomic, 0o600, valida via `Schema.fromJsonString`) | **Sim** |
| `project.json` | `ProjectConfig` (`schemaVersion`, `displayName`, `createdAt`, `description`) | nenhuma | Não na v1 (sem `updateConfig`) |
| `.gitignore` | texto livre | nenhum; escrito só pelo `Git.writeGitignore` no `projects create` | Não na v1 |

Capacities faltantes para suportar a TUI:

- **Mutation `project.json`**: hoje não há `updateConfig`. Mudar
  `displayName` ou `description` exige reescrever o arquivo inteiro
  via `updateInstructions` ou shell. **Decisão:** não fazer v1 — só
  PROJECT.md e policy.json. Display name e description ficam via
  slash/CLI/skill `project-bootstrap`.
- **HTTP para `updateInstructions`**: hoje o path é a CLI
  `positronic project instructions edit <name>`. **Decisão:** TUI
  **delega ao `$EDITOR` externo** via shell — não precisa de nova
  capability HTTP. Comportamento idêntico ao CLI atual.
- **HTTP para `updatePolicy`**: idem. **Decisão:** mesmo caminho —
  `$EDITOR` com JSON formatado.

### 13.1 Capacidades novas vs. reuso

A TUI **não cria nenhuma capability nova** para editar a cápsula.
Aproveita o caminho já existente:

```text
[Operador]  →  [TUI tecla `e`]  →  [spawn $EDITOR /tmp/proj.POlICY.json]
                                       ↓
                                   [Operador edita e sai (exit 0)]
                                       ↓
[Shell]     →  [positronic project policy edit <name> /tmp/proj.POlICY.json]
                                       ↓
[CLI]       →  [Capsule.updatePolicy(projectRoot, decoded JSON)]
                                       ↓
[Runtime]   →  [writeAtomic(path, JSON, 0o600)] + schema validation
                                       ↓
[Server]    →  [refetch via /experimental/positronic/projects/:keyOrName]
```

Por que **delegar ao `$EDITOR`** em vez de usar `<textarea>` da
OpenTUI:

1. **Já temos `$EDITOR` confiável** no fluxo atual da CLI
   (`positronic project instructions edit <name>` usa
   [`@inquirer/editor`](https://github.com/SBoudrias/Inquirer.js) com
   `$VISUAL`/`$EDITOR` fallback). Reusar o mesmo contrato dá paridade
   com o slash/CLI.
2. **`<textarea>` da OpenTUI** é viável, mas precisamos lidar com
   exit/save/cancel — significa recriar a semântica do `$EDITOR`
   dentro da TUI. YAGNI.
3. **Sem risco de regressão** no encoding (UTF-8, final newline,
   mode 0o600) — o pipeline é o mesmo que o operador já usa fora da
   TUI.
4. **Em servidores remotos**, o `$EDITOR` provavelmente é `vi` ou
   `nano`; já é o que o operador espera.

Trade-off aceito: o operador precisa ter `$EDITOR` configurado. Se
não tiver, a TUI cai num fallback (mostra um erro e sugere
`export EDITOR=vim`).

### 13.2 Layout do painel direito (com configuração)

A coluna direita do split-pane ganha **tabs** (`<tab_select>`
horizontal) com três visões:

```
┌─ alternative-positronic ──────────────────┐
│ trust: full                                │
│ description: ...                           │
│ opened: yes (since 2h ago)                 │
│ journal: 3 entries, last 5m ago            │
│ goals: 1 active                            │
│ mcp: github, supabase                      │
│ ─────────────────────────────────────────  │
│ [PROJECT.md]  [policy.json]  [journal]     │  ← <tab_select>
│                                              │
│ # alternative-positronic                    │
│ ## Stack                                    │
│ bun + effect + opencode                     │
│ ## Verify                                   │
│ bun test                                    │
│ bun run typecheck                           │
│ ...                                          │
│ ─────────────────────────────────────────  │
│ e edit  ⎘ copy path  ? help                  │
└──────────────────────────────────────────────┘
```

- **`PROJECT.md`** (default): rendered via `<markdown>` da OpenTUI
  (parser nativo, fenced code, headings, links). `e` chama
  `$EDITOR` para o arquivo real. Padrão **LazyVim** (`<leader>e`
  para explorer) + **lazygit** (`$EDITOR` para commit message).
- **`policy.json`**: rendered via `<code>` com syntax highlighting
  (grammars nativos da OpenTUI cobrem JSON). `e` chama `$EDITOR`
  para o JSON formatado; ao salvar, o runtime revalida via
  `Schema.fromJsonString(ProjectPolicy)`.
- **`journal`**: lista cronológica do `<journalView>` já existente
  (`routes.tsx:139-168`), 5 últimas entries. Sem edição inline.

### 13.3 Onde mora o "código que edita"

 A TUI **não contém lógica de escrita**. Ela apenas:

 1. Detecta `$EDITOR` (`process.env.VISUAL || process.env.EDITOR`).
    **Sem fallback automático**: se nenhum dos dois estiver
    configurado, a TUI mostra erro no rodapé (`no $EDITOR configured;
    set EDITOR=vim and try again`) e não tenta nada. O operador
    configura e re-tenta. Decisão alinhada em 2026-09-21.
 2. Cria um arquivo temporário em
    `$POSITRONIC_HOME/tmp/projects-edit-XXXX.md` ou
    `projects-edit-XXXX.json` (mode 0o700 dir + 0o600 file via
    `mkdtemp`). Decisão alinhada em 2026-09-21.
 3. Faz `spawn($EDITOR, [tmpPath], { stdio: "inherit" })`. O TUI
    **bloqueia** até o processo sair (a TUI "vira" o editor; ao sair,
    a TUI reassume).
 4. Lê o arquivo temporário modificado.
 5. **Detecção de concorrência** via `mtime`: a TUI grava o `mtime`
    do arquivo real no momento do read; ao salvar, compara com o
    `mtime` atual do arquivo real. Se mudou, mostra aviso no rodapé
    ("file changed on disk") e pede confirmação antes de sobrescrever
    — o operador escolhe entre `[O]verwrite`, `[D]iff first`,
    `[C]ancel`. Decisão alinhada em 2026-09-21.
 6. Chama a CLI existente:
    - `positronic project instructions edit <name>` recebe
      `< tmpPath` (ou `--file <tmpPath>` — verificar o CLI atual).
    - `positronic project policy edit <name>` (idempotente ao
      `updatePolicy`).
 7. Faz `unlink(tmpPath)`.
 8. Refaz `GET /experimental/positronic/projects/:keyOrName` (reload
    silencioso da direita + esquerda via `refetch` do `createResource`).

### 13.4 O que precisa existir no CLI (hoje)

Vou checar `positronic project instructions edit` e ver se já existe
`positronic project policy edit`:

- `instructions edit` — confirmado em `positronic/share/templates/project/PROJECT.md:11-12`
  (cita `positronic project instructions edit <name>`).
- `policy edit` — **provavelmente não existe** (a skill
  `project-bootstrap` cita `updatePolicy` mas não vejo subcommand
  CLI dedicado).

**Ação para o plano formal:**

1. **Audit** `packages/opencode/src/cli/cmd/positronic-projects.ts`
   para confirmar se `policy edit` (e variantes `description edit`,
   `display-name edit`) existem ou só estão disponíveis via
   capability HTTP.
2. **Se `policy edit` faltar**, adicionar subcommand CLI mínimo que
   delega à `Capsule.updatePolicy` (mesmo pattern do `instructions
   edit`). Sem necessidade de capability HTTP nova se o CLI já faz
   o trabalho e a TUI só invoca o CLI.
3. **Smoke test**: rodar
   `positronic project policy edit alternative-positronic` em
   terminal puro (sem TUI) e confirmar que edita e persiste.

### 13.5 Riscos específicos desta feature

- **Risco Edit-01 — `policy.json` malformado**: o editor pode salvar
  JSON quebrado. Mitigação: o `updatePolicy` já valida via
  `Schema.fromJsonString(ProjectPolicy)` (`capsule.ts:229-238`) e
  retorna `CapsuleError(invalid-policy)` — a TUI mostra o erro no
  rodapé e mantém o arquivo temporário para o operador corrigir.
- **Risco Edit-02 — Crash do editor**: o `$EDITOR` sair com código
  não-zero. Mitigação: `spawn` captura exit code; se != 0, a TUI
  **não chama** `updatePolicy` e mantém o tmpPath para inspeção.
- **Risco Edit-03 — Concorrência com `git`**: o operador pode ter
  `git` modificando `policy.json` no momento do edit. Mitigação: a
  `Capsule.updatePolicy` já usa `writeAtomic` (rename + unlink)
  (`capsule.ts:112-118`), o que é atômico POSIX. Sem corrupção.
- **Risco Edit-04 — `$EDITOR` não configurado**: já tratado
  (fallback para `vim` com mensagem de erro clara).
- **Risco Edit-05 — TUI remota (SSH)**: o `$EDITOR` do operador local
  pode não funcionar via SSH (ex.: `code --wait`). A TUI respeita
  `$VISUAL` antes de `$EDITOR`; documenta que, em SSH, o operador
  prefira `vim`/`nano`.

### 13.6 O que NÃO fazer nesta feature

- **Não implementar edição inline** com `<textarea>`. Decidido
  delegar ao `$EDITOR` externo (linha 13.1).
- **Não criar uma capability HTTP nova** (`project.config.edit`,
  `project.policy.edit`). A TUI consome via CLI. O CLI já é o
  caminho oficial (mesma skill `project-bootstrap` usa).
- **Não abrir `project.json` na v1** (displayName/description ficam
  via `project-bootstrap`). Adiar para v2 se houver demanda.
- **Não abrir `.gitignore` na v1**. O `.gitignore` é gerenciado pelo
  runtime no `create`; o operador raramente precisa editar.
- **Não criar modal de "edit em progresso"**. O comportamento é
  transparente: o `$EDITOR` toma o terminal, depois a TUI reassume.

### 13.7 Definition of Done (proposta)

- [ ] Substituir `ProjectsView` por split-pane + tabs
      (`PROJECT.md`, `policy.json`, `journal`) na coluna direita.
- [ ] Tecla `e` no contexto "projeto selecionado" chama `$EDITOR` no
      arquivo correto (PROJECT.md ou policy.json conforme a tab
      ativa).
- [ ] `$EDITOR` exit 0 → CLI `updateInstructions`/`updatePolicy`
      chamado → `unlink(tmpPath)` → `refetch` da direita + esquerda.
- [ ] `$EDITOR` exit != 0 → TUI mostra erro no rodapé e mantém
      tmpPath.
- [ ] JSON inválido → TUI mostra `invalid-policy` no rodapé;
      `updatePolicy` recusado; tmpPath mantido.
- [ ] CLI `positronic project policy edit <name>` existe (auditar e
      adicionar se faltar).
- [ ] Testes em `packages/tui/test/positronic/projects-editor.test.tsx`
      com `testRender` cobrindo: spawn mockado, exit 0, exit != 0,
      JSON inválido, `$EDITOR` indefinido.
- [ ] Smoke test em `bun dev` (tmux) com `EDITOR=vim`,
      `EDITOR=nano`, `EDITOR=code --wait`, e `EDITOR` indefinido.
- [ ] Atualizar `POSITRONIC_CAPABILITY_PROJECTS_PLAN.md` se isso
      virar item (item 7 ou 8, dependendo de quão acoplado fica do
      item 1).

## 14. Fontes

- [github.com/anomalyco/opentui](https://github.com/anomalyco/opentui) — repo canônico, release v0.2.2.
- [opentui.com](https://opentui.com/) — landing, menciona OpenCode + terminal.shop em produção.
- [opentui.com/packages](https://opentui.com/packages/) — galeria de pacotes (28+ apps).
- [opentui.com/docs](https://opentui.com/docs/) — índice de docs.
- [opentui.com/docs/components](https://opentui.com/docs/components) — matriz Core/React/Solid por componente.
- [opentui.com/docs/bindings/solid](https://opentui.com/docs/bindings/solid) — guia Solid (usamos `render`, `testRender`, `useKeyboard`, `useRenderer`, `onResize`, `useTerminalDimensions`, `Portal`, `Dynamic`, scrollback writers).
- [opentui.com/docs/getting-started/quickstart](https://opentui.com/docs/getting-started/quickstart) — counter app (referência mínima).
- [opentui.com/docs/core-concepts/interaction](https://opentui.com/docs/core-concepts/interaction) — mouse, focus, hit order, captura, pointer styles, text selection.
- [github.com/rothgar/awesome-tuis](https://github.com/rothgar/awesome-tuis) — 597 commits, categorias: Development, Git, File Managers, Dashboards.
- [awesometui.com](https://awesometui.com/) — 1.3k+ ferramentas catalogadas.
