# ADR 0035 — Dream, memória e Journal

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

A composição de Dream, Memory e Journal depende de sessões upstream e evidências autorizadas.

## Decision

Manter implementação própria separada dos diffs de integração, sem mover dados ou ativar processamento.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `dream-memory`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/opencode/test/dream.test.ts`
- `packages/opencode/test/memory-tools-v2.test.ts`
- `packages/opencode/test/journal-tools-v2.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Manter como capability própria; remover diffs quando hooks de contexto, manutenção e tools cobrirem os contratos.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — Stage-2 (2026-11-02)

A cópia de geração restaura explicitamente modo 0700 nos diretórios e 0600 nos
arquivos antes de abrir leases. `fs.cp` em Bun 1.3.14 não preserva esses modos
consistentemente. Os guards privados continuam exigidos; não há chmod na origem
nem migração do HOME do operador. Evidência no plano Stage-2.
# Remediação 0026/0027 — 2026-11-05

Bill autorizou executar o plano de remediação 0026–0028. O Journal preserva
handles assinados e expõe apenas reason e códigos conhecidos nas tools V1/V2.
A avaliação `journal-quality-v1` sinaliza trechos Han isolados em prosa
predominantemente latina (body/description), excluindo código, URLs e
citações reconhecidas. Não valida idioma nem fatos: uma suspeita gera review
`unsupported/pending` no mesmo documento e intent atômico. Revisão nova suspeita
reabre o sinal; retry exato não duplica a nota. Resolê-lo continua sendo uma
operação autorizada de operador. Nenhuma migração histórica é implícita.

`resolution=verified` continua identificando proveniência resolvida, sem
alterar IDs persistidos; `validity=valid` indica evidência ativa. Nenhum dos
dois afirma correção factual. Notas pendentes ficam inelegíveis e o bridge
deve suprimir/retrair projeções anteriores pela identidade estável da fonte.
