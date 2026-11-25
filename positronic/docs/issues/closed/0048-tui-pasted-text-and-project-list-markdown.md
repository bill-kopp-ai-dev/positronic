# Issue 0048 — Texto colado chega como marcador e lista de projetos perde formatação

| Campo | Valor |
| --- | --- |
| Status | **Fechada em 2026-11-25 por decisão do operador Bill Kopp** — colagem e imagens qualificadas; Markdown de histórico antigo permanece como limitação aceita, não corrigida |
| Prioridade | Alta — a colagem pode enviar uma mensagem sem o conteúdo pretendido |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-24 |
| Componentes | TUI, prompt, comandos de projeto, renderização Markdown |
| Relações | [Issue 0046](./0046-streaming-markdown-repeats-spans-until-text-ends.md); [Issue 0035](./0035-project-slash-flows-run-without-authoritative-registry-tools.md); [Plano 12](../../plans/closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md); [Plano 13](../../plans/closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md) |

## Relato

Nas capturas de 24/11 em `/home/bill/Pictures/Screenshots` (`screenshot-2026-11-24_08-27-27-foot.png`, `screenshot-2026-11-24_08-27-34-foot.png` e `screenshot-2026-11-24_08-27-50-foot.png`), texto colado aparece no prompt como `[Pasted ~2 lines]`. Após o envio, a conversa mostra o marcador e o assistente informa que recebeu apenas ele, sem o texto original. O operador informou que a colagem de imagens funciona.

Na mesma conversa, a resposta de `/projects-list` aparece com a sintaxe Markdown literal, incluindo `##` e `**`, mesmo depois de exibida a resposta. A lista contém projetos e aviso de cápsula inválida; o problema relatado é sua apresentação.

## Diagnóstico inicial

- Em `packages/tui/src/component/prompt/index.tsx`, `pasteText` insere um marcador e guarda o conteúdo numa parte de texto. No envio, `capturedPromptParts` filtra essas partes e `capturedPromptInput` é usado sem expansão aparente. Isso explica o marcador literal, mas ainda precisa de reprodução e verificação do payload. A colagem de imagens segue outro caminho e deve continuar funcionando.
- Em `packages/opencode/src/session/prompt.ts`, `persistProjectSlashResult` grava a resposta determinística sem `time.completed`. A regra em `packages/tui/src/routes/session/streaming-part.tsx` considera a última parte de uma mensagem incompleta ainda em streaming e a apresenta como texto comum. Isso explica a sintaxe literal; o mesmo caminho também atende `/project-open`. Verificar a conclusão e a renderização efetivas, inclusive para histórico já existente.

Essas conclusões são baseadas nas capturas e na leitura do checkout. Não houve reprodução isolada, inspeção do payload nem confirmação da identidade da release em execução para este diagnóstico. Nenhum prompt operacional deve ser reenviado para reproduzi-lo.

## Critérios de resolução

- [x] Reproduzir em fixture a expansão rastreada de texto multilinha misturado a texto digitado; verificar que só o marcador extmark associado é expandido, sem enviar o marcador literal daquela colagem. `packages/tui/test/prompt/part.test.ts`, checkout, 2026-11-24. A fixture valida a transformação antes do submit, não o transporte PTY completo.
- [ ] Preservar a exclusão e edição de marcadores, múltiplas colagens e a colagem de imagens; cobrir os casos pertinentes com testes da TUI. Múltiplas colagens com marcadores idênticos e o range vivo após edição passaram a ter cobertura em 2026-11-24; exclusão de marcador e colagem de imagens seguem sem fixture.
- [x] Respostas determinísticas de `/projects-list` e `/project-open` agora gravam `time.completed`, permitindo a renderização Markdown final. `packages/opencode/src/session/prompt.ts`; suíte de prompt passou em 2026-11-24. Histórico antigo sem `time.completed` ainda exige regra de compatibilidade ou evidência separada.
- [x] Checks focados no checkout: TUI 17 testes/4 arquivos e `bun typecheck`; OpenCode `test/session/prompt.test.ts` 69 pass, 1 skip.
- [x] Qualificar a correção numa TUI instalada somente quando a instalação estiver autorizada. *(qualificado na release `0.1.0-native.2740b3136177.aa9cb39e1b95` — 24/11/2026, ciclo de auditoria: a colagem multi-linha chega ao prompt admitido com o texto expandido e sem o marcador, e a resposta de `/projects-list` é pintada como Markdown)*

## Ligação do submit corrigida — 2026-11-24

