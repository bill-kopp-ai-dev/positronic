import { describe, expect, test } from "bun:test"
import { MemoryEvidence } from "../src"

describe("journal file origin identity", () => {
  test("keeps logical source identity stable across project moves and writer sessions", () => {
    const first: MemoryEvidence.Origin = {
      version: 1,
      kind: "file",
      id: "bundle-note-identity",
      projectKey: "project-before-move",
      sessionID: "writer-one",
      resolution: "verified",
    }
    const moved: MemoryEvidence.Origin = {
      ...first,
      projectKey: "project-after-move",
      sessionID: "writer-two",
    }
    const copiedBundle: MemoryEvidence.Origin = { ...moved, id: "copied-bundle-note-identity" }

    expect(MemoryEvidence.originID(first)).toBe(MemoryEvidence.originID(moved))
    expect(MemoryEvidence.evidenceID(first, "revision-a", "journal-v1")).toBe(
      MemoryEvidence.evidenceID(moved, "revision-a", "journal-v1"),
    )
    expect(MemoryEvidence.originID(first)).not.toBe(MemoryEvidence.originID(copiedBundle))
  })
})
