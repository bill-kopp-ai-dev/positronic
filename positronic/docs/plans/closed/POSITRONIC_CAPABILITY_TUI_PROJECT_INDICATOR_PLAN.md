# TUI — projeto ativo e identidade `<positronic>` nas telas Home e Chat

- **Status:** concluído e arquivado em 2026-11-08; aceite visual confirmado pelo operador após verificações manuais anteriores.
- **Evidência:** [relatório de execução](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/d63d22c515ca4527c25115841981fd2a87d3db8c/positronic/docs/reports/POSITRONIC_TUI_PROJECT_INDICATOR_2026-10-22.md) e [ADR 0049](../../decisions/0049-tui-project-indicator.md).
- **Data:** 2026-10-22
- **Fase:** F3.x (superfícies de operador já entregues) — manutenção visual
- **Capability:** `experimental.positronic.project.opened` (consulta existente) — sem capability nova
- **Origem:** capturas do operador em 2026-10-22 (Home, `/projects-navigator`, chat e rodapé da sidebar)
- **Base:** [contrato de projects](../../../../docs/reference/capabilities/project.md), ADRs [0007](../../decisions/0007-projects-registry.md) §6, [0040](../../decisions/0040-tui-capabilities.md), [0041](../../decisions/0041-branding.md), [0043](../../decisions/0043-core-boundary.md), [0047](../../decisions/0047-abandon-rule.md)
- **Decisões do operador registradas na elaboração:** indicador na Home e no Chat; em divergência entre projeto ativo e diretório da sessão, mostrar **somente o projeto ativo**; versão no rodapé do chat mostra **somente `major.minor.patch`**; ADR e regeneração do catálogo fazem parte da entrega.

## 1. Contexto e objetivo

O `/projects-navigator` abre e fecha projetos, mas o marcador `●` do projeto
aberto só aparece dentro do Navigator. Ao sair, a Home mostra o diretório de
destino da sessão e o chat mostra o diretório da sessão na sidebar. Esses
caminhos podem divergir da seleção do operador no registry Positronic. Nas
capturas, o projeto selecionado é `cevap-unesp`, enquanto os caminhos exibidos
são `~/.positronic` e `~/Projects/alternative-positronic`.

O rodapé da sidebar também exibe `OpenCode` com a versão completa do build,
enquanto outras superfícies já usam `<positronic>`.

Objetivo: exibir a seleção do operador na Home e no Chat, substituir o
branding do rodapé por `<positronic>_` e apresentar uma versão que caiba na
sidebar. Nenhuma dessas mudanças altera o contexto efetivo da sessão.

## 2. Estado atual verificado

Revisão estática em 2026-10-22, sobre o checkout com base em
`5692b65f201148f55aad079ed22ce498c92851ba`. Nenhum build, teste ou runtime foi
executado nesta revisão. Os caminhos abaixo são relativos à raiz do monorepo.

### 2.1 Renderização, versão e espaço

| Fonte | Comportamento atual |
|---|---|
| `packages/tui/src/feature-plugins/sidebar/footer.tsx` | Plugin `sidebar_footer`, `order: 100`; diretório da sessão, cartão condicional `Getting started` e `OpenCode <versão>` |
| `packages/tui/src/routes/session/sidebar.tsx` | Fallback `OpenCode`; sidebar externa de 42 colunas, padding horizontal de 2; conteúdo com mais 1 coluna de padding à direita |
| `packages/tui/src/feature-plugins/home/footer.tsx` | Plugin `home_footer`, `order: 100`; destino de `useHomeSessionDestination()`, MCP e versão completa; não exibe diretório quando o destino é `{ type: "new" }` |
| `packages/tui/src/component/logo.tsx` | Fallback compacto já usa `<posit` muted / `ronic` primary / `>` muted / `_` primary |
| `packages/tui/src/app.tsx`, `plugin/adapters.tsx` | `InstallationVersion` chega a `api.app.version` |
| `positronic/scripts/positronic-native-build.py` | Versão `0.1.0-native.<sha>.[dirty.]<tree>`, preservada nos metadados de build |
| `positronic/scripts/positronic-docker-build.py` | Versão `<versão do package.json>-dev.<sha>`; também deve continuar intacta |

O rodapé tem **38 colunas úteis**. A seção dentro do scrollbox tem **no
máximo 37**, antes de eventual scrollbar e de padding próprio. A versão
nativa de exemplo tem 44 caracteres. A Home também tem largura finita: não
se pode presumir que projeto, MCP, wordmark e versão caibam em uma linha.

### 2.2 Seleção do operador e contexto da sessão

