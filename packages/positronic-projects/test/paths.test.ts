import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"
import { isDirectChild, projectKeyForPath, projectLayout, projectsRoot, resolvePositronicPaths } from "../src/paths"

describe("resolvePositronicPaths", () => {
  test("defaults from $HOME", () => {
    const paths = resolvePositronicPaths({ HOME: "/home/positronic" })
    expect(paths.home).toBe("/home/positronic/.positronic")
    expect(paths.projects).toBe("/home/positronic")
    expect(projectsRoot(paths)).toBe("/home/positronic/Projects")
    expect(paths.source).toEqual({ home: "home-default", projects: "home-default" })
  })

  test.each(["/home/bill", "/home/another-user", "/Users/operator"])(
    "dev e prod usam Projects diretamente no HOME %s",
    (home) => {
      const production = resolvePositronicPaths({ HOME: home })
      const development = resolvePositronicPaths({ HOME: home, POSITRONIC_PROJECTS: home })
      expect(projectsRoot(production)).toBe(resolve(home, "Projects"))
      expect(projectsRoot(development)).toBe(projectsRoot(production))
      expect(production.home).toBe(resolve(home, ".positronic"))
      expect(development.home).toBe(production.home)
    },
  )

  test("estado global e XDG nao alteram o diretorio de projetos", () => {
    const paths = resolvePositronicPaths({
      HOME: "/home/positronic",
      POSITRONIC_HOME: "/srv/positronic-state",
      XDG_DATA_HOME: "/srv/xdg-data",
      POSITRONIC_PROJECTS: "",
    })
    expect(projectsRoot(paths)).toBe("/home/positronic/Projects")
  })

  test("estado global nao depende de XDG e a capsula permanece no projeto", () => {
    const paths = resolvePositronicPaths({ HOME: "/home/operator", XDG_DATA_HOME: "/tmp/other-data" })
    const root = "/home/operator/Projects/demo"
    const layout = projectLayout(root, paths)
    expect(paths.home).toBe("/home/operator/.positronic")
    expect(layout.stateDbPath).toBe(`${root}/.positronic/state.sqlite`)
    expect(layout.instructionsPath).toBe(`${root}/.positronic/PROJECT.md`)
    expect(layout.journalPath).toBe(`${paths.home}/journals/${projectKeyForPath(root)}/JOURNAL.md`)
  })

  test("env vars win when set", () => {
    const paths = resolvePositronicPaths({
      HOME: "/home/positronic",
      POSITRONIC_HOME: "/srv/positronic",
      POSITRONIC_PROJECTS: "/srv/positronic/Projects",
    })
    expect(paths.home).toBe("/srv/positronic")
    expect(paths.projects).toBe("/srv/positronic/Projects")
    expect(projectsRoot(paths)).toBe("/srv/positronic/Projects/Projects")
    expect(paths.source).toEqual({ home: "env", projects: "env" })
  })

  test("rejects relative env paths", () => {
    expect(() =>
      resolvePositronicPaths({
        HOME: "/home/positronic",
        POSITRONIC_HOME: "relative/path",
      }),
    ).toThrow(/must be an absolute path/)
  })

  test("rejects `..` escapes", () => {
    expect(() =>
      resolvePositronicPaths({
        HOME: "/home/positronic",
        POSITRONIC_HOME: "/srv/../escape",
      }),
    ).toThrow(/must not contain/)
  })

  test("throws when HOME is missing", () => {
    expect(() => resolvePositronicPaths({})).toThrow(/HOME is not set/)
  })
})

describe("projectKeyForPath", () => {
  test("stable base64url sha256", () => {
    const a = projectKeyForPath("/home/positronic/Projects/foo")
    const b = projectKeyForPath("/home/positronic/Projects/foo")
    expect(a).toBe(b)
    expect(a.length).toBe(43)
    expect(/^[A-Za-z0-9_-]+$/.test(a)).toBe(true)
  })

  test("different paths yield different keys", () => {
    expect(projectKeyForPath("/a/b/c")).not.toBe(projectKeyForPath("/a/b/d"))
  })

  test("'global' for empty/root path", () => {
    expect(projectKeyForPath("")).toBe("global")
    expect(projectKeyForPath("/")).toBe("global")
  })

  test("normalizes via resolve", () => {
    expect(projectKeyForPath("/home/x/Projects/a/")).toBe(projectKeyForPath("/home/x/Projects/a"))
  })
})

describe("isDirectChild", () => {
  const parent = "/home/positronic/Projects"

  test("accepts direct child", () => {
    expect(isDirectChild(parent, resolve(parent, "foo"))).toBe(true)
  })

  test("rejects nested child", () => {
    expect(isDirectChild(parent, resolve(parent, "foo/bar"))).toBe(false)
  })

  test("rejects parent itself", () => {
    expect(isDirectChild(parent, parent)).toBe(false)
  })

  test("rejects path outside parent", () => {
    expect(isDirectChild(parent, "/somewhere/else")).toBe(false)
  })

  test("rejects parent not named Projects", () => {
    expect(isDirectChild("/home/positronic/Other", resolve("/home/positronic/Other", "foo"))).toBe(false)
  })
})
