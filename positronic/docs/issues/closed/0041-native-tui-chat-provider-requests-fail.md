# Issue 0041 — TUI nativa não conclui solicitações de chat em providers

> **Encerramento administrativo — 2026-11-24:** Issue arquivada em `closed` por decisão do operador, Bill Kopp, junto dos planos relacionados. Este arquivamento não declara os critérios técnicos abaixo cumpridos; preserve o status e as pendências descritos neste registro.

| Campo | Valor |
| --- | --- |
| Status | Aberta — entrega V2 corrigida; executor ainda pode falhar antes do step na release instalada |
| Prioridade | Máxima — [Plano 7](../../plans/closed/07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) |
| Severidade | Alta — chat sem resposta na instalação nativa |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-19 |
| Componentes | TUI attach, admissão V2, seleção/resolução de modelo, LLM HTTP transport, providers |
| Relações | [Issue 0037 — memória e indisponibilidade do servidor](0037-server-oom-leaves-launcher-connection-refused.md); [Plano 3 — runtime nativo](../../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) |

## Relato

Depois de migrar o launcher para a release nativa, Bill abriu a TUI e tentou
conversar. A TUI permanece aberta, mas não apresenta resposta. Bill relata
novos testes com outros dois providers configurados por API key e funcionais
em outros contextos; nenhum produziu resposta nessa TUI.

## Ambiente observado

- Launcher `positronic` usa a release nativa
  `0.1.0-native.d08d347e4f2a.f6e043024e1e`; `positronic-broker-native.service`
  permaneceu `active (running)` durante as verificações.
- TUI PID 95685 executa `opencode attach https://127.0.0.1:4096 --dir
  /home/bill/.positronic`. O socket local 4096 estava estabelecido entre TUI e
  servidor. Health autenticado havia retornado saudável.
- O HOME usa o banco operacional preservado
  `~/.positronic/runtime/data/opencode/opencode-positronic-oci.db` (cerca de
  3,02 GB). `opencode-local.db` (cerca de 6,70 GB) é antigo/inativo. A
  configuração `runtime/config/opencode/opencode.jsonc` não fixa `model`,
  provider ou `baseURL`; as credenciais permanecem em `auth.json`, sem leitura
  de valores.
- A auditoria do HOME em 18/11 removeu conteúdo de `runtime/tmp` e dois bancos
  SQLite legados vazios. Ela preservou `auth.json`, configuração, banco ativo,
  dados de sessão e registros MCP. A inspeção corrente não encontrou evidência
  de remoção/alteração de configuração de provider que explique o sintoma.
- A CLI lista credenciais para MiniMax (API), OpenAI (OAuth), Moonshot AI
  (API) e Kimi For Coding (API). Há sessões históricas com tokens gerados por
  Kimi no banco; isso comprova uso anterior, não validação das chaves ou da
  instalação atual.

## Evidência da execução nativa em 2026-11-19

Consultas somente leitura ao banco ativo e ao log não expuseram conteúdo de
prompts nem credenciais.

1. A sessão `ses_238eadb86fd946e28ae6c54742f0dbc1` selecionou
   `openai/gpt-6-luna`. Dois inputs foram admitidos e promovidos; ambos
   terminaram com zero tokens/custo. O servidor registrou
   `ModelUnavailableError` para esse modelo nas duas drenagens. A credencial
   OAuth OpenAI está cadastrada e o nome aparece no inventário da CLI, mas
   nenhuma chamada HTTP bem-sucedida a esse modelo foi demonstrada.
2. A sessão mais recente `ses_5ca65425cc2a477cafbcbd38ad6e5881` contém três
   inputs admitidos/promovidos. As três mensagens de assistente registram
   `minimax/MiniMax-M3`; a sessão terminou com zero tokens/custo. O log
   registra `LLM.Error: RequestExecutor.execute: HTTP transport failed` em
   duas drenagens. Em atividade anterior do heartbeat, o erro específico foi
   `getaddrinfo ETIMEOUT api.minimax.io`.
3. Não há, desde o início do serviço nativo, mensagem/sessão recente marcada
   como Moonshot ou Kimi. Portanto, os testes relatados por Bill não aparecem
   no estado durável observado como requisições desses providers. Isso deixa
   em aberto se a TUI aplicou a troca de modelo, se o teste ocorreu em outra
   sessão/banco ou se a persistência registra um modelo diferente do enviado.
   A hipótese de seleção não aplicada é **não confirmada**.
4. GETs sem autenticação para
   `https://api.minimax.io/v1/models`,
   `https://api.moonshot.ai/v1/models` e
   `https://api.kimi.com/coding/v1/models` completaram DNS, TCP e TLS e
   retornaram HTTP 401, como esperado sem autenticação. Isso comprova egresso
   do host e alcançabilidade desses endpoints naquele momento; não testa as
   chaves, o request de modelo nem o caminho HTTP do processo Positronic.
   O processo servidor não tinha variáveis de proxy; o shell também não.
5. O código em `packages/llm/src/route/executor.ts` converte erros que não
   são reconhecidos como `HttpClientError` em `HTTP transport failed`, sem
   preservar a causa original. A mensagem registrada não permite distinguir
   DNS, TLS, socket, timeout ou falha do runtime HTTP. Assim, o erro do
   MiniMax ainda não tem causa raiz demonstrada.