`context/project.tsx` descreve o projeto upstream da conexão;
`session.workspaceID` identifica o workspace upstream. Nenhum representa a
seleção do operador no registry Positronic. `selectedKey` e `selectedIndex`
do Navigator são apenas a seleção visual local de uma linha.

O contrato existente é:

- `RegistryImpl.open()` substitui o único item do Map do processo e tenta
  persistir `state.json.activeProjectPath`; `close()` remove esse item e
  tenta limpar a seleção persistida. A persistência usa `Effect.ignore`,
  portanto sucesso de HTTP não prova sucesso de escrita em disco.
- `GET /experimental/positronic/projects/opened` chama `restore()` e depois
  `opened()`, retornando `{ projects: ProjectSummary[] }`. Declaração em
  `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`;
  implementação em `handlers/positronic.ts`, no mesmo diretório HTTP.
- Os handlers de Projects consultam a seleção do operador; não aplicam
  `withSession()`. A precedência capsule → `OPENCODE_PROJECT` → estado
  persistido continua restrita à resolução de contexto da ADR 0007 §6.
- O GET é a superfície de consulta adequada, mas **não é livre de efeitos
  internos**: `restore()` pode limpar uma seleção persistida inválida. A
  TUI não chamará endpoints de mutação para manter o indicador.
- Há uma limitação preexistente entre processos: sem caminho persistido,
  `restore()` retorna o Map atual, sem limpá-lo. Se outra CLI fechar o
  projeto, o servidor já em execução pode continuar devolvendo a seleção
  antiga. Polling da TUI não corrige essa resposta (§8).

Reutilizar `ProjectSummary` e `safeStats()` de
`feature-plugins/positronic/projects/types.ts`. Não criar um tipo
`ActiveProjectSummary` sem necessidade. A validação do payload deve ficar
na fronteira HTTP da TUI; não importar o módulo de runtime do registry,
que também carrega serviços e filesystem, apenas para acessar seu schema.

### 2.3 Slots e ciclo de vida dos plugins

Na versão instalada de OpenTUI, o registry ordena por `order` **crescente**;
em empate, por ordem de registro crescente. `single_winner` escolhe
`entries[0]`. Logo, registrar depois ou usar `order > 100` **não** substitui
os footers nativos. A opção `mode` pertence ao componente `Slot` do host,
não ao objeto entregue a `api.slots.register()`.

Usar `order: 50` para os novos footers e para `sidebar_content`: vence os
footers de ordem 100 e precede Context (100), MCP (200), LSP (300), Todos
(400) e Files (500). A seção fica abaixo do título da sessão, que está em
outro slot. A precedência deve ser coberta usando o registry real.

`TuiPluginApi` oferece `lifecycle.onDispose()` e `lifecycle.signal`, mas não
oferece registro de provider global. `JournalWorkspace` é um componente
local à rota, não um provider que engloba Home e Chat. A ordem em
`builtins.ts` não cria ancestralidade Solid.

### 2.4 Catálogo de patches

O gerador `positronic/scripts/positronic-fork.py` atribui **uma família por
arquivo** em `family(path)`. Arquivos TUI novos deste plano entram em
`tui-capabilities`; `builtins.ts` e `sidebar/footer.tsx` já estão nessa família
como `upstream`. Os footers Home e sidebar de sessão sem diff atual são
fontes incorporadas gerenciadas; a ausência de patch não proíbe sua edição,
mas editar exige auditar o novo diff e regenerar o catálogo.

Este plano usa os slots existentes e mantém esses footers intactos. Não há
necessidade de nova família, de alterar o classificador ou de duplicar
`builtins.ts` em um patch `owned`. `verify()` rejeita arquivos presentes em
mais de um patch. A ADR específica pode complementar as ADRs 0040/0041 sem
receber uma família própria.

## 3. Escopo

### Entra

1. Uma instância de estado por ativação do plugin Positronic, alimentada
   exclusivamente pelo GET `projects/opened`.
2. Atualização inicial, polling e invalidação após mutações bem-sucedidas
   do Navigator; consulta adicional ao sair da rota.
3. Indicador na Home, seção `Project` na sidebar e branding no rodapé.
4. Formatação de versão e layout para nomes/caminhos longos.
5. ADR de apresentação, catálogo e cobertura dos contratos alterados.

### Fora

- Alterar resolução de contexto, storage, HOME, scripts de build, versões
  persistidas ou contrato HTTP público; nenhum SDK precisa ser regenerado.
- Exibir projeto ativo junto ao diretório divergente da sessão. Com seleção
  válida, o caminho exibido é `projectRoot`; sem seleção, preservar a lógica
  atual de destino da Home e diretório do chat.
