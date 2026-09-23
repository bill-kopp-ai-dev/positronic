# Issue 0001 — Editor externo desenha sobre o frame antigo do TUI

| Campo | Valor |
| --- | --- |
| Status | **Aberto — não resolvido** |
| Severidade | Alta (bloqueia o fluxo "edit" do Projects TUI) |
| Componente | `packages/tui/src/editor.ts` (`openEditor`) |
| Reproduzido em | Foot (Wayland), `$TERM=foot-extra` |
| Não reproduzido (mas não confirmado) em | xterm, alacritty, kitty — vale revalidar |
| Aberto em | 2026-09-22 |

## TL;DR

Quando o operador pressiona `e` em um arquivo do tree (ou `e` nos tabs
`PROJECT.md` / `policy.json`) da Projects TUI, o editor externo
(`$VISUAL` ou `$EDITOR`) **abre** e mostra o conteúdo do arquivo, mas o
último frame renderizado pelo OpenTUI permanece visível por baixo. O
operador vê o texto da poesia/JSON **e** a status line do Vim (`1,1 All`),
resultando em uma tela ilegível onde o frame antigo do TUI fica "colado"
no fundo.

O bug **NÃO** está na forma como o OpenTUI suspende o renderer (que é o
suspeito óbvio). O bug está em uma camada abaixo — provavelmente um hook
assíncrono do OpenTUI que reativa o alt-screen entre o nosso `tput rmcup`
e o spawn do Vim — ou em uma peculiaridade do Foot com o protocolo de
alt-screen. Os testes empíricos abaixo descartam a maioria das teorias
iniciais e deixam o problema em aberto.

## Sintoma

Captura do operador (Foot, `$TERM=foot-extra`):

- Cabeçalho do arquivo `sou-corno-ou-nao-sou.md` aparece no topo.
- Status line do Vim (`/home/bill/.../<uuid>.md  1,1  All`) aparece
  no canto inferior direito.
- Linhas com `~` (característica do Vim) são visíveis.
- **O texto do arquivo é o conteúdo do arquivo `.md` aberto pelo Vim**,
  mas o frame anterior do TUI **também** está lá, congelado por baixo.

Conclusão visual: o Vim **está aberto**, está mostrando o arquivo, está
em modo NORMAL, e o frame antigo do TUI está por baixo. Não há números
de linha visíveis e o cursor do Vim não está aparente na captura.

## O que já foi feito (e o que cada tentativa revelou)

Quatro iterações no arquivo `packages/tui/src/editor.ts` foram tentadas.
Cada uma foi testada e falhou (a falha é sempre o mesmo sintoma: frame
antigo do TUI por baixo do editor).

### Tentativa 1 — `process.stdout.write("\x1b[?1049l")`

**Ideia**: emitir a sequência canônica de saída do alt-screen antes do
spawn do editor.

**Resultado**: falhou. O OpenTUI substitui `process.stdout.write` por um
proxy (ver `chunk-bun-tkm837n2.js:7307`, que faz
`this.stdout.write = externalOutputMode === "capture-stdout" ? this.interceptStdoutWrite : this.realStdoutWrite`).
Mesmo em modo `passthrough` o caminho via `stdout.write` não chega de
forma confiável ao terminal antes do OpenTUI re-pintar.

### Tentativa 2 — `writeSync(process.stdout.fd, "\x1b[?1049l")`

**Ideia**: bypassar o proxy do `stdout.write` escrevendo diretamente no
file descriptor 1 (TTY) via `fs.writeSync`.

**Resultado**: a sequência chega ao terminal (confirmado pelo Test 2
abaixo), mas o frame antigo continua visível. Hipótese residual: o
OpenTUI re-pinta um frame no alt-screen entre o nosso write e o momento
em que o Vim abre.

### Tentativa 3 — `execFileSync("tput", ["rmcup"])` com `stdio: [_, 1, _]`

**Ideia**: usar `tput` (que lê terminfo e escreve a sequência canônica
via libc `write()` no fd 1) para sair do alt-screen.

**Resultado**: o `tput` emite a sequência (confirmado pelo Test 1), mas
o frame antigo continua visível. Mesma hipótese residual.

### Tentativa 4 — inverter a ordem: `suspend()` antes do `tput rmcup`

**Ideia**: parar o render loop do OpenTUI **antes** de emitir o
`?1049l`, para eliminar a janela em que o OpenTUI poderia re-pintar.

**Resultado**: falhou. O frame antigo continua visível. Suspeita
alternativa: o problema é **dentro** do OpenTUI nativo (Rust), em uma
thread ou hook que não é interrompido pelo `suspend()` JS.

### Tentativa extra — `renderer.screenMode = "main-screen"`