O primeiro critério estava marcado como cumprido, mas a transformação não
chegava ao modelo. Em `packages/tui/src/component/prompt/index.tsx`, a captura
das partes do prompt filtrava em runtime as partes de texto antes da extração
dos ranges, então `pastedTextRanges` era sempre vazio e o input ia ao modelo
com o marcador literal `[Pasted ~N lines]`. O teste existente exercitava o
helper, não o caminho do submit, e por isso passava.

O TypeScript apontava o defeito: `bun typecheck` em `packages/tui` falhava
com `TS2367` e `never` em `src/component/prompt/index.tsx:1204-1205`, estado
pré-existente em `main` desde `a45008bd21`. A captura passa a ser única e sem
filtro, a extração dos ranges vem das partes não filtradas e o expansion
helper fica em `packages/tui/src/prompt/part.ts`. Os offsets do marcador já
eram vivos: `syncExtmarksWithPromptParts` roda em `onContentChange` e antes
do submit e atualiza `source.text.start/end` de cada parte.

A cobertura em `packages/tui/test/prompt/part.test.ts` agora passa pelo
caminho do submit: o marcador é expandido, duas colagens com marcadores
idênticos são expandidas cada uma no seu range, o range vivo é respeitado
após edição e partes sem range são ignoradas. A fábrica `pastedTextPart` é
compartilhada entre o componente e o teste, para o contrato de dados não
divergir.

O `bun typecheck` em `packages/tui` passa. A suíte da TUI fica em 845 pass e
3 fail; as três falhas são dívida de teste pré-existente do plano 12,
descritas no [plano 12](../../plans/closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md).
Nenhum check de release instalada foi executado.

## Progresso no checkout — 2026-11-24

A correção da colagem expande os text parts pelos offsets dos extmarks capturados
antes do envio; edição/exclusão e múltiplas colagens continuam cobertas pela
reconciliação existente, mas colagem de imagem e submit por PTY ainda não têm
fixture integrada. Respostas determinísticas de comandos de projeto são
marcadas concluídas no momento da criação. A renderização histórica de
mensagens antigas sem `time.completed` permanece para análise.

## Qualificação na release instalada — 2026-11-24

TUI da release `0.1.0-native.2740b3136177.aa9cb39e1b95`, serviço `active`,
`NRestarts=0`, execução única de harness por pty (evidência
`/tmp/positronic-issue-audit-consolidated-222826.json`, tela bruta
`/tmp/positronic-issue-audit-consolidated-screen-222826.log`).

**Colagem.** Um texto multi-linha colado pelo protocolo de bracket paste aparece no
composer como marcador e é admitido na sessão `ses_54bdf7ce994f44808022da0496d29269`
como `msg_46b448f16583454fa34f52360bc313db`, com o texto
`positronic-audit-paste-222826`, `segunda linha colada` e `terceira linha colada`. O
prompt admitido **não** contém `[Pasted ~N lines]`. A sessão recebeu exatamente uma
entrada — as teclas extras do harness não geraram prompt vazio. O turno real com o
modelo `MiniMax-M3.1-Flash` foi disparado pela própria submissão (≈72 mil tokens de
entrada e ≈640 de saída, custo registrado 0) e respondeu sem alterar o repositório.

**Markdown.** A resposta de `/projects-list` é persistida com o Markdown literal
(`## Projetos registrados`, `**nome**`) e é pintada sem nenhum `##` ou `**` literal:
o heading aparece em negrito e a lista usa marcadores. A distinção entre o texto
persistido e o texto pintado é a evidência do contrato de renderização.

**O que continua pendente.** O critério que exige fixture de exclusão de marcador e
de colagem de imagens continua aberto: a qualificação acima prova o caminho de
submissão com texto, não a edição/exclusão do marcador nem o caminho de imagem, que
seguem sem cobertura de teste no pacote da TUI. O histórico de mensagens antigas sem
`time.completed` também permanece sem regra de compatibilidade.

## Próximo passo

O [Plano 13](../../plans/closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md)
trata das três lacunas que faltam: a regra de submit que impede que o conteúdo
colado reapareça quando o operador apaga ou altera o marcador, o contrato de
submit compartilhado entre o componente e o teste para cobrir a colagem de imagem e
de PDF, e a compatibilidade das mensagens antigas sem `time.completed`, com a
regra da TUI como caminho primário e o backfill na projeção como plano B. A
qualificação na release instalada é a etapa 9 do plano e depende de autorização
explícita.