- Adicionar campos a `TuiState`, transmitir identidade por parâmetros de
  navegação ou tratar a linha selecionada no Navigator como projeto ativo.
- Corrigir sincronização do registry entre processos. A limitação é
  explicitada em §8, sem prometer um comportamento que o endpoint não tem.
- Remover o cartão `Getting started` ou alterar seus critérios de exibição.
- Certificar contraste em todos os temas/emuladores ou alterar quando a
  sidebar fica visível. Atualmente ela abre automaticamente acima de 120
  colunas e pode ser aberta explicitamente em larguras menores.

## 4. Mudanças propostas

### 4.1 ADR de apresentação

Criar `positronic/docs/decisions/0049-tui-project-indicator.md` e indexá-la.
`0049` está livre nesta revisão; confirmar arquivos e índice antes de alocar.
A ADR deve complementar 0040/0041 e registrar:

- A seleção exibida é a do operador, com semântica da ADR 0007 §6; não implica
  que o modelo esteja usando aquele projeto como contexto efetivo.
- O GET existente é a autoridade da leitura, com os limites de §2.2.
- Branding `<positronic>_`, núcleo `major.minor.patch` no chat e versão
  completa na Home, sem alterar identidade de build.
- Composição por slots, precedência de ordem 50, ciclo de vida local ao
  plugin e preservação de onboarding/MCP/destino de sessão.
- Arquivos seguem a família existente `tui-capabilities`; não há capability,
  permission, dependência externa ou mudança de schema público/storage.

### 4.2 Estado e integração com o Navigator

Criar `packages/tui/src/feature-plugins/positronic/project-indicator/`:

```text
index.ts         — registro dos três slots e criação do estado por ativação
store.ts         — estado reativo, fetch, invalidação e polling
format.ts        — versão e formatação sem JSX
wordmark.tsx     — componente compacto com as cores do logo existente
home.tsx         — footer da Home
sidebar.tsx      — seção Project
chat-footer.tsx  — footer do chat, incluindo onboarding existente
```

Integrar em **`PositronicRoutes`**, já registrado em `builtins.ts`. No início
da função `tui(api)`, chamar o registro do indicador e obter seu `refresh`.
Os três slots fecham sobre a mesma instância de estado. Passar o callback
por `RouteView` até uma prop opcional de `ProjectsLayout`, sem alterar a API
pública de plugins. **Não adicionar outro builtin**: essa integração dá ao
Navigator e aos slots a mesma instância e o mesmo ciclo de vida.

O estado deve usar uma raiz Solid **criada por ativação**, com seu disposer
registrado em `api.lifecycle.onDispose()`. Não criar estado no escopo do
módulo. Efeitos de rota e timers pertencem a essa raiz; componentes dos
slots recebem os accessors explicitamente. Não é necessário context/provider.

Contrato de leitura e concorrência:

- Buscar imediatamente ao ativar, usando `api.request()` e verificando
  `response.ok`. Validar o payload antes de publicá-lo, com os helpers de
  Schema existentes; JSON incompatível é erro, não lista vazia. Não copiar
  `settle()` com `try/catch` de código legado para o código novo.
- Manter `active: ProjectSummary | undefined`, estado de primeira resposta,
  `loading` e `error`. `projects: []` é ausência confirmada. Mais de um item
  viola o contrato de seleção única e não deve ser ocultado com `projects[0]`.
- Reconsultar a cada 15 s. Requests usam o signal do lifecycle e um timeout
  finito (10 s), para não bloquear indefinidamente novas consultas.
  `restore()` recompõe o summary, incluindo estatísticas de árvore; não
  iniciar polls por componente nem acumular tentativas enquanto a anterior
  não terminar. Timeout do cliente não prova cancelamento do trabalho no servidor.
- Coalescer gatilhos enquanto houver request em voo; se ocorrer invalidação,
  executar uma consulta adicional depois. Não aplicar uma resposta anterior
  à invalidação como confirmação atual, nem permitir resposta tardia após
  descarte. Ter no máximo um request ativo por instância.
- Em `ProjectsLayout`, chamar a prop de invalidação após sucesso do POST de
  abrir e do DELETE de fechar, **antes** do refetch da lista. Assim, falha
  desse refetch não mascara uma mutação que já ocorreu. O callback não muda
  a seleção otimista nem torna o resultado da mutação dependente do GET.
- Observar a transição da rota `projects` para outra rota e invalidar de
  novo. Apenas essa transição seria insuficiente: o operador pode sair com
  a mutação em voo. O callback também deve funcionar quando ela concluir
  após o componente da rota ter desmontado; após descarte do plugin, é no-op.