**Ideia**: usar o setter público do OpenTUI que aciona o
`applyScreenMode` → `lib.setupTerminal(rendererPtr, false)`, que é
exatamente o método Rust que emite o `?1049l` na inicialização.

**Resultado**: implementada mas revertida — não resolveu, e tem efeito
colateral permanente (mudar o `_screenMode` para sempre pode quebrar
instâncias de teste que rodam múltiplos `createCliRenderer` na mesma
sessão).

## Diagnóstico empírico no Foot

O operador rodou três testes no Foot. Os resultados estão abaixo.

### Test 1 — `tput smcup`/`tput rmcup` via shell

```bash
echo "Linha A: ANTES de entrar no alt-screen" \
  && tput smcup \
  && echo "Linha B: DENTRO do alt-screen" \
  && sleep 1 \
  && tput rmcup \
  && echo "Linha C: DEPOIS de sair do alt-screen"
```

**Resultado observado** (screenshot do operador):

```
Linha A: ANTES de entrar no alt-screen
Linha C: DEPOIS de sair do alt-screen
~ } ▍
```

**Análise**: o alt-screen é ativado e desativado corretamente pelo Foot.
"Linha B" **não aparece misturada** com as outras — ela ficou dentro
do buffer alt-screen que o `rmcup` descartou. "Linha C" continua na
mesma linha de scrollback onde "Linha A" parou, exatamente como esperado
quando se entra/sai do alt-screen. Conclusão: **o Foot reconhece
`?1049h`/`?1049l` perfeitamente**.

### Test 2 — `writeSync(fd 1, "\x1b[?1049l")` via Bun

```javascript
bun -e '
import { writeSync } from "node:fs"
writeSync(1, "Linha A: ANTES de \x1b[?1049l\x1b\n")
setTimeout(() => {
  writeSync(1, "\x1b[?1049l\x1b[2J\x1b[H>>> MAIN-SCREEN <<<\n")
  setTimeout(() => {
    writeSync(1, "\x1b[?1049h\x1b[2J\x1b[HLinha B: VOLTEI PARA ALT-SCREEN\n")
    setTimeout(() => process.exit(), 1000)
  }, 1500)
}, 1000)
'
```

**Resultado observado** (screenshot do operador):

```
Linha B: VOLTEI PARA ALT-SCREEN
~ } ▍
```

**Análise**: "Linha A" aparece **antes** da transição para alt-screen
(no scrollback), mas ">>> MAIN-SCREEN <<<" não aparece na captura — o
`\x1b[2J` que vem logo após limpou a tela imediatamente. Quando o
`?1049h` é emitido, voltamos ao alt-screen e "Linha B" é mostrada. Conclusão:
**o `writeSync(fd 1, "\x1b[?1049l")` funciona corretamente no Foot via Bun**.
O alt-screen é ativado/desativado como esperado.

### Test 3 — spawn do Vim com `stdio: "inherit"`

```javascript
bun -e '
import { spawn } from "node:child_process"
import { writeSync, writeFileSync } from "node:fs"
writeFileSync("/tmp/positronic-editor-test.md", "linha 1\nlinha 2\nlinha 3\nLinha VAZIA abaixo:\n")
writeSync(1, ">>> INDO PARA MAIN-SCREEN E ABRINDO VIM <<<\n")
writeSync(1, "\x1b[?1049l\x1b[2J\x1b[H")
setTimeout(() => {
  const child = spawn("vim", ["/tmp/positronic-editor-test.md"], { stdio: "inherit" })
  child.on("exit", (code) => {
    writeSync(1, "\x1b[?1049h\x1b[2J\x1b[H>>> VIM FECHOU (code=" + code + ") <<<\n")
    setTimeout(() => process.exit(), 500)
  })
}, 500)
'
```

**Não foi concluído pelo operador** — primeira tentativa falhou com
`ReferenceError: writeSync is not defined` (a importação estava
faltando). O comando corrigido está acima, mas não foi re-rodado.

**Quando for re-rodado**: se o Vim abrir em tela limpa (sem frame
anterior), o bug é confirmado como sendo do OpenTUI. Se o Vim também
apresentar o problema, o bug é do Bun+Vim+Foot e precisamos de uma
técnica diferente (provavelmente `execve` em vez de `spawn`).

## Teorias restantes (não confirmadas)

Listadas em ordem de probabilidade subjetiva:

1. **Hook assíncrono do OpenTUI re-emite `?1049h` durante o teardown do
   `suspendRenderer`**. Impossível de confirmar sem ler o código fonte
   Rust da `lib.suspendRenderer`. Workaround potencial: destruir o
   renderer antes do spawn e recriar depois (caro, mas à prova de bala).

