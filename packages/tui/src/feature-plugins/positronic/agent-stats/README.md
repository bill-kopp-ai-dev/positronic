# Agent Stats

`/agent-stats` abre um painel de leitura do consumo de memória do agente. A
entrega atual cobre as abas `1 Agent` e `2 MCP`: consumo do agente e inventário
passivo de instâncias MCP visíveis, com memória quando o cgroup do container
gerenciado pode ser atribuído. `3 Projects` entra na etapa E3 do
[Plano 10](../../../../../positronic/docs/plans/10-POSITRONIC_AGENT_STATS_TUI_PLAN.md).
A interface é sempre em inglês.

| Ação                         | Techa                |
| ---------------------------- | -------------------- |
| Selecionar uma aba           | `1`/`2` ou clique na aba |
| Selecionar MCP               | `↑` / `↓` |
| Paginar MCP                  | `n` próxima · `p` anterior |
| Pausar / retomar o acompanha | `Space`              |
| Ler uma amostra agora        | `r`                  |
| Abrir / fechar ajuda         | `?`                  |
| Voltar à rota de origem      | `q` ou `Esc`         |

## O que é medido

A autoridade lê o grupo do cgroup v2 que contém os próprios processos do
servidor. A linha `scope` nomeia o perímetro:

| Perímetro         | Condição                                                                 |
| ----------------- | ------------------------------------------------------------------------ |
| `Agent service`   | Grupo de serviço ou scope verificado, com só processos do agente dentro. |
| `Agent container` | Namespace de cgroup de container, com só processos do agente dentro.     |
| `Server process`  | Nenhum grupo atribuível ao agente; só o RSS do processo do servidor.     |

O caminho da unit ou do mount, sozinho, não prova o perímetro: o grupo só é
declarado do agente quando `cgroup.procs` mostra apenas a árvore de processos
do próprio servidor. Sem essa prova, o painel degrada para o RSS do processo e
diz o motivo.

`Kernel peak` é o contador lido do cgroup e pode anteceder a abertura do
painel. `Observed max` é a maior amostra retida no gráfico e portanto é um
limite inferior do pico real. A linha `TUI local` é o RSS do cliente local,
medido no próprio processo da TUI e nunca somado ao grupo.

Uma métrica que não pôde ser lida fica ausente e aparece como `—`. Zero é um
valor medido e aparece como zero.

## Ciclo de vida

Uma requisição pendente por painel. O próximo tique só é agendado depois que a
amostra anterior termina, sem fila de ticks atrasados. A cadência é de 2 s e o
recuo em falha chega a 30 s. A série retém 150 amostras e expira por tempo.
Uma troca de geração — servidor, grupo ou fonte diferente — limpa a série, o
máximo e as referências de evento. Erro sem troca de geração mantém a última
leitura marcada como antiga. O relógio do cliente, monotônico, mede os
intervalos; as amostras atrasadas de uma rota já fechada são descartadas.

O gráfico começa quando o painel abre. Uma pausa ou uma amostra falha deixa
uma coluna em branco: nenhum ponto é interpolado.

## Organização

- `api.ts`: contrato do endpoint e mensagens de falha sem conteúdo privado.
- `controller.ts`: amostragem, cadência, recuo, retenção, geração e descarte.
- `presentation.ts`: formatação de bytes, idade e o minigráfico.
- `screen.tsx`: moldura, cabeçalho, rodapé, composição e ajuda.
- `bindings.ts`: atalhos por estado; durante a ajuda apenas fechar.
- `layout.tsx`: rota, montagem e limpeza do temporizador e da requisição.

O endpoint é `GET /experimental/positronic/agent/stats`, no grupo Positronic do
`HttpApi`, sob a autenticação do grupo. Ele não envia prompt, não troca o
projeto da sessão e não escreve no cgroup.

## Aba MCP

`GET /experimental/positronic/mcp/inventory` devolve uma página da Location
atual e requer o operador MCP. A lista não inicia servidores nem percorre
outras Locations. A amostra prefere `memory.current` bruto do cgroup v2 e usa,
quando esse caminho não está legível, `memory_stats.usage` da API sem stream do
mesmo Engine já registrado. Ambas as fontes revalidam identidade, CID,
ownership e processo antes de publicar; sem atribuição, mostram
`Memory unavailable` com motivo. A interface identifica a fonte. O cliente
consulta a cada 5 s enquanto a aba está ativa e descarta respostas atrasadas ao
sair, atualizar ou trocar a página.