- Erro preserva a última seleção confirmada e marca a leitura como
  desatualizada. Sem primeira resposta, mostrar `Project unavailable`, nunca
  `no project`. Durante o primeiro request, usar estado de carregamento.
- Nos erros seguintes, exibir indicação discreta de indisponibilidade junto
  ao projeto anterior. Registrar diagnóstico sanitizado, sem despejar
  respostas/caminhos brutos nem repetir o mesmo erro a cada poll.
- Após sucesso, limpar erro. Ao desativar/encerrar, limpar timer, descartar
  efeitos e cancelar request; reativação cria uma instância limpa.

### 4.3 Versão, wordmark e largura

`shortVersion(version)` reconhece o núcleo com o padrão ancorado
`^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?=$|[-+])` e retorna o match
completo, por exemplo `0.1.0` para builds nativos e OCI. **Não dividir no
primeiro ponto**, que produziria `0`. Preservar valores não reconhecidos,
como `local`; limitar visualmente entradas longas no layout. Suprimir
prerelease/build metadata no chat é uma regra de apresentação deliberada,
não um parser completo de SemVer.

O JSX do wordmark fica em `wordmark.tsx`, separado do `.ts` puro. Reproduzir
os quatro spans compactos de `component/logo.tsx` usando `textMuted` e
`primary`; não montar o componente `Logo`, que pode renderizar a arte grande.

Para nomes, paths e branches, remover controles/ANSI e normalizar quebras de
linha antes de renderizar. Medir **células do terminal** com
`Bun.stringWidth`, preservando grafemas no truncamento; `Locale.truncateMiddle`
conta unidades de string e não garante largura para Unicode. Reusar o
`clip()` de `feature-plugins/positronic/memory/presentation.ts` quando o
truncamento à direita for suficiente. Preservar cores depois de calcular o
texto que cabe. Sempre reservar as colunas de marcadores, recuos e gaps.

### 4.4 Home — `home_footer`, ordem 50

Exemplo em terminal largo (conteúdo ilustrativo, sem orçamento fixo):

```text
● cevap-unesp · ~/Projects/cevap-unesp:main   ⊙ 6 MCP /status   <positronic>_ 0.1.0-native.…
```

A versão do exemplo está abreviada apenas nesta ilustração; a versão completa
deve poder ser lida na Home. Regras:

- Com projeto, mostrar `displayName`, `projectRoot` e branch de
  `safeStats(summary).branch`, com `:` somente quando existir. Usar o marcador
  ativo em `accent ?? primary`; parent muted e nome final em `text`.
- Sem projeto confirmado, mostrar `○ no project` e dica clicável
  `/projects-navigator`. A ação despacha o comando existente
  `positronic.projects-navigator.open`, preservando a rota de retorno.
- Sem projeto, reutilizar o comportamento de `useHomeSessionDestination()`:
  diretório selecionado/default com branch somente se corresponder ao
  diretório da conexão; destino `{ type: "new" }` não exibe caminho. Não
  substituir esse estado sempre pelo cwd.
- Manter a mesma abreviação de HOME já usada pelos footers; caminhos sem
  correspondência permanecem absolutos. Isso não descobre o HOME remoto.
- Preservar MCP conectado/erro e `/status` independentemente do estado de
  carregamento/erro do projeto; lista MCP vazia continua sem bloco MCP.
- Preservar wordmark e versão durante carregamento e falhas de Projects.
  `no project` só aparece depois de resposta vazia válida.
- Distribuir os grupos em mais linhas quando a soma das larguras exceder
  o espaço, inclusive em 60×20. Em largura menor que a própria versão,
  permitir continuação controlada da versão completa; truncar nome/path com
  reticência explícita. Não sobrepor grupos nem ocultar a identidade inteira.

### 4.5 Chat — `sidebar_content`, ordem 50

```text
Project
  cevap-unesp
  ~/Projects/cevap-unesp:main
```

Título em negrito, nome em `text` e path/branch em `textMuted`. A seção
precede Context e fica abaixo do título da sessão. Não depende de `session_id`.
Truncar cada linha no orçamento de até 37 colunas, descontando recuos e
scrollbar quando aplicável.

Ausência confirmada não renderiza seção. Carregamento inicial não inventa
projeto; falha sem resultado mostra indisponibilidade, e falha com resultado
anterior identifica esse resultado como desatualizado.

### 4.6 Chat — `sidebar_footer`, ordem 50

Com seleção válida:

```text
● cevap-unesp
~/Projects/cevap-unesp:main
• <positronic>_ 0.1.0
```

