export const heartbeatPresets = [
  {
    id: "openclaw",
    title: "OpenClaw",
    shortcut: "o",
    everyMs: 1_800_000,
    prompt: 'Review the current session for explicitly pending work. If ~/.positronic/HEARTBEAT.md exists and is accessible, use it as an optional checklist. Verify any relevant status before acting. Report meaningful progress or a concrete blocker; otherwise reply "No action needed." Do not invent tasks from old conversation.',
    description: "Review explicit work and an optional checklist.",
  },
  {
    id: "hermes-agent",
    title: "Hermes Agent",
    shortcut: "e",
    everyMs: 900_000,
    prompt: 'Review work explicitly pending in this session. If active subagent runs or scheduled tasks are visible through available tools, check their status and report confirmed stalls, failures, or meaningful changes. Do not assume a queue or create new work. If there is no update, reply "No updates."',
    description: "Check visible pending work in this session.",
  },
] as const

export function presetHumanInterval(everyMs: number): string {
  if (everyMs % 60_000 === 0) return `${everyMs / 60_000}m`
  if (everyMs % 1_000 === 0) return `${everyMs / 1_000}s`
  return `${everyMs}ms`
}
