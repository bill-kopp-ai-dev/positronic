# F3.4 — Skills registry (gerência local)

**Data:** 2026-10-19  
**Estado:** implementação concluída; testes não executados nesta rodada.

## Resultado

F3.4 mantém a gestão no `@positronic/skill-workshop` e não adiciona um
marketplace ou registry paralelo. Global Skills usam
`$POSITRONIC_HOME/global-skills/`; Local Skills usam
`<projectPath>/.positronic/skills/`. A raiz legada
`$POSITRONIC_HOME/skills/` continua disponível para leitura e descoberta,
mas agora é somente leitura também nos fluxos de aprovação:

- Editar uma skill encontrada apenas no legado cria uma proposta `create`
  que publica uma cópia na raiz canônica. A precedência de discovery mantém
  essa versão canônica ativa.
- Excluir uma skill encontrada apenas no legado retorna `conflict`; nenhum
  arquivo legado é removido e a operação não é apresentada como concluída.
- Propostas diretas `update`/`delete` sem destino canônico falham na aprovação
  e permanecem sem status `approved`.

Mutação Global continua protegida por acknowledgement no service layer.
Edição Local continua direta com `expectedMtime` para detecção de conflito.
Não foi criado `skill install`; skills autorais continuam no fluxo de staging
e revisão do Workshop. Descobrir `SKILL.md` não cria slash commands e não há
registry de aprovadas em `~/.config/alternative-positronic`.

## Referências de implementação

- [manage.ts](../../../source/opencode/packages/positronic-skill-workshop/src/manage.ts) escolhe o destino canônico para cópia de edição legada e recusa exclusão legada.
- [store.ts](../../../source/opencode/packages/positronic-skill-workshop/src/store.ts) limita mutações globais à raiz canônica e recusa delete sem destino.
- [protect.ts](../../../source/opencode/packages/positronic-skill-workshop/src/protect.ts) centraliza o acknowledgement Global.
- [positronic-skill.ts](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-skill.ts) expõe `skill list/show/create/edit/delete`; não implementa `skill install`.
- [command.test.ts](../../../source/opencode/packages/opencode/test/skill/command.test.ts) e [skills.test.ts](../../../source/opencode/packages/opencode/test/cli/acp/skills.test.ts) cobrem a separação entre skills descobertas e comandos humanos registrados.

## Verificação

Não executei testes nesta rodada. A expectativa existente que permitia mutar
o diretório legado foi atualizada em
[`protect.test.ts`](../../../source/opencode/packages/positronic-skill-workshop/test/protect.test.ts)
para exigir que propostas diretas de update/delete deixem o legado intacto.
As suítes relevantes para uma execução futura são `packages/positronic-skill-workshop`
e os testes focados de CLI, servidor e discovery em `packages/opencode`.
