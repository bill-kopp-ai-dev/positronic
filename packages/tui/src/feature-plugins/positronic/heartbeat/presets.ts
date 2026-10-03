export const heartbeatPresets = [
  {
    id: "openclaw",
    title: "OpenClaw",
    shortcut: "o",
    everyMs: 1_800_000,
    prompt:
      "Read ~/.positronic/HEARTBEAT.md (if present) and MEMORY.md. " +
      "If there is pending work, address the most urgent item. " +
      "If everything is on track, reply only with HEARTBEAT_OK.",
    description:
      "Periodic wake driven by HEARTBEAT.md; replies HEARTBEAT_OK when idle.",
  },
  {
    id: "hermes-agent",
    title: "Hermes Agent",
    shortcut: "e",
    everyMs: 900_000,
    prompt:
      "Review pending subagent runs and queued cron schedules for this session. " +
      "Surface any stalled tasks, rate-limit sleeps, or subagents without output in the last 30 minutes. " +
      "If everything is healthy, reply with HEARTBEAT_OK.",
    description: "Triage of pending subagents and queued schedules; surfaces stalled work.",
  },
] as const

export function presetHumanInterval(everyMs: number): string {
  if (everyMs % 60_000 === 0) return `${everyMs / 60_000}m`
  if (everyMs % 1_000 === 0) return `${everyMs / 1_000}s`
  return `${everyMs}ms`
}
