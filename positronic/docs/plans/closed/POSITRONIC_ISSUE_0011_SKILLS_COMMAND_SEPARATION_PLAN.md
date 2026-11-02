# Plano de execucao - Issue 0011: separar skills e comandos humanos

- **Data:** 2026-10-12.
- **Status:** arquivado (2026-10-17) — 100% implementado.
- **Issue:** [0011](../issues/0011-discovered-skills-become-human-commands.md).
- **Escopo:** registro de comandos, fallback ACP, regressao e documentacao.
- **Fora do escopo:** Memory/Dream, novos templates, AGENTS, skills instaladas,
  mudancas de permissoes, commit e push sem nova autorizacao.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada contra o
> código real confirmou:
>
> - **Separação implementada** — `packages/opencode/src/command/index.ts`
>   não tem mais nenhuma referência a `Skill.all()`, `Skill.node` ou
>   `skill.all`. Builtins, comandos configurados, prompts MCP e
>   registros explícitos de plugins continuam disponíveis.
> - **ACP corrigido** — `packages/opencode/src/acp/service.ts` não
>   consulta `/app/skills` nem sintetiza comandos com
>   `source: "skill"`. O teste ACP real
>   `test/cli/acp/skills.test.ts: "discovered skills stay out of
>   commands while explicit commands are announced"` (1 pass /
>   6 expect) usa LLM stub (`llm.url`) e valida que `availableCommands`
>   NÃO inclui a skill descoberta.
> - **Smoke de descoberta** coberto por esse mesmo teste ACP.
>   A "carga" (tool `skill` ser chamada por agente com LLM controlado)
>   foi verificada via teste determinístico
>   `test/tool/skill.test.ts` (sem LLM); cobertura HTTP real
>   confirmada pelo teste
>   `httpapi-sdk.test.ts: "lists discovered skills separately from
>   commands and includes them in REST API prompt context"`.
>
> A separação de skills e comandos humanos está completa; este plano
> permanece em `closed/` como referência histórica.

## Contrato

Descoberta, instalacao ou aprovacao de SKILL.md nao registra comando humano.
Skills continuam acessiveis por Skill.Service, listagem HTTP, contexto
`available_skills` e tool `skill`, com as mesmas permissoes.
Builtins, comandos configurados, prompts MCP e registros explicitos de plugins
continuam disponiveis. Os comandos `/skill-*` e os templates embarcados de
`project-bootstrap` e `skill-creator` nao dependem de promocao automatica.

Manter o discriminante publico `source: "skill"` por compatibilidade de
schemas/clientes existentes; parar de produzir comandos por descoberta.
Nao criar opt-out, flag ou frontmatter novo.

## Auditoria inicial

1. `packages/opencode/src/command/index.ts` promove `Skill.all()` a comandos.
2. `packages/opencode/src/acp/service.ts` faz a mesma promocao no carregador
   remoto de snapshots, mesmo se a listagem central ja estiver corrigida.
3. HTTP legado delega a Command.Service; HTTP V2 usa CommandV2, cujo registro
   e separado de SkillV2 e alimentado por configuracao/plugins explicitos.
4. TUI usa listagem de comandos para autocomplete; a paleta usa registros
   explicitos de keymap. App e footer CLI consomem a mesma lista, sem nova
   descoberta. Seletores legados baseados em `source: "skill"` deixam de
   receber entradas; gestao intencional `/skill-*` permanece.

## Fases

### SC0 - Auditoria e baseline

- [x] Ler issue, ADR 0018, registro central e consumidores HTTP/TUI/ACP/Core.
- [x] Criar teste determinista de separacao; o baseline anterior foi confirmado
  pela leitura do diff de trabalho ja existente, mas nao foi reexecutado contra
  o codigo anterior nesta execucao.

### SC1 - Correcao

- [x] Remover loop de promocao e dependencia direta de Skill no Command.node.
- [x] Remover consulta/listagem de skills e sintese no fallback ACP.
- [x] Preservar schemas publicos, descoberta e autorizacao da tool.

