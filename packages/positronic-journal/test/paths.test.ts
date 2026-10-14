import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"
import { Paths } from "@positronic/projects"
import {
  journalIndexPathForProject,
  journalKeyDirFor,
  journalPathForProject,
  journalRootForHome,
  bundlePath,
  notePath,
  archivePath,
  bundleIndexPath,
  noteIndexPath,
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

describe("explicit OKF paths", () => {
  test("distinguishes legacy file, canonical document, archive and both indexes", () => {
    expect(bundlePath(home, "_base64url")).toBe(resolve(home, "journals/_base64url"))
    expect(bundlePath(home, "-base64url")).toBe(resolve(home, "journals/-base64url"))
    expect(bundlePath(home, key)).toBe(resolve(home, "journals", key))
    expect(notePath(home, key, "note-1")).toBe(resolve(bundlePath(home, key), "notes/note-1.md"))
    expect(archivePath(home, key, "note-1", "202610")).toBe(resolve(bundlePath(home, key), "_archive/202610/note-1.md"))
    expect(bundleIndexPath(home, key)).toBe(resolve(bundlePath(home, key), "index.md"))
    expect(noteIndexPath(home, key, projectRoot)).toBe(journalIndexPathForProject(projectRoot))
    expect(noteIndexPath(home, "global")).toBe(resolve(home, "journal-state/global/state.sqlite"))
  })
  test("rejects traversal, separators and invalid archive months", () => {
    for (const id of ["..", "../outside", "x/y", "x\\y", "/absolute", "x.md", ""]) {
      expect(() => bundlePath(home, id)).toThrow()
      expect(() => notePath(home, key, id)).toThrow()
    }
    for (const month of ["202600", "202613", "../202610"]) expect(() => archivePath(home, key, "note", month)).toThrow()
  })
})
