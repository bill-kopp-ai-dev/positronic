# Plano MCP TUI Surface — atalhos globais e rota dedicada

- **Status:** histórico F5.4; `/mcp` foi substituída pela TUI de gestão da [capability MCP](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md)
- **Fase:** F5.4 — Interfaces
- **Plano pai:** [`POSITRONIC_F5_MCP_CATALOG_REFACTOR.md`](./POSITRONIC_F5_MCP_CATALOG_REFACTOR.md)
- **Decisões vigentes:** [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md) e [ADR 0006 §5](../decisions/0006-permissive-default.md#5-capabilities-que-permanecem-operator-only)
- **Skill operacional:** [`mcp-docker-workflow`](../../share/templates/global-skills/mcp-docker-workflow/SKILL.md)

## Objetivo

Transformar a rota `/mcp`, hoje uma lista read-only do broker F2.1, em uma
superfície navegável para inspecionar o estado Docker MCP F5. A paleta global
fica pequena: ela contém somente atalhos sem argumentos que abrem a rota na
seção correta. Ações contextuais, argumentos, resultados e eventuais
confirmações pertencem à rota dedicada.

Este documento é um plano filho da entrega **F5.4**, não uma nova sequência
“F5.7–F5.13”. O plano pai e os ADRs prevalecem em caso de divergência. Em
particular:

- não se congela uma contagem de capabilities;
- o Gateway substitui o gerenciamento genérico de containers como direção F5;
- HTTP mutativo não é publicado sem autenticação administrativa comprovada;
- confirmação visual e `confirm: true` expressam intenção, mas não substituem
  autenticação, autorização ou auditoria.

## Estado atual verificado

> Este quadro registra o baseline anterior à implementação. O resultado da
> entrega está no [registro de execução](#registro-de-execução--2026-09-30).

Referências válidas no checkout atual:

- [`McpDocker.Interface`](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts)
- [CLI `mcp-docker`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-mcp-docker.ts)
- [grupo HTTP Positronic](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
- [handlers HTTP Positronic](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- [rota TUI Positronic](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)

| Superfície | Estado em 2026-09-30 |
|---|---|
| Service | 20 métodos com `@capability`: 10 F5 e 10 legados F2.1; `activeConfigs` é helper interno e não é comando de operador |
| CLI | 18 comandos-folha: 10 F5 e 8 legados; `registry [query]` reúne listagem e busca, e `inspect` legado não tem subcomando próprio |
| HTTP | um `GET /experimental/positronic/mcp`, que retorna somente manifests e containers F2.1 |
| TUI | um comando global `/mcp`, que abre uma `McpView` read-only baseada nesse endpoint legado |
| F5 | catálogo e profiles têm leitura; `profile.reconcile` é a única mutação F5 já implementada; gate do agente, migração e auth administrativa para HTTP continuam pendentes |

A contagem antiga “4 slashes + 18 comandos restantes” estava incorreta: ela
duplicava `catalog.list`, incluía `activeConfigs`, omitiria/mesclaria operações
legadas de forma inconsistente e confundia atalhos de navegação com chamadas de
capability. Este plano não usa essa contagem como contrato.

## Decisões de produto

### 1. A paleta global navega; ela não executa operações MCP

Manter o `/mcp` existente e adicionar três atalhos:

| Slash | Seção inicial | Efeito |
|---|---|---|
| `/mcp` | Overview | abre o resumo e preserva a rota de retorno |
| `/mcp-catalogs` | Catalogs | abre a lista de catálogos instalados |
| `/mcp-profiles` | Profiles | abre a lista de profiles Docker |
| `/mcp-legacy` | Legacy | abre o estado F2.1 em modo de compatibilidade read-only |

Os três novos slashes são aliases de navegação, não aliases de
`catalogList()`, `profileList()` ou `containers()`. O fetch ocorre dentro da
rota, com loading, erro e retry visíveis. Assim, abrir a paleta nunca dispara
uma mutação e um erro do Docker não fecha o diálogo sem contexto.

`/mcp-servers` não entra na paleta: servidor é filho de um catálogo e precisa
do `reference` selecionado. `/mcp-status`, `/mcp-list` e `/mcp-registry` também
não entram, pois os nomes são ambíguos entre F5 e o legado.

Implementação esperada em `routes.tsx`:

- helper único `openMcp(api, section)`;
- `api.route.navigate("mcp", { section, sessionID, returnRoute })`;
- `api.ui.dialog.clear()` após a navegação;
- comandos registrados com `namespace: "palette"` e categoria
  `Positronic`;
- aliases incluídos em `tuiConfig.keybinds.gather("positronic.routes", ...)`
  apenas para permitir keybind configurável. `gather` não é o mecanismo que
  os torna visíveis na paleta.

### 2. A rota tem quatro seções, mas servidores são contextuais

| Seção | Conteúdo | Ações da primeira entrega |
|---|---|---|
| Overview | disponibilidade do plugin, projeto atual, profile gerenciado, avisos F5 e contadores legados | refresh e navegação |
| Catalogs | catálogos instalados; servidores do catálogo selecionado no detail | list, show, servers, verify e inspect |
| Profiles | profiles Docker e composição Positronic do projeto | list, show, preview e validate |
| Legacy | manifests e containers broker-owned F2.1, com aviso de migração | listagem, filtro e detalhe read-only |

Não criar aba `Servers`: sem catálogo selecionado ela não possui identidade
suficiente. Tools aparecem no detalhe do servidor/profile, mas edição de
allowlist e invocação ficam fora deste plano enquanto F5.3 estiver pendente.

A seção Legacy não oferece `activate`, `deactivate`, `pull`, `up` ou `down`.
Esses comandos continuam disponíveis na CLI durante a janela de migração, mas
não devem ganhar uma nova superfície TUI. Logs também ficam fora da primeira
entrega: podem conter dados do host e o ADR 0006 exige autenticação de leitura.

### 3. Read-only primeiro; reconcile depende de auth administrativa

A primeira entrega é integralmente não mutativa. Ela pode ser publicada antes
do mecanismo administrativo porque reutiliza a política de autenticação normal
do servidor e não amplia a superfície de escrita.

`profile.reconcile` entra depois, como extensão condicionada aos seguintes
gates:

1. o servidor distingue um operador administrativo de um bearer token remoto
   comum e aplica essa distinção no endpoint;
2. requests não administrativas recebem `401` ou `403` antes de alcançar o
   service;
3. a TUI mostra o preview efetivo, exige confirmação tipada e envia
   `confirm: true`;
4. o handler delega a auditoria a `profileReconcile()`, que já grava
   `denied`/`verified` ou `started` → `committed`/`failed`; o handler não cria
   uma segunda sequência de eventos;
5. testes provam que a mutação não ocorre quando auth ou confirmação faltam.

Enquanto qualquer gate estiver ausente, o action menu mostra reconcile como
indisponível, explica “requires administrative server authorization” e aponta
para a CLI operator-only. Não publicar um endpoint de escrita “temporário”.

### 4. Actions contextuais em vez de uma paleta interna de 18 comandos

Na rota, `a` abre um `api.ui.DialogSelect` com as ações válidas para o item
selecionado. Isso evita dezenas de keybindings, mantém o namespace global
limpo e permite adicionar capabilities F5 sem alterar a navegação primária.

Exemplos:

- catálogo: show, list servers, verify digest;
- servidor: inspect;
- profile: show;
- projeto atual: preview, validate e, depois do gate administrativo,
  reconcile;
- legacy: sem ação mutativa.

Ações que exigem argumentos usam `api.ui.dialog.replace` com
`api.ui.DialogPrompt`. Para mais de um argumento, uma pequena máquina de
estados substitui o diálogo atual pelo próximo; não importar
`DialogPrompt.show` interno nem criar um loop de Promises fora da API de
plugin. Cancelar qualquer passo limpa a fila e volta ao estado anterior.

## Layout e interação

### Wireframe split (largura ≥ 80)

```text
❮ MCP Docker › Catalogs                              [? help · esc close]
────────────────────────────────────────────────────────────────────────
 OVERVIEW  CATALOGS  PROFILES  LEGACY

 CATALOGS (2)                       DETAIL — CATALOG
 ▸ docker/mcp/catalog:v1            reference  docker/mcp/catalog:v1
   ghcr.io/acme/catalog:v2          digest     sha256:…
                                    title      Docker MCP Catalog
                                    servers    12

 catalog: docker/mcp/catalog:v1     2 catalogs · list focus
────────────────────────────────────────────────────────────────────────
 ↑↓ select · ↵ detail · a actions · / filter · r refresh · ? help
```

Em largura menor que 80, lista e detail são páginas alternadas. `return` ou
`tab` abre detail; `shift+tab`, `h` ou `escape` volta à lista. A função pura
`mcpLayoutForWidth(width)` segue o breakpoint já testado por Skills.

### Estado da UI

Seguir o padrão real de Skills, separando modo de interação de estado
assíncrono:

```ts
type McpSection = "overview" | "catalogs" | "profiles" | "legacy"
type McpMode = "browse" | "filter" | "help" | "prompt" | "confirm-typed"
type McpPane = "list" | "detail"
type AsyncState<T> = { pending: boolean; value?: T; error?: unknown }
```

Cada seção e cada detail têm `AsyncState` próprio. Uma falha em Profiles não
apaga Catalogs já carregado; retry refaz apenas a request que falhou. Índice de
seleção é mantido por seção e normalizado quando filtro ou resposta mudam.

### Keymap

Bindings da rota usam `useBindings`, como Projects e Skills. Eles não ficam em
um layer global permanente.

| Contexto | Tecla | Ação |
|---|---|---|
| browse/list | `up` / `down` | mover seleção |
| browse/list | `return` | abrir detail |
| browse | `tab` / `shift+tab` | focar detail/list |
| browse/list | `1` / `2` / `3` / `4` | Overview/Catalogs/Profiles/Legacy |
| browse | `a` | abrir actions do item/contexto |
| browse/list | `/` | filtrar seção atual |
| browse | `r` | recarregar seção atual |
| browse | `?` | abrir help |
| browse | `q` / `escape` | voltar à `returnRoute` |
| detail | `h` / `escape` | voltar à lista |
| filter | `escape` | limpar filtro e voltar |
| filter | `return` | abrir o match selecionado |
| help | `?` / `q` / `escape` | fechar help |
| confirm-typed | `return` | submeter quando a frase coincide |
| confirm-typed | `escape` / `ctrl+c` | cancelar |

O footer é derivado da mesma tabela de bindings para não divergir do
dispatcher. Help usa os grupos `NAVIGATION`, `ACTIONS` e `VIEW`, já adotados
em Skills.

## Contrato HTTP e modelos de dados

### Regras

1. A TUI não interpreta tabelas ou texto livre emitido por `docker mcp`.
2. JSON do adapter é decodificado no pacote `@positronic/mcp-docker` com
   `Schema`; o service retorna tipos estruturados para a camada HTTP.
3. Todo request e response tem schema nomeado no `HttpApi`.
4. Referências OCI não vão em path params: contêm `/`, `:` e possivelmente
   `@`; entram no payload de POST read-only.
5. O endpoint existente permanece compatível enquanto a seção Legacy existir.
6. Erros Docker não expõem `stderr`, argv sensível ou paths além dos já
   autorizados pelo contrato.

Isso requer completar os modelos atuais: há JSON helpers no adapter para
catalog/profile list e show, mas `catalogServers()` ainda retorna texto e
`Projection` ainda é apenas interface TypeScript. Antes da TUI, adicionar
schemas estruturados para summary de catálogo, servidor, profile e projection.

### Endpoints read-only propostos

| Method | Path | Payload | Resposta |
|---|---|---|---|
| GET | `/experimental/positronic/mcp` | — | overview compatível, mantendo `manifests` e `containers` |
| GET | `/experimental/positronic/mcp/catalogs` | — | summaries tipados de catálogos |
| POST | `/experimental/positronic/mcp/catalog/show` | `{ reference }` | catálogo tipado |
| POST | `/experimental/positronic/mcp/catalog/servers` | `{ reference }` | summaries tipados de servidores |
| POST | `/experimental/positronic/mcp/catalog/verify` | `{ reference, digest }` | identidade verificada |
| POST | `/experimental/positronic/mcp/server/inspect` | `{ reference, server }` | servidor tipado |
| GET | `/experimental/positronic/mcp/profiles` | — | summaries tipados de profiles |
| POST | `/experimental/positronic/mcp/profile/show` | `{ profile }` | profile tipado |
| POST | `/experimental/positronic/mcp/profile/preview` | `{ projectPath }` | projection tipada |
| POST | `/experimental/positronic/mcp/profile/validate` | `{ projectPath }` | projection validada |

POST nos sete casos acima não significa mutação; ele evita identidades
complexas na URL e fornece payload validado. OpenAPI deve descrevê-los como
read-only. Se a revisão do framework confirmar suporte seguro a query params
tipados para OCI refs, GET com query pode ser adotado antes de congelar a API.

### Endpoint mutativo condicionado

| Method | Path | Payload | Publicação |
|---|---|---|---|
| POST | `/experimental/positronic/mcp/profile/reconcile` | `{ projectPath, confirm: true }` | somente após o gate administrativo |

O mapeamento de `McpDockerError` fica em helper único e é coberto por tabela de
testes. `not-found` vira 404; entradas inválidas viram 400; falhas de I/O ou
Docker permanecem 500 enquanto o conjunto de erros HTTP não oferecer uma
categoria operacional mais precisa. Não devolver `cause.message` sem revisar
se contém dados do host.

## Organização de código

Criar somente arquivos que já tenham responsabilidade real; não fazer uma fase
de placeholders. Estrutura inicial sugerida:

```text
packages/tui/src/feature-plugins/positronic/mcp/
├── actions.ts        # action specs e fila de argumentos
├── api.ts            # request helper + wire types
├── bindings.ts       # tabela pura + useMcpBindings
├── browse.tsx        # listas por seção
├── confirm.tsx       # confirmação tipada, quando habilitada
├── detail.tsx        # catálogo/server/profile/legacy detail
├── layout.tsx        # estado, fetch, responsive layout e dispatch
├── tabs.tsx          # quatro tabs
└── types.ts          # section/mode/pane e modelos de apresentação
```

Reusar diretamente:

- `projects/frame.tsx` para `Frame` e retorno de rota;
- `projects/loading.tsx` ou `skills/loading.tsx` para loading/error;
- componentes de chrome já compartilháveis, quando os props forem adequados;
- o padrão `skillsBindings(mode, context)` e o help overlay de Skills.

Não criar `frame.tsx`, `loading.tsx` ou `chrome.tsx` que apenas reexportem outro
módulo. Extrair um primitivo compartilhado só quando pelo menos dois plugins
precisarem de uma API estável e os testes existentes continuarem passando.

## Fases de implementação

### Fase A — Contrato estruturado do service

1. Adicionar schemas para listas/details F5 e para `Projection`.
2. Fazer os métodos de leitura consumidos pela TUI retornarem dados tipados,
   preservando a saída humana da CLI no presenter da CLI.
3. Testar JSON inválido, plugin ausente, catálogo/profile inexistente e output
   acima do limite.

**Gate:** nenhum parser de output Docker em `packages/tui` ou no handler HTTP.

### Fase B — HTTP read-only

1. Adicionar os endpoints da tabela read-only e o mapper de erro.
2. Estender o overview sem remover `manifests`/`containers` do contrato atual.
3. Testar schemas, autenticação normal do servidor e ausência de vazamento de
   stderr.

**Gate:** nenhuma rota chama `profileReconcile`, legacy mutation ou Desktop.

### Fase C — Rota navegável e atalhos

1. Substituir `McpView` por `McpLayout` em um vertical slice funcional.
2. Entregar Overview/Catalogs/Profiles/Legacy, responsive layout, filtro,
   detail, action select, loading/error por seção e help.
3. Adicionar os três aliases globais e validar `section` vindo dos params;
   valor ausente/inválido cai em `overview`.
4. Mostrar explicitamente que um profile reconciliado ainda não prova que o
   gate F5.3 esteja ativo para o agente.

**Gate:** a rota completa funciona sem qualquer endpoint mutativo.

### Fase D — Auth administrativa (dependência)

Definir e implementar, no contrato próprio de server/global-agent, como o
servidor reconhece uma request administrativa. O teste mínimo diferencia:

- TUI/operator local autorizado;
- Basic auth configurada e válida;
- bearer remoto não administrativo;
- request sem credencial quando o servidor exige auth.

Esta fase pode viver em outro plano/ADR. Este documento apenas a trata como
pré-condição e não presume que “token válido” significa “admin”.

### Fase E — Reconcile na TUI (condicional)

1. Habilitar a action somente quando o server anunciar suporte administrativo.
2. Rodar preview e validate imediatamente antes da confirmação.
3. Mostrar profile previsto, servidores, tools e projeto; exigir que o operador
   digite o caminho canônico do projeto.
4. Enviar `confirm: true`, manter a UI ocupada sem bloquear o renderer, exibir
   resultado e recarregar Profiles/Overview.
5. Testar falhas entre criação, verificação, cleanup e auditoria usando o
   service real com adapter falso.

### Fase F — Documentação e encerramento

1. Atualizar a skill apenas com superfícies realmente entregues.
2. Atualizar o status deste plano e do plano F5; não marcar F5.3, migração ou
   agent invocation como concluídos por causa da TUI.
3. Atualizar `positronic/AGENTS.md` somente quando o runtime estiver entregue,
   sem referências frágeis a número de linha.
4. Publicar commits do submódulo e bump do gitlink conforme a receita canônica
   vigente em `positronic/AGENTS.md`; conferir os SHAs remotos após o push.

## Verificação

Executar a partir de `source/opencode` quando o teste pertence ao submódulo:

```bash
bun test packages/positronic-mcp-docker/test/
bun test packages/opencode/test/server/httpapi-positronic-mcp.test.ts
bun test packages/tui/test/feature-plugins/positronic/mcp-bindings.test.ts
bun test packages/tui/test/feature-plugins/positronic/mcp-responsive.test.ts
bun test packages/tui/test/feature-plugins/positronic/mcp-route.test.ts
bun test packages/tui/test/feature-plugins/positronic/mcp-wireframes.test.tsx
```

Depois, da raiz do superproject:

```bash
./positronic/scripts/positronic-typecheck.sh
```

Testes mínimos:

- aliases abrem a seção correta e preservam `returnRoute`/`sessionID`;
- params inválidos caem em Overview;
- breakpoint 79/80 e navegação compact/split;
- erro em uma seção não apaga dados das demais;
- action select contém apenas ações válidas ao item;
- cancelamento no primeiro ou segundo prompt não chama HTTP;
- OCI ref com `/`, `:` e `@` atravessa o payload sem corrupção;
- endpoint existente continua retornando manifests/containers legados;
- Legacy não apresenta ações mutativas;
- sem plugin Docker MCP, Catalogs/Profiles mostram erro recuperável e Legacy
  continua utilizável;
- se Fase E for entregue: falta de auth admin ou `confirm: true` resulta em
  zero chamadas ao service; sucesso produz uma única sequência de auditoria.

Smoke manual read-only:

1. abrir `/mcp`, alternar as quatro seções e voltar à rota anterior;
2. abrir `/mcp-catalogs`, selecionar catálogo, listar servidores e inspecionar
   um servidor;
3. abrir `/mcp-profiles`, executar preview/validate para um projeto real;
4. abrir `/mcp-legacy` e confirmar que o estado F2.1 é identificável como
   legado, sem botões de mutação;
5. repetir com plugin `docker mcp` indisponível e verificar degradação parcial.

Smoke mutativo, somente após Fase D:

1. usar projeto e profile isolados;
2. confirmar preview/validate;
3. reconciliar pela TUI e comparar o `profile` retornado com
   `positronic mcp-docker profile reconcile <project>` em estado equivalente;
4. testar bearer remoto não administrativo e ausência de `confirm: true`;
5. remover apenas os artefatos de smoke cuja ownership foi comprovada.

## Registro de execução — 2026-09-30

- Fases A–C entregues: schemas e leitura JSON no service, nove endpoints HTTP
  read-only, overview F2.1 compatível e rota TUI com quatro seções, aliases,
  filtro, detail contextual, action menu, help, retry e breakpoint 79/80.
- A CLI mantém sua saída humana. A TUI não interpreta texto do Docker. O
  servidor mapeia erros sem retornar stderr ou paths do host.
- `profile.reconcile` permanece somente na CLI operator-only. O action menu
  explica que a TUI exige autorização administrativa do servidor; nenhum
  endpoint HTTP mutativo MCP foi registrado. F5.3, migração e invocação do
  agente seguem pendentes.
- Passaram os testes focados do pacote MCP, do contrato HTTP MCP e da TUI,
  os testes de autenticação HTTP existentes e o typecheck Positronic de 12
  pacotes. A geração do cliente foi executada e não produziu diff.
- O host tinha zero catálogos e zero profiles Docker MCP instalados no momento
  da verificação. Por isso, o smoke manual com catálogo/profile real da tabela
  acima permanece pendente de um fixture isolado; nenhum estado Docker foi
  criado para esta entrega de leitura.

## Definition of Done

### Entrega read-only

- [x] `/mcp` continua existente e três novos aliases apenas navegam.
- [x] Overview, Catalogs, Profiles e Legacy usam layout compacto em 79 colunas e split em 80.
- [x] Servidores são contextuais ao catálogo, sem tab ou slash global próprio.
- [x] TUI consome responses tipadas; nenhum output Docker é parseado no client.
- [x] `GET /experimental/positronic/mcp` mantém `manifests` e `containers`.
- [x] Legacy é explicitamente F2.1 e não expõe mutações.
- [x] Plugin ausente degrada Catalogs/Profiles sem quebrar Legacy ou a rota.
- [x] Testes focados e typecheck Positronic passam.
- [x] Skill e status documental descrevem somente o que foi entregue.

### Extensão reconcile

- [ ] Auth administrativa existe e diferencia token remoto comum.
- [ ] Endpoint mutativo não é publicado antes desse gate.
- [ ] Preview + validate + confirmação tipada precedem a mutação.
- [ ] `confirm: true` é obrigatório, mas não tratado como autorização.
- [ ] Uma única camada grava auditoria; não há eventos duplicados pelo handler.
- [ ] Falha e sucesso preservam as garantias de rollback/ownership do service.

## Não-objetivos

- Expor todos os métodos do service como slash ou item da TUI.
- Promover `activeConfigs` a capability de operador.
- Dar UI nova às mutações legadas F2.1.
- Chamar tools MCP, editar allowlists ou afirmar conclusão do gate F5.3.
- Gerenciar containers do Gateway por `up/down/logs/containers`.
- Adicionar Docker Desktop à mesma rota nesta entrega.
- Criar auth administrativa dentro de um handler MCP ad hoc.
- Fixar número de arquivos, snapshots, capabilities ou endpoints como métrica
  de sucesso.

## Rollback

- Os aliases globais são aditivos e podem ser removidos sem alterar estado.
- A rota antiga pode ser restaurada enquanto o endpoint legado for preservado.
- Endpoints read-only novos podem ser revertidos sem migração de storage.
- Reverter a UI não remove profiles Docker já reconciliados; remoção exige
  comprovar ownership e ação explícita do operador.
- Se o gate administrativo não ficar pronto, manter a entrega read-only e a
  CLI operator-only como superfície de reconcile.

## Riscos e mitigação

| Risco | Mitigação |
|---|---|
| TUI acoplar ao texto instável do plugin Docker | decodificar JSON e schemas no service |
| Alias parecer executar comando | nomes por seção e fetch somente após navegar |
| Token remoto ganhar mutação de host | endpoint condicionado a auth administrativa real |
| `confirm: true` ser confundido com segurança | tratar como anti-acidente, depois de auth/authz |
| Estado legado dominar a UI F5 | Legacy isolado, read-only e marcado para migração |
| Falha de uma coleção apagar toda a tela | `AsyncState` por seção/detail |
| Referência OCI quebrar roteamento | payload tipado, não path param |
| Auditoria duplicada ou fora de ordem | ownership no service, handler apenas delega |
| Plano divergir do F5 | plano pai e ADRs explicitamente normativos |

## Referências

- [Plano F5](./POSITRONIC_F5_MCP_CATALOG_REFACTOR.md)
- [Contrato do substrato F5](./POSITRONIC_F5_SUBSTRATE_CONTRACT.md)
- [Plano de migração F5](./POSITRONIC_F5_MIGRATION.md)
- [Bench Percival](./POSITRONIC_MCP_PERCIVAL_BENCH.md) — usa F2.1; a TUI não o converte em F5
- [Projects bindings](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/bindings.ts)
- [Skills layout](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx)
- [Plugin TUI API](../../../source/opencode/packages/plugin/src/tui.ts)

## Histórico

- **2026-09-30 (rascunho inicial):** proposta de divisão fixa 4/18, quatro
  sections sem Overview e 16 endpoints, incluindo mutações legadas.
- **2026-09-30 (revisão técnica):** corrigida a contagem real, removida a
  promoção do legado, alinhada a entrega com F5.4/ADR 0006, adotados modelos
  HTTP tipados e separado reconcile pelo gate administrativo.
- **2026-09-30 (entrega read-only):** Fases A–C entregues via
  [`4e1576663`](https://github.com/.../commit/4e1576663) e hardening em
  [`ac2de4155`](https://github.com/.../commit/ac2de4155). Quatro aliases
  globais (`/mcp`, `/mcp-catalogs`, `/mcp-profiles`, `/mcp-legacy`),
  nove endpoints HTTP read-only, layout responsivo 79/80, action menu
  contextual e ajuda plana. `profile.reconcile` permanece fora desta
  entrega.
- **2026-09-30 (ajustes cosméticos pós-entrega):** três melhorias
  Tier 1 aplicadas, todas read-only e sem mutação:
  - T1.1 — `actions.ts`: hint do reconcile agora aponta o comando CLI
    concreto (`positronic mcp-docker profile reconcile <project>`).
  - T1.2 — `layout.tsx`: banner permanente na seção Legacy listando os
    verbos CLI que continuam disponíveis (`up | down | logs | containers |
    activate | deactivate`).
  - T1.3 — `layout.tsx`: help overlay passa a renderizar três grupos
    (`NAVIGATION`, `ACTIONS`, `VIEW`) alinhados com o padrão Skills.
  - T1.5 — testes `mcp-actions-legacy-hint.test.ts` e
    `mcp-layout-legacy-banner.test.tsx` cobrindo T1.1 e T1.2.
  O plano continua marcando Fase E como dependente do gate administrativo.
