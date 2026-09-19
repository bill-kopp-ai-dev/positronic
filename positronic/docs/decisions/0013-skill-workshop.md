# ADR 0013 — Skills Workshop (`@positronic/skill-workshop`)

- **Status:** Accepted
- **Date:** 2026-09-19
- **Phase:** F2.2
- **Deciders:** operador + agente
- **Companions:** ADR 0003 (server mode), ADR 0004 (MCP isolation), ADR 0006 (operator-only actions)

## Context

Skills alteram o comportamento do agente e podem conter instrucoes ou scripts. A
descoberta upstream carrega skills diretamente do filesystem, portanto uma skill
gerada por agente nao pode ser publicada automaticamente no registry.

## Decision

`@positronic/skill-workshop` usa uma area de staging por agente:

```text
$POSITRONIC_HOME/agents/<agent-id>/workshop/<proposal-id>/
  proposal.json
  SKILL.md
```

O agente pode apenas propor uma skill validada com frontmatter cujo `name` bate
com o slug solicitado. O operador lista, inspeciona, aprova ou rejeita a
proposta. A aprovacao publica atomicamente para uma destas localizacoes:

```text
$POSITRONIC_HOME/skills/<name>/SKILL.md
<projectPath>/.positronic/skills/<name>/SKILL.md
```

O discovery upstream recebe somente esses diretorios aprovados para o projeto
atual. Propostas staged e rejeitadas nunca entram no system prompt.

## Consequences

- Skills geradas mantem material e decisao auditaveis no staging.
- Uma publicacao concorrente nao sobrescreve uma skill diferente ja aprovada.
- O operador mantem a autoridade sobre a ampliacao do comportamento do agente.

## Alternatives Considered

- Auto-promocao apos validacao sintatica: rejeitada, pois frontmatter valido nao
  torna uma instrucao segura ou apropriada.
- Registry somente global: rejeitada, pois skills especializadas devem poder
  permanecer no contexto de um projeto.
- Copiar skills para a configuracao upstream: rejeitada; os diretorios
  Positronic permitem lifecycle e ownership explicitos.

## References

- OpenCode `packages/opencode/src/skill/index.ts`
- Plano F2, secao F2.2
