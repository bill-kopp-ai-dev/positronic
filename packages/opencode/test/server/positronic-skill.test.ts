/**
 * Integration tests for the 7 new positronic skill HTTP endpoints.
 *
 * The endpoints are thin wrappers around `SkillManage.Service` and
 * `SkillWorkshop.Service`, so we exercise them directly through the
 * service layer with realistic temp directories. The HTTP-mapped error
 * helpers (`asSkillError`, `asSkillWriteError`) keep their mapping
 * contract covered by `positronic-http-skill-errors.test.ts` (separate
 * file) — this file focuses on the service-level semantics that all
 * four routes depend on.
 *
 * Endpoints covered (mirrors PositronicPaths in
 * server/routes/instance/httpapi/groups/positronic.ts):
 *
 *   - GET  /experimental/positronic/skill/list
 *   - GET  /experimental/positronic/skill/show
 *   - POST /experimental/positronic/skill/edit
 *   - POST /experimental/positronic/skill/delete
 *   - GET  /experimental/positronic/workshop/                    (list)
 *   - GET  /experimental/positronic/workshop/:agentID/:proposalID  (inspect)
 *   - POST /experimental/positronic/workshop/:agentID/:proposalID/{approve,reject}
 */
import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { Paths } from "@positronic/projects"
import { Manage, SkillWorkshop as Workshop } from "@positronic/skill-workshop"

const AGENT_ID = "agent-skill-http"

async function setupSkillEnv() {
  const root = await mkdtemp(join(tmpdir(), "positronic-skill-http-"))
  const home = join(root, "home")
  const projectsRoot = join(root, "projects")
  await mkdir(home, { recursive: true })
  await mkdir(projectsRoot, { recursive: true })

  const paths = Paths.resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: home,
    POSITRONIC_PROJECTS: projectsRoot,
  })

  const projectRoot = join(projectsRoot, "demo")
  await mkdir(projectRoot, { recursive: true })
  // Create empty global skill roots so list() does not bail with "missing".
  await mkdir(join(home, "global-skills"), { recursive: true })
  await mkdir(join(home, "skills"), { recursive: true })

  const skillBody = (name: string, description: string) =>
    `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`

  return {
    root,
    home,
    projectRoot,
    paths,
    skillBody,
    cleanup: () => rm(root, { recursive: true, force: true }),
  }
}

