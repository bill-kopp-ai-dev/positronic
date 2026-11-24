# Issue 0048 — Texto colado chega como marcador e lista de projetos perde formatação

| Campo | Valor |
| --- | --- |
| Status | Aberta — diagnóstico inicial por inspeção; reprodução isolada e correções pendentes |
| Prioridade | Alta — a colagem pode enviar uma mensagem sem o conteúdo pretendido |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-24 |
| Componentes | TUI, prompt, comandos de projeto, renderização Markdown |
| Relações | [Issue 0046](./0046-streaming-markdown-repeats-spans-until-text-ends.md); [Plano 12](../plans/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md) |

## Relato

Nas capturas de 24/11 em `/home/bill/Pictures/Screenshots` (`screenshot-2026-11-24_08-27-27-foot.png`, `screenshot-2026-11-24_08-27-34-foot.png` e `screenshot-2026-11-24_08-27-50-foot.png`), texto colado aparece no prompt como `[Pasted ~2 lines]`. Após o envio, a conversa mostra o marcador e o assistente informa que recebeu apenas ele, sem o texto original. O operador informou que a colagem de imagens funciona.

Na mesma conversa, a resposta de `/projects-list` aparece com a sintaxe Markdown literal, incluindo `##` e `**`, mesmo depois de exibida a resposta. A lista contém projetos e aviso de cápsula inválida; o problema relatado é sua apresentação.

## Diagnóstico inicial

- Em `packages/tui/src/component/prompt/index.tsx`, `pasteText` insere um marcador e guarda o conteúdo numa parte de texto. No envio, `capturedPromptParts` filtra essas partes e `capturedPromptInput` é usado sem expansão aparente. Isso explica o marcador literal, mas ainda precisa de reprodução e verificação do payload. A colagem de imagens segue outro caminho e deve continuar funcionando.
- Em `packages/opencode/src/session/prompt.ts`, `persistProjectSlashResult` grava a resposta determinística sem `time.completed`. A regra em `packages/tui/src/routes/session/streaming-part.tsx` considera a última parte de uma mensagem incompleta ainda em streaming e a apresenta como texto comum. Isso explica a sintaxe literal; o mesmo caminho também atende `/project-open`. Verificar a conclusão e a renderização efetivas, inclusive para histórico já existente.

Essas conclusões são baseadas nas capturas e na leitura do checkout. Não houve reprodução isolada, inspeção do payload nem confirmação da identidade da release em execução para este diagnóstico. Nenhum prompt operacional deve ser reenviado para reproduzi-lo.

## Critérios de resolução

- [x] Reproduzir em fixture a expansão rastreada de texto multilinha misturado a texto digitado; verificar que só o marcador extmark associado é expandido, sem enviar o marcador literal daquela colagem. `packages/tui/test/prompt/part.test.ts`, checkout, 2026-11-24. A fixture valida a transformação antes do submit, não o transporte PTY completo.
- [ ] Preservar a exclusão e edição de marcadores, múltiplas colagens e a colagem de imagens; cobrir os casos pertinentes com testes da TUI.
- [x] Respostas determinísticas de `/projects-list` e `/project-open` agora gravam `time.completed`, permitindo a renderização Markdown final. `packages/opencode/src/session/prompt.ts`; suíte de prompt passou em 2026-11-24. Histórico antigo sem `time.completed` ainda exige regra de compatibilidade ou evidência separada.
- [x] Checks focados no checkout: TUI 17 testes/4 arquivos e `bun typecheck`; OpenCode `test/session/prompt.test.ts` 69 pass, 1 skip; nenhum check de release instalada foi executado.
- [ ] Qualificar a correção numa TUI instalada somente quando a instalação estiver autorizada.

## Progresso no checkout — 2026-11-24

A correção da colagem expande os text parts pelos offsets dos extmarks capturados
antes do envio; edição/exclusão e múltiplas colagens continuam cobertas pela
reconciliação existente, mas colagem de imagem e submit por PTY ainda não têm
fixture integrada. Respostas determinísticas de comandos de projeto são
marcadas concluídas no momento da criação. A renderização histórica de
mensagens antigas sem `time.completed` permanece para análise.