Readiness MCP estava degradada (`notes` e `khan-calendar` `not-started`), mas
isso não explica a falha anterior à geração do modelo. O cgroup do servidor
chegou a cerca de 4,77 GB de 5 GiB nesta rodada, sem eventos `oom` ou
`oom_kill`; a memória continua risco operacional independente, sem correlação
causal estabelecida com os erros LLM. Nenhum serviço, configuração, sessão ou
MCP foi alterado para esta investigação.

## Diagnóstico atual

Há pelo menos duas classes de falha observadas, não uma falha comum já
demonstrada em todos os providers: o OpenAI selecionado falhou na resolução
local do modelo; o MiniMax selecionado falhou no transporte HTTP. O estado
persistido não contém tentativas atuais de Moonshot/Kimi, apesar do relato de
Bill de ter testado mais providers. Os GETs anônimos confirmam que a rede do
host alcança os endpoints, enquanto não validam credenciais ou o transporte
do servidor. A causa pode envolver seleção de modelo na TUI, disponibilidade
do modelo OpenAI, erro de transporte no servidor ou mais de um defeito; ainda
não há evidência suficiente para escolher entre essas hipóteses.

## Release instalada após a correção — 2026-11-19

A release nativa `0.1.0-native.8c6b4c48731c.23aea5a73aca`, package
`5cc053…efe5a`, foi construída de fontes limpas com Bun 1.4.2 e instalada
pelo instalador suportado, que preservou o HOME, banco, configuração, perfil
Docker e criou o backup consistente registrado no Plano 7 E5. Health
autenticado, launcher e unit confirmaram a identidade nova; as sessões
anteriores continuaram legíveis e a readiness MCP permaneceu com os mesmos
quatro servidores prontos e `notes`/`khan-calendar` não iniciados.

Uma nova TUI pelo launcher criou `ses_7b0d2fd5ea6b4f3d91ababdb76a90f12` com
`openai/gpt-6.2-sol`. O input `msg_e6b9ead834b44d97b505234cd34efd49` foi
admitido e promovido, mas não houve evento de execução, mensagem, parte,
tentativa HTTP, tokens ou custo. Não foi reenviado e não foram feitas novas
chamadas a MiniMax, Moonshot ou Kimi: a ausência anterior ao executor torna
essas chamadas sem valor diagnóstico. Isso confirma que a candidata que
contém a correção de persistência foi instalada, mas não qualifica o diálogo
de troca nem chat/renderização.

Durante a rodada, o cgroup chegou ao limite de 5 GiB sem `oom`, `oom_kill` ou
reinício; a maior parcela observada foi file cache. É risco operacional da
Issue 0037, sem causalidade atribuída ao delta da TUI. A instalação continua
saudável, mas esta issue permanece aberta até a etapa 3 explicar e restaurar
o caminho entre promoção V2 e execução.

Na sessão manual `ses_b2ac59ccd8ce4a4ea85e772f6be36fb5`, MiniMax produziu
texto durável (771 caracteres) entre `step.started` e `step.ended`, mas o
attach nativo ignorava o envelope global `sync` que o transportava. O commit
`8c6b4c487` passa a decodificar esse envelope e renderizar o texto ou a falha
durável na TUI; a release acima o contém. Em seguida, a sessão nova MiniMax
`ses_722aba01f425424688715d7057907813` voltou a ser somente admitida e
promovida, sem step ou HTTP. Logo ainda não há prova positiva de chat após a
instalação e a investigação deve continuar no executor, não no provider.

## Critérios de resolução

- [x] Para cada provider escolhido na TUI, correlacionar seleção visível,
  payload admitido, modelo persistido e provider/modelo efetivamente chamado
  pelo servidor; usar uma sessão isolada por provider e IDs próprios. E8,
  2026-11-20: MiniMax, Kimi e OpenAI em sessões novas; OpenAI teve correlação
  até `step.ended`, sem captura independente do socket.
- [x] Distinguir falha local de resolução/modelo, erro HTTP do provider
  (incluindo status/body sanitizado) e falha de transporte, preservando causas
  técnicas seguras sem registrar tokens, chaves, prompts ou headers secretos.
  E8 registra elegibilidade, 401 reconciliado e rota OAuth; limites de
  observabilidade do socket permanecem descritos no Plano 7.
- [x] Validar uma chamada curta por provider somente depois de confirmar a
  seleção efetiva e reconciliar os inputs já admitidos; não repetir requests
  de resultado incerto nem presumir que HTTP 401 sem auth valida uma chave.
  E8, 2026-11-20: sessões novas para MiniMax, Kimi e OpenAI; inputs incertos
  foram reconciliados por ID e não reenviados.
- [x] Corrigir as causas demonstradas e cobrir regressões de seleção de
  modelo, serialização/admissão V2, transporte e apresentação de erro na TUI.
  E7/E8 no Plano 7 registram correção e fixtures; a causa histórica específica
  de transporte MiniMax permanece indeterminada e não foi declarada resolvida.
- [x] Verificar a correção na release nativa instalada, identificar artefato e
  confirmar resposta visível no chat, sem conflitar com o acompanhamento de
  memória da [Issue 0037](0037-server-oom-leaves-launcher-connection-refused.md).
  Plano 7, E8, 2026-11-20: release, baseline, backup e resposta visível
  identificados; a causa histórica de transporte permanece sem atribuição.
