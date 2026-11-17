# ADR 0048: Ciclo de vida e inputs da prova persistente

> **Direção atual, 2026-11-17.** A [ADR 0057](.././0057-native-agent-runtime.md) substitui a direção OCI para o agente. Esta ADR registra a prova histórica e seus inputs, com requisitos OCI aplicáveis à prova descrita. A qualificação do alvo nativo será definida na refatoração.

- **Status:** Accepted
- **Date:** 2026-10-22
- **Phase:** manutenção F4.0 / suporte F5.0
- **Deciders:** operador, ao aprovar a execução do plano da issue 0023
- **Companions:** ADRs 0044, 0046 e 0047

## Contexto

A prova de 21/10 concluiu P1–P7, mas continuou apontada como ativa após a
devolução ao nativo. O helper dependia do checkout mutável e upgrade alterava
o recibo original. A validade histórica foi confundida com aptidão para retomada.

## Decisão

Tentativas têm preparação incompleta, preparação aceita, checkpoints e um
encerramento terminal (`completed` ou `cancelled`). Encerrar exige motivo,
destino da autoridade e prova de que a unit OCI está desabilitada e não há
container Compose residual, inclusive parado com restart policy. Este fluxo
de prova não mantém OCI como autoridade após encerramento. O installer F5.0
tem seu próprio ciclo de vida.

O ponteiro é substituído atomicamente, com histórico anterior preservado.
Uma falha entre recibo terminal e atualização do ponteiro é reconciliável;
o recibo terminal sempre impede avanço. Não apagar ou resselar recibos antigos.

Novas tentativas exigem commit explícito, checkout limpo e bundle privado dos
blobs Git conferidos por hash, incluindo pause/resume. Helper, Compose, snapshot,
observador e unit são executados desse bundle. Configuração do host é copiada
para a tentativa. Upgrade cria transição própria; `prepared.json` não muda.
O baseline nativo é específico da tentativa, sem herdar o global antigo.

A devolução exige identidade do binário/config e compatibilidade revisada antes
de iniciar o nativo, ausência do OCI e exclusividade. Depois verifica health
autenticado, boot/linger e containers do baseline. Um host já devolvido é
reconciliado por observação, sem repetir stop/start. Falhas parciais conservam
seus recibos e nunca iniciam o segundo writer para compensar o primeiro.

Aceite histórico P1–P7 exige correlação de boot/invocation, archives íntegros,
recibos de restore e atestado humano de poweroff. Não implica disponibilidade
MCP após boot, W.b, installer F5.0 ou runtime MCP OCI F6.0. A aprovação do plano
0023 autoriza seus testes isolados; não reabre os capítulos F3 diferidos pela
ADR 0047. Nova interrupção de workloads/poweroff continua dependente de janela
operacional explícita.

## Consequências e alternativas

O checkout pode evoluir durante a prova. Alterar o bundle bloqueia avanço.
Repetição exige tentativa e baseline novos. Não há nova dependência de runtime,
mudança de HOME ou segundo daemon. Optou-se por encerrar antes de devolver uso
do harness, em vez de relaxar o gate OCI ou atualizar pins antigos manualmente.

## Referências

- [Plano aprovado](../../plans/closed/POSITRONIC_ISSUE_0023_PROOF_LIFECYCLE_PLAN.md)
- [Issue 0023](../../issues/closed/0023-f402-cancelled-by-input-drift-and-reboot.md)