Sem seleção, preservar a linha de diretório da sessão (incluindo os fallbacks
e a condição de branch atuais) e substituir apenas o branding/versão da
linha final. Em falha inicial, usar essa linha de diretório com a indicação
`Project unavailable`; ela não confirma ausência de projeto.

Nome/path longos usam truncamento explícito dentro de 38 colunas. Wordmark e
versão ficam na linha final; manter o marcador `•` em `success`. Preservar o
cartão condicional `Getting started`, seus critérios de provider/KV e a ação
de dispensar. Largura não justifica retirar onboarding: o cartão já é
projetado para essa sidebar e ocupa altura adicional, não largura adicional.

### 4.7 Arquivos e limites de edição

Além dos novos arquivos, alterar somente:

- `packages/tui/src/feature-plugins/positronic/routes.tsx`: criar/registrar
  indicador e passar o callback privado.
- `packages/tui/src/feature-plugins/positronic/projects/layout.tsx`: prop
  opcional de invalidação após as duas mutações.
- Testes do indicador, ADR/índice, complemento das ADRs 0040/0041 e artefatos
  gerados do catálogo. Atualizar apenas a linha deste plano no índice se
  necessário.

Preservar `builtins.ts`, `app.tsx`, `context/project.tsx`, `context/sync.tsx`,
`plugin/adapters.tsx`, `packages/plugin/src/tui.ts`, `routes/session/sidebar.tsx`,
os dois footers nativos, `logo.ts`, `component/logo.tsx` e
`util/presentation.ts`. Se a implementação exigir outra fronteira, revisar
este plano e a ADR antes de mudar o escopo.

## 5. ADR, catálogo e integridade

Ordem de implementação:

1. Confirmar numeração e escrever a ADR de apresentação com o conteúdo de
   §4.1. Complementar 0040/0041 com referência à decisão e cobertura nova;
   nenhuma delas é invalidada por manter um fallback nativo intacto.
2. Implementar §4 e os testes de §6, mantendo uma identidade Effect e o
   domínio de lock atual, sem dependências novas.
3. Adicionar os testes relevantes à entrada existente `tui-capabilities` em
   `positronic/upstream/families.json`. Não criar família `0049` nem alterar
   `family(path)` apenas para associar o número de ADR a um patch.
4. Regenerar o catálogo e revisar o diff gerado. Registrar no Git os novos
   arquivos gerenciados da implementação antes de `verify`, pois ele verifica
   se todos estão rastreados; revisar o staging sem incluir mudanças alheias.
5. Executar as verificações e testes planejados e registrar resultados reais.

Na raiz, durante a implementação:

```sh
python3 positronic/scripts/positronic-fork.py catalog
python3 positronic/scripts/positronic-fork.py verify
python3 positronic/scripts/positronic-fork.py replay --directory /tmp/positronic-project-indicator-replay
```

O destino de replay deve estar vazio ou não existir; se já houver artefatos,
escolher outro destino exclusivo, sem apagá-los implicitamente. O replay
produz também um relatório JSON ao lado do checkout.

Artefatos esperados: atualizar `0040-tui-capabilities-owned.patch` com os
novos arquivos e os diffs de `routes.tsx`/`projects/layout.tsx`, que já são
adições próprias; atualizar `patches.json` com paths/checksums. O footer
upstream permanece no patch 0040 já existente com seus bytes atuais; não
retirá-lo do catálogo. Nenhum arquivo pode aparecer em dois patches. Nenhum
comando aceita ou precisa de `--allow-drift`.

A revisão documental inicial não regenerou patches. A execução autorizada
em 2026-10-22 implementou os fontes, regenerou e verificou o catálogo (§11).

## 6. Verificação planejada para a implementação

### 6.1 Comandos

Executar **uma vez** `cd packages/tui` a partir da raiz; todos os comandos
seguintes são relativos ao package. Os dois arquivos `project-indicator`
abaixo serão criados pela implementação:

```sh
cd packages/tui
bun typecheck
bun test test/feature-plugins/positronic/project-indicator-store.test.ts test/feature-plugins/positronic/project-indicator-wireframes.test.tsx
bun test test/feature-plugins/positronic/projects-wireframes.test.tsx
bun test test/util/presentation.test.ts test/component/logo.test.tsx test/plugin/slots.test.tsx
```

Não declarar a suíte inteira verde com base apenas nesses comandos. Registrar
baseline, falhas e alcance exato da execução. Aplicar ADR 0047 se uma prova
exigir infraestrutura ou harness adicional fora do escopo; registrar o
critério sem cobertura em Issue/ADR e não marcá-lo aprovado. A cobertura nova
de §6.2 é parte explícita desta implementação e reutiliza o harness existente;
não reabre os capítulos F3 diferidos pela ADR 0047.

