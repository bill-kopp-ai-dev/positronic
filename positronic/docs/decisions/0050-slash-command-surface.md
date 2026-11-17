# ADR 0050 — Superfície de comandos slash

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) estabelece releases nativas como alvo do agente. Os pins OCI abaixo registram a build anterior e não determinam a versão Bun da release nativa.

- **Status:** Accepted
- **Date:** 2026-10-22
- **Phase:** F3.x
- **Deciders:** operador (padronização solicitada em 2026-10-22) e agente (auditoria e execução)
- **Companions:** ADRs 0007 §6, 0037, 0040, 0042

## Context

A auditoria da lista de comandos mostrou duas fontes no autocomplete `/`: os
comandos do servidor (`GET /command`) e os comandos locais da TUI registrados no
keymap com `slashName`. Duas conclusões operacionalmente relevantes.

`/projects` duplicava `/project-open` com um template próprio que já se
autodescrevia como alias depreciado. O template de `/projects` era um arquivo
adicionado pelo fork, sem correspondente no upstream.

Os prompts MCP apareciam no painel com o mesmo peso dos comandos do produto,
totalizando 21 entradas `agentmail:`, `deep-research:`, `khan-calendar:`,
`notes:`, `osm:` e `weather:`. Eles são endereçados por @-mention, não por
slash, e a lista muda a cada servidor MCP conectado.

## Decision

Eliminar `/projects`. O nome canônico para abrir projeto é `/project-open`.
Remover a constante `Positronic.PROJECTS`, o import e o registro do comando, e
apagar `template/positronic/projects.txt`.

Não exibir prompts MCP no painel de comandos da TUI. O filtro do autocomplete
passa a aceitar apenas `source: "command"`; prompts MCP e skills seguem fora da
lista. O servidor continua publicando `source: "mcp"` em `/command` — o canal ACP
e o CLI `run` os preservam para execução programática. A remoção é de superfície
de apresentação, não de capacidade.

## Consequences

A lista de comandos da TUI passa a ter 25 comandos do servidor em vez de 26, e
nenhuma entrada MCP. A remoção de `/projects` é compatível com versões anteriores
apenas por descarte: uma sessão que ainda envie `/projects` recebe
"Command not found" com a lista de disponíveis.

A remoção do template exigiu uma entrada no
[source-map.json](../../upstream/source-map.json). Esse arquivo é um registro
congelado do commit do fork arquivado e funciona como guard de integridade para
os arquivos que lista. Um arquivo adicionado pelo fork que é removido não gera
diff contra a base upstream, logo não é representável no catálogo de patches; a
entrada foi removida para refletir o estado corrente.

## Alternatives considered

Manter `/projects` como alias. Descartado: o template já o marcava como
depreciado e a duplicação compete com `/project-open` na lista.

Filtrar MCP no servidor. Descartado: o servidor não deve perder a exposição de
prompts MCP para ACP e CLI `run`; a decisão é de apresentação.

Renomear os prompts MCP para slashes Positronic. Descartado: expande a
superfície pública de comandos e não foi solicitado.

## References

- [ADR 0037](./0037-cli-commands.md)
- [ADR 0042](./0042-mcp-skills.md)
- [ADR 0040](./0040-tui-capabilities.md)

## Regression

- `packages/opencode/test/command/journal.test.ts`
- `packages/opencode/test/skill/command.test.ts`
- `packages/opencode/test/server/httpapi-sdk.test.ts`
- `packages/tui/test/prompt/` e `packages/tui/test/keymap.test.tsx`

`bun typecheck` aprovado em `packages/opencode` e `packages/tui`.

## Adendo — release nativo (2026-10-22)

O pin de Bun do build nativo migrou de `1.3.14` para `1.4.2` a pedido do
operador, para usar o Bun já instalado no host. O pin vive em
`BUN_VERSION` no [positronic-native-build.py](../../scripts/positronic-native-build.py)
e é referenciado por `positronic/tests/native-smoke.py`. As bases OCI
(`positronic/Dockerfile`, `positronic-docker-build.py`) e o `packageManager`
do manifesto **não** foram migrados: pertencem ao caminho de runtime em
container e continuam fixados em `1.3.14`.

Release `0.1.0-native.260cc0e7b45d.dirty.593316e2fee4` construída com Bun
`1.4.2` e instalada preservando HOME, projetos, config e opt-in de Journal.
Servidor verificado: `/command` passou de 26 para 25 comandos e `/projects`
deixou de existir; os 21 prompts MCP seguem publicados para ACP e CLI `run`,
mas não aparecem mais no painel da TUI.

## Adendo — MCP em comando único (2026-10-22)

`/mcp`, `/mcp-catalogs` e `/mcp-profiles` abriam a mesma tela e foram
substituídos por `/mcp-navigator`. A rota `mcp` passa a `mcp-navigator`, e o
comando é `positronic.mcp-navigator.open`.

Os aliases por seção existiam apenas para apresentar Docker catalogs e profiles
como estado; as duas views foram arquivadas e a rota já respondia a esses
parâmetros com um aviso. Com a consolidação, `McpSection`, o helper `openMcp`,
os comandos `positronic.mcp-{catalogs,profiles}.open` e a inicialização
condicional de notice foram removidos por completo.

A tecla `ctrl+shift+m` e a seção de um único digitado preservam o acesso. O
acesso programático a catalogs e profiles não muda: segue pelos mesmos
endpoints, sem rota de TUI intermediária.

`packages/tui/test/feature-plugins/positronic/mcp-route.test.ts` agora afirma
que existe exatamente um comando MCP no palette e que nenhum alias retirado
reaparece. As demais falhas de `packages/tui` são anteriores a esta decisão e
têm causa comum: stubs de `TuiPluginApi` sem `lifecycle`, exigidos pelo
registro do indicador de projeto.