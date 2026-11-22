import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export const AGENT_STATS_PATH = "/experimental/positronic/agent/stats"

export type AgentStatsScope = "agent-service" | "agent-container" | "server-process"
export type AgentStatsSource = "cgroup-v2" | "process-rss"

export type AgentStatsSnapshot = {
  schemaVersion: number
  observedAt: string
  generation: string
  scope: AgentStatsScope
  source: AgentStatsSource
  boundary: string
  metrics: {
    current?: number
    peak?: number
    anon?: number
    file?: number
    kernel?: number
    swapCurrent?: number
    swapPeak?: number
  }
  events: { high?: number; max?: number; oom?: number; oomKill?: number }
  pressure: { someAvg10?: number; fullAvg10?: number }
  reason?: string
}

export class AgentStatsRequestError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(messages[reason] ?? "Unable to read agent stats")
  }
}

const messages: Record<string, string> = {
  transport: "Unable to reach the server. Retrying",
  malformed: "The server returned an unreadable agent stats payload",
  unauthorized: "Authentication required for agent stats",
  forbidden: "This credential cannot read agent stats",
  missing: "This server does not expose agent stats",
  http: "Unable to read agent stats. Retrying",
}

export async function readAgentStats(api: TuiPluginApi, signal?: AbortSignal): Promise<AgentStatsSnapshot> {
  const response = await api.request(AGENT_STATS_PATH, signal ? { signal } : undefined).catch(() => {
    throw new AgentStatsRequestError(0, "transport")
  })
  if (!response.ok) {
    if (response.status === 401) throw new AgentStatsRequestError(401, "unauthorized")
    if (response.status === 403) throw new AgentStatsRequestError(403, "forbidden")
    if (response.status === 404) throw new AgentStatsRequestError(404, "missing")
    throw new AgentStatsRequestError(response.status, "http")
  }
  const body = (await response.json().catch(() => undefined)) as AgentStatsSnapshot | undefined
  if (!body || typeof body.generation !== "string" || typeof body.scope !== "string")
    throw new AgentStatsRequestError(0, "malformed")
  return body
}
