import { describe, expect, test } from "bun:test"
import { splitFrontmatter } from "../../../src/feature-plugins/positronic/skills/detail"

describe("splitFrontmatter", () => {
  test("ok: returns yaml and body when delimiters are balanced", () => {
    const r = splitFrontmatter("---\nname: x\ndescription: y\n---\n\n# x\nbody")
    expect(r.kind).toBe("ok")
    if (r.kind !== "ok") return
    expect(r.yaml).toBe("name: x\ndescription: y")
    expect(r.body).toBe("# x\nbody")
  })

  test("none: returns body when no leading ---", () => {
    const r = splitFrontmatter("# x\nbody")
    expect(r.kind).toBe("none")
    if (r.kind !== "none") return
    expect(r.body).toBe("# x\nbody")
  })

  test("malformed: missing closing ---", () => {
    const r = splitFrontmatter("---\nname: x\nstill yaml, no close")
    expect(r.kind).toBe("malformed")
    if (r.kind !== "malformed") return
    expect(r.raw.startsWith("---")).toBe(true)
  })

  test("ok: handles Windows line endings", () => {
    const r = splitFrontmatter("---\r\nname: x\r\n---\r\nbody")
    expect(r.kind).toBe("ok")
    if (r.kind !== "ok") return
    expect(r.yaml).toBe("name: x")
    expect(r.body).toBe("body")
  })

  test("does not mistake a markdown rule prefix for a delimiter", () => {
    const r = splitFrontmatter("---note\n# body\n---not-a-close")
    expect(r.kind).toBe("none")
  })
})
