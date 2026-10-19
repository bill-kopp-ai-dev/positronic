import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { PolicyStore } from "../src/store"

const now = new Date("2026-09-18T12:00:00.000Z")

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "positronic-policy-home-"))
  const project = await mkdtemp(join(tmpdir(), "positronic-policy-project-"))
  await mkdir(join(project, ".positronic"), { recursive: true })
  return { home, project, store: new PolicyStore({ home, now: () => now }) }
}

async function writePolicy(path: string, policy: object) {
  await mkdir(join(path, ".."), { recursive: true })
  await writeFile(path, JSON.stringify(policy))
}

describe("PolicyStore", () => {
  test("an explicit deny wins over an allow from a more specific session", async () => {
    const { home, project, store } = await fixture()
    await writePolicy(join(home, "policy.json"), {
      schemaVersion: 1,
      rules: [{ permission: "bash", pattern: "rm -rf *", action: "deny" }],
    })
    await Effect.runPromise(store.setSessionRules("ses_1", [{ permission: "bash", pattern: "rm -rf *", action: "allow" }]))

    const decision = await Effect.runPromise(
      store.authorize({ permission: "bash", pattern: "rm -rf /tmp/cache", projectPath: project, sessionID: "ses_1" }),
    )

    expect(decision).toMatchObject({ action: "deny", scope: "global" })
  })

  test("full trust removes prompts but preserves explicit deny", async () => {
    const { project, store } = await fixture()
    await writePolicy(join(project, ".positronic", "policy.json"), {
      schemaVersion: 1,
      trust: "full",
      rules: [
        { permission: "bash", pattern: "npm publish *", action: "ask" },
        { permission: "bash", pattern: "rm -rf *", action: "deny" },
      ],
    })

    const publish = await Effect.runPromise(
      store.authorize({ permission: "bash", pattern: "npm publish package", projectPath: project }),
    )
    const remove = await Effect.runPromise(store.authorize({ permission: "bash", pattern: "rm -rf /", projectPath: project }))

    expect(publish).toMatchObject({ action: "allow", scope: "project", trust: "full" })
    expect(remove).toMatchObject({ action: "deny", scope: "project", trust: "full" })
  })

  test("schedule-run grants are ephemeral and never override an explicit project deny", async () => {
    const { home, project, store } = await fixture()
    await writePolicy(join(project, ".positronic", "policy.json"), {
      schemaVersion: 1,
      trust: "minimal",
      rules: [{ permission: "agentmail_send_email", pattern: "*", action: "deny" }],
    })
    const input = {
      permission: "agentmail_send_email",
      pattern: "*",
      projectPath: project,
      sessionID: "ses_1",
      scheduleID: "schedule_1",
      scheduleRunID: "run_1",
      scheduleRules: [{ permission: "agentmail_send_email", pattern: "*", action: "allow" as const }],
    }

    const denied = await Effect.runPromise(store.authorize(input))
    expect(denied).toMatchObject({ action: "deny", scope: "project" })
    await writePolicy(join(project, ".positronic", "policy.json"), { schemaVersion: 1, trust: "minimal" })
    const allowed = await Effect.runPromise(store.authorize(input))
    expect(allowed).toMatchObject({ action: "allow", scope: "schedule" })

    const events = (await readFile(join(home, "logs", "audit.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line))
    expect(events.at(-1)).toMatchObject({
      permission: "agentmail_send_email",
      action: "allow",
      scope: "schedule",
      scheduleID: "schedule_1",
      scheduleRunID: "run_1",
    })
  })

  test("schedule runs require a matching grant instead of inheriting broad agent or session allows", async () => {
    const { project, store } = await fixture()
    await writePolicy(join(project, ".positronic", "policy.json"), {
      schemaVersion: 2,
      trust: "full",
    })
    await Effect.runPromise(
      store.setSessionRules("ses_1", [{ permission: "bash", pattern: "*", action: "allow" }]),
    )
    const base = {
      permission: "bash",
      pattern: "printf marker",
      projectPath: project,
      sessionID: "ses_1",
      scheduleID: "schedule_1",
      scheduleRunID: "run_1",
      inheritedRules: [{ permission: "bash", pattern: "*", action: "allow" as const }],
    }

    const unapproved = await Effect.runPromise(store.authorize({
      ...base,
      scheduleRules: [{ permission: "bash", pattern: "git status", action: "allow" }],
    }))
    const approved = await Effect.runPromise(store.authorize({
      ...base,
      scheduleRules: [{ permission: "bash", pattern: "printf marker", action: "allow" }],
    }))

    expect(unapproved).toMatchObject({ action: "ask", scope: "schedule", trust: "full" })
    expect(approved).toMatchObject({ action: "allow", scope: "schedule", trust: "full" })
  })

  test("uses workspace policy before project policy when actions have equal precedence", async () => {
    const { project, store } = await fixture()
    await writePolicy(join(project, ".positronic", "policy.json"), {
      schemaVersion: 1,
      default: "ask",
    })
    await mkdir(join(project, ".positronic", "workspaces", "work_1"), { recursive: true })
    await writePolicy(join(project, ".positronic", "workspaces", "work_1", "policy.json"), {
      schemaVersion: 1,
      default: "ask",
    })

    const decision = await Effect.runPromise(
      store.authorize({ permission: "edit", pattern: "src/main.ts", projectPath: project, workspaceID: "work_1" }),
    )

    expect(decision).toMatchObject({ action: "ask", scope: "workspace" })
  })

  test("writes metadata-only JSONL audit events for every authorization", async () => {
    const { home, project, store } = await fixture()
    await Effect.runPromise(
      store.authorize({ permission: "edit", pattern: "src/main.ts", projectPath: project, sessionID: "ses_1", callID: "call_1" }),
    )

    const lines = (await readFile(join(home, "logs", "audit.jsonl"), "utf8")).trim().split("\n")
    const event = JSON.parse(lines[0]!)

    expect(event).toMatchObject({
      ts: now.toISOString(),
      permission: "edit",
      pattern: "src/main.ts",
      action: "ask",
      sessionID: "ses_1",
      callID: "call_1",
    })
    expect(event).not.toHaveProperty("payload")
  })

  test("rejects temporary session ask rules", async () => {
    const { store } = await fixture()

    await expect(
      Effect.runPromise(store.setSessionRules("ses_1", [{ permission: "bash", pattern: "*", action: "ask" }])),
    ).rejects.toMatchObject({ reason: "invalid-input" })
  })

  test("redacts secrets before writing an authorization pattern to audit", async () => {
    const { home, store } = await fixture()
    await Effect.runPromise(
      store.authorize({ permission: "webfetch", pattern: "https://user:pass@example.test/?token=secret-value" }),
    )
    const event = JSON.parse((await readFile(join(home, "logs", "audit.jsonl"), "utf8")).trim())
    expect(event.pattern).not.toContain("pass")
    expect(event.pattern).not.toContain("secret-value")
    expect(event.pattern).toContain("REDACTED")
  })

  test("MCP trust requires project opt-in and exact catalog content digest", async () => {
    const { home, project, store } = await fixture()
    const digest = `sha256:${"a".repeat(64)}`
    const input = { projectPath: project, reference: "ghcr.io/example/catalog:v1", digest }
    expect(await Effect.runPromise(store.trustedCatalog(input))).toBe(false)

    await writePolicy(join(project, ".positronic", "policy.json"), {
      schemaVersion: 2,
      trust: "full",
      mcp: { trustedCatalogs: [{ reference: input.reference, digest }] },
    })
    expect(await Effect.runPromise(store.trustedCatalog(input))).toBe(true)
    expect(await Effect.runPromise(store.trustedCatalog({ ...input, digest: `sha256:${"b".repeat(64)}` }))).toBe(false)
    expect(await Effect.runPromise(store.trustedCatalog({ ...input, reference: "ghcr.io/example/catalog:latest" }))).toBe(false)

    await writePolicy(join(home, "policy.json"), { schemaVersion: 2, mcp: { trustedCatalogs: [] } })
    expect(await Effect.runPromise(store.trustedCatalog(input))).toBe(false)
  })

  test("MCP trust rejects an unversioned policy document", async () => {
    const { project, store } = await fixture()
    await writePolicy(join(project, ".positronic", "policy.json"), { schemaVersion: 1, mcp: { trustedCatalogs: [] } })
    await expect(Effect.runPromise(store.trustedCatalog({ projectPath: project, reference: "ghcr.io/example/catalog:v1", digest: `sha256:${"a".repeat(64)}` }))).rejects.toMatchObject({ reason: "corrupt-policy" })
  })
})