### 6.2 Contratos automatizados

Reusar `makeSummary` e os fixtures existentes, criando instâncias locais das
partes de API necessárias. Não mutar o singleton `api` compartilhado nem
usar `globalThis` para substituir relógio/rede. Preferir pontos de transporte
e agendamento controláveis com escopo local ao teste.

| Grupo | Critérios |
|---|---|
| Versão | Build nativo com/sem `dirty`, OCI `-dev`, versão simples, `+metadata`, prerelease, `local` e valor inesperado; núcleo preserva os três números |
| Store | Resposta com projeto, vazia, HTTP inválido, JSON incompatível, múltiplos projetos e falha inicial; falha após sucesso preserva dado e marca desatualizado; sucesso recupera |
| Concorrência | Poll e invalidações sobrepostos; invalidação em voo exige nova consulta e não publica resposta antiga como atual; timeout permite nova tentativa; resposta após descarte é ignorada |
| Ciclo de vida | Um timer por ativação, cleanup de timer/efeitos/request, reativação limpa e isolamento de duas instâncias de plugin |
| Navigator | POST/DELETE bem-sucedido invalida mesmo se refetch da lista falhar; erro da mutação não inventa seleção; saída com mutação em voo atualiza após sua conclusão |
| Slots reais | Footers novos vencem os nativos de ordem 100 mesmo registrados depois; seção 50 precede Context 100; desativar plugin restaura footers anteriores |
| Home | Com projeto: nome/path/branch; sem projeto: dica acionável e sem falso caminho para destino `new`; carregando/erro: MCP e versão continuam; estados MCP vazio/conectado/failed |
| Chat | Com projeto: seção e footer com path do projeto, sem diretório divergente; sem projeto: diretório e branch preservados; `Getting started` e dismiss preservados |
| Largura | Sidebar 42 com conteúdo até 37 e footer até 38; Home 60×20 e terminal largo; nomes/paths/branches longos, Unicode largo, grafemas e controles; truncamento visível, sem sobreposição |

Usar `testRender` com os providers realmente necessários
(`TuiPathsProvider` e destino da Home, quando aplicável). Além de frames de
componentes isolados, montar os slots nativos e novos no registry real para
provar precedência; renderizar só o novo footer não prova que ele será exibido.

Nos frames controlados, verificar ausência do **branding** `OpenCode` e do
sufixo de build no footer do chat. Não aplicar ausência global à transcrição,
a nomes de projeto ou a conteúdo do usuário que legitimamente contenha essa
palavra. Uma linha pode truncar path com `…`; exigir path completo e ausência
de truncamento em 42 colunas seria contraditório.

### 6.3 Aceite visual do operador

Durante a implementação, iniciar a TUI pelo lançador canônico
`positronic/scripts/positronic-dev.sh`, ou anexar ao servidor de ensaio já
preparado; registrar qual build/endpoint/HOME foi usado. Não iniciar um segundo
runtime sobre HOME do operador nem abrir/fechar projetos reais implicitamente
para cumprir o checklist. Se não houver ambiente adequado, registrar o aceite
manual pendente conforme ADR 0047, sem criar infraestrutura extra silenciosamente.

1. Home com `cevap-unesp` aberto: nome/path/branch do projeto selecionado.
2. `/projects-navigator`: abrir outro projeto, aguardar sucesso e sair com
   `q`; Home e Chat refletem a consulta sem aguardar o poll de 15 s.
3. Fechar com `c` e confirmar com `y`; Home mostra `no project` e chat volta
   ao diretório da sessão após confirmação do GET.
4. Chat: seção Project antes de Context, branding `<positronic>_` e núcleo
   da versão; verificar onboarding quando seus critérios forem verdadeiros.
5. Terminal largo com sidebar automática, 60×20 com sidebar explicitamente
   aberta e terminal estreito com sidebar fechada: sem sobreposição; caminho
   longo usa reticência e versão completa da Home continua legível.
6. Temas claro e escuro: legibilidade, cores e estados indisponíveis.

Não presumir que `ctrl+shift+p` esteja associado ao Navigator; a entrada
canônica é `/projects-navigator` ou o comando correspondente na palette.

## 7. Definition of Done

- [x] ADR de apresentação escrita/indexada e ligada às ADRs 0040/0041.
- [x] Estado e slots integrados ao lifecycle de `PositronicRoutes`, com um
      fetch/timer compartilhado por ativação e sem provider global implícito.
