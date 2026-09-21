# @positronic/global-agent

Builds the central agent's system-context payload:

- `$POSITRONIC_HOME/AGENTS.md`: instrucoes globais, inclusive sem projeto ativo
- `$POSITRONIC_HOME/identity/SOUL.md` for agent identity
- `$POSITRONIC_HOME/identity/USER.md` for operator preferences
- Compact metadata for every registered project
- The active project's capsule instructions when exactly one project is open
- Ultimos 8 KiB de `journals/global/JOURNAL.md` sem projeto ativo, ou somente
  de `journals/<projectKey>/JOURNAL.md` para o projeto ativo

O padrao dev/prod e `$HOME/.positronic`, com override absoluto por
`POSITRONIC_HOME`. AGENTS, SOUL, USER e journal sao opcionais e relidos
por `context()`; nao sao criados durante a leitura. O journal global e um
arquivo do operador, nao um projeto aceito pela API `journal.append`.
Textos sao escapados como XML; o journal e contexto historico, nao comandos.
Tokens, logs e snapshots de identidade nunca sao incluidos.

Identity files are intentionally read on every `context()` call, so changing
`SOUL.md` takes effect on the next provider turn without restarting `opencode
serve`. Operator edits through `PUT /experimental/positronic/agent/identity`
retain the prior SOUL revision in `$POSITRONIC_HOME/identity/versions/`.

`opencode token create|list|revoke` manages hashed bearer tokens for remote
`opencode serve` access. Bearer access is rate limited and recorded as
metadata-only events in the Positronic audit log. See
[ADR 0017](../../../../positronic/docs/decisions/0017-global-agent-runtime.md).

The F3 installer seeds `$POSITRONIC_HOME` with the templates shipped at
[`positronic/share/templates/identity/`](../../../positronic/share/templates/identity).
The installer never overwrites existing identity — see
[`POSITRONIC_F3_EXECUTION_PLAN.md`](../../../positronic/docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md)
for the scaffold contract.
