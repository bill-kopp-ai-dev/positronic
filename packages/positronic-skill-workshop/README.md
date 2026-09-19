# @positronic/skill-workshop

`@positronic/skill-workshop` keeps agent-authored skills in an operator-controlled staging area before publishing them.

## Lifecycle

`propose` creates an immutable proposal directory at `$POSITRONIC_HOME/agents/<agentID>/workshop/<proposalID>/`. It contains `SKILL.md` and `proposal.json`. A proposal is `staged`, then transitions exactly once to `approved` or `rejected`.

Approval writes a new skill directory atomically. Global skills publish to `$POSITRONIC_HOME/skills/<name>/SKILL.md`; project skills publish to `<projectPath>/.positronic/skills/<name>/SKILL.md`. Existing destination directories are never replaced. If a prior approval published identical content but stopped before recording its status, retrying approval completes that status update.

The package only exposes an Effect service. A CLI or HTTP adapter must enforce the documented invokers: agents may propose; operators may list, inspect, approve, and reject.
