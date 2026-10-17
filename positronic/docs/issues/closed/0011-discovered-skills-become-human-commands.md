# Issue 0011 - Skills descobertas viram comandos humanos automaticamente

| Campo | Valor |
|---|---|
| Status | Corrigida; validacao registrada no plano de execucao |
| Severidade | Media - acoplamento indesejado entre conhecimento operacional do agente e interface humana |
| Aberto em | 2026-10-12 |
| Projeto | alternative-positronic |
| Componente | `source/opencode/packages/opencode/src/command/index.ts`, descoberta de skills e consumidores da listagem de comandos |
| Origem | Revisao conjunta dos planos Memory Navigator e memory-navigation-workflow |

## Problema confirmado

O registro de comandos percorre `skill.all()` e cria, para cada skill sem
colisao com um comando existente, uma entrada com `source: "skill"`.
O nome e o conteudo de SKILL.md passam a compor um comando invocavel:
instalar uma skill muda a interface humana mesmo sem registro explicito.

Evidencia estatica em
[command/index.ts](../../../source/opencode/packages/opencode/src/command/index.ts):

```typescript
for (const item of yield* skill.all()) {
  if (commands[item.name]) continue
  // O corpo atual cria commands[item.name] com source: "skill".
}
```

Nao foi executado smoke de interface nesta abertura. A conversao e confirmada
pela leitura do codigo; a lista completa de consumidores precisa ser auditada
durante a correcao.

## Comportamento esperado

Descoberta de skills e registro de comandos humanos sao responsabilidades
independentes:

- Skills globais, locais, externas e aprovadas continuam descobertas e
  disponiveis ao agente pelas interfaces de listagem e carregamento autorizadas.
- Descobrir/instalar/aprovar uma skill nao cria automaticamente slash command,
  item de autocomplete ou comando de paleta.
- Comandos humanos existem por registro explicito: builtins, configuracao
  aprovada, plugins ou outras superficies intencionais.
- Um comando explicitamente registrado pode carregar uma skill, mas sua
  existencia nao e inferida da existencia do arquivo SKILL.md.
- Nao resolver apenas para memory-navigation-workflow nem criar um opt-out
  cujo default mantenha o comportamento indesejado para outras skills.
- Nao remover funcionalidades intencionais de gestao, como skill-list,
  skill-show, skill-create, skill-edit ou skill-delete.

Mudanca de compatibilidade intencional: antigos slash commands originados
somente da descoberta deixam de existir. Documentar alternativas de uso pelo
agente e registro explicito quando houver necessidade humana real.

## Reproducao a implementar em fixture

1. Instalar uma skill valida de nome exclusivo em HOME/projeto temporario.
2. Confirmar que Skill.Service a descobre.
3. Consultar Command.Service e verificar entrada de mesmo nome no baseline.
4. Apos a correcao, confirmar ausencia dessa entrada e carregamento pela tool
   `skill`, respeitando autorizacao.
5. Registrar um comando explicito e confirmar que permanece invocavel.

## Escopo de correcao

1. Auditar conversao em Command.Service e todos os consumidores HTTP/TUI/ACP
   que possam sintetizar comandos humanos diretamente da descoberta.
2. Remover a promocao automatica de skill para comando humano.
3. Preservar descoberta, descricao disponivel ao modelo, carregamento por
   nome, diretorios aprovados, proveniencia e permissoes.
4. Revisar schema `source`, fixtures e testes afetados sem remover valores
   publicos indiscriminadamente; decidir compatibilidade pelo uso real.
5. Auditar workflows embutidos e comandos explicitos de projeto/skills.
   Nao quebrar project-bootstrap ou skill-creator por remover a conversao.
6. Documentar a mudanca de comportamento e atualizar ADR de skills se necessario.

Nao alterar storage Memory/Dream, conteudo da nova skill ou AGENTS neste fix.
Nao sobrescrever skills instaladas nem exigir novo frontmatter para manter
skills existentes disponiveis ao agente.

## Testes e criterios de aceite

- [ ] Skills globais e locais continuam descobertas e carregaveis.
- [ ] Skills externas/aprovadas seguem as mesmas regras de descoberta.
- [ ] Nenhuma skill vira comando humano apenas por ter sido descoberta.
- [ ] Comandos explicitamente registrados continuam disponiveis.
- [ ] Colisao de nomes nao altera o conteudo de comando explicito.
- [ ] Permissao negada nao pode ser contornada por caminho alternativo novo.
- [ ] Autocomplete/paleta/listagem HTTP/ACP nao reintroduzem a conversao.
- [ ] Bootstrap e gestao de skills passam nos testes de regressao.
- [ ] Smoke real confirma ausencia do slash de uma skill e carga pelo agente.
- [ ] Documentacao informa a quebra de compatibilidade intencional.

Executar em `source/opencode/packages/opencode`:

```bash
bun run typecheck
bun test test/skill/skill.test.ts test/skill/discovery.test.ts test/tool/skill.test.ts
```

Localizar e executar tambem suites de commands, HTTP/ACP e TUI afetadas.
Acrescentar teste determinista da separacao descoberta/registro; os comandos
acima sozinhos nao certificam todos os consumidores.

## Dependencias dos planos

- [Memory Navigator](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).
- [Workflow skill](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md).

Esses planos passam a assumir o contrato corrigido como pre-requisito.
Isso nao significa que a issue esteja resolvida hoje: antes de executar os
gates pertinentes, exigir evidencia de correcao e testes desta issue.
A implementacao e seu custo sao separados dos planos de memoria.

## Historico

| Data | Evento |
|---|---|
| 2026-10-12 | Issue aberta e contrato esperado definido; nenhum codigo modificado. |
| 2026-10-12 | Removida a promocao automatica no registro central e no ACP. Regressao deterministica, HTTP real e ACP real aprovados; typecheck/documentacao aprovados. Sete casos de CLI de gestao falharam por fixtures globais ausentes; smoke de agente via tool permanece pendente. Ver [plano de execucao](../plans/closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md). |

O smoke completo de agente permanece pendente.
