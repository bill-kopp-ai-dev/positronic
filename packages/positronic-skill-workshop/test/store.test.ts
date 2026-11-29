import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { WorkshopStore } from "../src/store"

const content = (name: string) => `---\nname: ${name}\ndescription: A test skill.\n---\n\n# ${name}\n`

async function store() {
  const home = await mkdtemp(join(tmpdir(), "positronic-skill-workshop-"))
  return { home, workshop: new WorkshopStore({ home, now: () => new Date("2024-01-02T03:04:05.000Z") }) }
}

async function propose(workshop: WorkshopStore, name = "release-notes") {
  return Effect.runPromise(
    workshop.propose({
      agentID: "agent-1",
      name,
      content: content(name),
      description: "Draft release notes.",
      scope: "global",
    }),
  )
}

describe("WorkshopStore", () => {
  test("stages a valid agent proposal below the required agent workshop path", async () => {
    const { home, workshop } = await store()
    const proposal = await propose(workshop)
    const directory = join(home, "agents", "agent-1", "workshop", proposal.id)

    expect(proposal.status).toBe("staged")
    expect(await readFile(join(directory, "SKILL.md"), "utf8")).toBe(content("release-notes"))
    expect(await Effect.runPromise(workshop.list({ agentID: "agent-1" }))).toEqual([
      expect.objectContaining({ id: proposal.id, status: "staged", name: "release-notes" }),
    ])
    expect((await Effect.runPromise(workshop.inspect({ agentID: "agent-1", proposalID: proposal.id }))).content).toBe(
      content("release-notes"),
    )
  })

  test("atomically approves a global skill without leaving a temporary destination", async () => {
    const { home, workshop } = await store()
    const proposal = await propose(workshop)
    const approved = await Effect.runPromise(
      workshop.approve({
        agentID: "agent-1",
        proposalID: proposal.id,
        note: "Reviewed.",
        acknowledgeGlobal: true,
      }),
    )
    const skillsRoot = join(home, "global-skills")

    expect(approved).toMatchObject({ status: "approved", decisionNote: "Reviewed." })
    expect(await readFile(join(skillsRoot, "release-notes", "SKILL.md"), "utf8")).toBe(content("release-notes"))
    expect(await readdir(skillsRoot)).toEqual(["release-notes"])
    expect((await Effect.runPromise(workshop.inspect({ agentID: "agent-1", proposalID: proposal.id }))).status).toBe(
      "approved",
    )
  })

  test("loads the legacy root before the canonical root so the canonical skill wins", async () => {
    const { home, workshop } = await store()

    expect(await Effect.runPromise(workshop.listApproved())).toEqual([
      join(home, "skills"),
      join(home, "global-skills"),
    ])
  })

  test("reads and approves a legacy version 1 proposal", async () => {
    const { home, workshop } = await store()
    const proposal = await propose(workshop)
    const path = join(home, "agents", "agent-1", "workshop", proposal.id, "proposal.json")
    await writeFile(path, JSON.stringify({
      schemaVersion: 1, id: proposal.id, agentID: proposal.agentID, name: proposal.name,
      scope: "global", status: "staged", createdAt: proposal.createdAt,
    }))
    expect((await Effect.runPromise(workshop.inspect({ agentID: "agent-1", proposalID: proposal.id }))).operation).toBe("create")
    await Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: true }))
    expect(await readFile(join(home, "global-skills", proposal.name, "SKILL.md"), "utf8")).toBe(proposal.content)
  })

  test.each(["update", "delete"] as const)("rejects a stale %s proposal without changing the skill", async (operation) => {
    const { home, workshop } = await store()
    const created = await propose(workshop)
    await Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: created.id, acknowledgeGlobal: true }))
    const staged = await Effect.runPromise(workshop.propose({
      agentID: "agent-1", name: "release-notes", scope: "global", operation, content: content("release-notes") + "new\n",
    }))
    const path = join(home, "global-skills", "release-notes", "SKILL.md")
    const edited = content("release-notes") + "operator edit\n"
    await writeFile(path, edited)
    await expect(Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: staged.id, acknowledgeGlobal: true })))
      .rejects.toMatchObject({ reason: "conflict" })
    expect(await readFile(path, "utf8")).toBe(edited)
  })

  test("rejects deletion when a supporting skill file changes", async () => {
    const { home, workshop } = await store()
    const created = await propose(workshop)
    await Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: created.id, acknowledgeGlobal: true }))
    const directory = join(home, "global-skills", "release-notes")
    await writeFile(join(directory, "guide.txt"), "original")
    const proposal = await Effect.runPromise(workshop.propose({
      agentID: "agent-1", name: "release-notes", scope: "global", operation: "delete", content: content("release-notes"),
    }))
    await writeFile(join(directory, "guide.txt"), "modified")
    await expect(Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: true })))
      .rejects.toMatchObject({ reason: "conflict" })
    expect(await readFile(join(directory, "guide.txt"), "utf8")).toBe("modified")
  })

  test("does not invent a revision for an older staged update", async () => {
    const { home, workshop } = await store()
    const created = await propose(workshop)
    await Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: created.id, acknowledgeGlobal: true }))
    const proposal = await Effect.runPromise(workshop.propose({
      agentID: "agent-1", name: "release-notes", scope: "global", operation: "update", content: content("release-notes") + "new\n",
    }))
    const path = join(home, "agents", "agent-1", "workshop", proposal.id, "proposal.json")
    const metadata = JSON.parse(await readFile(path, "utf8"))
    delete metadata.expectedSkillHash
    await writeFile(path, JSON.stringify(metadata))
    await expect(Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: true })))
      .rejects.toMatchObject({ reason: "conflict" })
    expect(await readFile(join(home, "global-skills", "release-notes", "SKILL.md"), "utf8")).toBe(content("release-notes"))
  })

  test.each(["create", "update", "delete"] as const)("reconciles %s after interruption following the effect", async (operation) => {
    const { home, workshop } = await store()
    if (operation !== "create") {
      const initial = await propose(workshop)
      await Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: initial.id, acknowledgeGlobal: true }))
    }
    const proposal = await Effect.runPromise(workshop.propose({
      agentID: "agent-1", name: "release-notes", scope: "global", operation,
      content: content("release-notes") + "replacement\n",
    }))
    const crashing = new WorkshopStore({ home, fault: () => { throw new Error("simulated interruption") } })
    const request = { agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: true }
    await expect(Effect.runPromise(crashing.approve(request))).rejects.toThrow("simulated interruption")
    await expect(Effect.runPromise(workshop.reject({ ...request, reason: "cancel" }))).rejects.toMatchObject({ reason: "conflict" })
    expect((await Effect.runPromise(new WorkshopStore({ home }).approve(request))).status).toBe("approved")
    const path = join(home, "global-skills", "release-notes", "SKILL.md")
    if (operation === "delete") expect(await Bun.file(path).exists()).toBeFalse()
    else expect(await readFile(path, "utf8")).toBe(proposal.content)
  })

  test("approves a project skill only at the requested project path", async () => {
    const { home, workshop } = await store()
    const projectPath = join(home, "projects", "demo")
    await mkdir(projectPath, { recursive: true })
    const proposal = await Effect.runPromise(
      workshop.propose({
        agentID: "agent-1",
        name: "project-guide",
        content: content("project-guide"),
        scope: "project",
        projectPath,
      }),
    )

    await Effect.runPromise(
      workshop.approve({ agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: undefined }),
    )

    expect(await readFile(join(projectPath, ".positronic", "skills", "project-guide", "SKILL.md"), "utf8")).toBe(
      content("project-guide"),
    )
    expect(await Bun.file(join(home, "global-skills", "project-guide", "SKILL.md")).exists()).toBeFalse()
  })

  test("rejects a proposal without publishing it and preserves it for inspection", async () => {
    const { home, workshop } = await store()
    const proposal = await propose(workshop)
    const rejected = await Effect.runPromise(
      workshop.reject({ agentID: "agent-1", proposalID: proposal.id, reason: "Missing safety guidance." }),
    )

    expect(rejected).toMatchObject({ status: "rejected", decisionNote: "Missing safety guidance." })
    expect(await Bun.file(join(home, "global-skills", "release-notes", "SKILL.md")).exists()).toBeFalse()
    expect((await Effect.runPromise(workshop.inspect({ agentID: "agent-1", proposalID: proposal.id }))).content).toBe(
      content("release-notes"),
    )
  })

  test("allows only one terminal transition", async () => {
    const { workshop } = await store()
    const proposal = await propose(workshop)
    await Effect.runPromise(workshop.reject({ agentID: "agent-1", proposalID: proposal.id, reason: "Not now." }))

    await expect(
      Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: proposal.id })),
    ).rejects.toMatchObject({
      reason: "invalid-transition",
    })
  })

  test("never replaces an existing skill destination", async () => {
    const { home, workshop } = await store()
    const proposal = await propose(workshop)
    const destination = join(home, "global-skills", "release-notes")
    await mkdir(destination, { recursive: true })
    await writeFile(join(destination, "SKILL.md"), content("different-skill"))

    await expect(
      Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: true })),
    ).rejects.toMatchObject({
      reason: "already-exists",
    })
    expect((await Effect.runPromise(workshop.inspect({ agentID: "agent-1", proposalID: proposal.id }))).status).toBe(
      "staged",
    )
  })

  test("serializes independent approvers for one proposal", async () => {
    const { home, workshop } = await store()
    const proposal = await propose(workshop)
    const other = new WorkshopStore({ home })
    const results = await Promise.allSettled([
      Effect.runPromise(workshop.approve({ agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: true })),
      Effect.runPromise(other.approve({ agentID: "agent-1", proposalID: proposal.id, acknowledgeGlobal: true })),
    ])

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    expect(await readFile(join(home, "global-skills", "release-notes", "SKILL.md"), "utf8")).toBe(
      content("release-notes"),
    )
  })

  test("rejects traversal names, mismatched frontmatter, and invalid scope or operation payloads", async () => {
    const { workshop } = await store()

    await expect(
      Effect.runPromise(
        workshop.propose({ agentID: "agent-1", name: "../escape", content: content("escape"), scope: "global" }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    await expect(
      Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: content("other-name"),
          scope: "global",
        }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    await expect(
      Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: content("release-notes"),
          scope: "global",
          projectPath: "/tmp/project",
        } as never),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    await expect(
      Effect.runPromise(
        workshop.propose({
          agentID: "agent-1",
          name: "release-notes",
          content: content("release-notes"),
          scope: "global",
          operation: "rename",
        } as never),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })
  })
})

test("idempotency survives staging/restart/approval and rejects different payload", async () => {
  const { home, workshop } = await store()
  const input = {
    agentID: "dream-system",
    name: "dream-cache",
    scope: "project" as const,
    projectPath: join(home, "project"),
    content: content("dream-cache"),
    idempotencyKey: "project-friction-evidence",
  }
  const first = await Effect.runPromise(workshop.propose(input))
  const resumed = new WorkshopStore({ home })
  const second = await Effect.runPromise(resumed.propose(input))
  expect(second.id).toBe(first.id)
  await expect(
    Effect.runPromise(resumed.propose({ ...input, content: input.content + "different" })),
  ).rejects.toMatchObject({ reason: "conflict" })
  const rejected = await Effect.runPromise(
    resumed.reject({ agentID: first.agentID, proposalID: first.id, reason: "reviewed" }),
  )
  expect((await Effect.runPromise(resumed.propose(input))).status).toBe(rejected.status)
  expect(await Effect.runPromise(resumed.list())).toHaveLength(1)
})
