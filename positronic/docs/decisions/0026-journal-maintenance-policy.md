# ADR 0026 — Políticas de manutenção do Journal

- **Status:** Accepted
- **Date:** 2026-10-14
- **Phase:** Journal J-15 / J-16 / J-17
- **Deciders:** operador
- **Companions:** ADRs [0023](./0023-journal-okf-foundation.md), [0024](./0024-journal-memory-source.md); [plano Capability Journal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md)

## Contexto

J-15 depende de decisões sobre expurgo, reforço e compactação de notas. Sem
política explícita, a implementação não deve transformar sinais diagnósticos em
exclusão ou descarte automático de informação.

## Decisões

### J-P2 — Retenção e expurgo

- Expurgo permanente fica desativado por padrão.
- Uma política explícita de retenção deve existir antes de habilitar qualquer
  rotina de expurgo.
- O procedimento deve verificar e tratar dependências e backups antes de
  remover dados. A existência de backup não equivale à confirmação de que a
  restauração e a reconciliação foram tratadas.
- Esta ADR não fixava duração numérica nem janela de purge; a política por
  classe foi definida posteriormente na [ADR 0030](./0030-journal-retention-and-purge-policy.md).
  O sistema retém os arquivos indefinidamente, sem exclusão automática.
  Inspeção/dry-run não autoriza remoção.

### J-P5 — Reforço, importance e decay

- `reinforce` registra contagem e evidências, mas não altera `importance` nem
  calcula decay.
- Uma regra de importance/decay só poderá ser proposta após avaliação com casos
  reais; esta ADR não aprova fórmula, pesos ou meia-vida de produção.

### Compactação substitutiva e arquivamento

- Uma síntese pode substituir uma ou mais notas no recall ativo e as fontes
  podem ser arquivadas, desde que a operação seja reversível e as fontes sejam
  preservadas em arquivo durável, com proveniência, referências e suportes.
- Uma nota só pode ser candidata por idade após mais de seis meses desde sua
  última atualização material. A idade usa revisão/timestamp canônico do
  Journal, nunca `mtime` ou nome de arquivo.
- A elegibilidade também considera o número de conexões no grafo. Grau zero
  significa que, segundo o grafo consultado, a informação não está conectada e
  não é importante para a política de retenção/compactação.
- Um resultado zero só pode ser usado quando a consulta do grafo estiver
  completa e autorizada; indisponibilidade, cobertura parcial ou falta de
  permissão resulta em `unknown`, não em grau zero.
- Para grau positivo, o número de conexões é um sinal de relevância a considerar
  na seleção e ordenação de candidatos. Não foi aprovado um limiar numérico que
  determine elegibilidade para esses casos; automação não deve inventar um.
- A síntese deve preservar fatos, datas, contexto, exceções, contradições e
  evidências de suporte. As fontes originais permanecem disponíveis no arquivo
  para restore; compactação não autoriza purge.

## Consequências

A [ADR 0028](./0028-journal-operational-contract.md) e o
[contrato operacional](../../../docs/guides/JOURNAL_MAINTENANCE.md) consolidam esta política em
J-17, incluindo estados, pausa/revogação, saturação protegida e limites de
backup/restore. Retenção final e validação semântica continuam condicionadas
aos gates pertinentes; ratificação documental não libera purge.

J-P2 e J-P5 deixam de ser bloqueadores de decisão para os comportamentos
limitados acima. A execução de purge permanece rejeitada pela ADR 0030; uma
proposta futura exige nova decisão, política operacional de retenção, backups,
dependências e recuperação definidos. Compactação determinística pode calcular idade e grau autorizado;
compactação substitutiva continua sujeita a validação semântica, CAS, arquivo
durável e retomada segura. Candidatos com grau positivo aguardam um critério de
seleção aprovado antes de qualquer ação automática.

**Atualização pela ADR 0030 (2026-10-17):** purge físico foi rejeitado nesta
revisão e a retenção por classe é indefinida. Qualquer mudança exige nova ADR;
esta decisão não autoriza purge manual ou automático.

## Alternativas consideradas

- Ativar purge com base apenas em idade: rejeitado por não cobrir backups,
  dependências nem recuperação.
- Alterar `importance` a cada reinforce: rejeitado até que haja avaliação com
  casos reais.
- Tratar falha ou cobertura incompleta do grafo como grau zero: rejeitado, pois
  confundiria ausência de evidência com evidência de isolamento.
