# ADR 0045 — Documentação e assets incorporados

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

O fork também diverge em traduções e assets; omiti-los perderia alterações já entregues.

## Decision

Preservar todos os arquivos e catalogar hashes e patches. Geradores de capabilities precisam resolver os novos paths.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `documentation-assets`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `positronic/tests/fork-patched.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Migrar conteúdo próprio ao doc site de F4 quando apropriado; manter atribuição upstream.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — documentação das capacidades da TUI (2026-11-22)

A documentação de usuário das capacidades Positronic da TUI acompanha cada
feature plugin no seu próprio diretório, em `README.md`. O arquivo novo do
painel `/agent-stats` entra na família `documentation-assets` pelo critério
existente de extensão `.md` e é catalogado com o restante da documentação
incorporada.

## Adendo — entradas do Positronic (2026-11-25)

As entradas de contribuição e segurança passam a descrever o Positronic e o
fluxo de seu owner. `README.br.md` identifica seu conteúdo e comandos como
OpenCode e remete à entrada do produto. A origem dos arquivos e os patches
continuam auditáveis na família `documentation-assets`; a classificação das
demais traduções permanece no [Plano 14](../plans/closed/14-POSITRONIC_REPOSITORY_ORGANIZATION_PLAN.md).


## Adendo — navegação e vocabulário de sessão (2026-11-25)

O índice de planos e as instruções distinguem trabalho ativo, encerramento
administrativo e evidência datada. `CONTEXT.md` preserva os termos de sessão
V2 e explica as identidades de produto, release, base, pacotes e binário. O
catálogo mantém os diffs das fontes incorporadas; não há mudança de contratos.

## Adendo — identificação de referências herdadas (2026-11-25)

Os READMEs traduzidos mantêm os caminhos e identificam seu conteúdo como
OpenCode; os READMEs do starter e das superfícies herdadas esclarecem seu
escopo. Os READMEs TUI de Projects e Skills usam links portáveis para as
referências preservadas. Os arquivos incorporados e exclusivos do fork
continuam auditados pela família `documentation-assets`; as licenças e o mapa
de origem permanecem. Não há mudança de runtime ou publicação.

## Adendo — revisão do Plano 14

A revisão do Plano 14 corrigiu as âncoras da TUI de Projects e preservou o
atalho para o registro R9 no guia de testes, que usa os caminhos e o
lockfile do monorepo. A referência brasileira às
traduções aponta para a triagem concluída e as decisões ainda abertas.
