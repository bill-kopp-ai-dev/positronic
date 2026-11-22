# Agent Stats

O comando `/agent-stats` abre um painel de leitura com `1 Agent`, `2 MCP` e `3 Projects`:
consumo do agente, inventário passivo de instâncias MCP visíveis e inventário
leve de projetos com medição explícita do projeto selecionado. A interface é
sempre em inglês.

| Ação                         | Techa                |
| ---------------------------- | -------------------- |
| Selecionar uma aba           | `1`/`2`/`3` ou clique na aba |
| Selecionar uma linha         | `↑` / `↓` |
| Paginar MCP ou projetos      | `n` próxima · `p` anterior |
| Medir projeto selecionado    | `Enter` |
| Abrir detalhe em tela compacta | `Enter` (também mede) |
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
limite inferior do pico real. Os dois não se substituem: caber só no máximo
amostrado não aprova o pico. A linha `TUI local` é o RSS do cliente local,
medido no próprio processo da TUI e nunca somado ao grupo. A memória de um
container MCP também não entra nesse grupo. `Agent service`, `Agent container`
e `Server process` são perímetros diferentes e não se comparam entre si.

Uma métrica que não pôde ser lida fica ausente e aparece como `—`. Zero é um
valor medido e aparece como zero.

## Ciclo de vida

Uma requisição pendente por painel. O próximo tique só é agendado depois que a
amostra anterior termina, sem fila de ticks atrasados. A cadência do agente é
de 2 s e a do MCP, só com a aba ativa, é de 5 s. O recuo em falha transitória
chega a 30 s no agente e a 10 s no MCP. Credencial recusada (401/403), payload
ilegível ou endpoint ausente (404) param a amostragem automática e dizem o
motivo; erro transitório mantém a última leitura marcada como antiga e tenta
de novo. A série do agente retém 150 amostras e expira por tempo. Uma troca de
geração — servidor, grupo ou fonte diferente — limpa a série, o máximo e as
referências de evento. O relógio do cliente, monotônico, mede os intervalos.
Pausar, trocar de aba ou sair aborta a leitura automática daquela vista; uma
resposta atrasada não preenche a vista reaberta. Projects não faz polling:
`r` relê a lista e só `Enter` mede.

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
atual e requer o header `x-positronic-operator` com o token do HOME. Sem o
token, ou com token diferente, a resposta é 401 e a amostragem para. A lista não inicia servidores nem percorre
outras Locations. A amostra prefere `memory.current` bruto do cgroup v2 e usa,
quando esse caminho não está legível, `memory_stats.usage` da API sem stream do
mesmo Engine já registrado. Ambas as fontes revalidam identidade, CID,
ownership e processo antes de publicar; sem atribuição, mostram
`Memory unavailable` com motivo. A interface identifica a fonte. O cliente
consulta a cada 5 s enquanto a aba está ativa e descarta respostas atrasadas ao
sair, atualizar ou trocar a página.

## Aba Projects

`GET /experimental/positronic/agent/projects` lista apenas chaves e labels de
projetos registrados. Abrir a aba, selecionar um item e `r` não mede árvores.
`Enter` envia uma única medição explícita por chave registrada. A TUI anexa o
mesmo token do HOME; a autoridade aceita o operador local do processo ou esse
token e, sem o header, exige a assinatura de placement. Concorrência
responde `busy`, sem fila. Um corpo de erro não vira inventário vazio. Os resultados informam `Complete`, `Partial` ou
`Unavailable`, bytes lógicos, arquivos, diretórios, entradas visitadas,
duração e motivo sanitizado. O walker limita a 50.000 entradas, 64 níveis ou
3 s, conta entradas filtradas no orçamento e mantém um único resultado para a
seleção atual. Trocar seleção descarta uma resposta anterior; sair cancela as
leituras da TUI, enquanto a medida admitida termina no servidor dentro do seu
orçamento e libera descritores/slot após o I/O.

`Logical size` soma `st_size` de arquivos regulares visitados. Exclusões,
paths sensíveis, symlinks e fronteiras de mount reduzem o recorte; resultado
parcial descreve só o subconjunto visitado e nunca é apresentado como total.
O projeto efetivo da sessão é apenas destacado quando o placement autorizado
o identifica; a Home não muda a seleção global.
