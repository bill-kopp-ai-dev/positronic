import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import path from "path"
import { InstanceState } from "@/effect/instance-state"
import { EffectBridge } from "@/effect/bridge"
import type { InstanceContext } from "@/project/instance-context"
import { Effect, Layer, Context, Schema } from "effect"
import { Config } from "@/config/config"
import { MCP } from "../mcp"
import { Skill } from "../skill"
import PROMPT_INITIALIZE from "./template/initialize.txt"
import PROMPT_REVIEW from "./template/review.txt"
import PROMPT_POSITRONIC_PROJECTS from "./template/positronic/projects.txt"
import PROMPT_POSITRONIC_PROJECTS_NAVIGATOR from "./template/positronic/projects-navigator.txt"
import PROMPT_POSITRONIC_PROJECTS_LIST from "./template/positronic/projects-list.txt"
import PROMPT_POSITRONIC_PROJECT_OPEN from "./template/positronic/project-open.txt"
import PROMPT_POSITRONIC_PROJECT_CLOSE from "./template/positronic/project-close.txt"
import PROMPT_POSITRONIC_PROJECT_CREATE from "./template/positronic/project-create.txt"
import PROMPT_POSITRONIC_PROJECT_DELETE from "./template/positronic/project-delete.txt"
import PROMPT_POSITRONIC_PROJECT_CLONE from "./template/positronic/projects-clone.txt"
import PROMPT_POSITRONIC_JOURNAL from "./template/positronic/journal.txt"
import PROMPT_POSITRONIC_JOURNAL_ADD from "./template/positronic/journal-add.txt"
import PROMPT_POSITRONIC_GOAL from "./template/positronic/goal.txt"
import PROMPT_POSITRONIC_SCHEDULE_ADD from "./template/positronic/schedule-add.txt"
import PROMPT_POSITRONIC_SCHEDULE_LIST from "./template/positronic/schedule-list.txt"
import PROMPT_POSITRONIC_SCHEDULE_PAUSE from "./template/positronic/schedule-pause.txt"
import PROMPT_POSITRONIC_SCHEDULE from "./template/positronic/schedule.txt"
import PROMPT_POSITRONIC_AGENT from "./template/positronic/agent.txt"
import PROMPT_POSITRONIC_SKILL_WORKSHOP from "./template/positronic/skill-workshop.txt"
import PROMPT_POSITRONIC_SKILL_WORKSHOP_REQUEST from "./template/positronic/skill-workshop-request.txt"
import PROMPT_POSITRONIC_SKILL_LIST from "./template/positronic/skill-list.txt"
import PROMPT_POSITRONIC_SKILL_SHOW from "./template/positronic/skill-show.txt"
import PROMPT_POSITRONIC_SKILL_CREATE from "./template/positronic/skill-create.txt"
import PROMPT_POSITRONIC_SKILL_EDIT from "./template/positronic/skill-edit.txt"
import PROMPT_POSITRONIC_SKILL_DELETE from "./template/positronic/skill-delete.txt"
import PROMPT_POSITRONIC_WORKSHOP from "./template/positronic/workshop.txt"
import { SKILL_CREATOR_CONTENT, SKILL_PROJECT_BOOTSTRAP_CONTENT } from "@positronic/skill-workshop"
import { LegacyEvent } from "@opencode-ai/schema/legacy-event"

type State = {
  commands: Record<string, Info>
}

export const Event = {
  Executed: LegacyEvent.CommandExecuted,
}

export const Info = Schema.Struct({
  name: Schema.String,
  description: Schema.optional(Schema.String),
  agent: Schema.optional(Schema.String),
  model: Schema.optional(Schema.String),
  source: Schema.optional(Schema.Literals(["command", "mcp", "skill"])),
  // Some command templates are lazy promises from MCP prompt resolution.
  template: Schema.Unknown,
  subtask: Schema.optional(Schema.Boolean),
  hints: Schema.Array(Schema.String),
}).annotate({ identifier: "Command" })

export type Info = Omit<Schema.Schema.Type<typeof Info>, "template"> & { template: Promise<string> | string }

export function hints(template: string) {
  const result: string[] = []
  const numbered = template.match(/\$\d+/g)
  if (numbered) {
    for (const match of [...new Set(numbered)].sort()) result.push(match)
  }
  if (template.includes("$ARGUMENTS")) result.push("$ARGUMENTS")
  return result
}