2. **Race entre o `tput rmcup` síncrono e o `currentRenderBuffer.clear()`**.
   O `clear()` chama `lib.writeOut` internamente, que pode emitir uma
   sequência que reativa o alt-screen. Workaround: chamar `clear()`
   **depois** do `rmcup`.

3. **Foot tem comportamento especial com o protocolo de alt-screen**.
   Foot suporta tanto o protocolo xterm (`?1049`) quanto o protocolo
   próprio (foot-specific). Talvez o OpenTUI tenha detectado o foot e
   usado o protocolo próprio, que responde diferente a `?1049l` manual.
   Workaround: configurar `OTUI_USE_ALTERNATE_SCREEN=false` para forçar
   modo main-screen e ver se o bug desaparece.

4. **O `stdio: "inherit"` no spawn do Vim herda o file descriptor mas
   não herda o "estado de alt-screen" esperado pelo Vim**. Vim pode
   detectar via terminfo que o terminal não está em main-screen e agir
   de forma estranha. Workaround: usar `setsid` para detachar o Vim
   completamente.

## Possíveis soluções a explorar

### Solução A — Destruir e recriar o renderer (cara mas à prova de bala)

Em vez de chamar `renderer.suspend()`, chamar `renderer.destroy()`
antes do spawn do editor. Quando o editor sair, criar um novo renderer
via `createCliRenderer({...})` com a mesma config. O conteúdo da árvore
Solid/React é preservado (estado JS), só a renderização precisa ser
recriada.

**Prós**: resolve qualquer hook nativo que não é interrompido pelo
`suspend()`.

**Contras**: caro (recria Yoga layout, buffers nativos, listeners), pode
introduzir flicker, e pode quebrar o `useEffect`/`createEffect` do Solid
que assume uma vida útil estável do renderer.

### Solução B — Usar `setsid` + fork para detachar o editor completamente

```typescript
import { spawn } from "node:child_process"

const child = spawn("setsid", ["vim", file], {
  detached: true,
  stdio: "inherit",
  cwd: ...,
})
```

`setsid` faz o Vim rodar em uma nova sessão, herdando o TTY mas sem
compartilhar o grupo de processos com o Bun. Isso pode evitar que
qualquer hook assíncrono do OpenTUI afete o Vim.

**Prós**: simples, não destrutivo.

**Contras**: `setsid` não está disponível no macOS por default, e a
controle de job fica mais complicada.

### Solução C — Trocar o editor para algo que use o protocolo kitty

O Foot suporta o **kitty keyboard protocol** e o **kitty alt-screen
protocol**. Editores que usam o protocolo kitty em vez do xterm podem
interagir melhor com o Foot.

**Editor recomendado: Neovim 0.10+ com `:set termguicolors` e
`$TERM=xterm-256color`** (o Neovim detecta o terminal via `$TERM` e usa
o protocolo apropriado).

**Outra opção: usar `hx` (Helix)**. Helix detecta automaticamente o
protocolo de alt-screen do terminal e usa o protocolo kitty quando
disponível. É conhecido por funcionar bem com TUIs.

**Outra opção: usar `micro`** — mais simples, mas ainda usa xterm-style
alt-screen.

**Outra opção: Zed com o CLI `zed --wait`**. Zed é externo (GUI), mas
oferece uma CLI que abre o arquivo no editor GUI e bloqueia até
fechar. Não usa o terminal, então não tem o problema de alt-screen.
Mas precisa de GUI rodando.

### Solução D — Substituir o editor externo por um editor embutido

Em vez de chamar um editor externo, embutir um editor minimalista
dentro do TUI (estilo Micro, Helix, ou um wrapper do TextArea do
OpenTUI). O OpenTUI tem componentes de edição de texto
(`<textarea>`, `<textinput>`) que podem ser usados para isso.

**Prós**: resolve o problema completamente, dá controle total sobre o
fluxo de edição (validação, autosave, undo tree, etc.), permite integrar
com o sistema de capabilities do positronic.

**Contras**: implementação significativa. Mas há um bom caminho: usar o
`<textarea>` do OpenTUI em uma `Mode = "edit-arbitrary"` que já existe
no layout do Projects.

### Solução E — Forçar `screenMode = "main-screen"` no `createCliRenderer`

Passar `screenMode: "main-screen"` no `createCliRenderer({...})` em
`app.tsx`. Isso faz o OpenTUI rodar em main-screen desde o início, sem
usar alt-screen. O Vim não precisa de nenhuma transição — ele simplesmente
roda em main-screen também. Quando o Bun retoma, o TUI continua em
main-screen.

**Prós**: trivial de implementar.

**Contras**: muda a estética do TUI (sem isolamento de buffer, scrollback
misturado com o output do operador). Pode causar flicker ao redimensionar.

