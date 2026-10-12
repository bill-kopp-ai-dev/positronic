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
$POSITRONIC_HOME/global-skills/<name>/SKILL.md
<projectPath>/.positronic/skills/<name>/SKILL.md
```

O diretório global canônico é criado no bootstrap com modo `0o700`. O caminho
legado `$POSITRONIC_HOME/skills/` continua sendo lido para compatibilidade,
mas nenhuma publicação nova é escrita nele; o caminho canônico vence em caso
de colisão. O discovery upstream recebe somente esses diretórios aprovados para
o projeto atual. Propostas staged e rejeitadas nunca entram no system prompt.

## Vocabulary

O namespace de capability permanece `experimental.positronic.skill.workshop.*`:
o workshop é o sistema de revisão e a skill é o objeto revisado. A UX usa
`skill-workshop` na CLI e TUI; `workshop` permanece como alias deprecado por
uma versão. Uma skill de escopo `global` é exibida como **Global Skill** e uma
skill de escopo persistido `project` é exibida como **Local Skill**.

## Human-initiated creation

`/skill-workshop:request [global|local] [name]` carrega a meta-skill
empacotada `skill-creator` na sessão corrente. Ela orienta o agente a validar
o frontmatter e usar `skill.workshop.propose`; não cria uma sessão implícita e
não concede publicação direta. Toda skill, inclusive uma escrita com a
meta-skill, permanece staged até a aprovação explícita do operador.

## Skill format and meta-skill

O asset read-only
`packages/positronic-skill-workshop/assets/skill-creator/SKILL.md` usa o mesmo
formato v1 exigido das propostas: frontmatter YAML inicial, `name` slug
correspondente e descrição. Seu teste de sanidade usa o validador do workshop,
evitando divergência entre o que ela ensina e o que o serviço aceita.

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

## Complemento de 2026-10-12

A [ADR 0021](./0021-memory-dream-runtime.md) define as revisões contextuais,
idempotência do staging, worker Dream v2, TUI via servidor e recall opcional
autorizados no plano Memory + Dream. Prevalece nos contratos que complementa.
