# Journal — J-3/J-4 e integração privada J-5

Data: 2026-10-14. Base: superproject `bf0daeb7`, fork `15ba189a`.
Autorização: executar J-3, J-4 e J-5 do [plano Journal v12](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md).

## Resultado e limites

J-3/J-4 estão verificados no estágio privado. J-5 tem integração das superfícies
existentes; seu aceite completo continua dependente de J-6/J-7/J-8/J-P4 e G2.
Não houve conversão nem escrita no HOME real, ativação de automação ou liberação
de produção.

Não implementar uma bridge fictícia para satisfazer o teste: o contrato vigente
declara Memory `pending`. Suporte/replay Graphify/SQLite, indisponibilidade da
bridge e leitura Global Agent com budget precisam dos respectivos épicos.

## Evidências

- `packages/positronic-journal/test/fixture/service.ts`: fixture descartável com
  HOME/projeto próprios, registry real e clock determinístico. Nenhum env global
  é necessário para habilitar a store. `Journal.make` encaminha opções confiáveis
  de composição; os defaults de produção continuam iguais.
- `test/service.test.ts`: cinco métodos legados por nome/key/path, conteúdo
  exato, filtros/referências, clock, falhas do registry e contrato v1 conhecido.
  OKF cobre as sete operações base, request/operation, CAS/arquivo, fronteira
  exata de 8 KiB UTF-8 incluindo metadata e bloqueio de bypass legado. Falha
  após persistência da operação declara commit com índice pendente; nova
  instância recupera e retry do mesmo handle não duplica a nota.
- Parser/store e seus testes de lock/crash/ACL continuam no pacote Journal;
  autoridade e autenticidade de transporte são verificadas nas suítes HTTP e
  tools do host. A limitação histórica `JournalError.reason = io` do v1 foi
  preservada e identificada. O caminho novo distingue 404 e 500.
- `packages/opencode/test/cli/positronic-journal-integration.test.ts`: servidor
  real autenticado, projeto criado pela CLI, sessão real, provider local
  determinístico e tools reais. O provider só escolhe as chamadas e usa o handle
  retornado pela tool; não escreve arquivo nem injeta principal na store.
  Policy concede somente read/provenance/append do Journal; config bloqueia
  outras tools. Porta `0` só aparece no bind; clientes usam a URL publicada.
- A mesma nota é conferida na resposta de commit, documento canônico, SHA-256,
  revisão/content do SQLite, HTTP, CLI em subprocesso e adaptador composto. Duas
  sessões criam duas notas no projeto; cursor e leitura sobrevivem a restart.
  Revogar provenance bloqueia detalhe e cursor antigo sem revelar conteúdo.
- `packages/tui/test/feature-plugins/positronic/journal-route.test.tsx`: renderer
  terminal valida precedência do slash, preview com contrato do adaptador e
  erro 404 sem preservar texto anterior. Essa prova usa API de teste; o preview
  integrado ao piloto convertido continua no aceite G2.

Os testes com provider determinístico provam wiring e persistência, não a
qualidade semântica nem a adesão universal de um LLM ao template.

## Contratos e decisões

A fundação existente na ADR 0023 não exigiu novo número. ADR 0008 agora
identifica explicitamente os pontos parcialmente superados; ADR 0005 distingue
layout histórico, bundle, estado operacional, backups e ownership das tabelas.
ADR 0022 mantém `Origin.file` reservado e delimita J-P4/J-7. O índice corrige o
próximo ID livre para 0024, sujeito a nova conferência no momento da criação.
J-P3/J-P4/J-P5 e políticas posteriores de retenção/purge não foram aprovados por
uma atualização de documentação.

Capabilities são geradas das tags do código: sete operações OKF base e duas
auxiliares, permissões de escrita agent-only e legado interno temporário.
O gerador registra status privado, autoridade `JournalAccess`, limite do
adaptador, `pending` de Memory e referência real à ADR 0023. Não foram anunciados
endpoints de manutenção que ainda não existem.

## Verificação executada

| Diretório | Comando | Resultado |
|---|---|---|
| `source/opencode/packages/positronic-journal` | `bun test --timeout 30000` | 79 pass, 0 fail; 229 assertions |
| `source/opencode/packages/opencode` | `bun test test/f1-v2-integration.test.ts test/server/httpapi-positronic-journal.test.ts test/journal-tools-v2.test.ts test/cli/positronic-journal.test.ts test/cli/positronic-journal-integration.test.ts` | 18 pass, 0 fail; 105 assertions |
| `source/opencode/packages/tui` | `bun test test/feature-plugins/positronic/journal-route.test.tsx` | 2 pass, 0 fail; 9 assertions |
| `source/opencode/packages/tui` | `bun test test/feature-plugins/positronic/` | 339 pass, 1 fail; 44 snapshots, 1176 assertions |
| raiz | `./positronic/scripts/positronic-typecheck.sh` | 13 pacotes aprovados |
| `source/opencode` | `bun run docs:capabilities` e `bun run docs:capabilities:check` | geração e guard aprovados |
| ambos os repositórios | `git diff --check` | aprovado |

Bun disponível: 1.4.2; o projeto declara 1.3.14. Os testes HTTP reais precisaram
executar fora do sandbox, que recusou bind com `EPERM`; usaram apenas loopback e
fixtures temporárias. Não há script `check:arch` neste checkout. Nenhuma API
pública Protocol/HttpApi foi alterada nesta execução, portanto não houve nova
geração do Client.

A falha TUI é `schedule detail shows stale approval and the reauthorization
step`: espera a string `positronic schedule authorize mail`, enquanto a view
mostra orientação genérica para reautorizar pela CLI. Foi reproduzida com
`bun test test/feature-plugins/positronic/schedule-workshop.test.tsx` (12 pass,
1 fail). Teste e implementação Schedule não têm diff em relação ao HEAD.
A mesma falha já consta no [relatório MG6](./POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md).
Não é nova regressão Journal, mas a suíte ampla continua sem aprovação integral.

## Aceite ainda necessário

1. J-6/J-7/J-P4: provider de contexto autorizado com budget; identidade/grants
   `file`; projeção/retratação/replay Memory nos dois backends, incluindo falhas.
2. J-8/G2: piloto de conversão manual e preview usando o adaptador real contra
   o bundle convertido, com ensaio de rollback.
3. J-18/G5: leitura completa na nova TUI, sem antecipar dependência circular.

J-5.5 no plano mantém esses critérios desmarcados. O plano completo continua em
execução; a integração privada não constitui aceite de G2.