export const Default = {
  INIT: "init",
  REVIEW: "review",
} as const

export const Positronic = {
  PROJECTS: "projects",
  PROJECTS_NAVIGATOR: "projects-navigator",
  PROJECTS_LIST: "projects-list",
  PROJECT_OPEN: "project-open",
  PROJECT_CLOSE: "project-close",
  PROJECT_DELETE: "project-delete",
  PROJECT_CREATE: "project-create",
  PROJECT_CLONE: "projects-clone",
  JOURNAL: "journal",
  JOURNAL_ADD: "journal-add",
  GOAL: "goal",
  SCHEDULE_ADD: "schedule-add",
  SCHEDULE: "schedule",
  SCHEDULE_LIST: "schedule-list",
  SCHEDULE_PAUSE: "schedule-pause",
  AGENT: "agent",
  SKILL_WORKSHOP: "skill-workshop",
  SKILL_WORKSHOP_REQUEST: "skill-workshop:request",
  SKILL_LIST: "skill-list",
  SKILL_SHOW: "skill-show",
  SKILL_CREATE: "skill-create",
  SKILL_EDIT: "skill-edit",
  SKILL_DELETE: "skill-delete",
  WORKSHOP: "workshop",
} as const

export interface Interface {
  readonly get: (name: string) => Effect.Effect<Info | undefined>
  readonly list: () => Effect.Effect<Info[]>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/Command") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const config = yield* Config.Service
    const mcp = yield* MCP.Service
    const skill = yield* Skill.Service

