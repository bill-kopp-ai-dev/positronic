# Issue 0046 — A resposta em streaming aparece com trechos repetidos até o texto fechar

| Campo | Valor |
| --- | --- |
| Status | Aberta na release instalada — correção no checkout; a pintura ao vivo da release anterior continua até a etapa 6 do Plano 12 |
| Prioridade | Média — não perde a resposta, mas a leitura durante a geração fica ilegível |
| Severidade | Média — o efeito é visual e some quando a parte de texto termina |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-23 |
| Componentes | TUI, `TextPart`, markdown em streaming do OpenTUI |
| Relações | [Issue 0042](./0042-native-tui-first-chat-turn-does-not-render-after-event-stream-rework.md); [Issue 0043](./0043-native-tui-tool-turn-stalls-and-session-list-drops-v2-activity.md); [Plano 12](../plans/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md) |

## Relato

Em 2026-11-23, ao gerar uma resposta na TUI nativa, o corpo do assistente
mostrou letras e palavras embaralhadas por alguns segundos. Depois a frase
final apareceu legível. O uso do agente continua, mas a leitura enquanto a
resposta chega fica prejudicada.

Capturas em `/home/bill/Pictures/Screenshots`:

- `screenshot-2026-11-23_08-48-44-foot.png`, resposta anterior já estável
- `screenshot-2026-11-23_08-49-17-foot.png`, novo turno ainda sem corpo
- `screenshot-2026-11-23_08-49-21-foot.png`, corpo com trechos repetidos
- `screenshot-2026-11-23_08-49-23-foot.png`, o mesmo corpo ainda repetido

Nas duas últimas, trechos curtos aparecem três vezes ou emendados:
`a a a`, `imagem imagem imagem`, `HEADHEADHEAD`,
`Pos Pos Positititronicronicronic`.

## Ambiente observado

Consulta somente leitura em 2026-11-23. Nenhum serviço, banco, sessão ou MCP
foi alterado para este registro.

- Release instalada: `0.1.0-native.fc28a14c09b5.2dcf5b2f17ec`.
- Sessão da captura: `ses_6e8672a29ddb4e4e9ee81a688a8f8da5`, projeto Percival OSM.
- Mensagem do corpo embaralhado: `msg_2083d2b78001yNx7CkFWBieHrT`, assistente,
  `finish` `stop`.
- Checkout usa `@opentui/core` 0.4.5. O componente de markdown da TUI está em
  `packages/tui/src/routes/session/index.tsx`.

## Análise

O texto gravado não contém a repetição. A parte `text` dessa mensagem começa
com `**Sim — a imagem nova contém a refatoração.** Há evidência forte de que
os dois containers OSM...`. O embaralhamento existe só na pintura ao vivo.

`TextPart` renderiza o corpo com `<markdown streaming={true}>`. Cada
`session.next.text.delta` acrescenta um pedaço à parte e troca o conteúdo
desse componente. No OpenTUI 0.4.5, essa troca reconstrói um buffer estilizado
e o realce tree-sitter do markdown incompleto substitui o buffer de novo. As
capturas de 08:49:21 e 08:49:23 são esse buffer intermediário.

Quando o trecho termina, `session.next.text.ended` grava a frase inteira na
parte. A pintura seguinte usa essa frase, a mesma que ficou no banco, e a
repetição some. O raciocínio usa `<code streaming={true} filetype="markdown">`
e passa pelo mesmo tipo de pintura.

## Sugestão

Não passar a resposta incompleta pelo markdown em streaming.

- Enquanto a mensagem do assistente não tiver `time.completed` e a parte de
  texto for a última, desenhar `part.text` num bloco de texto comum, sem o
  componente `markdown`.
- Quando a mensagem terminar, ou quando a parte deixar de ser a última porque
  chegou uma ferramenta ou outro trecho, renderizar o markdown uma vez, com
  `streaming={false}`.
- Aplicar a mesma regra ao raciocínio que hoje usa markdown em streaming.

O realce deixa de rodar a cada delta. A resposta persistida não muda. Não é
necessário alterar o runner nem o OpenTUI para cortar este efeito.

## Critérios de resolução

- [x] Durante a geração, o corpo visível acompanha o texto acumulado da parte,
      sem repetir trechos. Checkout, teste de componente e fixture,
      2026-11-23.
- [x] Ao terminar a parte, o markdown da frase final continua legível.
      Checkout, teste de componente e fixture, 2026-11-23. A leitura na
      release instalada fica para a etapa 6 do Plano 12.
- [x] Uma parte de texto já fechada, seguida de ferramenta no mesmo turno,
      volta a usar markdown. Checkout, teste de componente, 2026-11-23.
- [x] O raciocínio em streaming não repete trechos. Checkout, teste de
      componente, 2026-11-23.
- [x] O teste cobre o crescimento da parte e o fechamento, sem chamada paga.
      `packages/tui/test/component/streaming-part.test.tsx`.
