# Issue 0023 — Ciclo de vida da prova F4.0.2 e divergência de inputs

> **Arquivada em 2026-10-25:** resolução de 22/10 preservada. O [plano consolidado](../../plans/closed/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md)
> foi encerrado em 2026-11-08 como substituído pela operação Docker; W.b
> humano 4/4 permanece sem comprovação.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-10-22** — tentativa histórica completed, autoridade nativa observada e ponteiro idle |
| Aberta em / revisão | 2026-10-22 |
| Componentes | Helper, bundle e pause/resume da prova, unit de sistema e runbook F4.0 |
| Plano / decisão / evidência | [Plano aprovado](../../plans/closed/POSITRONIC_ISSUE_0023_PROOF_LIFECYCLE_PLAN.md), [ADR 0048](../../decisions/0048-proof-lifecycle.md), [relatório](../../reports/POSITRONIC_ISSUE_0023_2026-10-22.md) |
| Relação | [0015](./0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md): encerrada com limites registrados; W.b segue em F5.0 |

## Diagnóstico corrigido — 2026-10-22

O defeito era a ausência de encerramento explícito da tentativa, dependência
do checkout mutável e atualização destrutiva do recibo inicial pelo upgrade.
O ponteiro continuava ativo mesmo depois de P1–P7 e da devolução ao nativo.

A divergência de input foi real. O helper selado corresponde ao pai de
`a2a8ad3652`; o conteúdo do checkout durante o diagnóstico corresponde a esse
commit, cujo diff corrige umask/modos do build. Em UTC: preparação em 21/10
22:05:44; P7 em 22/10 00:32:21; commit em 22/10 00:55:38. A preparação precedeu
o commit em aproximadamente 2h50. O cálculo inicial misturava UTC e -03.
Commitar não altera bytes por si só; a edição posterior ao selo causa drift.

A tese inicial de incompatibilidade estrutural do gate foi descartada:
`exclusive(allow_core=True)` permite o core OCI ativo enquanto bloqueia o nativo.
O gate protege a execução OCI; não exige ausência de toda autoridade.
`resume_native()` já previa retorno ao nativo. Faltavam encerramento verificável
e distinção entre resultado histórico e estado operacional presente.

O reboot posterior e a retomada de writers impedem continuar o corte antigo,
mas não invalidam retroativamente P1–P7 ou demonstram corrupção dos archives.
A auditoria recalculou os quatro hashes e conferiu recibos de restore, health,
preservação e boot/InvocationID. Todos passaram; o relatório original contém
o atestado humano de poweroff. Não houve nova extração nesta auditoria.

Remover manualmente `f402-active.json` não reutilizaria o baseline: perderia a
referência ativa e faria a preparação criar outro diretório. A solução usa
encerramento terminal e substituição atômica do ponteiro com histórico.
O diagnóstico inicial permanece no histórico Git da revisão
`fbcc3c6c4b66a5688240a169ea46e01aa6687446`; este adendo o substitui.

## Solução

1. `status`, `complete` e `cancel` modelam estados e encerramento; nenhuma
   tentativa encerrada pode voltar ao fluxo de prova.
2. `seal --commit` exige checkout limpo e fixa os bytes realmente executados
   num bundle privado, incluindo pause/resume, separado da imagem e do env.
3. Upgrade conserva `prepared.json` e registra transição própria.
4. Devolução verifica unit e Docker, compatibilidade antes de iniciar nativo,
   baseline da tentativa, health autenticado e configuração de boot. Um host
   já devolvido é reconciliado sem repetir stop/start.
5. Aceite histórico G-4.0-B é preservado após auditoria; nova operação exige
   nova tentativa/baseline. Nenhum novo `prepare` foi necessário nesta correção.

## Critérios de aceitação

- [x] Diagnóstico e UTC corrigidos, evidências e limites publicados.
- [x] Tentativa histórica auditada e encerrada com ponteiro/histórico preservados.
- [x] Encerramento explícito, status e nova tentativa sem apagar pins.
- [x] Proveniência dos inputs e execução independente do checkout mutável.
- [x] Upgrade preserva preparação original e registra transição.
- [x] Devolução mantém exclusividade e registra autoridade/boot esperados.
- [x] Testes isolados cobrem transições, falhas, inputs e writers concorrentes.
- [x] Plano F4.0, relatório e runbook distinguem aceite histórico de execução ativa.
- [x] Boot MCP/W.b da 0015 continuam pendentes; health OCI não os substitui.

O fechamento desta issue não concede aceite ao installer F5.0 ou ao executor
MCP OCI F6.0. Não foi reaberta a prova nem alterado o registry MCP do operador.
