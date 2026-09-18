import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"
import * as Paths from "@positronic/projects"
import {
  journalIndexPathForProject,
  journalKeyDirFor,
  journalPathForProject,
  journalRootForHome,
  pendingMarkerPathFor,
} from "../src/paths"

const projectRoot = "/home/positronic/Projects/alternative-positronic"
const home = "/home/positronic/.positronic"
const key = Paths.projectKeyForPath(projectRoot)

describe("journalRootForHome", () => {
  test("returns absolute journals directory", () => {
    expect(journalRootForHome(home)).toBe(resolve(home, "journals"))
  })

  test("absolute for absolute home", () => {
    expect(journalRootForHome(home).startsWith("/")).toBe(true)
  })
})

describe("journalKeyDirFor", () => {
  test("encodes projectKey as directory", () => {
    expect(journalKeyDirFor(home, key)).toBe(resolve(home, "journals", key))
  })

  test("projectKey is the base64url sha256 of canonical path", () => {
    expect(key.length).toBe(43)
    expect(/^[A-Za-z0-9_-]+$/.test(key)).toBe(true)
  })
})

describe("journalPathForProject", () => {
  test("places JOURNAL.md inside keyed directory", () => {
    const expected = resolve(home, "journals", key, "JOURNAL.md")
    expect(journalPathForProject(home, projectRoot)).toBe(expected)
  })

  test("deterministic for same project root", () => {
    expect(journalPathForProject(home, projectRoot)).toBe(journalPathForProject(home, projectRoot))
  })

  test("different projects produce different paths", () => {
    const other = journalPathForProject(home, "/home/positronic/Projects/other")
    expect(other).not.toBe(journalPathForProject(home, projectRoot))
  })
})

describe("journalIndexPathForProject", () => {
  test("uses project-local state.sqlite", () => {
    const expected = Paths.projectLayout(projectRoot, Paths.resolvePositronicPaths()).stateDbPath
    expect(journalIndexPathForProject(projectRoot)).toBe(expected)
  })
})

describe("pendingMarkerPathFor", () => {
  test("sibling of JOURNAL.md inside keyed directory", () => {
    const journalPath = journalPathForProject(home, projectRoot)
    expect(pendingMarkerPathFor(journalPath)).toBe(resolve(home, "journals", key, ".index.pending"))
  })
})