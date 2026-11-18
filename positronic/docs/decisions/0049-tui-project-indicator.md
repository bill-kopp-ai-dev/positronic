# ADR 0049 — Projeto selecionado e identidade nos footers da TUI

- **Status:** Accepted
- **Date:** 2026-10-22
- **Phase:** F3.x
- **Deciders:** operador (autorização de execução do plano em 2026-10-22) e agente (implementação)
- **Companions:** ADRs 0007 §6, 0040, 0041, 0043 e 0047

## Context

Home e Chat exibiam diretórios de sessão que podiam divergir da seleção do
operador. O footer da sidebar ainda mostrava OpenCode e a versão completa,
que pode exceder suas 38 células úteis.

## Decision

Consultar exclusivamente `GET /experimental/positronic/projects/opened` para
exibir a seleção do operador. Ela não identifica o contexto efetivo do modelo.
Uma instância por ativação de `PositronicRoutes` compartilha estado entre os
três slots, consulta inicial, poll de 15 s e timeout de 10 s. Mutações locais
bem-sucedidas e saída do Navigator invalidam a leitura; respostas anteriores
à invalidação não confirmam o estado atual. Falhas preservam o último dado
confirmado com indicação de indisponibilidade. Descarte cancela trabalho local.

Compor `home_footer`, `sidebar_content` e `sidebar_footer` com ordem 50;
`single_winner` escolhe a menor ordem. Preservar MCP, destino da Home,
diretório da sessão quando não houver seleção e onboarding/dismiss da sidebar.
Mostrar `<positronic>_` nos footers, versão completa na Home e núcleo
`major.minor.patch` no Chat. Formatação respeita células e grafemas do terminal.

Os arquivos permanecem na família `tui-capabilities`. Não há capability,
permission, dependência externa ou alteração de schema público/storage.

## Consequences

O GET pode sanear estado persistido inválido e recompor estatísticas. Há
apenas uma consulta ativa por instância; timeout não garante cancelamento no
servidor. Fechamento externo não tem garantia de convergência: `restore()`
preserva o Map quando não existe seleção persistida. Erros de persistência
ignorados pelo registry continuam sem garantia adicional de durabilidade.

Footers nativos continuam como fallback ao desativar o plugin. Nenhum
metadado de build ou contexto de sessão é modificado. Aceite humano em temas
e terminal permanece distinto da cobertura automatizada; aplicar ADR 0047
se depender de infraestrutura adicional ou mutações sobre HOME real.

## Alternatives considered

Provider global não é oferecido pela API de plugins. Outro builtin exigiria
coordenação desnecessária. Poll isolado perde atualização imediata; observar
somente saída da rota perde mutações que terminam depois dela. Editar footers
nativos ou versões no build ampliaria a fronteira sem necessidade.

## References

- [Plano e evidências de execução](../plans/closed/POSITRONIC_CAPABILITY_TUI_PROJECT_INDICATOR_PLAN.md)
- [ADR 0040](./0040-tui-capabilities.md)
- [ADR 0041](./0041-branding.md)

## Execução e aceite — 2026-10-22

Implementação autorizada entregue com 60 testes selecionados e typecheck
aprovados; catálogo verificado e reproduzido sem conflitos. Evidências no
[relatório](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/d63d22c515ca4527c25115841981fd2a87d3db8c/positronic/docs/reports/POSITRONIC_TUI_PROJECT_INDICATOR_2026-10-22.md).

Em 2026-10-22, o aceite humano de §6.3 do plano ficou pendente por aplicação da ADR 0047:
validar terminal real, temas e seleção mutável exigiria ambiente de ensaio
adicional ou intervenção no runtime/HOME do operador. O harness existente
cobriu layout e interações sem essas mutações. Não se declara cobertura
manual, contraste certificado ou convergência de fechamento entre processos.

## Aceite visual — 2026-11-08

Bill confirmou as verificações manuais realizadas anteriormente e o fechamento
do plano. O [registro do aceite](../plans/closed/POSITRONIC_CAPABILITY_TUI_PROJECT_INDICATOR_PLAN.md#112-aceite-e-encerramento--2026-11-08)
preserva os limites das informações disponíveis.

## Revisão de contrato — seleção por sessão (2026-11-14)

Esta revisão substitui apenas a decisão de usar exclusivamente
`GET /experimental/positronic/projects/opened` como indicador de Chat. O
indicador do **Chat** consulta o snapshot efetivo e autoritativo da sessão
selecionada (`GET /experimental/positronic/sessions/:sessionID/project`),
incluindo revisão e disponibilidade. O indicador da **Home** mostra o destino
explícito da próxima criação, independente da seleção do operador, e deve ser
rotulado como destino — não como contexto de uma conversa inexistente.

`projects/opened` permanece a rota de compatibilidade para CLI, Navigator e
seleção do operador; não é evidência do placement de uma sessão. Ao alternar
chat, reconectar ou receber uma resposta atrasada, a TUI descarta dados cuja
sessão ou revisão não corresponda à tela atual. `busy`, conflito, projeto
indisponível e falha de persistência são estados apresentados, sem sucesso
otimista pelo nome enviado. Layout, ordens dos slots, `<positronic>_`,
formatação por células/grafemas e os fallbacks nativos desta ADR permanecem
inalterados.

O núcleo possui a capacidade de placement e a entrada do Navigator; plugins não
recebem o assinador. No Navigator, cursor e filtro apenas inspecionam: Enter
seleciona para a sessão de origem ou define o destino local da Home; `c` pede
confirmação para fechar a seleção efetiva. Os estados de abertura global do
operador são rotulados separadamente da seleção da conversa ou do destino.

## Revisão — Enter no Navigator abre também a seleção global (2026-11-17)

No Navigator originado do Chat, Enter primeiro confirma o placement da
sessão e só depois solicita a abertura global do mesmo projeto. Uma falha
após o placement é resultado parcial: a seleção durável da conversa não é
revertida, repetida nem apresentada como destino da Home. No Navigator da
Home, a abertura global precisa ser confirmada antes de atualizar o destino
local da próxima sessão. Resposta perdida do servidor é reconciliada pela
leitura da seleção global antes de um novo envio.

A lista separa três estados: seleção efetiva da rota, seleção global
persistida do operador e cursor de inspeção. Home recém-aberta sem destino
exibe esse estado explicitamente, mesmo com uma seleção global anterior.
Cursor, filtro e cancelar continuam sem escrita; `/project-open` no prompt
não adota implicitamente a seleção global — essa exceção pertence somente a
Enter no Navigator.
