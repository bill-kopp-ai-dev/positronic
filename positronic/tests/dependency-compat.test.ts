import { test, expect } from "bun:test"
import { createRequire } from "node:module"
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dir, "../..")

// Resolve the installed consumer, including Bun's patch/peer suffix, so these
// checks exercise its actual dependency graph rather than a substitute module.
function dependency(name: string, version: string) {
  const paths = Array.from(new Bun.Glob(
    `node_modules/.bun/${name.replaceAll("/", "+")}@${version}*/node_modules/${name}/package.json`,
  ).scanSync({ cwd: root, dot: true }))
  expect(paths).toHaveLength(1)
  return createRequire(join(root, paths[0]))(name)
}

test("Babel module resolver expands glob roots with the corrected glob API", async () => {
  const dir = await mkdtemp(join(tmpdir(), "positronic-babel-"))
  try {
    await mkdir(join(dir, "roots", "lib"), { recursive: true })
    await writeFile(join(dir, "roots", "lib", "value.js"), "export default 1")
    const babel = dependency("@babel/core", "7.29.6")
    const result = babel.transformSync('import value from "value"', {
      filename: join(dir, "entry.js"),
      configFile: false,
      babelrc: false,
      plugins: [[dependency("babel-plugin-module-resolver", "5.0.2"), { root: [join(dir, "roots", "*")] }]],
    })
    expect(result.code).toContain('"./roots/lib/value"')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("dir-compare and filelist retain filtering with minimatch 11", async () => {
  const dir = await mkdtemp(join(tmpdir(), "positronic-filter-"))
  try {
    await mkdir(join(dir, "left"))
    await mkdir(join(dir, "right"))
    await writeFile(join(dir, "left", "keep.ts"), "same")
    await writeFile(join(dir, "right", "keep.ts"), "same")
    await writeFile(join(dir, "left", "skip.txt"), "different")
    const compare = dependency("dir-compare", "4.2.0")
    expect(compare.compareSync(join(dir, "left"), join(dir, "right"), {
      compareContent: true, includeFilter: "*.ts",
    }).same).toBe(true)
    expect(new (dependency("filelist", "1.0.6").FileList)(join(dir, "left", "*.ts")).toArray())
      .toEqual([join(dir, "left", "keep.ts")])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("asar crawls and unpacks files with promise glob and named minimatch", async () => {
  const dir = await mkdtemp(join(tmpdir(), "positronic-asar-"))
  try {
    await mkdir(join(dir, "source"))
    await writeFile(join(dir, "source", "packed.js"), "export default 1")
    await writeFile(join(dir, "source", "unpacked.txt"), "unpacked")
    const asar = dependency("@electron/asar", "3.4.1")
    await asar.createPackageWithOptions(join(dir, "source"), join(dir, "app.asar"), { unpack: "*.txt" })
    expect(asar.extractFile(join(dir, "app.asar"), "packed.js").toString()).toBe("export default 1")
    expect(await readFile(join(dir, "app.asar.unpacked", "unpacked.txt"), "utf8")).toBe("unpacked")
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}, 10_000)

test("legacy rimraf keeps async and sync glob removal within the selected files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "positronic-rimraf-"))
  try {
    await writeFile(join(dir, "keep.txt"), "keep")
    await writeFile(join(dir, "one.tmp"), "remove")
    const rimraf = dependency("rimraf", "2.6.3")
    await new Promise<void>((done, fail) => rimraf(join(dir, "*.tmp"), (error: Error | null) => error ? fail(error) : done()))
    expect(await Bun.file(join(dir, "one.tmp")).exists()).toBe(false)
    await writeFile(join(dir, "two.tmp"), "remove")
    rimraf.sync(join(dir, "*.tmp"))
    expect(await Bun.file(join(dir, "two.tmp")).exists()).toBe(false)
    expect(await readFile(join(dir, "keep.txt"), "utf8")).toBe("keep")
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
