import { MemoryAccess } from "@/positronic/memory/access"
import { MemoryRecall } from "@/positronic/memory/recall"
import { DreamReview } from "@/positronic/memory/dream-review"
import { MemoryRuntime } from "@/positronic/memory/runtime"
import { Projects } from "@positronic/projects"
import { Journal } from "@positronic/journal"
import { JournalAccess } from "@/positronic/journal/access"
import { DreamJournal } from "@/positronic/journal/dream-journal"
import { JournalMaintenanceRuntime } from "@/positronic/journal/maintenance-runtime"
import { Goal } from "@positronic/goal"
import { Schedule } from "@positronic/schedule"
import { Heartbeat } from "@positronic/heartbeat"
import { Policy } from "@positronic/policy-hierarchy"
import { GlobalAgent, Tokens } from "@positronic/global-agent"
import { McpDocker } from "@positronic/mcp-docker"
import { SkillWorkshop } from "@positronic/skill-workshop"
import * as SkillManage from "@positronic/skill-workshop/manage"
import { Dream } from "@/dream"

export const positronicRuntimeNodes = [
  Projects.node,
  Journal.node,
  JournalAccess.node,
  DreamJournal.node,
  JournalMaintenanceRuntime.node,
  Goal.node,
  Schedule.node,
  Heartbeat.node,
  Policy.node,
  GlobalAgent.node,
  Tokens.node,
  McpDocker.node,
  SkillWorkshop.node,
  SkillManage.node,
  MemoryRuntime.node,
  Dream.node,
  MemoryAccess.node,
  DreamReview.node,
  MemoryRecall.node,
] as const
