export const heartbeatPresets = [
  {
    id: "openclaw",
    title: "OpenClaw",
    shortcut: "o",
    everyMs: 1_800_000,
    prompt:
      "Read HEARTBEAT.md in POSITRONIC_HOME if present. " +
      "Use heartbeat_inspect to review host sessions and schedules, then address only explicitly pending global work. " +
      "If there is no action, reply HEARTBEAT_OK in this internal session.",
    description:
      "Periodic global review driven by HEARTBEAT.md; reports in the internal session.",
  },
  {
    id: "hermes-agent",
    title: "Hermes Agent",
    shortcut: "e",
    everyMs: 900_000,
    prompt:
      "Use heartbeat_inspect to review host sessions and schedules. " +
      "Surface confirmed stalled work or meaningful changes. Do not assume an unseen queue exists. " +
      "If there is no update, reply HEARTBEAT_OK in this internal session.",
    description: "Global triage of visible sessions and schedules.",
  },
] as const

export function presetHumanInterval(everyMs: number): string {
  if (everyMs % 60_000 === 0) return `${everyMs / 60_000}m`
  if (everyMs % 1_000 === 0) return `${everyMs / 1_000}s`
  return `${everyMs}ms`
}
