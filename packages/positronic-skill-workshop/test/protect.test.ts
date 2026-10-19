import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { assertGlobalMutationAcknowledged, globalMutationPhrase } from "../src/protect"
import { WorkshopStore } from "../src/store"

const content = (name: string) => `---\nname: ${name}\ndescription: A test skill.\n---\n\n# ${name}\n`

describe("assertGlobalMutationAcknowledged", () => {
  test("returns void for local scope regardless of acknowledgement", async () => {
    await Effect.runPromise(assertGlobalMutationAcknowledged("local", false))
    await Effect.runPromise(assertGlobalMutationAcknowledged("local", undefined))
    await Effect.runPromise(assertGlobalMutationAcknowledged("local", true))
  })

  test("fails with forbidden-global-action when global scope is mutated without acknowledgement", async () => {
    try {
      await Effect.runPromise(assertGlobalMutationAcknowledged("global", undefined))
      throw new Error("should have failed")
    } catch (error) {
      expect((error as { reason?: string }).reason).toBe("forbidden-global-action")
      expect((error as { message?: string }).message).toContain("--i-understand-this-is-global")
    }
  })

  test("passes for global scope when acknowledgement is true", async () => {
    await Effect.runPromise(assertGlobalMutationAcknowledged("global", true))
  })

  test("fails for global scope when acknowledgement is false", async () => {
    try {
      await Effect.runPromise(assertGlobalMutationAcknowledged("global", false))
      throw new Error("should have failed")
    } catch (error) {
      expect((error as { reason?: string }).reason).toBe("forbidden-global-action")
    }
  })
})

describe("globalMutationPhrase", () => {
  test("builds the exact phrase operators must type", () => {
    expect(globalMutationPhrase("create", "release-notes")).toBe("create global skill release-notes")
    expect(globalMutationPhrase("update", "release-notes")).toBe("update global skill release-notes")
    expect(globalMutationPhrase("delete", "release-notes")).toBe("delete global skill release-notes")
  })
})

describe("WorkshopStore v2 approval", () => {
  async function store() {
    const home = await mkdtemp(join(tmpdir(), "positronic-skill-workshop-v2-"))
    return {
      home,
      workshop: new WorkshopStore({ home, now: () => new Date("2024-02-02T03:04:05.000Z") }),
      cleanup: () => rm(home, { recursive: true, force: true }),
    }
  }

  test("rejects global approval without acknowledgement", async () => {
    const { home, workshop } = await store()
    const proposal = await Effect.runPromise(
      workshop.propose({
        agentID: "agent-1",
        name: "release-notes",
        content: content("release-notes"),
        scope: "global",
      }),
    )
    try {
      await Effect.runPromise(
        workshop.approve({ agentID: "agent-1", proposalID: proposal.id }),
      )
      throw new Error("should have failed")
    } catch (error) {
      expect((error as { reason?: string }).reason).toBe("forbidden-global-action")
    }
    expect(await Bun.file(join(home, "global-skills", "release-notes", "SKILL.md")).exists()).toBeFalse()
  })

  test("approves global create with acknowledgement", async () => {
    const { home, workshop, cleanup } = await store()
    try {
      await Bun.write(join(home, "global-skills", ".keep"), "")
      const proposal = await Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: content("release-notes"),
          scope: "global",
        }),
      )
      const approved = await Effect.runPromise(
        workshop.approve({
          agentID: "agent-1",
          proposalID: proposal.id,
          acknowledgeGlobal: true,
        }),
      )
      expect(approved.status).toBe("approved")
      expect(approved.operation).toBe("create")
    } finally {
      await cleanup()
    }
  })

  test("approves global update and replaces content", async () => {
    const { workshop, cleanup, home } = await store()
    try {
      const destination = join(home, "global-skills", "release-notes")
      const previous = content("release-notes")
      const replacement = `${previous}\nRevised instructions.\n`
      await Bun.write(join(destination, "SKILL.md"), previous)
      const updateProposal = await Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: replacement,
          scope: "global",
          operation: "update",
        }),
      )
      const approved = await Effect.runPromise(
        workshop.approve({
          agentID: "agent-1",
          proposalID: updateProposal.id,
          acknowledgeGlobal: true,
        }),
      )
      expect(approved.operation).toBe("update")
      expect(await Bun.file(join(destination, "SKILL.md")).text()).toBe(replacement)
    } finally {
      await cleanup()
    }
  })

  test("approves global delete and removes the skill", async () => {
    const { home, workshop, cleanup } = await store()
    try {
      const initial = await Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: content("release-notes"),
          scope: "global",
        }),
      )
      await Effect.runPromise(
        workshop.approve({
          agentID: "agent-1",
          proposalID: initial.id,
          acknowledgeGlobal: true,
        }),
      )
      const deleteBody = `---\nname: release-notes\n---\n\n# delete\nsentinel\n`
      const deleteProposal = await Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: deleteBody,
          scope: "global",
          operation: "delete",
        }),
      )
      await Effect.runPromise(
        workshop.approve({
          agentID: "agent-1",
          proposalID: deleteProposal.id,
          acknowledgeGlobal: true,
        }),
      )
      expect(await Bun.file(join(home, "global-skills", "release-notes", "SKILL.md")).exists()).toBeFalse()
    } finally {
      await cleanup()
    }
  })

  test("keeps the legacy global root read-only for update and delete proposals", async () => {
    const { home, workshop, cleanup } = await store()
    try {
      const destination = join(home, "skills", "release-notes")
      const previous = content("release-notes")
      const replacement = `${previous}\nRevised legacy instructions.\n`
      await Bun.write(join(destination, "SKILL.md"), previous)

      const update = await Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: replacement,
          scope: "global",
          operation: "update",
        }),
      )
      await expect(
        Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: update.id, acknowledgeGlobal: true })),
      ).rejects.toMatchObject({ reason: "missing" })
      expect(await Bun.file(join(destination, "SKILL.md")).text()).toBe(previous)

      const deletion = await Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: replacement,
          scope: "global",
          operation: "delete",
        }),
      )
      await expect(
        Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: deletion.id, acknowledgeGlobal: true })),
      ).rejects.toMatchObject({ reason: "missing" })
      expect(await Bun.file(join(destination, "SKILL.md")).text()).toBe(previous)
    } finally {
      await cleanup()
    }
  })
})
