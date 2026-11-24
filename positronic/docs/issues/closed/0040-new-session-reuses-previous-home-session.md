# Issue 0040 — `/new` retorna à sessão anterior ao enviar o primeiro prompt

> **Encerramento administrativo — 2026-11-24:** Issue arquivada em `closed` por decisão do operador, Bill Kopp, junto dos planos relacionados. Este arquivamento não declara os critérios técnicos abaixo cumpridos; preserve o status e as pendências descritos neste registro.

> **Revisão de 2026-11-17 — direção nativa ([ADR 0057](../../decisions/0057-native-agent-runtime.md)):** A reutilização de identidade envolve estado da TUI e permanece relevante no alvo nativo. A análise estática abaixo não substitui reprodução em fixture nem validação da release nativa.

| Campo | Valor |
| --- | --- |
| Status | **Aberta — defeito identificado no checkout; equivalência com a release capturada pendente** |
| Severidade | **Alta** — um prompt destinado a uma nova conversa pode ser admitido na sessão anterior, com histórico e contexto indevidos |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-17 |
| Componentes | TUI, `/new` e `/clear`, estado da Home, criação e envio de sessão, seleção de projeto |
| Execução | [Plano 1 — Estabilização funcional, encerrado administrativamente](../../plans/closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) |
| Relações | [Plano de seleção de projeto por sessão](../../plans/closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md); [Issue 0039](0039-session-list-v2-history-and-titles.md) |

## Relato e evidência

Na sequência fornecida em `/home/bill/Pictures/Screenshots/1.png` a `5.png`, uma tarefa concluída no projeto Percival OSM aparece numa sessão cujo ID está visível na barra lateral. A captura 1 mostra GPT-6 Luna; a 2 mostra a mesma conversa com MiniMax-M3 selecionado. Na 3, `/new` está selecionado no menu. A 4 mostra a Home vazia com MiniMax-M3; na 5, após o prompt `ping`, reaparecem a conversa, o título, o ID e os 54.632 tokens anteriores, seguidos pelo novo prompt e por um turno MiniMax-M3 em andamento. O rodapé da Home informa `0.1.0-dev.bd0fc500bba6`. A sequência indica que o prompt foi apresentado na conversa anterior; as capturas não demonstram por si só a admissão persistida nem a resposta do provedor. Seus horários de arquivo não estabelecem a ordem; usa-se a sequência relatada por Bill.

Esperado: `/new` apresenta a Home e o primeiro envio cria e usa uma sessão distinta, sem histórico anterior, preservando o destino de projeto escolhido para a nova conversa. Observado: a Home vazia dá impressão de nova sessão, mas o envio retorna à anterior. A troca de modelo precede o incidente, porém não há evidência de que seja necessária ou causal. A mensagem `Project details unavailable` na captura 5 é um sintoma adicional, sem nexo causal estabelecido.

## Investigação estática

No checkout `b6946487a5fcb39e6b639d215a95099ef100b9e9`, `packages/tui/src/app.tsx` monta `HomeSessionDestinationProvider` acima de `App`, de modo que seu estado sobrevive à troca de rotas. O comando `session.new` (`/new`, alias `/clear`) apenas navega para `home` e fecha o diálogo; não redefine o ID. Em `packages/tui/src/routes/home/session-destination.tsx`, o provider mantém `sessionID` em signal, e `clear()` limpa apenas o destino, não esse ID.

Em `packages/tui/src/component/prompt/index.tsx`, o primeiro envio da Home usa `props.sessionID ?? homeDestination?.sessionID()` e só chama `session.create` se ambos forem ausentes. Após criar uma sessão, grava seu ID no provider. A navegação subsequente para Chat não limpa o signal; ao voltar por `/new`, o próximo envio pode reutilizar esse ID, enviando o prompt e navegando para a sessão antiga. A condição exige que o ID anterior tenha sido guardado nessa instância da TUI; não se afirma que toda sessão aberta por `/sessions` reproduza o problema. Se houver destino de projeto pendente, o mesmo caminho ainda tenta uma transição de placement sobre o ID reutilizado antes do envio: o impacto concreto depende das validações e do estado da sessão e precisa de teste isolado.

Esse caminho explica diretamente a sequência, mas é uma **causa provável**, não uma prova da execução da release capturada: o objeto Git `bd0fc500bba6` não está disponível neste checkout para comparação, e não foi feita reprodução interativa, leitura de requests ou inspeção do banco operacional. O histórico reaparecendo após o envio também não resolve a Issue 0039, que trata da hidratação de sessões V2 ao reabri-las.

## Reprodução segura e critérios de resolução

- [ ] Em fixture isolada, iniciar TUI, enviar um primeiro prompt em A, aguardar conclusão, executar `/new` e enviar outro; registrar IDs, requests e armazenamento, demonstrando se B é criada e se o prompt permanece fora de A. Repetir sem troca de modelo e com troca, e com `/clear`.
- [ ] Garantir identidade nova para cada intenção `/new`, inclusive após múltiplos ciclos, navegação por `/sessions`, seleção de projeto/global e mudança de destino; conferir histórico, placement e contexto de A e B sem alterar dados do operador.
- [ ] Preservar retry seguro quando a criação ou a transição de projeto falhar ou tiver resultado incerto: não duplicar sessões, prompts ou transições, nem reutilizar ID de uma intenção anterior. Cobrir envios simultâneos e navegação enquanto operações estão pendentes.
- [ ] Testar o fluxo real da TUI com serviços/fixtures apropriados e respostas controladas, sem chamadas pagas; verificar isolamento das mensagens e ausência de mutação de placement de A, além de erros recuperáveis.
- [ ] Quando a correção for autorizada e instalada, correlacionar launcher, release nativa e versão efetivos e verificar a sequência na TUI instalada com dados de teste isolados.

Esta issue registra a investigação solicitada; nenhuma sessão operacional, configuração ou release foi alterada.

Por decisão explícita de Bill Kopp em 2026-11-24, o Plano 1 foi encerrado
administrativamente e movido para `plans/closed/`. A validação da release
instalada permanece pendente; os critérios técnicos desta issue não são
declarados satisfeitos por essa decisão.
