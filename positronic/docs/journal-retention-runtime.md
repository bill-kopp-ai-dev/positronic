# Retenção Journal no runtime — P2.2

Desenho de 2026-10-19 para C10 **e** C11, baseado na
[ADR 0030](./decisions/0030-journal-retention-and-purge-policy.md).
Implementar antes de F3.0.3 e da parte mutável/aceite F3.0.5. Não há
mudança de política ou autorização operacional neste documento.

## Correções obrigatórias

`positronic-journal/src/bundle-store.ts` filtra `state.operations` em
restore/manutenção/escrita (linhas 1184, 1411, 1502 do snapshot), removendo
terminais cujo `expiresAt` passou. Há também remoção do registro anterior
ao repetir uma tentativa interrompida. O inventário da implementação deve
cobrir todos os caminhos de substituição/remoção, não somente os três filtros.

| Conceito | Contrato |
|---|---|
| Handle/request expirado | Recusar uso fora da validade; não apagar evidência histórica |
| Operação terminal ou interrompida | Preservar estado e identidade após expiração; nova tentativa não pode eliminar o registro anterior |
| Operação preparada | Preservar intenção/reserva e recovery; expiração não autoriza replay |
| Archive/compactação | Mudar disponibilidade mantendo originais, revisões e tombstones |
| Limite de operações/bytes | Recusar crescimento com diagnóstico de capacidade, sem coletar registros |

A correção C10 deve preservar registros e a semântica de idempotência,
autorização e recuperação. Para retries interrompidos, manter o histórico
anterior e identificar a tentativa sucessora; revisar lookup por requestId
para não retornar arbitrariamente o primeiro registro. Se a representação
exigir mudança de schema persistido, decidir a compatibilidade/ADR antes
de implementar. Não migrar HOME real por inferência.

C11: substituir `policyStatus: "retention-policy-required"` no resultado
de `repoMaintenance` e no schema `note.ts` por diagnóstico que represente
a política já decidida. Proposta concreta: literal `"retain-indefinitely"`,
mantendo `purgeEnabled: false`. Atualizar contratos HTTP/SDK/CLI/TUI,
documentação gerada e testes consumidores juntos. Não anunciar política
indefinida enquanto C10 ainda remove operações. Texto gerado que diga
"pending operational retention policy" também deve ser alinhado à ADR 0030.

## Capacidade e classes preservadas

Reter notas ativas/protegidas/arquivadas, fontes de compactação, manifests,
revisões, tombstones, outbox, operações, backups e inventários. Nenhum TTL,
GC, pruning, purge, VACUUM ou remoção automática de snapshots é liberado.
Memory e SQLite compartilhado têm dono e medição próprios; não recebem
quota conjunta ou descarte inferido a partir de um evento Journal.

Preservar os tetos atuais: 16 MiB por bundle incluindo estado, 64 MiB nas
raízes Journal, reserva mínima de 64 KiB e 4096 operações. Retenção pode
atingir esses tetos mais cedo; `journal-full` deve orientar revisão de
capacidade/exportação, sem aumento automático nem prometida redução por
backup/compactação. Dados de recovery continuam necessários após expiração.

## Critérios de regressão antes dos aceites

- Avançar relógio de fixture além do prazo, fazer append/update/archive,
  restore e manutenção; IDs e registros anteriores permanecem completos.
- Handle expirado continua recusado; retenção não renova autorização.
  Recovery não reinjeta conteúdo nem repete efeitos por conta própria.
- Retry interrompido conserva tentativa anterior e barreiras de não commit,
  CAS, reserva e idempotência; conflito de payload continua recusado.
- Limite de operações e quotas recusa novas admissões sem apagar terminais;
  reservas, notas e estado anteriores permanecem íntegros após falha.
- `repoMaintenance` e todos os transportes aceitam o novo literal,
  preservam `purgeEnabled: false` e não executam coleta física.
- Executar somente em fixtures temporárias antes do gate humano de G2.