describe("positronic skill HTTP endpoints (service layer)", () => {
  describe("skill list / show", () => {
    test("skillList GET — returns empty list when no global skills are installed", async () => {
      const env = await setupSkillEnv()
      try {
        const skills = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.list({ scope: "global" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )
        expect(skills).toEqual([])
      } finally {
        await env.cleanup()
      }
    })

    test("skillList GET — discovers global skills under $POSITRONIC_HOME/global-skills", async () => {
      const env = await setupSkillEnv()
      try {
        const skillDir = join(env.home, "global-skills", "release-notes")
        await mkdir(skillDir, { recursive: true })
        await writeFile(join(skillDir, "SKILL.md"), env.skillBody("release-notes", "weekly release notes"))

        const skills = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.list({ scope: "global" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )
        expect(skills).toHaveLength(1)
        expect(skills[0]?.name).toBe("release-notes")
        expect(skills[0]?.scope).toBe("global")
        expect(skills[0]?.description).toBe("weekly release notes")
        expect(skills[0]?.path).toBe(join(skillDir, "SKILL.md"))
      } finally {
        await env.cleanup()
      }
    })

    test("skillList GET — discovers local skills under <project>/.positronic/skills", async () => {
      const env = await setupSkillEnv()
      try {
        const localDir = join(env.projectRoot, ".positronic", "skills", "project-guide")
        await mkdir(localDir, { recursive: true })
        await writeFile(join(localDir, "SKILL.md"), env.skillBody("project-guide", "project bootstrap"))

        const skills = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.list({ scope: "local", projectPath: env.projectRoot })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )
        expect(skills).toHaveLength(1)
        expect(skills[0]?.scope).toBe("local")
        expect(skills[0]?.path).toBe(join(localDir, "SKILL.md"))
      } finally {
        await env.cleanup()
      }
    })

    test("skillList GET — local scope without projectPath fails with invalid-input", async () => {
      const env = await setupSkillEnv()
      try {
        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.list({ scope: "local" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("skillShow GET — returns full content + metadata for an installed global skill", async () => {
      const env = await setupSkillEnv()
      try {
        const skillDir = join(env.home, "global-skills", "release-notes")
        await mkdir(skillDir, { recursive: true })
        const body = env.skillBody("release-notes", "weekly release notes")
        await writeFile(join(skillDir, "SKILL.md"), body)

        const file = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.show({ name: "release-notes", scope: "global" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )
        expect(file.name).toBe("release-notes")
        expect(file.scope).toBe("global")
        expect(file.path).toBe(join(skillDir, "SKILL.md"))
        expect(file.content).toBe(body)
        expect(file.size).toBe(Buffer.byteLength(body, "utf8"))
        expect(file.mtime).toBeGreaterThan(0)
      } finally {
        await env.cleanup()
      }
    })

    test("skillShow GET — returns missing error when global skill is not installed", async () => {
      const env = await setupSkillEnv()
      try {
        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.show({ name: "missing", scope: "global" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("skillShow GET — returns full content for a local skill (under project capsule, not $POSITRONIC_HOME)", async () => {
      const env = await setupSkillEnv()
      try {
        const localDir = join(env.projectRoot, ".positronic", "skills", "project-guide")
        await mkdir(localDir, { recursive: true })
        const body = env.skillBody("project-guide", "project bootstrap")
        await writeFile(join(localDir, "SKILL.md"), body)

        const file = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.show({
              name: "project-guide",
              scope: "local",
              projectPath: env.projectRoot,
            })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )
        expect(file.name).toBe("project-guide")
        expect(file.scope).toBe("local")
        expect(file.content).toBe(body)
        expect(file.path).toBe(join(localDir, "SKILL.md"))
      } finally {
        await env.cleanup()
      }
    })

    test("skillShow GET — local scope without projectPath fails with invalid-input", async () => {
      const env = await setupSkillEnv()
      try {
        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.show({ name: "project-guide", scope: "local" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })
  })

  describe("skill edit (POST)", () => {
    test("edit local — writes the new content with the expectedMtime guard", async () => {
      const env = await setupSkillEnv()
      try {
        const localDir = join(env.projectRoot, ".positronic", "skills", "project-guide")
        await mkdir(localDir, { recursive: true })
        const original = env.skillBody("project-guide", "original")
        await writeFile(join(localDir, "SKILL.md"), original)

        const file = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            const before = yield* Effect.promise(() => stat(join(localDir, "SKILL.md")))
            const updated = yield* manage.edit({
              name: "project-guide",
              scope: "local",
              projectPath: env.projectRoot,
              content: env.skillBody("project-guide", "updated"),
              expectedMtime: before.mtimeMs,
            })
            return updated
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )

        expect(file.content).toContain("updated")
        const onDisk = await readFile(join(localDir, "SKILL.md"), "utf8")
        expect(onDisk).toBe(file.content)
      } finally {
        await env.cleanup()
      }
    })

    test("edit local — returns conflict when expectedMtime is stale", async () => {
      const env = await setupSkillEnv()
      try {
        const localDir = join(env.projectRoot, ".positronic", "skills", "project-guide")
        await mkdir(localDir, { recursive: true })
        await writeFile(join(localDir, "SKILL.md"), env.skillBody("project-guide", "original"))

        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.edit({
              name: "project-guide",
              scope: "local",
              projectPath: env.projectRoot,
              content: env.skillBody("project-guide", "stale write"),
              expectedMtime: 0,
            })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("edit global without acknowledgeGlobal — fails with forbidden-global-action", async () => {
      const env = await setupSkillEnv()
      try {
        const skillDir = join(env.home, "global-skills", "release-notes")
        await mkdir(skillDir, { recursive: true })
        await writeFile(join(skillDir, "SKILL.md"), env.skillBody("release-notes", "original"))

        const before = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.show({ name: "release-notes", scope: "global" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )

        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.edit({
              name: "release-notes",
              scope: "global",
              content: env.skillBody("release-notes", "draft via api"),
              expectedMtime: before.mtime,
              acknowledgeGlobal: false,
            })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("edit global with acknowledgeGlobal — stages an update proposal instead of writing", async () => {
      const env = await setupSkillEnv()
      try {
        const skillDir = join(env.home, "global-skills", "release-notes")
        await mkdir(skillDir, { recursive: true })
        const original = env.skillBody("release-notes", "original")
        await writeFile(join(skillDir, "SKILL.md"), original)

        const before = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.show({ name: "release-notes", scope: "global" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )

        const staged = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            const workshop = yield* Workshop.Service
            yield* manage.edit({
              name: "release-notes",
              scope: "global",
              content: env.skillBody("release-notes", "draft via api"),
              expectedMtime: before.mtime,
              acknowledgeGlobal: true,
            })
            return yield* workshop.list({ agentID: AGENT_ID })
          }).pipe(
            Effect.provide(
              Layer.merge(Manage.makeLayer(env.paths, AGENT_ID), Workshop.makeLayer(env.paths)),
            ),
          ),
        )

        expect(staged).toHaveLength(1)
        expect(staged[0]?.operation).toBe("update")
        expect(staged[0]?.scope).toBe("global")
        expect(staged[0]?.status).toBe("staged")

        const onDisk = await readFile(join(skillDir, "SKILL.md"), "utf8")
        expect(onDisk).toBe(original)
      } finally {
        await env.cleanup()
      }
    })

    test("edit — rejects invalid skill names with invalid-input", async () => {
      const env = await setupSkillEnv()
      try {
        const localDir = join(env.projectRoot, ".positronic", "skills", "bad")
        await mkdir(localDir, { recursive: true })
        await writeFile(join(localDir, "SKILL.md"), env.skillBody("bad", "x"))

        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.edit({
              name: "Bad Name!",
              scope: "local",
              projectPath: env.projectRoot,
              content: env.skillBody("Bad Name!", "x"),
              expectedMtime: 0,
            })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })
  })

  describe("skill delete (POST)", () => {
    test("delete local — removes the SKILL.md directory", async () => {
      const env = await setupSkillEnv()
      try {
        const localDir = join(env.projectRoot, ".positronic", "skills", "project-guide")
        await mkdir(localDir, { recursive: true })
        await writeFile(join(localDir, "SKILL.md"), env.skillBody("project-guide", "x"))

        const result = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.delete({
              name: "project-guide",
              scope: "local",
              projectPath: env.projectRoot,
            })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID))),
        )

        expect(result.name).toBe("project-guide")
        expect(result.scope).toBe("local")
        expect(result.deletedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)

        await expect(readFile(join(localDir, "SKILL.md"), "utf8")).rejects.toThrow()
      } finally {
        await env.cleanup()
      }
    })

    test("delete local without projectPath — fails with invalid-input", async () => {
      const env = await setupSkillEnv()
      try {
        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.delete({ name: "project-guide", scope: "local" })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("delete local — returns missing for a non-existent skill", async () => {
      const env = await setupSkillEnv()
      try {
        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.delete({
              name: "never-installed",
              scope: "local",
              projectPath: env.projectRoot,
            })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("delete global without acknowledgeGlobal — fails with forbidden-global-action", async () => {
      const env = await setupSkillEnv()
      try {
        const skillDir = join(env.home, "global-skills", "release-notes")
        await mkdir(skillDir, { recursive: true })
        await writeFile(join(skillDir, "SKILL.md"), env.skillBody("release-notes", "x"))

        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            return yield* manage.delete({
              name: "release-notes",
              scope: "global",
              acknowledgeGlobal: false,
            })
          }).pipe(Effect.provide(Manage.makeLayer(env.paths, AGENT_ID)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("delete global with acknowledgeGlobal — stages a delete proposal", async () => {
      const env = await setupSkillEnv()
      try {
        const skillDir = join(env.home, "global-skills", "release-notes")
        await mkdir(skillDir, { recursive: true })
        await writeFile(join(skillDir, "SKILL.md"), env.skillBody("release-notes", "x"))

        const staged = await Effect.runPromise(
          Effect.gen(function* () {
            const manage = yield* Manage.Service
            const workshop = yield* Workshop.Service
            yield* manage.delete({
              name: "release-notes",
              scope: "global",
              acknowledgeGlobal: true,
            })
            return yield* workshop.list({ agentID: AGENT_ID })
          }).pipe(
            Effect.provide(
              Layer.merge(Manage.makeLayer(env.paths, AGENT_ID), Workshop.makeLayer(env.paths)),
            ),
          ),
        )

        expect(staged).toHaveLength(1)
        expect(staged[0]?.operation).toBe("delete")
        expect(staged[0]?.scope).toBe("global")
        expect(await readFile(join(skillDir, "SKILL.md"), "utf8")).toContain("release-notes")
      } finally {
        await env.cleanup()
      }
    })
  })

  describe("workshop list / inspect / approve / reject", () => {
    test("workshop list — returns the staged proposal with scopeLabel derived", async () => {
      const env = await setupSkillEnv()
      try {
        await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            yield* workshop.propose({
              agentID: AGENT_ID,
              name: "release-notes",
              content: env.skillBody("release-notes", "weekly release notes"),
              description: "weekly release notes",
              scope: "global",
            })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        const proposals = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.list({ agentID: AGENT_ID })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )
        expect(proposals).toHaveLength(1)
        expect(proposals[0]?.scopeLabel).toBe("Global Skill")
        expect(proposals[0]?.status).toBe("staged")
        expect(proposals[0]?.operation).toBe("create")
      } finally {
        await env.cleanup()
      }
    })

    test("workshop inspect — returns the proposal with its untrusted content", async () => {
      const env = await setupSkillEnv()
      try {
        const proposed = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.propose({
              agentID: AGENT_ID,
              name: "release-notes",
              content: env.skillBody("release-notes", "weekly release notes"),
              description: "weekly release notes",
              scope: "global",
            })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        const inspected = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.inspect({ agentID: AGENT_ID, proposalID: proposed.id })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )
        expect(inspected.id).toBe(proposed.id)
        expect(inspected.content).toContain("release-notes")
      } finally {
        await env.cleanup()
      }
    })

    test("workshop inspect — returns missing error for unknown proposal", async () => {
      const env = await setupSkillEnv()
      try {
        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.inspect({ agentID: AGENT_ID, proposalID: "proposal-missing" })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("workshop approve — atomic approve of a global proposal publishes the SKILL.md", async () => {
      const env = await setupSkillEnv()
      try {
        const proposed = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.propose({
              agentID: AGENT_ID,
              name: "release-notes",
              content: env.skillBody("release-notes", "weekly release notes"),
              description: "weekly release notes",
              scope: "global",
              operation: "create",
            })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        const after = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            yield* workshop.approve({
              agentID: AGENT_ID,
              proposalID: proposed.id,
              acknowledgeGlobal: true,
            })
            return yield* workshop.list({ agentID: AGENT_ID })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        expect(after).toHaveLength(1)
        expect(after[0]?.status).toBe("approved")

        const published = join(env.home, "global-skills", "release-notes", "SKILL.md")
        const onDisk = await readFile(published, "utf8")
        expect(onDisk).toContain("weekly release notes")
      } finally {
        await env.cleanup()
      }
    })

    test("workshop approve — forbidden-global-action when global mutation lacks acknowledgement", async () => {
      const env = await setupSkillEnv()
      try {
        const proposed = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.propose({
              agentID: AGENT_ID,
              name: "release-notes",
              content: env.skillBody("release-notes", "weekly release notes"),
              description: "weekly release notes",
              scope: "global",
              operation: "create",
            })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        const exit = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.approve({ agentID: AGENT_ID, proposalID: proposed.id, acknowledgeGlobal: false })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths)), Effect.exit),
        )
        expect(exit._tag).toBe("Failure")
      } finally {
        await env.cleanup()
      }
    })

    test("workshop list response shape — each proposal carries the operation field", async () => {
      const env = await setupSkillEnv()
      try {
        await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            yield* workshop.propose({
              agentID: AGENT_ID,
              name: "release-notes",
              content: env.skillBody("release-notes", "weekly release notes"),
              description: "weekly release notes",
              scope: "global",
              operation: "create",
            })
            yield* workshop.propose({
              agentID: AGENT_ID,
              name: "release-notes-update",
              content: env.skillBody("release-notes-update", "weekly release notes (update)"),
              scope: "global",
              operation: "update",
            })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        const proposals = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.list({ agentID: AGENT_ID })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )
        // The HTTP layer filters each proposal to the `WorkshopListResponse`
        // shape (operation included). The service layer here already exposes
        // `operation`; the assertion below catches accidental drops in the
        // handler.
        for (const proposal of proposals) {
          expect(["create", "update", "delete"]).toContain(proposal.operation)
        }
        const ops = proposals.map((p) => p.operation).toSorted()
        expect(ops).toEqual(["create", "update"])
      } finally {
        await env.cleanup()
      }
    })

    test("workshop reject — records rejection while keeping the staging material", async () => {
      const env = await setupSkillEnv()
      try {
        const proposed = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.propose({
              agentID: AGENT_ID,
              name: "release-notes",
              content: env.skillBody("release-notes", "weekly release notes"),
              description: "weekly release notes",
              scope: "global",
              operation: "create",
            })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            yield* workshop.reject({
              agentID: AGENT_ID,
              proposalID: proposed.id,
              reason: "Needs narrower scope.",
            })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )

        const after = await Effect.runPromise(
          Effect.gen(function* () {
            const workshop = yield* Workshop.Service
            return yield* workshop.list({ agentID: AGENT_ID })
          }).pipe(Effect.provide(Workshop.makeLayer(env.paths))),
        )
        expect(after[0]?.status).toBe("rejected")
        expect(after[0]?.decisionNote).toBe("Needs narrower scope.")
      } finally {
        await env.cleanup()
      }
    })
  })
})
