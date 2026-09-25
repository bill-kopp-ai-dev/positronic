# Issue 0004 — `/project-open` precisa ensinar o agente a usar `workdir=`, mas uma tool nova `project_run` foi rejeitada

| Campo | Valor |
| --- | --- |
| Status | **Decidido** (2026-09-25; parágrafo no `<env>` substitui a tool nova) |
| Severidade | Baixa (lacuna de descoberta, não bloqueante) |
| Componente | `packages/opencode/src/session/system.ts`, `packages/positronic-projects/src/registry.ts` |
| Aberto em | 2026-09-25 |
| Decidido em | `feat(opencode): expose project paths via active_project block + workdir guidance` ([481bd9712](https://github.com/bill-kopp-ai-dev/alternative-positronic/commit/481bd971284a78fba3ff7e29bed3e7026817a964) na `fork-tracking-main`), posteriormente endurecido por `chore(opencode): type opened() fallback` ([dc40feac1](https://github.com/bill-kopp-ai-dev/alternative-positronic/commit/dc40feac1a06a7e8bd27c33c271c1b0a6823520c)) e `fix(opencode): drop dead catch` ([c2bd82a71](https://github.com/bill-kopp-ai-dev/alternative-positronic/commit/c2bd82a712135debead3b466ff84fcdd611f4dae)). |
| Código relacionado | `experimental.positronic.project.tree` (linha 255), `project.file.read` (linha 268) e `project.file.write` (linha 279) em [`registry.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-projects/src/registry.ts) |

## TL;DR

Após análise da lacuna entre `/project-open` (que **apenas marca** o projeto como ativo, sem `chdir`) e os tools built-in (que **operam em `InstanceState.context.directory`**, não no projeto ativo), três caminhos foram propostos:

1. **Caminho 1 (escolhido):** injetar `Project root`, `Project capsule`, `Project journal` no `<env>` + bloco estruturado `<positronic_active_project>` + parágrafo curto (`Project scope tip`) ensinando `workdir=<Project root>` e as capabilities `experimental.positronic.project.file.read|write|tree` já existentes.
2. **Caminho 2 (rejeitado):** repaginar `InstanceState.context.directory` para herdar `Projects.Service.active()`. Quebra invariantes dos tools built-in, alto custo de compatibilidade.
3. **Caminho 3 (rejeitado):** criar uma tool nova `project_run` que faça `chdir` automático para o `projectRoot` do projeto ativo.

## Por que o caminho 3 (tool nova) foi rejeitado

A tool nova exigiria **duplicar a infraestrutura de subprocess**:

- `tool/shell.ts` tem ~640 linhas, das quais ~600 são de `ChildProcessSpawner` streaming + `handle.exitCode` + `stringStdout`/`stringStderr` + permission prompts + tree-sitter scan + truncate.
- Reusar `ShellTool` diretamente via `params.workdir` é o caminho certo, mas o `workdir` precisa ser **auto-injetado** pelo tool wrapper — caminho frágil em termos de fail-closed semantics (e.g., o que fazer quando `opened.length !== 1`?).
- Uma versão minimalista do `project_run` (sem permission prompts, sem tree-sitter) abriria um **buraco de segurança** ao tornar o `cwd` projeto-implícito sem a auditoria que `shell.ts` faz.

Combinado: implementar `project_run` bem feito custa o equivalente a portar `shell.ts`. Custaria ~600 linhas de código novo não-trivial num tool que **competiria** com `shell` sem trazer nova capability — só nova opinião de UX.

## O que foi escolhido em vez

`feat(opencode): expose project paths via active_project block + workdir guidance` (submódulo `fork-tracking-main`, commit 481bd9712). Mudança de **+33/-1 linhas** em [`system.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/system.ts):

- 3 linhas adicionais no `<env>` (`Project root`, `Project capsule`, `Project journal`) quando `opened.length === 1`.
- 1 bloco adjacente `<positronic_active_project>` com `<name>`, `<key>`, `<root>`, `<capsule>`, `<journal>`, `<trust>`, `<git>`, `<branch>`.
- 1 parágrafo `Project scope tip` ensinando o agente a preferir `workdir=<Project root>` e as capabilities `experimental.positronic.project.file.read|write|tree`.

Quando `opened.length !== 1`, nada disso é emitido, e o agente recebe a linha `Active project: (none open)` ou `(N open; disambiguate...)`.

## Quando reabrir

Se algum dos sinais a seguir aparecer, vale reconsiderar uma `project_run` real:

- Operador ou agente reclama que `workdir=Project root` em `bash` é verboso demais ou atrapalha a leitura do comando.
- `experimental.positronic.project.file.read` para arquivos grandes começar a falhar por timeout (i.e., a capacidade atual ficar pequena demais para o caso de uso).
- Aparecer um caso de uso novo onde `cd` automático **dentro de um comando composto** (`a && b && c`) seja necessário (hoje `workdir=` cobre **um comando só**, não compostos via `&&`).

Nesses casos, reabra a issue 0004 com evidências (logs do agente, comando falho) e meça o custo/benefício contra as ~600 LOC de duplicação parcial de `shell.ts`.

## Próximos passos (Fase 2)

- [ ] Se um dia implementar `project_run`, introduzir primeiro helper compartilhado em `packages/opencode/src/tool/shell.ts` (e.g., `runCommandInCwd(shell, cmd, cwd, env)`).
- [ ] Avaliar mover permission prompts e tree-sitter scan para uma API reutilizável que `shell` e `project_run` possam chamar em paralelo.
- [ ] Até lá, todos os fluxos de "rodar comando no projeto" continuam via `bash` com `workdir=` (parâmetro nativo do `ShellTool`, sem alterações).