- [x] Mutações do Navigator e saída da rota invalidam a leitura; concorrência,
      timeout, descarte e erros têm os comportamentos de §4.2.
- [x] Home mostra projeto ou vazio confirmado, preserva MCP, destino da sessão
      e versão completa em layout responsivo.
- [x] Chat mostra Project e path da seleção, branding e núcleo da versão;
      diretório sem projeto e cartão Getting started preservados.
- [x] Formatação e orçamento de células cobertos, incluindo Unicode e estados
      de indisponibilidade; branding upstream ausente nos footers ativos.
- [x] `bun typecheck` de `packages/tui` aprovado e resultados dos testes de §6
      registrados, com alcance e eventuais falhas preexistentes explícitos.
- [x] Catálogo regenerado, novos gerenciados rastreados, `verify` e replay sem
      drift; nenhuma duplicação de arquivo ou família nova desnecessária.
- [x] Limitação entre processos documentada sem promessa de atualização que
      exceda o contrato do servidor.
- [x] Evidências ligadas à revisão/commit implementado; aceite visual aprovado
      ou registrado como pendente, sem confundir entrega com cobertura.

## 8. Limitações conhecidas

1. O indicador descreve a seleção do operador. Uma sessão pode ter outro
   contexto efetivo, inclusive ser global, conforme ADR 0007 §6.
2. Polling detecta apenas o que o servidor devolve. Abertura externa válida
   persistida pode ser reidratada; **fechamento por outro processo não tem
   garantia de convergência** enquanto `restore()` preservar o Map sem estado
   persistido. Corrigir isso exige trabalho no registry e cobertura própria;
   não é resolvido pelo store da TUI. Latência nominal das mudanças que o GET
   consegue refletir: até 15 s para iniciar a consulta, mais duração do request.
3. `persistActiveProject()` ignora erros de escrita. O indicador não oferece
   garantia adicional de durabilidade; ele acompanha o GET existente.
4. Em falha de rede, o último dado confirmado pode estar desatualizado. A UI
   deve sinalizar essa condição; não exibir sucesso silencioso indefinido.
5. Contraste e clipping visual dependem de aceite no terminal. Sidebar
   oculta não terá indicador visível no chat; mudar essa política é outro escopo.
6. Os footers nativos e o fallback continuam contendo `OpenCode`. O novo slot
   vence na ativação normal do plugin; desativá-lo ou falhar ao inicializar pode
   restaurar o branding anterior. Não prometer ausência absoluta no código ou
   em toda combinação de plugins de terceiros.

## 9. Rollback

Reverter a integração em `routes.tsx`, a prop/callback do Navigator e os
arquivos novos; reverter os ajustes de testes/metadados pertinentes e
regenerar/verificar o catálogo. Os slots nativos voltam a vencer. Preservar o
histórico da ADR e registrar a reversão.

Nenhuma migração de storage, API ou HOME é introduzida. O código novo não
escreve seleção diretamente; continua valendo o efeito de saneamento que o
GET já possui. Rollback não reverte escolhas feitas pelo operador no Navigator.

## 10. Alternativas consideradas

1. **Ampliar `TuiState` ou adicionar `/projects/active`.** O GET existente e
   o estado privado atendem à apresentação sem expandir o contrato público.
2. **Propagar identidade por `route.navigate`.** Duplicaria o estado do
   servidor. O callback de invalidação só solicita nova leitura, sem passar
   uma seleção otimista como verdade.
3. **Somente poll ou somente observar saída do Navigator.** Não cobre
   atualização imediata após mutação que conclui depois da saída. Usar ambos
   com o callback de sucesso fecha essa corrida local.
4. **Provider registrado depois de `PositronicRoutes`.** A API não instala
   providers globais; a ordem não envolve componentes irmãos. A instância
   criada na ativação de Routes pode ser compartilhada explicitamente.
5. **Novo builtin/família de patches.** Acrescentaria coordenação entre
   plugins sem necessidade; o plugin e a família atuais já cobrem a TUI.
6. **Editar footers nativos ou encurtar a versão no build.** Os slots permitem
   compor a apresentação e manter a identidade de auditoria intacta.
7. **Retirar Getting started por falta de espaço.** Introduziria regressão
   funcional fora do pedido; usar layout compatível com a largura existente.
8. **Mostrar projeto e diretório divergente lado a lado ou só branding.**
   Não atende às decisões do operador registradas na elaboração.

## 11. Estado da execução

- 2026-10-22 — plano criado a partir das capturas do operador; escopo visual,
  divergência, versão e ADR/catálogo registrados.