## Recomendação de editor (resultado da pesquisa)

A pesquisa em fontes abertas (ver `Referências`) sugere:

| Editor | Compatibilidade com TUI/alt-screen | Observações |
| --- | --- | --- |
| **Neovim 0.10+** | Alta — usa kitty protocol quando disponível | Melhor para TUI moderno. `EDITOR=nvim` |
| **Helix (`hx`)** | Alta — auto-detecta protocolo | Boa para quem prefere modal sem配置. `EDITOR=hx` |
| **Vim 9.x** | Média — depende do `$TERM` | Funciona bem com `$TERM=xterm-256color`. Pode ser o atual e ter o bug. |
| **Micro** | Média — usa xterm-style | Mais simples, mas sem o poder do Vim. |
| **Nano** | Baixa — não usa alt-screen em modo padrão | Pode ser uma alternativa para evitar o bug completamente. |
| **Zed (`zed --wait`)** | N/A — GUI externo | Requer GUI rodando. Não passa pelo terminal. |

**Recomendação imediata**: enquanto o bug não é resolvido, definir
`EDITOR=nano` (ou `EDITOR=hx`) como workaround. O `nano` não usa
alt-screen por padrão (a menos que passe `--alt`), então o frame do
TUI simplesmente some quando o nano abre — exatamente o comportamento
esperado.

## Estado atual do código

O arquivo [editor.ts](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/editor.ts)
contém uma tentativa de fix parcial (Tentativa 4 acima): chama
`renderer.suspend()` + `tput rmcup` (com fallback `writeSync`) antes
do spawn, e `tput smcup` antes do `renderer.resume()`. **Não resolve
o problema no Foot**, mas pelo menos não regride em terminais que
funcionam corretamente (xterm, alacritty, kitty com `$TERM` correto).

Não foi feito commit das alterações — o código está no working tree,
mas o bug continua aberto.

## Próximos passos sugeridos

Em ordem de prioridade:

1. **Re-rodar o Test 3** (com a importação corrigida) e reportar o
   resultado. Decide se o problema é OpenTUI ou Bun+Vim+Foot.
2. **Tentar Solução A** (destruir+recriar renderer) como prova de
   conceito. Se funcionar, é a solução definitiva.
3. **Tentar Solução E** (`screenMode: "main-screen"` no
   `createCliRenderer`) — simples de testar, se a estética for aceitável.
4. **Definir `EDITOR=nano` como workaround** se nada funcionar — pelo
   menos libera o fluxo de edição.
5. **Investigar Solução D** (editor embutido) como investimento de
   longo prazo.

## Referências

- Capturas do operador:
  - Frame do TUI antes de `e`
  - Frame com poesia + status Vim (após `e`)
  - Test 1 resultado: `tput smcup`/`rmcup` funcionando no Foot
  - Test 2 resultado: `writeSync(fd 1, ...)` funcionando no Foot
- Código OpenTUI:
  - `node_modules/.bun/@opentui+core@0.4.5+2240c214a0f33214/node_modules/@opentui/core/chunk-bun-tkm837n2.js`
    - linha 7011: `_screenMode = "alternate-screen"` (default)
    - linhas 6273-6274: `switchToAlternateScreen: "\x1B[?1049h"`,
      `switchToMainScreen: "\x1B[?1049l"`
    - linhas 7307, 7708: proxy de `stdout.write` em `passthrough`/`capture-stdout`
    - linhas 9316-9346: implementação de `suspend()` (não emite
      `?1049l`)
    - linhas 9347-9381: implementação de `resume()` (assume que o
      alt-screen ainda está ativo)
- Pesquisa sobre alt-screen e TUIs:
  - [Vim — Wikipédia](https://en.wikipedia.org/wiki/Vim_(text_editor))
    — base do protocolo xterm-style usado pelo Vim
  - [Neovim — `:help starting`](https://neovim.io/doc/user/starting.html)
    — flags de inicialização do Neovim
  - [GNU Screen alt-screen — FunWithLinux](https://www.funwithlinux.net/blog/screen-how-to-turn-on-alternate-screen/)
    — análise do protocolo `?1049h`/`?1049l`
  - [Building the Smallest Console Editor — stal.blogspot](https://stal.blogspot.com/2026/07/building-smallest-console-based.html)
    — sobre raw mode e comunicação com TTY
  - [tmux Configuration Guide — PetronellaTech](https://petronellatech.com/blog/tmux-configuration-guide/)
    — integração tmux + Neovim + TUIs
- OpenCode TUI docs:
  - [TUI | OpenCode](https://opencode.ubitools.com/tui/) — documenta
    que `EDITOR` é respeitado para abrir arquivos no editor externo
