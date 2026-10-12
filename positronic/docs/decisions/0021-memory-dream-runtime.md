# ADR 0021 — Memory contextual, Dream durável e recall opcional

- **Status:** Accepted
- **Date:** 2026-10-12
- **Phase:** fechamento F2.3/F2.4/F2.5
- **Deciders:** operador (solicitação de execução do plano) + agente
- **Complements:** ADRs 0013, 0014, 0015, 0016

A solicitação do operador autoriza executar o plano Memory + Dream de 2026-10-12,
incluindo suas mudanças de contrato. Esta decisão precede as alterações de runtime.

Memory usa `MemoryRef = {context, id}`. Revisões são tokens opacos persistidos por
mutação; dados v1 têm revisão determinística até a primeira escrita. CAS é
verificado dentro do lock/transação. Criação pública exige `ifAbsent`; atualização
e exclusão exigem `expectedRevision`. Arestas permanecem no contexto da origem.
Busca lexical literal normaliza acentos e exige todos os termos; a ordem é
updatedAt descendente e ID ascendente. `kinds: []` não retorna nós. Cursores são
vinculados ao contexto, filtros e snapshot e falham após mutação.

O backend é escolhido pela configuração global no startup, sem failover. Graphify
continua default; SQLite é explícito. Adapters pertencem ao escopo do processo.
Configuração inválida impede escrita, com diagnóstico, sem afetar a política de
fallback de configuração das demais features.

Dream usa schema v2, runID e coordenação por HOME entre processos. Checkpoints
identificam projeto, sessão e fingerprint. Planos de escrita precedem efeitos;
retries usam o plano persistido. Workshop aceita chave idempotente opcional:
mesma chave/payload retorna a proposta anterior; divergência gera conflito.
Contadores medem evidências únicas. Migração conserva dados v1 como legado sem
revisão verificada, sem inventar histórico ou produzir propostas novas.
Intervenções humanas são protegidas por CAS e supressões individuais duráveis.
Resultado terminal é success/partial/failed/cancelled, com degraded independente.

Explorer continua somente leitura. TUI acessa o servidor autenticado para todas
as views; edição usa Memory. Subgrafo contextual possui no máximo 15 nós/20
arestas, com layout puro em células separado do renderer e fallback de lista.

Substituímos a proibição absoluta de recall implícito da ADR 0016 por recall
lexical opcional, desligado por default e ativado explicitamente no HOME. O
conteúdo é referência não confiável, serializado e limitado, nunca política.
Contexto deriva da sessão; deny aplica a leitura, proveniência e diagnóstico.
Tools não escolhem livremente projetos e não expõem exclusão ou Dream run.
Mutações globais e destrutivas requerem acknowledgement contextual validado no
servidor. Audit registra metadados, sem conteúdo ou transcripts. A política
permissiva não promete impedir um agente com shell de invocar a CLI.

Os gates e evidências permanecem no plano; aceitar esta decisão não declara
implementação, testes, smokes ou fechamento concluídos. Não autoriza commit/push.