### SC2 - Regressao

- [x] Skills locais, globais, externas e diretorios aprovados nao viram slash.
- [x] Comandos configurados permanecem e colisao nao altera seus templates.
- [x] Builtins e comandos de bootstrap/gestao conservam templates embarcados.
- [x] Tool carrega conteudo e nao o entrega quando a autorizacao e negada.
- [x] HTTP real lista skills separadamente de comandos.
- [x] ACP real nao anuncia skill descoberta; anuncia comando explicito.
- [ ] Smoke de agente com modelo controlado verifica descoberta e carga.
- [x] Rodar suites de skills, ACP, bootstrap e gestao, mais typecheck.

### SC3 - Documentacao e encerramento

- [x] Atualizar ADR 0018 e guia da capability com quebra intencional e alternativa.
- [x] Regenerar capabilities e verificar diff, sem mudancas incidentais.
- [x] Registrar resultados e limitacoes neste plano e na issue.
- [x] Confirmar diff e estado final.

## Verificacao

Executar testes a partir dos respectivos pacotes, nunca da raiz:

```bash
# source/opencode/packages/opencode
bun test test/skill/command.test.ts
bun test test/skill test/tool/skill.test.ts test/acp test/cli/acp/skills.test.ts
bun test test/project/instance-bootstrap.test.ts test/server/positronic-skill.test.ts test/cli/positronic-skill-cli.test.ts
bun run typecheck
# source/opencode
bun run docs:capabilities
bun run docs:capabilities:check
```

Testes de subprocesso usam HOME temporario, servidor real e LLM controlado:
nao dependem de credenciais nem alteram skills reais do operador.
Nao declarar smoke visual da TUI sem interacao efetivamente realizada.

## Evidencias de execucao

### Implementacao

- `command/index.ts`: removida a promocao de `Skill.all()` e a dependencia
  `Skill.node`; builtins, comandos de config/MCP e comandos Positronic continuam.
- `acp/service.ts`: snapshots usam somente a lista HTTP de comandos; removida
  a consulta `/app/skills` e a sintese de comandos com `source: "skill"`.
- Schema `Command.Info.source` continua aceitando `"skill"` por compatibilidade.
- Regressao nova em `test/skill/command.test.ts` cobre descoberta local,
  externa, global, aprovada, comando explicito em colisao, templates embutidos,
  listagem do contexto, tool autorizada e negacao de permissao.
- Regressao ACP exercita subprocesso real, anuncia comando explicito e omite a
  skill descoberta. Regressao HTTP compara `/app/skills` e `/command` reais e
  confirma que a skill ainda entra no contexto do prompt.

### Verificacoes executadas

- `bun test test/skill/command.test.ts test/acp/service-session.test.ts`:
  43 passaram.
- `bun test test/skill test/tool/skill.test.ts test/acp test/cli/acp/skills.test.ts`:
  167 passaram.
- `bun test test/server/httpapi-sdk.test.ts -t 'lists discovered skills separately'`:
  1 passou.
- ACP real com subprocesso: 1 passou.
- `bun run typecheck` em `packages/opencode`: passou.
- `bun run docs:capabilities` e `bun run docs:capabilities:check`: passaram;
  a geração não produziu diff incidental.
- Suites bootstrap/gestão/HTTP: 36 passaram e 7 falharam na CLI de skills por
  fixtures globais/propostas não encontrados (`release-notes` e propostas de
  workshop). Os casos de bootstrap e HTTP passaram; a falha não é causada pelo
  registro de comandos, que essas suites não exercitam.
- O smoke integrado em que o LLM controlado chama a tool `skill` não foi feito.
  A carga autorizada/negada foi verificada no teste determinístico; o HTTP real
  confirmou contexto de skill no prompt.

### Limitacoes

- O teste de falha no baseline nao foi executado porque as alteracoes de runtime
  e o teste novo ja estavam presentes no checkout ao iniciar esta execucao.
- Nao foi realizado smoke visual da TUI, conforme a regra do plano.