- 2026-10-22 — revisão criteriosa por leitura da implementação no checkout
  baseado em `5692b65f201148f55aad079ed22ce498c92851ba`. Corrigidos precedência
  de slots, lifecycle/provider, extração de versão, classificação do catálogo,
  corrida de invalidação, limites do GET entre processos, preservação de
  onboarding/destino da Home, largura e critérios/comandos de verificação.
  **Somente documentação alterada; nenhum build, teste ou runtime executado.**
- 2026-10-22 — execução autorizada pelo operador. ADR 0049 aceita/indexada;
  sete arquivos em `project-indicator`, integração em Routes e callback após
  POST/DELETE no Navigator. Decoder interno, raiz Solid por ativação, poll
  compartilhado de 15 s, timeout de 10 s, descarte e coalescência implementados.
- Verificação final em `packages/tui`: `bun typecheck` aprovado; os seis
  arquivos de teste de §6.1 executados juntos: **60 pass, 0 fail**, 11 snapshots
  e 247 assertions. Não foi executada a suíte inteira. Os primeiros 22 testes
  de regressão também passaram; não houve baseline anterior às alterações.
  Os testes do Navigator expõem aviso preexistente de comando `refresh`
  duplicado (`r`/`shift+r`), sem falha nos percursos exercitados.
- Catálogo: 26 patches, 7.223 fontes gerenciadas; apenas o patch owned da
  família `tui-capabilities` mudou. Novos fontes/testes adicionados ao índice
  Git para cumprir `verify`; nenhum commit/push do produto realizado.
- `verify` aprovado; replay em `/tmp/positronic-project-indicator-replay`
  aprovado em 4,995 s, sem conflitos ou ajustes. Catálogo SHA-256
  `68f48da4bf6b9f9331eec7cb4a57748ada6c8e1a0d428c89c3a2937ac104c80a`.
  O [recibo persistido](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/d63d22c515ca4527c25115841981fd2a87d3db8c/positronic/docs/reports/POSITRONIC_TUI_PROJECT_INDICATOR_REPLAY_2026-10-22.json)
  identifica a revisão reproduzida; o HEAD de base é
  `5692b65f201148f55aad079ed22ce498c92851ba` com o diff da implementação.
- Aceite visual humano de §6.3 **pendente**, registrado na ADR 0049 conforme
  ADR 0047. A execução usou o harness existente `testRender`; nenhum
  build/endpoint/HOME de runtime foi usado. Não foi criado ambiente adicional
  nem alterada a seleção de projetos do operador. Frames com cores claras e
  escuras não certificam contraste no terminal real.
- Checklist de §7 atendido, incluindo o registro explícito do aceite visual
  pendente; isso não equivale à aprovação humana de §6.3. Detalhes e limites
  no [relatório](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/d63d22c515ca4527c25115841981fd2a87d3db8c/positronic/docs/reports/POSITRONIC_TUI_PROJECT_INDICATOR_2026-10-22.md).

### 11.1 Instalação nativa após retorno do operador

As capturas mostravam a release antiga `a2a8ad36520a.dirty.c146bd2f9769`;
a primeira entrega havia sido restrita ao checkout. Após autorização de
execução, build canônico com Bun 1.3.14 e instalação com backup/reinício
concluídos. `positronic --version` e health passaram a
`0.1.0-native.5692b65f2011.dirty.a124151ae547`. Serviço `active/running/enabled`,
seis MCPs reconectados. Home conferida pelo próprio launcher em PTY 80×24,
com projeto `cevap-unesp`, caminho, MCPs e wordmark novos; saída sem prompt
nem mutação de projetos. Isso complementa a etapa inicial limitada ao harness.

[Adendo e recibos de instalação](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/d63d22c515ca4527c25115841981fd2a87d3db8c/positronic/docs/reports/POSITRONIC_TUI_PROJECT_INDICATOR_2026-10-22.md#adendo--instalação-nativa-após-as-capturas-do-operador).
À época, a matriz visual humana completa continuava pendente. TUI já aberta requer
fechamento e nova invocação de `positronic` para carregar o binário atualizado.

### 11.2 Aceite e encerramento — 2026-11-08

Bill informou que realizou, alguns dias antes deste registro, as verificações
manuais da matriz visual em TUI real e determinou o fechamento do plano. O
aceite abrange Home e Chat, abertura e fechamento pelo Navigator, larguras
de terminal, sidebar e temas claro e escuro. A data exata, o build, o endpoint
e o HOME usados nessa conferência não foram informados. O relato do operador
é a evidência do aceite; o PTY de 2026-10-22 continua sendo uma verificação
separada e limitada. O plano está concluído e arquivado.
