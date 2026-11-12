import { describe, expect } from "bun:test"
import path from "path"
import { Effect, Exit } from "effect"
import { LayerNode } from "@positronic/runtime/layer-node"
import { CrossSpawnSpawner } from "@positronic/opencode-core/cross-spawn-spawner"
import { Ripgrep } from "@positronic/opencode-core/ripgrep"
import { Command } from "../../src/command"
import { Skill } from "../../src/skill"
import { SkillTool } from "../../src/tool/skill"
import { Truncate } from "../../src/tool/truncate"
import { Agent } from "../../src/agent/agent"
import type { Tool } from "../../src/tool/tool"
import { SessionID, MessageID } from "../../src/session/schema"
import { TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const it = testEffect(
  LayerNode.compile(
    LayerNode.group([Command.node, Skill.node, Truncate.node, Agent.node, CrossSpawnSpawner.node, Ripgrep.node]),
  ),
)

describe("skills and human commands", () => {
  it.instance(
    "discovery and authorized loading do not register human commands",
    () =>
      Effect.gen(function* () {
        const dir = (yield* TestInstance).directory
        const home = process.env.OPENCODE_TEST_HOME
        process.env.OPENCODE_TEST_HOME = dir
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            process.env.OPENCODE_TEST_HOME = home
          }),
        )
        const fixtures = [
          [".opencode/skills", "local-workflow"],
          [".claude/skills", "external-workflow"],
          [".agents/skills", "global-workflow"],
          [".agents/skills", "memory-navigation-workflow"],
          [".agents/skills", "runtime-policy-management"],
          [".agents/skills", "vcs-publication"],
          [".positronic/skills", "approved-workflow"],
          [".opencode/skills", "explicit-workflow"],
        ]
        for (const [root, name] of fixtures) {
          const content =
            name === "memory-navigation-workflow" || name === "runtime-policy-management" || name === "vcs-publication"
              ? yield* Effect.promise(() =>
                  Bun.file(
                    path.resolve(
                      import.meta.dir,
                      `../../../../positronic/share/templates/global-skills/${name}/SKILL.md`,
                    ),
                  ).text(),
                )
              : `---\nname: ${name}\ndescription: Workflow ${name}.\n---\n\nInstructions for ${name}.\n`
          yield* Effect.promise(() => Bun.write(path.join(dir, root, name, "SKILL.md"), content))
        }

        const skill = yield* Skill.Service
        const command = yield* Command.Service
        const discovered = yield* skill.all()
        const commands = yield* command.list()
        const available = Skill.fmt(yield* skill.available(), { verbose: true })
        const info = yield* SkillTool
        const tool = yield* info.init()
        const requests: string[] = []
        const ctx: Tool.Context = {
          sessionID: SessionID.make("ses_skill_command"),
          messageID: MessageID.make("msg_skill_command"),
          callID: "",
          agent: "build",
          abort: AbortSignal.any([]),
          messages: [],
          metadata: () => Effect.void,
          ask: (request) =>
            Effect.sync(() => {
              requests.push(request.permission)
            }),
        }

        for (const [, name] of fixtures) {
          expect(discovered.some((item) => item.name === name)).toBe(true)
          expect(available).toContain(`<name>${name}</name>`)
          const loaded = yield* tool.execute({ name }, ctx)
          if (name === "runtime-policy-management" || name === "vcs-publication") expect(loaded.metadata.name).toBe(name)
          if (name !== "runtime-policy-management" && name !== "vcs-publication")
            expect(loaded.output).toContain(
              name === "memory-navigation-workflow" ? "# Navigate global agent memory" : `Instructions for ${name}.`,
            )
          if (name === "explicit-workflow") continue
          expect(yield* command.get(name)).toBeUndefined()
          expect(commands.some((item) => item.name === name)).toBe(false)
        }
        expect(requests).toEqual(fixtures.map(() => "skill"))
        expect(available).toContain("<name>memory-navigation-workflow</name>")
        expect(commands.some((item) => item.source === "skill")).toBe(false)
        expect(yield* command.get("customize-opencode")).toBeUndefined()
        expect(yield* command.get("explicit-workflow")).toMatchObject({
          source: "command",
          template: "Load the explicit workflow with the skill tool. $ARGUMENTS",
          hints: ["$ARGUMENTS"],
        })
        expect(yield* command.get("init")).toBeDefined()
        expect(yield* command.get("review")).toBeDefined()
        expect((yield* command.get("project-create"))?.template).toContain("project-bootstrap")
        expect((yield* command.get("projects-clone"))?.template).toContain("project-bootstrap")
        expect((yield* command.get("skill-create"))?.template).toContain("skill-creator")
        for (const name of ["skill-list", "skill-show", "skill-edit", "skill-delete"]) {
          expect((yield* command.get(name))?.source).toBe("command")
        }

        const denied = yield* tool
          .execute({ name: "local-workflow" }, { ...ctx, ask: () => Effect.die(new Error("Permission denied")) })
          .pipe(Effect.exit)
        expect(Exit.isFailure(denied)).toBe(true)
        expect(
          (yield* skill.available({
            name: "restricted",
            mode: "primary",
            options: {},
            permission: [{ permission: "skill", pattern: "*", action: "deny" }],
          })).some((item) => item.name === "local-workflow"),
        ).toBe(false)
      }),
    {
      git: true,
      config: {
        command: {
          "explicit-workflow": {
            description: "Explicit human command",
            template: "Load the explicit workflow with the skill tool. $ARGUMENTS",
          },
        },
      },
    },
  )
})

it.instance("VCS and runtime policy guidance are discoverable from the supported project skill directory", () =>
  Effect.gen(function* () {
    const directory = (yield* TestInstance).directory
    for (const name of ["runtime-policy-management", "vcs-publication"]) {
      const template = yield* Effect.promise(() =>
        Bun.file(path.resolve(import.meta.dir, `../../../../positronic/share/templates/global-skills/${name}/SKILL.md`)).text(),
      )
      yield* Effect.promise(() => Bun.write(path.join(directory, ".positronic/skills", name, "SKILL.md"), template))
    }
    const skills = yield* Skill.Service
    for (const name of ["runtime-policy-management", "vcs-publication"]) {
      expect((yield* skills.require(name)).location).toBe(path.join(directory, ".positronic/skills", name, "SKILL.md"))
      expect((yield* skills.available()).some((skill) => skill.name === name)).toBe(true)
    }
  }),
)
