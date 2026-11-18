# TUI de projetos — wireframes por estado

- **Status:** rascunho de design (acompanha [projects-TUI.md](./projects-TUI.md))
- **Date:** 2026-09-21
- **Owner:** `@positronic/projects` + `@opencode-ai/tui`
- **Stack:** `@opentui/solid` (mesma do opencode)
- **Entry point:** slash `/projects-navigator` (canônico, da TUI) /
  keybind `positronic.projects-navigator.open` / palette "Open
  Projects Navigator" (decisão 2026-09-21; era `/projects`). Em
  2026-09-23 o registro duplicado em `command/index.ts`
  (`commands[Positronic.PROJECTS_NAVIGATOR]` + template
  `projects-navigator.txt`) foi removido; hoje o
  `slashName: "projects-navigator"` no TUI plugin é a **única**
  fonte da entrada do slash — ele dispara o command de palette
  diretamente, sem prompt intermediário.
- **Referências primárias:** [LazyVim](https://github.com/LazyVim/LazyVim)
  (sidebar + tabline + statusline + lazy-loading) e
  [lazygit](https://github.com/jesseduffield/lazygit) (modo por linha
  + confirmação inline + footer contextual + `$EDITOR` para edit)

Este arquivo é o **acervo de wireframes** da TUI. Cada estado é um
ASCII art fiel ao que vai aparecer no terminal, com anotações sobre
quais componentes OpenTUI renderizam cada região. Veja também a
ASCII art consolidada em [projects-TUI-preview.txt](./projects-TUI-preview.txt)
(estado `browse + projeto selecionado`, idêntico ao §1 abaixo).

> **Nota de viabilidade (2026-09-21):** estes wireframes descrevem a UX,
> não autorizam acesso direto ao `projectRoot`. A implementação segue o
> [plano formal revisado](../../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md): lê e
> persiste arquivos por endpoints autenticados, edita cópia temporária local
> pelo helper que suspende/retoma o renderer e nunca usa `Bun.spawn` dentro do
> view. O endpoint tree mantém `.git/`, `node_modules/`, `dist/` e `.cache/`
> ocultos mesmo com `H`/`I`; o indicador `*` compara snapshots consecutivos,
> não `mtime > fetchedAt`.

## Convenções comuns a todos os estados

Todos os estados compartilham este esqueleto:

```text
┌────────────────────────────────────────────────────────────┐
│ Positronic Projects                                  q close│  ← <../../TUIs/Frame> header
├────────────────────────────────────────────────────────────┤
│                                                            │
│   (região variável por estado — ver §1 a §4 abaixo)         │
│                                                            │
├────────────────────────────────────────────────────────────┤
│ footer contextual com keybinds do estado atual              │  ← <../../TUIs/useBindings>
└────────────────────────────────────────────────────────────┘
```

O split entre header / região / footer é fixo; só a "região
variável" muda conforme o estado. O `<../../TUIs/Frame>` é o componente
existente em
[`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L81-L110).

Indicadores visuais consistentes em todos os estados:

| Símbolo | Significado |
|---|---|
| `*` | projeto atualmente aberto (active) |
| `!` | cápsula inválida / órfão (path sem `project.json` válido) |
| (espaço) | projeto normal, inativo |
| `[full]` | `policy.trust === "full"` (permissivo) |
| `[minimal]` | `policy.trust === "minimal"` |
| `[default]` | `policy.trust === "default"` |
| `[orphan]` | cápsula inválida detectada pelo `list()` |
| `~/...` | path absoluto encurtado para legibilidade |

---

## §1. Estado: `browse` + projeto selecionado (tela default ao abrir `/projects`)

```text
Positronic Projects                                       q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │  ← <../../TUIs/tab_select>
├──────────────────────────┬─────────────────────────────────┤
│ * alternative-posi...    │ alternative-positronic          │  ← header do painel
│   demo                   │ trust: full                      │
│   client-x               │ description: ...                 │
│ ! _broken                │ opened: yes (since 2h ago)       │  ← metadados
│   archived               │ journal: 3 entries, last 5m ago  │
│                          │ goals: 1 active                  │
│                          │ mcp: github, supabase            │
│                          ├─────────────────────────────────┤
│                          │ [PROJECT.md]  policy.json  journal│  ← <../../TUIs/tab_select>
│                          │                                 │
│                          │ # alternative-positronic        │  ← <../../TUIs/markdown>
│                          │ ## Stack                        │
│                          │ - bun + effect + opencode        │
│                          │ ## Verify                        │
│                          │ bun test                          │
│                          │ bun run typecheck                  │
│                          │                                  │
├──────────────────────────┴─────────────────────────────────┤
│ ↑/↓ move | enter open | / filter | c close | n new | ? help│  ← footer
└────────────────────────────────────────────────────────────┘
```

Componentes OpenTUI por região:

- **Header do view**: `<../../TUIs/text>` com `api.theme.current.text` + tecla
  `q close` em `textMuted`.
- **Top tabs** (`Projects / Orphans / Active / Recent`): apenas
  `Projects` ativo na v1. Implementação: `<../../TUIs/tab_select>` (Core) ou
  simples `<../../TUIs/text>` clicável (delegando a `<../../TUIs/select>`).
- **Painel esquerdo** (lista): `<../../TUIs/scrollbox>` envolvendo um
  `<../../TUIs/select>` virtual com `<For each={projects}>` — cada item é um
  `<../../TUIs/text>` com `*` / `!` / espaço + nome truncado + `[trust]` +
  `~/path`. Altura: `flexBasis={30%}` (1/3 do espaço). Cursor
  controlado por `selectedIndex` (`createSignal`).
- **Painel direito** (metadados): `<box flexDirection="column">`
  com 6 `<../../TUIs/text>` (header do painel + 5 linhas de metadados).
- **Sub-tabs do painel direito** (`PROJECT.md / policy.json /
  journal`): `<../../TUIs/tab_select>` horizontal; a tab ativa renderiza o
  conteúdo correspondente.
- **Conteúdo do `PROJECT.md`**: `<../../TUIs/markdown>` (parser nativo da
  OpenTUI). Scroll local via `<../../TUIs/scrollbox>`.
- **Footer**: `<../../TUIs/text>` com a string de keybinds contextuais, em
  `textMuted`. Troca conforme o estado atual.

---

## §2. Estado: `filter` (apertou `/`, digitou "demo")

```text
Positronic Projects                                       q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │  ← <../../TUIs/tab_select>
├────────────────────────────────────────────────────────────┤
│ / demo_                                                    │  ← <../../TUIs/input> focado
├──────────────────────────┬─────────────────────────────────┤
│   demo                   │ demo                             │
│   (nenhum outro match)   │ trust: minimal                   │
│                          │ description: Demo project        │
│                          │ opened: no                       │
│                          │ journal: 0 entries               │
│                          │ mcp: (none)                      │
│                          ├─────────────────────────────────┤
│                          │ [PROJECT.md]  policy.json  journal│
│                          │                                  │
│                          │ # demo                           │
│                          │ ## Stack                          │
│                          │ ...                               │
├──────────────────────────┴─────────────────────────────────┤
│ esc clear | enter open | c close | q exit filter            │  ← footer (filter)
└────────────────────────────────────────────────────────────┘
```

Comportamento:

- `<../../TUIs/input>` no topo do painel esquerdo; autofocado ao apertar `/`.
- Filtro é case-insensitive e match em `name`, `displayName` ou
  `projectRoot`. Usa `createMemo(() => projects.filter(matches))`.
- Lista esquerda só mostra matches; "nenhum outro match" quando
  vazio (placeholder `<../../TUIs/text>` em `textMuted`).
- Painel direito continua mostrando o match destacado
  (selectedIndex = 0 quando entra no filtro).
- Footer muda: `↑/↓` some (não há múltiplos); entram `esc clear` e
  `q exit filter`.
- Apertar `esc` no `<../../TUIs/input>` limpa o filtro; segundo `esc` devolve
  foco para a lista.

---

## §3. Estado: `confirm close` (apertou `c`, confirmação inline `[Y/n]`)

Padrão **lazygit** §5.2 — confirmação inline na própria linha, sem
modal:

```text
Positronic Projects                                       q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │
├──────────────────────────┬─────────────────────────────────┤
│ * alternative-posi...    │ Close alternative-positronic?    │
│   demo                   │   (open: yes, journal: 3 entries) │
│   client-x               │   [Y/n]                          │
│ ! _broken                │                                  │
│   archived               │                                  │
│                          │ (confirmação ocupa o painel      │
│                          │  direito; lista fica bloqueada)  │
├──────────────────────────┴─────────────────────────────────┤
│ y confirm | n cancel | esc cancel                           │  ← footer (confirm)
└────────────────────────────────────────────────────────────┘
```

Comportamento:

- Lista esquerda fica com keybindings desativados (`focusable={false}`).
- Painel direito vira prompt de confirmação: nome do projeto em
  destaque + `[Y/n]` aguardando resposta.
- Footer só mostra `y confirm | n cancel | esc cancel`.
- `y` → chama `experimental.positronic.project.close` → refetch
  silencioso (decisão de v1) → volta ao estado §1 com a lista
  atualizada.
- `n` ou `esc` → cancela, volta ao estado §1 sem mudança.
- O default é `n` (não fechar). O prompt é apenas informativo;
  pressionamento de `y` exige intenção.

---

## §4. Estado: `edit` (apertou `e`, sub-tab PROJECT.md ativa)

A TUI **delega ao `$EDITOR` externo** (decisão §13 do plano
principal). O terminal "vira" o editor durante o spawn:

```text
Positronic Projects                                       q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │
├──────────────────────────┬─────────────────────────────────┤
│ * alternative-posi...    │ Editing PROJECT.md in $EDITOR    │
│   demo                   │   tmp: /home/bill/.positronic/   │
│   client-x               │         tmp/projects-edit-XXXX.md│
│ ! _broken                │                                  │
│   archived               │ (terminal controlado pelo        │
│                          │  $EDITOR; TUI reassume após      │
│                          │  o processo sair)                │
├──────────────────────────┴─────────────────────────────────┤
│ (waiting for $EDITOR exit; ctrl+c cancela)                  │  ← footer (edit)
└────────────────────────────────────────────────────────────┘
```

Comportamento:

- Painel direito vira placeholder de status (não mostra conteúdo —
  o terminal está com o `$EDITOR`).
- Footer mostra estado `waiting for $EDITOR exit`.
- Fluxo detalhado em §13.3 do plano principal: `$EDITOR` exit 0 →
  `positronic project instructions edit <../../TUIs/name>` → refetch
  silencioso → volta ao estado §1.
- `$EDITOR` exit ≠ 0 → erro no rodapé, tmpPath preservado para
  inspeção.
- JSON inválido (`policy.json`) → erro `invalid-policy` no rodapé,
  `updatePolicy` recusado, tmpPath preservado.

### §4.1 Editar arquivo arbitrário do `projectRoot` via `$EDITOR`

Requisito do operador (2026-09-21): além de `PROJECT.md` /
`policy.json`, **qualquer arquivo editável do `projectRoot`** pode
ser aberto no `$EDITOR` — desde que respeitando `policy.trust` do
projeto. Inspiração: [`lazygit` keybinding `e`](https://eshlox.net/lazygit-cheatsheet)
("Edit file in editor") aplicado a qualquer arquivo da working
tree, e o [`neo-tree` mapping `l = open`](http://www.lazyvim.org/extras/editor/neo-tree)
do LazyVim que abre qualquer arquivo sob o cursor.

**Comportamento**:

- O keybind `e` é contextual ao painel focado:
  - **Painel direito (PROJECT.md / policy.json / journal)**: `e`
    edita o arquivo estruturado atual, como já documentado em §4.
  - **Painel esquerdo (file tree do `projectRoot`)**: `e` no arquivo
    selecionado abre o `$EDITOR` direto no path absoluto
    `<../../TUIs/projectRoot>/<../../TUIs/relpath>`, sem intermediário tmpfile.
  - **Painel esquerdo (lista de projetos)**: `e` não faz nada
    (projetos não são editáveis).
- Sem confirmação adicional: o usuário já passou pela navegação no
  tree (escolheu o arquivo) e o footer mostra `e edit`.
- Exit code ≠ 0 do `$EDITOR` → erro `editor exited <../../TUIs/code>` no
  rodapé; nenhuma alteração é feita (o `$EDITOR` é que gerencia o
  write).
- Reuso do `stdin: inherit` / `stdio: inherit` do Bun
  `Bun.spawn([$EDITOR, [absPath]], { stdio: "inherit" })`. Não há
  round-trip pelo servidor (opencode roda local; o `projectRoot`
  é o mesmo disco).

**Respeito ao `policy.trust`** (decisão 2026-09-21):

| Trust | Arquivos `.positronic/*` | Arquivos do `projectRoot` | Sensíveis (`policy.sensitivePaths`) |
|---|---|---|---|
| `full` | `e` edita | `e` edita | `e` edita (com aviso no rodapé) |
| `default` | `e` edita | `e` edita | `y confirm` antes de abrir |
| `minimal` | `e` edita | `e` edita com `y confirm` | `n` (sempre bloqueado) |

Arquivos sensíveis são definidos por `policy.sensitivePaths`
(glob list no `policy.json`, default: `["**/.env", "**/.env.*",
"**/secrets/**", "**/id_rsa", "**/id_ed25519", "**/.ssh/**",
"**/credentials.json"]`). A coluna `(sense)` aparece na tree ao
lado de arquivos sensíveis (veja §1B).

**Wireframe** (mesmo formato do §4 mas para arquivo arbitrário):

```text
Positronic Projects                                       q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │
├──────────────────────────┬─────────────────────────────────┤
│   src/                   │ Editing src/index.ts in $EDITOR  │
│     cli/                 │   abs: ~/Projects/alternative... │
│       opencode.ts        │       /src/cli/opencode.ts       │
│   * index.ts             │                                  │
│     utils.ts             │ (terminal controlado pelo        │
│   .env (sense)           │  $EDITOR; TUI reassume após      │
│   README.md              │  o processo sair)                │
│                          │                                  │
├──────────────────────────┴─────────────────────────────────┤
│ (waiting for $EDITOR exit; trust=default; ctrl+c cancela)   │
└────────────────────────────────────────────────────────────┘
```

---

## §1B. Estado: `browse` com file tree do `projectRoot`

Requisito do operador (2026-09-21): quando um projeto é
selecionado, **mostrar a árvore de arquivos do `projectRoot`** em
vez da lista de projetos. Inspiração:
[Neo-tree](http://www.lazyvim.org/extras/editor/neo-tree) +
[NvimTree](https://mintlify.wiki/Magiclovekorean/nvim-config/reference/nvim-tree)
do LazyVim (`<../../TUIs/leader>e` abre tree, `l` expande, `h` recolhe,
`Enter` abre, `H` toggle hidden, `R` refresh, `f` filter).

**Wireframe** (substitui §1 quando um projeto é aberto):

```text
Positronic Projects   ◀ projects  /  alternative-positronic q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │
├──────────────────────────┬─────────────────────────────────┤
│   .positronic/           │ alternative-positronic          │
│     PROJECT.md           │ trust: default                   │
│     policy.json          │ projectRoot: ~/Projects/...      │
│     journal.md           │ opened: yes (since 2h ago)       │
│     state.sql            │ mcp: github, supabase            │
│     ...                  │                                  │
│   src/                   ├─────────────────────────────────┤
│     cli/                 │ [PROJECT.md]  policy.json  journal│
│       opencode.ts        │                                  │
│       routes.tsx         │ # alternative-positronic         │
│   - components/          │                                  │
│   * index.ts             │ ## Stack                          │
│     utils.ts             │ - bun + effect + opencode          │
│   .env (sense)           │                                  │
│   README.md              │ ## Verify                          │
│   ...                    │ bun test                            │
│                          │                                    │
├──────────────────────────┴─────────────────────────────────┤
│ ↑/↓ move | enter open | l expand | h collapse | e edit | R refresh│
└────────────────────────────────────────────────────────────┘
```

**Mudanças no §1**:

- **Breadcrumb no header** (novo): `◀ projects  /  alternative-positronic`
  — voltar (`◀`) para a lista de projetos; nome do projeto atual.
- **Painel esquerdo vira file tree** com `+` (pasta fechada) /
  `-` (pasta aberta), `*` (modified), `(sense)` (sensitive). O
  nó `expandido por padrão` é o primeiro nível (`src/`, `.positronic/`,
  `package.json`, `README.md`).
- **Painel direito mantém** os 3 sub-tabs (`PROJECT.md` /
  `policy.json` / `journal`) e os metadados do topo.
- **Footer contextual do file tree** substitui o de `browse`:

  | Key | Action |
  |---|---|
  | `↑/↓` | Move |
  | `enter` | Open (pasta = expand/colapsa; arquivo = foco no painel direito) |
  | `l` | Expand folder (synonym de `enter` em pastas) |
  | `h` | Collapse folder (no root, volta à lista de projetos §1) |
  | `e` | Edit (delegates to §4 ou §4.1 conforme trust) |
  | `R` | Refresh tree (refetch silencioso) |
  | `H` | Toggle hidden files (`.env`, `.git/`) |
  | `I` | Toggle gitignored files (`node_modules/`, `dist/`) |
  | `f` | Filter incremental (mesmo `<../../TUIs/input>` da lista de projetos) |
  | `q` ou `esc` | Voltar para §1 (lista de projetos) |

**Sourcing dos arquivos** (decisão de v1):

- **Endpoint HTTP novo**: `GET /experimental/positronic/projects/:name/tree?depth=N&includeHidden=bool`
  que devolve `{ path: string, type: "file"|"dir", size: number,
  mtime: number, modified: boolean }[]` recursivamente até
  `depth=N` (default 4) e respeitando gitignore (sempre ignora
  `node_modules`, `.git`, `dist`, `.cache`).
- A TUI faz cache local do tree com `createResource`; tecla `R`
  invalida o cache via `refetch()`.
- Lazy-loading: o servidor envia o tree por nível (`depth=N`); a
  TUI pede `depth=N+1` quando o usuário expande o último nível
  visível.

**Restrições v1**:

- Mostra **apenas** o `projectRoot` do projeto selecionado. Não
  lista projetos órfãos no tree (eles aparecem na lista de projetos
  com `!`, decisão §11 do plano principal).
- Profundidade inicial: 4 níveis (suficiente para projetos típicos;
  arquivos mais profundos exigem expansão explícita).
- Filtros automáticos (gitignore) aplicados no servidor. Filtro
  `H` (hidden) é local à TUI.

**Inspiração cruzada** (já documentada em §5.1/§5.2):

- **LazyVim neo-tree**: `l` = expand, `h` = collapse, `H` = toggle
  hidden, `R` = refresh, `Y` = copy path, `O` = open with system.
- **lazygit files panel**: `e` = edit, `o` = open with system,
  `i` = add to .gitignore.

---

## §5. Estado: `journal` (sub-tab `journal` ativa no painel direito)

```text
Positronic Projects                                       q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │
├──────────────────────────┬─────────────────────────────────┤
│ * alternative-posi...    │ alternative-positronic          │
│   demo                   │ trust: full                      │
│   client-x               │ opened: yes (since 2h ago)       │
│ ! _broken                │                                  │
│   archived               ├─────────────────────────────────┤
│                          │ PROJECT.md  policy.json  [journal]│
│                          │                                  │
│                          │ 2026-09-21 14:32 you: bootstrapped│
│                          │   the project.                  │
│                          │ 2026-09-21 14:35 you: ran `bun  │
│                          │   test` — 84/84 green.          │
│                          │ 2026-09-21 14:40 you: opened    │
│                          │   journal for editing.          │
│                          │                                  │
│                          │ ...                              │
├──────────────────────────┴─────────────────────────────────┤
│ ↑/↓ move | enter open | / filter | c close | n new | ? help│  ← footer (browse)
└────────────────────────────────────────────────────────────┘
```

Comportamento:

- Reuso do `JournalView` existente em
  [`routes.tsx:139-168`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L139-L168).
- Mesma chamada HTTP `GET /experimental/positronic/journal/<../../TUIs/key>`
  que já existe.
- Sem edição inline. Para adicionar entrada, operador usa o slash
  `/journal append` ou pede ao agente.

---

## §6. Estado: `loading` (chamada HTTP em andamento)

```text
Positronic Projects                                       q close
┌────────────────────────────────────────────────────────────┐
│ [Projects]  Orphans   Active   Recent                      │
├────────────────────────────────────────────────────────────┤
│                                                            │
│                     loading projects...                     │
│                                                            │
│                                                            │
├────────────────────────────────────────────────────────────┤
│ (waiting on /experimental/positronic/projects)              │
└────────────────────────────────────────────────────────────┘
```

Comportamento:

- `<Show when={data.loading}>` envolve um `<../../TUIs/text>` centralizado
  com `<../../TUIs/spinner>` opcional (v2; v1 usa texto puro).
- O footer mostra `waiting on <../../TUIs/URL>` para diagnóstico.
- Erro: `<text fg="red">Unable to load: <error message></text>`
  com botão `r retry` (futuro; v1 mostra erro e volta ao estado
  anterior ao tentar novamente).

---

## §7. Restrições de design consolidadas

Todos os wireframes acima respeitam:

- **Stack**: 100% `@opentui/solid`. Sem React, Ratatui, Textual,
  Bubble Tea, Ink.
- **Tema**: somente `api.theme.current.{text,textMuted,accent}`.
  Sem cores hard-coded.
- **Capacities HTTP**: 1 nova (file tree) + 5 reusadas.
  - `GET /experimental/positronic/projects` (lista inicial §1, §2)
  - `GET /experimental/positronic/projects/:keyOrName` (detalhe §1)
  - `POST /experimental/positronic/projects/:keyOrName/open`
    (open/§1)
  - `DELETE /experimental/positronic/projects/:keyOrName/open`
    (close/§3)
  - `GET /experimental/positronic/journal/:keyOrName` (§5)
  - **`GET /experimental/positronic/projects/:keyOrName/tree?depth=N&includeHidden=bool`** (NOVO, §1B)
    — devolve `{ path, type, size, mtime, modified }[]` recursivo.
    Respeita gitignore no servidor; cliente aplica filtros `H`/`I`.
    `policy.sensitivePaths` é aplicado servidor-side para anotar
    `(sense)`. Cache local com `createResource` + invalidação via `R`.
- **Capacities CLI**: nenhuma nova para a v1. O edit (§4) reusa o
  `positronic project instructions edit <../../TUIs/name>` existente (mesmo
  caminho que o operador já usa fora da TUI).
- **Keyboard-first**: mouse opcional via `<../../TUIs/select>` built-in.
- **Footer contextual**: muda em cada estado (§1–§6) sem modal.
- **Confirmação inline**: padrão lazygit (§3).
- **Tabs**: `<../../TUIs/tab_select>` em dois lugares (top global + sub no
  painel direito). Apenas `Projects` ativo na v1.
- **Auto-refresh**: **não** na v1; refresh sob demanda com tecla
  `r`. Decisão de v1.
- **Sizing**: o split-pane usa Yoga via
  `<box flexDirection="row">` com `flexBasis={30%}` para a lista
  e `flexGrow={1}` para o painel direito. Responsivo ao
  `useTerminalDimensions()`.

## §8. Estados que NÃO fazem parte da v1

- **Filter fuzzy** (fzf-style com ranking de score) — v1 usa
  substring match case-insensitive.
- **Marcar projetos com `space`** (lazygit) — v2.
- **Abrir todos marcados com `a`** — v2.
- **Command palette `:`** — v2.
- **Auto-refresh com polling** — v2.
- **Cards de projeto** (`gh-dash` style) — v2, fica se o número de
  projetos for pequeno (<../../TUIs/20).
- **Múltiplos painéis simultâneos** (lazygit-style 8 painéis) —
  v2+, exige redesign maior.
- **Drag & drop para reordenar** — descartado.
- **Edit inline com `<../../TUIs/textarea>`** — explicitamente fora da v1
  (§13 do plano principal).
- **Múltiplas janelas / splits verticais** — fora do roadmap.

## §9. Como esses wireframes viram código

Mapa componente → arquivo no momento da implementação:

| Componente OpenTUI | Local proposto |
|---|---|
| `<../../TUIs/Frame>` (header + footer) | Já existe em `routes.tsx:81-110` (reuso) |
| `<../../TUIs/select>` da lista | Novo: `packages/tui/src/feature-plugins/positronic/projects/list.tsx` |
| `<../../TUIs/input>` do filtro | Mesmo arquivo; `<Dynamic component={mode==="filter"?"input":"select"}>` |
| `<../../TUIs/tab_select>` global | Mesmo arquivo; tabs inativos no-op na v1 |
| `<../../TUIs/tab_select>` interno (PROJECT.md/policy.json/journal) | Mesmo arquivo |
| `<../../TUIs/markdown>` PROJECT.md | Mesmo arquivo; usa parser nativo |
| `<../../TUIs/code>` policy.json | Mesmo arquivo; usa parser JSON da OpenTUI |
| Confirmação inline `[Y/n]` | `<../../TUIs/text>` com `createSignal<../../TUIs/"idle"|"confirming">` |
| `$EDITOR` spawn | Wrapper Bun `spawn($EDITOR, [tmpPath\|absPath], { stdio: "inherit" })` |
| Refetch após edit | `createResource(...).refetch()` (já em `ProjectsView`) |
| **File tree (`§1B`)** | Novo: `packages/tui/src/feature-plugins/positronic/projects/tree.tsx`. Implementa expand/colapsa com `createSignal<Map<path, expanded>>`. Renderiza `<../../TUIs/For>` sobre children do nó atual; usa `<../../TUIs/text>` para indicators `+`/`-`/`*`/`(sense)`. Footer-chave via `<../../TUIs/useBindings>` separado (`positronic.projects.tree`). |
| **Breadcrumb (`§1B`)** | `<../../TUIs/text>` com `◀ projects / <../../TUIs/name>` no header. `◀` é clicável (mouse) e ativado por `h` quando no root do tree. |
| **Cache do tree** | `createResource({ fetcher: () => sdk.experimental.positronic.project.tree({ name, depth, includeHidden }) })`; invalida via `R` → `refetch()`. |

Todos esses arquivos vivem em
`packages/tui/src/feature-plugins/positronic/projects/` (criado no
commit de implementação).

## §10. Próximo passo

1. Substituir `ProjectsView` em `routes.tsx` por `ProjectsLayout`
   que usa `ProjectsBrowse` / `ProjectsFilter` / `ProjectsConfirm` /
   `ProjectsEdit` / `ProjectsLoading` baseado em `createSignal<../../TUIs/Mode>`.
2. Adicionar testes em
   `packages/tui/test/positronic/projects.test.tsx` com `testRender`
   da `@opentui/solid`.
3. Smoke test em `bun dev` (tmux) com `EDITOR=vim`, `EDITOR=nano`,
   e `EDITOR` indefinido (deve mostrar erro).
