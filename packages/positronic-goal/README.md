# @positronic/goal

Durable, evidence-gated goals for alternative-positronic sessions.

- One focused goal per OpenCode session
- Atomic JSON shards at `$POSITRONIC_HOME/goals/<sessionID>.json`
- Lifecycle: `active`, `paused`, `blocked`, `budget_limited`, `complete`
- Completion requires structured evidence
- Active goals produce bounded system-context payloads

The V2 runtime does not yet inject that payload or report model usage to the
goal store; both integrations are F1.8 work.

The design adapts MIT-licensed goal-plugin patterns from
[`prevalentWare/opencode-goal-plugin`](https://github.com/prevalentWare/opencode-goal-plugin)
and [`william-ricchiuti/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin).
