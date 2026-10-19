import { expect, test } from "bun:test"
import { readFile, readlink, lstat } from "node:fs/promises"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dir, "../..")
const catalog = await Bun.file(join(root, "positronic/upstream/patches.json")).json()
const families = await Bun.file(join(root, "positronic/upstream/families.json")).json()

test("inherited ignore rules cannot omit audited sources from a new clone", () => {
  const result = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: root })
  expect(result.exitCode).toBe(0)
  const tracked = new Set(result.stdout.toString().split("\0"))
  expect(catalog.managedPaths.filter((path: string) => !tracked.has(path))).toEqual([])
})

// A missing/reverted hunk, missing owned source or altered native patch must
// fail before sync/build. Behavioral package regressions run alongside this gate.
for (const family of families) {
  test(`audited patches and owned sources remain applied: ${family.name}`, async () => {
    const patches = catalog.patches.filter((patch: { family: string }) => patch.family === family.name)
    expect(patches.length).toBeGreaterThan(0)
    expect(await Bun.file(join(root, family.adr)).exists()).toBe(true)
    for (const patch of patches) {
      const data = await readFile(join(root, "positronic/upstream", patch.path))
      expect(new Bun.CryptoHasher("sha256").update(data).digest("hex")).toBe(patch.sha256)
      for (const file of patch.files) {
        if (file.status === "D") {
          expect(await Bun.file(join(root, file.path)).exists()).toBe(false)
          continue
        }
        const path = join(root, file.path)
        const info = await lstat(path)
        const source = info.isSymbolicLink() ? Buffer.from(await readlink(path)) : await readFile(path)
        expect(new Bun.CryptoHasher("sha256").update(source).digest("hex")).toBe(file.sha256)
      }
    }
  })
}

test("workspace names are unique and the facade has no application dependency", async () => {
  const paths: string[] = []
  for await (const path of new Bun.Glob("packages/**/package.json").scan({ cwd: root })) {
    if (path.includes("/node_modules/") || path.includes("/dist/")) continue
    if (path.split("/").length > 4) continue
    paths.push(path)
  }
  const packages = await Promise.all(paths.map((path) => Bun.file(join(root, path)).json()))
  const names = packages.map((pkg) => pkg.name)
  expect(new Set(names).size).toBe(names.length)
  for (const name of ["opencode-core", "platform", "runtime"]) {
    const pkg = await Bun.file(join(root, "packages", name, "package.json")).json()
    expect(Object.keys(pkg.dependencies).filter((dep) => dep === "opencode" || dep.startsWith("@positronic/"))).toEqual(
      [],
    )
  }
})
