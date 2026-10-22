# Indicador de projeto e footers TUI — execução de 2026-10-22

Implementação do [plano](../plans/POSITRONIC_CAPABILITY_TUI_PROJECT_INDICATOR_PLAN.md),
autorizada pelo operador após revisão, sob a [ADR 0049](../decisions/0049-tui-project-indicator.md).
Base do checkout: `5692b65f201148f55aad079ed22ce498c92851ba`; evidência corresponde
ao diff local e ao catálogo abaixo. Sem commit/push do produto nesta execução.

## Entrega

`PositronicRoutes` registra três slots de ordem 50 sobre uma instância privada
de estado. A raiz Solid pertence à ativação do plugin. O host remove os slots
no descarte; a API pública retorna um identificador de registro, não um disposer.

O GET existente `projects/opened` alimenta Home e Chat, com validação de JSON,
seleção única, primeira resposta distinta de falha, poll de 15 s e timeout de
10 s. Gatilhos em voo são coalescidos; invalidação impede publicação da resposta
anterior e solicita uma consulta adicional. Descarte aborta e ignora respostas
tardias. Diagnóstico contém apenas uma categoria sanitizada e é deduplicado.

POST/DELETE bem-sucedidos do Navigator invalidam antes do refetch da lista,
inclusive quando a mutação termina após desmontagem da rota. Sair da rota
também invalida. Não há seleção otimista no indicador.

Home mostra projeto/path/branch ou ausência confirmada com ação do Navigator;
preserva destino da sessão, MCP e versão completa. Chat mostra Project antes
de Context e substitui o footer por `<positronic>_ major.minor.patch`. Ausência
preserva diretório/branch da sessão. Onboarding, critérios de provider/KV e
dismiss continuam ativos. Layout mede células, preserva grafemas, remove ANSI
e controles e usa reticências explícitas para nomes/caminhos longos.

## Verificação

Comandos executados em `packages/tui` com Bun 1.4.2:

```sh
bun typecheck
bun test test/feature-plugins/positronic/project-indicator-store.test.ts test/feature-plugins/positronic/project-indicator-wireframes.test.tsx test/feature-plugins/positronic/projects-wireframes.test.tsx test/util/presentation.test.ts test/component/logo.test.tsx test/plugin/slots.test.tsx
```

Resultado final: **typecheck aprovado; 60 pass, 0 fail**, seis arquivos,
11 snapshots e 247 assertions. São 38 testes novos e 22 testes existentes.
Não houve baseline do checkout intacto; os 22 testes de regressão passaram
também na primeira execução após a integração inicial. A suíte inteira não foi
executada. Erros intermediários de adaptação ao harness foram corrigidos antes
da execução final.

Os testes novos cobrem payload inválido, erro HTTP/rede, ausência confirmada,
stats legadas ausentes, dado desatualizado/recuperação, timeout, respostas
tardias, invalidação em voo, descarte, reativação e isolamento. Usam transporte
e agendamento locais, sem substituir relógio/rede globais ou mutar o fixture
`api` compartilhado.

Frames usam os footers nativos e o registry real para provar precedência e
restauração no descarte. Cobrem MCP vazio/conectado/failed, destino novo e
selecionado, onboarding/dismiss, layout 60×20 e sidebar 42, Unicode e controles.
O Navigator real com keymap prova POST/DELETE, falha de mutação, falha do
refetch e conclusão após desmontagem. Esse percurso emite aviso preexistente
de comando `positronic.projects.view.refresh` duplicado, vindo das bindings
`r` e `shift+r`; não produziu falha nos testes executados.

Na raiz:

```sh
python3 positronic/scripts/positronic-fork.py catalog
python3 positronic/scripts/positronic-fork.py verify
python3 positronic/scripts/positronic-fork.py replay --directory /tmp/positronic-project-indicator-replay
```

Catálogo: **26 patches, 1.227 paths alterados em relação à base upstream,
7.223 fontes gerenciadas**. Esta entrega acrescenta nove fontes/testes e altera
Routes/Layout; somente `0040-tui-capabilities-owned.patch` mudou. Metadados
de regressão foram adicionados à família existente. Novos fontes e testes
foram registrados no índice Git, conforme exigência de `verify`.

`verify` aprovado. Replay aprovado, sem conflitos e sem ajustes manuais,
em 4,995 s, com comparação de conteúdo/modo dos fontes gerenciados. Recibo:
[JSON persistido](./POSITRONIC_TUI_PROJECT_INDICATOR_REPLAY_2026-10-22.json).
SHA-256 do catálogo:
`68f48da4bf6b9f9331eec7cb4a57748ada6c8e1a0d428c89c3a2937ac104c80a`.
`git diff --check` e verificação do staging aprovados.