    const init = Effect.fn("Command.state")(function* (ctx: InstanceContext) {
      const cfg = yield* config.get()
      const bridge = yield* EffectBridge.make()
      const commands: Record<string, Info> = {}

      commands[Default.INIT] = {
        name: Default.INIT,
        description: "guided AGENTS.md setup",
        source: "command",
        get template() {
          return PROMPT_INITIALIZE.replace("${path}", ctx.worktree)
        },
        hints: hints(PROMPT_INITIALIZE),
      }
      commands[Default.REVIEW] = {
        name: Default.REVIEW,
        description: "review changes [commit|branch|pr], defaults to uncommitted",
        source: "command",
        get template() {
          return PROMPT_REVIEW.replace("${path}", ctx.worktree)
        },
        subtask: true,
        hints: hints(PROMPT_REVIEW),
      }

      for (const [name, command] of Object.entries(cfg.command ?? {})) {
        commands[name] = {
          name,
          agent: command.agent,
          model: command.model,
          description: command.description,
          source: "command",
          get template() {
            return command.template
          },
          subtask: command.subtask,
          hints: hints(command.template),
        }
      }

      for (const [name, prompt] of Object.entries(yield* mcp.prompts())) {
        commands[name] = {
          name,
          source: "mcp",
          description: prompt.description,
          get template() {
            return bridge.promise(
              mcp
                .getPrompt(
                  prompt.client,
                  prompt.name,
                  prompt.arguments
                    ? Object.fromEntries(prompt.arguments.map((argument, i) => [argument.name, `$${i + 1}`]))
                    : {},
                )
                .pipe(
                  Effect.map(
                    (template) =>
                      template?.messages
                        .map((message) => (message.content.type === "text" ? message.content.text : ""))
                        .join("\n") || "",
                  ),
                ),
            )
          },
          hints: prompt.arguments?.map((_, i) => `$${i + 1}`) ?? [],
        }
      }

      for (const item of yield* skill.all()) {
        if (commands[item.name]) continue
        const dir = item.location === "<built-in>" ? undefined : path.dirname(item.location)
        commands[item.name] = {
          name: item.name,
          description: item.description,
          source: "skill",
          get template() {
            if (!dir) return item.content
            return [
              item.content,
              "",
              `Base directory for this skill: ${dir}`,
              "Relative paths in this skill (e.g., scripts/, references/) are relative to this base directory.",
            ].join("\n")
          },
          hints: [],
        }
      }

      commands[Positronic.PROJECTS] = {
        name: Positronic.PROJECTS,
        description: "switch the active project (alias for /project-open)",
        source: "command",
        template: PROMPT_POSITRONIC_PROJECTS,
        hints: hints(PROMPT_POSITRONIC_PROJECTS),
      }
      commands[Positronic.PROJECTS_NAVIGATOR] = {
        name: Positronic.PROJECTS_NAVIGATOR,
        description: "list projects (alias for /projects-list)",
        source: "command",
        template: PROMPT_POSITRONIC_PROJECTS_NAVIGATOR,
        hints: hints(PROMPT_POSITRONIC_PROJECTS_NAVIGATOR),
      }
      commands[Positronic.PROJECTS_LIST] = {
        name: Positronic.PROJECTS_LIST,
        description: "list projects (and discover what is available)",
        source: "command",
        template: PROMPT_POSITRONIC_PROJECTS_LIST,
        hints: hints(PROMPT_POSITRONIC_PROJECTS_LIST),
      }
      commands[Positronic.PROJECT_OPEN] = {
        name: Positronic.PROJECT_OPEN,
        description: "open a project as the active one (name, key, or absolute path)",
        source: "command",
        template: PROMPT_POSITRONIC_PROJECT_OPEN,
        hints: hints(PROMPT_POSITRONIC_PROJECT_OPEN),
      }
      commands[Positronic.PROJECT_CLOSE] = {
        name: Positronic.PROJECT_CLOSE,
        description: "deactivate the current (or named) project",
        source: "command",
        template: PROMPT_POSITRONIC_PROJECT_CLOSE,
        hints: hints(PROMPT_POSITRONIC_PROJECT_CLOSE),
      }
      commands[Positronic.PROJECT_DELETE] = {
        name: Positronic.PROJECT_DELETE,
        description: "permanently delete a project directory and all of its contents (cannot be undone)",
        source: "command",
        template: PROMPT_POSITRONIC_PROJECT_DELETE,
        hints: hints(PROMPT_POSITRONIC_PROJECT_DELETE),
      }
      commands[Positronic.PROJECT_CREATE] = {
        name: Positronic.PROJECT_CREATE,
        description: "create a new project capsule (and bootstrap it interactively)",
        source: "command",
        template: `${PROMPT_POSITRONIC_PROJECT_CREATE}\n\n${SKILL_PROJECT_BOOTSTRAP_CONTENT}`,
        hints: hints(PROMPT_POSITRONIC_PROJECT_CREATE),
      }
      commands[Positronic.PROJECT_CLONE] = {
        name: Positronic.PROJECT_CLONE,
        description: "clone a remote git repository into a Positronic project capsule (and bootstrap it interactively)",
        source: "command",
        template: `${PROMPT_POSITRONIC_PROJECT_CLONE}\n\n${SKILL_PROJECT_BOOTSTRAP_CONTENT}`,
        hints: hints(PROMPT_POSITRONIC_PROJECT_CLONE),
      }
      commands[Positronic.JOURNAL] = {
        name: Positronic.JOURNAL,
        description: "read the journal of a project (defaults to active project)",
        source: "command",
        template: PROMPT_POSITRONIC_JOURNAL,
        hints: hints(PROMPT_POSITRONIC_JOURNAL),
      }
      commands[Positronic.JOURNAL_ADD] = {
        name: Positronic.JOURNAL_ADD,
        description: "append an entry to the active project's journal",
        source: "command",
        template: PROMPT_POSITRONIC_JOURNAL_ADD,
        hints: hints(PROMPT_POSITRONIC_JOURNAL_ADD),
      }
      commands[Positronic.GOAL] = {
        name: Positronic.GOAL,
        description: "create or manage the active session goal",
        source: "command",
        template: PROMPT_POSITRONIC_GOAL,
        hints: hints(PROMPT_POSITRONIC_GOAL),
      }
      commands[Positronic.SCHEDULE_ADD] = {
        name: Positronic.SCHEDULE_ADD,
        description: "create a durable cron, interval, or one-time schedule",
        source: "command",
        template: PROMPT_POSITRONIC_SCHEDULE_ADD,
        hints: hints(PROMPT_POSITRONIC_SCHEDULE_ADD),
      }
      commands[Positronic.SCHEDULE] = {
        name: Positronic.SCHEDULE,
        description: "list durable schedules and their next runs",
        source: "command",
        template: PROMPT_POSITRONIC_SCHEDULE,
        hints: hints(PROMPT_POSITRONIC_SCHEDULE),
      }
      commands[Positronic.SCHEDULE_LIST] = {
        name: Positronic.SCHEDULE_LIST,
        description: "list durable schedules and their next runs",
        source: "command",
        template: PROMPT_POSITRONIC_SCHEDULE_LIST,
        hints: hints(PROMPT_POSITRONIC_SCHEDULE_LIST),
      }
      commands[Positronic.SCHEDULE_PAUSE] = {
        name: Positronic.SCHEDULE_PAUSE,
        description: "pause a durable schedule",
        source: "command",
        template: PROMPT_POSITRONIC_SCHEDULE_PAUSE,
        hints: hints(PROMPT_POSITRONIC_SCHEDULE_PAUSE),
      }
      commands[Positronic.AGENT] = {
        name: Positronic.AGENT,
        description: "show global agent identity and project context",
        source: "command",
        template: PROMPT_POSITRONIC_AGENT,
        hints: hints(PROMPT_POSITRONIC_AGENT),
      }
      commands[Positronic.SKILL_WORKSHOP] = {
        name: Positronic.SKILL_WORKSHOP,
        description: "review staged Global Skills and Local Skills",
        source: "command",
        template: PROMPT_POSITRONIC_SKILL_WORKSHOP,
        hints: hints(PROMPT_POSITRONIC_SKILL_WORKSHOP),
      }
      commands[Positronic.SKILL_WORKSHOP_REQUEST] = {
        name: Positronic.SKILL_WORKSHOP_REQUEST,
        description: "ask the agent to draft a Global Skill or Local Skill for review",
        source: "command",
        template: `${PROMPT_POSITRONIC_SKILL_WORKSHOP_REQUEST}\n\n${SKILL_CREATOR_CONTENT}`,
        hints: hints(PROMPT_POSITRONIC_SKILL_WORKSHOP_REQUEST),
      }
      commands[Positronic.SKILL_LIST] = {
        name: Positronic.SKILL_LIST,
        description: "list installed Global Skills and Local Skills",
        source: "command",
        template: PROMPT_POSITRONIC_SKILL_LIST,
        hints: hints(PROMPT_POSITRONIC_SKILL_LIST),
      }
      commands[Positronic.SKILL_SHOW] = {
        name: Positronic.SKILL_SHOW,
        description: "show the SKILL.md of a Global Skill or Local Skill",
        source: "command",
        template: PROMPT_POSITRONIC_SKILL_SHOW,
        hints: hints(PROMPT_POSITRONIC_SKILL_SHOW),
      }
      commands[Positronic.SKILL_CREATE] = {
        name: Positronic.SKILL_CREATE,
        description: "draft a new Global Skill or Local Skill for review (alias of /skill-workshop:request)",
        source: "command",
        template: `${PROMPT_POSITRONIC_SKILL_CREATE}\n\n${SKILL_CREATOR_CONTENT}`,
        hints: hints(PROMPT_POSITRONIC_SKILL_CREATE),
      }
      commands[Positronic.SKILL_EDIT] = {
        name: Positronic.SKILL_EDIT,
        description: "edit a Local Skill in place or stage a Global Skill update",
        source: "command",
        template: PROMPT_POSITRONIC_SKILL_EDIT,
        hints: hints(PROMPT_POSITRONIC_SKILL_EDIT),
      }
      commands[Positronic.SKILL_DELETE] = {
        name: Positronic.SKILL_DELETE,
        description: "delete a Local Skill in place or stage a Global Skill delete",
        source: "command",
        template: PROMPT_POSITRONIC_SKILL_DELETE,
        hints: hints(PROMPT_POSITRONIC_SKILL_DELETE),
      }
      commands[Positronic.WORKSHOP] = {
        name: Positronic.WORKSHOP,
        description: "deprecated alias for /skill-workshop",
        source: "command",
        template: PROMPT_POSITRONIC_WORKSHOP,
        hints: hints(PROMPT_POSITRONIC_WORKSHOP),
      }

      return {
        commands,
      }
    })

    const state = yield* InstanceState.make<State>((ctx) => init(ctx))

    const get = Effect.fn("Command.get")(function* (name: string) {
      const s = yield* InstanceState.get(state)
      return s.commands[name]
    })

    const list = Effect.fn("Command.list")(function* () {
      const s = yield* InstanceState.get(state)
      return Object.values(s.commands)
    })

    return Service.of({ get, list })
  }),
)

export const node = LayerNode.make({ service: Service, layer: layer, deps: [Config.node, MCP.node, Skill.node] })

export * as Command from "."
