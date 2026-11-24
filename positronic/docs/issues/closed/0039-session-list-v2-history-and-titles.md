# Issue 0039 — `/sessions` abre sessões V2 sem histórico e mantém títulos padrão

> **Encerramento administrativo — 2026-11-24:** Issue arquivada em `closed` por decisão do operador, Bill Kopp, junto dos planos relacionados. Este arquivamento não declara os critérios técnicos abaixo cumpridos; preserve o status e as pendências descritos neste registro.

> **Revisão de 2026-11-17 — direção nativa ([ADR 0057](../../decisions/0057-native-agent-runtime.md)):** O problema de histórico e títulos envolve código compartilhado de sessão e TUI; permanece aberto no alvo nativo. A imagem e o banco OCI mencionados abaixo identificam apenas evidência histórica, não a release nativa.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em candidata nativa de fixture — 18/11/2026; corte operacional permanece na etapa 6** |
| Severidade | **Alta** — histórico existente fica inacessível na TUI e conversas ficam difíceis de identificar |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-17 |
| Componentes | TUI `/sessions`, API de mensagens, projeções V1/V2, geração de títulos |
| Execução | [Plano 1 — Estabilização funcional, encerrado administrativamente](../../plans/closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) |
| Relações | [Plano de seleção de projeto por sessão](../../plans/closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md); [plano Docker first](../../plans/closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md) |

## Relato e reprodução

Nas capturas fornecidas em `/home/bill/Pictures/Screenshots/1.png` a `6.png`, a Home mostra Percival OSM e a versão `0.1.0-dev.bd0fc500bba6`; `/sessions` lista diversas entradas `New session - <timestamp>` ao lado de títulos descritivos e de sessões internas/de teste. Ao selecionar `New session - 2026-11-16T01:41:52.720Z`, a TUI abre a sessão `ses_d532bac7ddb4a3edc7284ea3300237913e`, com área de conversa vazia, zero tokens e diretório `~/.positronic`. A captura 5 mostra a seleção e a 6 o resultado. Bill relata que o problema também ocorre ao abrir outras sessões; a evidência detalhada abaixo é da sessão identificada na captura, não uma comprovação individual de todas as entradas.

Para reproduzir com segurança, criar em fixture isolada uma sessão com prompt e resposta persistidos pelo fluxo V2, sair e abrir `/sessions` numa TUI nova; selecionar a mesma sessão e comparar mensagens, partes e título com o histórico durável. Repetir com sessão legada, sessão realmente vazia e sessão com histórico longo. Não enviar prompts nem alterar sessões do operador para diagnóstico.

## Evidência e diagnóstico

Consulta SQLite somente leitura ao arquivo `~/.positronic/runtime/data/opencode/opencode-positronic-oci.db` encontrou a sessão exata, com título e diretório iguais aos da captura. Há uma entrada `session_input` admitida e promovida, três registros em `session_message` (um usuário e dois assistentes) e eventos duráveis de prompt, texto, raciocínio e ferramenta; há **zero** registros dessa sessão nas tabelas legadas `message` e `part`. Portanto, para este caso, existe histórico V2 persistido: a tela vazia não prova perda de dados. A consulta não expôs conteúdo das mensagens. O arquivo corresponde ao estado OCI encontrado; não foi correlacionado diretamente nesta investigação ao processo que produziu a captura. O plano Docker first associa essa versão ao commit `bd0fc500bba673b81e7a6c3ae2f9fec691523078` e à imagem `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`, como registro histórico, não como identificação independente do runtime atual.

O caminho de leitura explica o sintoma: `packages/tui/src/context/sync.tsx` solicita `session.messages` com `limit: 100` ao abrir a sessão. `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts` encaminha essa consulta paginada para `MessageV2.page`, em `packages/opencode/src/session/message-v2.ts`, que lê `MessageTable` e suas partes legadas. Apesar do nome `MessageV2`, essa tabela é distinta de `SessionMessageTable`: a projeção dos eventos da sessão V2 grava nesta última (`packages/core/src/session/projector.ts`), e `SessionV2.messages` a consulta em `packages/core/src/session.ts`. Assim, a lista encontra a sessão compartilhada, mas a hidratação paginada não encontra as mensagens V2 observadas. A TUI também trata `messages.data ?? []` como lista vazia e marca a sessão como sincronizada; uma resposta HTTP com erro sem exceção pode produzir sintoma semelhante e deve ser distinguida no teste. Não foi feita uma chamada HTTP ou reprodução interativa nesta investigação, portanto a resposta efetiva da release capturada ainda precisa ser confirmada.

O título tem uma lacuna independente e coerente com o relato: `packages/core/src/session.ts` cria o título padrão com timestamp; a geração descritiva `SessionPrompt.ensureTitle` está no loop legado em `packages/opencode/src/session/prompt.ts`, enquanto `packages/core/src/session/runner/llm.ts` ainda lista atualização de título como trabalho pendente. Isso explica por que sessões executadas somente pelo runner V2 podem manter o padrão, mas a origem de cada entrada da lista e a execução efetiva da geração de título não foram verificadas individualmente. O diretório global exibido também não comprova por si só um defeito de seleção de projeto.

## Critérios de resolução

- [ ] Reproduzir o caso em fixture com eventos e armazenamento reais e confirmar a resposta da rota usada pela TUI; distinguir erro de transporte, sessão vazia e histórico V2 presente.
- [ ] Restaurar listagem e renderização fiel do histórico V2, incluindo usuário, assistente, partes, ferramentas, ordem, paginação e continuação, sem regressão em sessões legadas ou mistas. Preservar IDs, eventos e dados existentes; não apagar ou reescrever histórico operacional como atalho.
- [ ] Tratar falhas de carregamento como erros recuperáveis, sem registrá-las como sincronização vazia bem-sucedida; validar reabertura e retry.
- [ ] Definir e implementar geração de títulos úteis para sessões V2, respeitando título manual, sessões internas e falhas do provedor; preservar o contrato de execução V2 e evitar chamadas pagas apenas para repetir aceite. *(implementado e qualificado em fixture — 18/11/2026, etapa E4 do plano: título local determinístico do primeiro input promovido elegível, evento durável `session.next.title.updated`, proteção atômica de rename manual, filhos preservados, sem chamada paga; validação na instalação segue pendente)*
- [ ] Cobrir reinício/reabertura, paginação além de 100 mensagens, eventos concorrentes durante hidratação, sessão vazia, títulos existentes e compatibilidade V1/V2 com testes proporcionais.
- [ ] Quando uma correção for autorizada e instalada, identificar release e deployment efetivos e verificar `/sessions` na TUI instalada, inclusive uma sessão V2 existente, sem mutar histórico para diagnóstico.

## Evidência da candidata instalada

A candidata `0.1.0-native.d08d347e4f2a.f6e043024e1e` passou instalação e
TUI em fixture. Os testes de sync cobriram sessão V2 exclusiva, preservação
da janela após falha V2, retry e a página anterior além da janela de 100
mensagens. A evidência, identidade do artefato e limites estão na etapa 5 do
[Plano 3](../../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#5--qualificar-a-candidata-e-preparar-retorno).

Esta issue registra a investigação; não autoriza alteração do runtime
operacional. O corte segue condicionado à etapa 6.

Por decisão explícita de Bill Kopp em 2026-11-24, os Planos 1 e 3 foram
encerrados administrativamente e movidos para `plans/closed/`. A qualificação
instalada permanece incompleta, e os critérios de resolução desta issue não
são declarados satisfeitos por essa decisão.