## Limites e aceite visual

Aceite humano de §6.3 **pendente**, registrado na ADR 0049 sob a ADR 0047.
Na entrega inicial foi usado apenas `testRender`; nenhum runtime/build/endpoint/HOME
de operador foi iniciado ou alterado nessa etapa. Não foi criada infraestrutura
adicional para esse aceite. A instalação posterior está registrada abaixo. Frames claros/escuros não certificam contraste em terminal real.

A seleção exibida é a do operador, não o contexto efetivo do modelo. O GET
pode sanear estado inválido e recompõe estatísticas. Fechamento por outro
processo continua sem garantia de convergência, e persistência ignorada pelo
registry não ganha durabilidade adicional. Timeout não garante cancelamento
do trabalho no servidor. Footers nativos continuam como fallback.

## Adendo — instalação nativa após as capturas do operador

O operador executou `positronic` e encontrou os footers antigos nas capturas
`screenshot-2026-10-22_20-30-28.png` e `screenshot-2026-10-22_20-30-39.png`.
O launcher `~/.local/bin/positronic` delegava à release nativa
`f7b755da46bd7bfd`, versão `0.1.0-native.a2a8ad36520a.dirty.c146bd2f9769`.
A entrega inicial atualizara somente o checkout; não houve build nem implantação
antes dessas capturas. Essa é a causa confirmada da divergência visual.

Foi compilada a release atual com o script canônico
`positronic-native-build.py` e Bun 1.3.14, no diretório
`/tmp/positronic-project-indicator-native-20261022`. O build e seu smoke
`--version` passaram. O build emitiu os avisos de assets de skills do binário
avulso; a ponte instalada fornece os diretórios externos de assets existentes.
[Metadados de build](./POSITRONIC_TUI_PROJECT_INDICATOR_BUILD_2026-10-22.json).

A instalação foi autorizada pelo operador via aprovação de execução. Antes
da parada, health era positivo, nenhum status de sessão indicava busy/retry e
nenhum marcador de atividade tinha PID vivo; os seis MCPs estavam conectados.
Foi usado `positronic-native-install.py`, com backup canônico e preservação de
HOME, projects, configuração, porta, Engine, credencial e opt-in Journal.
O procedimento preparou retorno dos ponteiros à release anterior em caso de
falha; rollback não foi necessário.

Release instalada: `~/.local/share/positronic/native/395b7658370558af`.
Versão do launcher e health autenticado:
`0.1.0-native.5692b65f2011.dirty.a124151ae547`.
SHA-256 do binário:
`395b7658370558af539331ad978524c6dccdcf7723e01d8a4b8d8254e6115d41`.
O sourceTree identifica o snapshot com alterações locais; não se declara que o
HEAD sozinho contém essa implementação.

O serviço foi reiniciado e ficou `active/running`, com habilitação de boot
`enabled` preservada. AgentMail, Khan Calendar, Deep Research, Notes, Weather
e OSM voltaram a `connected`. O installer foi chamado sem a opção `--enable`
porque a habilitação existente já era a pretendida; o campo `enabled: false`
no recibo registra essa opção, não o estado final da unit.
[Recibo de implantação](./POSITRONIC_TUI_PROJECT_INDICATOR_DEPLOY_2026-10-22.json).
O backup dos dados ficou em
`~/.local/state/positronic/backups/issue-0015-20261022T234201Z-b29cb3`;
o prefixo é o nome fixo usado pelo installer vigente. Ponteiros anteriores
foram preservados em
`~/.local/state/positronic/deployments/tui-project-indicator-20261022T234155Z`.

Foi aberta uma TUI real pelo próprio comando `positronic`, em PTY 80×24,
anexada ao serviço em `http://127.0.0.1:4096` com o HOME existente. A saída
confirmou `● cevap-unesp`, `~/Projects/cevap-unesp`, `6 MCP /status`, o wordmark
`<positronic>_` e a versão completa nova na Home. A TUI foi encerrada com
Ctrl+C, código 0, sem enviar prompt nem abrir/fechar projetos. A seleção
persistida já existente foi apenas consultada.

Isso confirma o carregamento dos slots no binário instalado. O aceite humano
da matriz completa de §6.3 (Chat, mutações do Navigator, temas e dimensões)
continua pendente. Uma TUI que já estava aberta mantém o binário anterior e
precisa ser fechada/reaberta com `positronic`.
