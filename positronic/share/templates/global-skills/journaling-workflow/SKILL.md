---
name: journaling-workflow
description: Compose a single durable campaign note at the end of a substantive campaign (decision, hypothesis, verification, blocker or handoff) using journal_request/journal_append. Three or more useful tool calls are a signal to evaluate, not an obligation to write. The skill never broadens grants and never equates LLM output with a verified fact.
---

# Compose a campaign journal note

This workflow ends a campaign with one durable, deduplicated journal note
when the outcome is material. A campaign is a goal/task group when one is
present, otherwise a server-owned execution episode bounded by the session.
The session id owns the campaign; do not invent a campaignId from another
session or from a different store.

Loading this skill does not enable any journal permission, grant access to
any project, or authorize a write. Authority comes from the active session,
the resolved target and the policy already granted to the agent. The journal
note preserves the operator or source text as data; the note `type` describes
who composed the content. `verified` is reserved for a real verification
event and is not awarded by a successful tool call.

## Decide whether to write

Three useful tool calls, used in combination, are a signal to *evaluate* a
note, not a rule that forces one. Material outcomes justify a note; routine
narration, simple questions and repeated exchanges do not. The minimal
criteria for a campaign note are:

- a decision, a revised hypothesis, a verification, a blocker or a handoff
  that another session or operator will need to recover; and
- at least one observable artefact (a command result, a file change, a
  generated artifact, an explicit operator answer, a recorded measurement).

If neither is present, do not append. Skip is an acceptable result; do not
create a note that explains why no note was created.

## Compose the note

Pick the resolved target and call `journal_request` once to obtain a signed
`requestId` for this campaign. Compose a single `Note.Content` with a
bounded body (`< 6 KiB`) covering:

1. The campaign boundary: session id, optional goal/task id, start and
   finish timestamps in ISO 8601 with offset.
2. The outcome as a single line: `Decision …`, `Verification …`, `Blocker …`,
   `Handoff …`, `Hypothesis revised …`. Do not split the outcome across
   several notes for the same campaign.
3. The reason and evidence, referencing the actual tool calls and their
   observable results; include source paths or identifiers and, when the
   source is operator-provided, the operator or session that supplied it.
4. The next concrete action, including ownership when it matters and the
   acceptance evidence that will close it.

The note `type` is the actor that composed the body (e.g.
`JournalEntry:Agent` for an agent-authored campaign). `tags` describe the
domain and the outcome class (`decision`, `verification`, `blocker`,
`handoff`, `hypothesis-revised`). Do not include `verified` in `tags`
without a real verification event; the tag is not a confidence claim.

## Dedup, idempotence, recover

The same `(campaignKey, outcome)` pair must produce at most one note. The
`campaignKey` is derived server-side from the active session id, the
optional goal/task id and the outcome line; the workflow does not fabricate
its own. Reuse the requestId returned by `journal_request` and call
`journal_append` with `ifAbsent: true` for a new campaign; use the exact
document revision from `journal_read` as `expectedRevision` for a follow-up
update.

If `journal_append` returns `committed: false` because a matching note
already exists, treat the campaign as already recorded and stop. If it
returns an uncertain result, call `journal_operation` with the requestId
to recover the committed noteId before retrying; a second `journal_request`
for the same uncertain write could duplicate a note. If the tool returns a
policy or authorization error, surface it to the operator and stop; do not
fallback to a global write, another target or a different principal.

## Skip and stop

A material skip (denied, unavailable, empty, repeated, or trivial) is
recorded as an operational outcome in the agent's response, not as a
journal note. The skill does not author explanations about its own
silence. A future session that needs the rationale re-derives it from
`memory-navigation-workflow` or the active project's journal, not from
this skill.

## Examples

- **Decision recorded:** After a single command sequence that picked one
  variant of three and recorded the rejection reasons, call
  `journal_request`, then `journal_append` once with the chosen variant,
  the criteria and the operator that signed off. Skip the intermediate
  narration.
- **Handoff recorded:** When the work pauses with a named owner and a
  deadline, append one `handoff` note covering outcome, evidence and the
  next action; do not append a second note when the next session resumes
  and confirms the handoff was acted on.
- **No note written:** A short Q&A exchange where the operator asked
  three clarifying questions and the agent answered them does not produce
  a campaign note. The conversation log is the record; the journal is
  not a transcript.

### Handles, conteúdo e recuperação (0026/0027)

Copie o `requestId` assinado completo, literalmente. Não decodifique,
reconstrua nem edite o token. Use o envelope
`{target, requestId, ifAbsent:true, input:{type, title?, description?, body}}`:
`body` pertence a `input`. Retry após timeout usa o mesmo handle **e o payload
idêntico**. Consulte `journal_operation` antes de nova intenção quando houver
incerteza; handle já vinculado a payload diferente produz
`conflict/idempotency-conflict`, token alterado produz
`invalid-input/request-id`. Um novo handle não corrige uma escrita anterior
cujo commit ainda é incerto.

Confira `contentAssessment` na mutação. `review-required` significa que a
nota foi persistida para revisão, mas é inelegível para Memory. `no-signal`
não verifica fatos. A regra limitada `journal-quality-v1` sinaliza poucos
caracteres Han isolados em prosa predominantemente latina, excluindo código,
URLs e citações reconhecidas; texto multilíngue legítimo ainda pode exigir
revisão. Não remova o idioma por conveniência nem invente o texto pretendido.
Corrija apenas com evidência; a resolução da revisão continua restrita ao
operador. `resolution=verified` em Memory significa proveniência resolvida,
`validity=valid` significa evidência ativa; nenhum deles verifica fatos.
