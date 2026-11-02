import { expect, test } from "bun:test"
import { readFile, readlink, lstat, mkdtemp, rm } from "node:fs/promises"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"

const root = resolve(import.meta.dir, "../..")
const catalog = await Bun.file(join(root, "positronic/upstream/patches.json")).json()
const families = await Bun.file(join(root, "positronic/upstream/families.json")).json()

test("verify accepts exact pinned-upstream reversions and rejects uncatalogued bytes or removal", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-verify-reversion-"))
  const script = `
import hashlib, json, pathlib, shutil, subprocess, sys
root = pathlib.Path(sys.argv[1])
def git(*args):
    return subprocess.check_output(["git", *args], cwd=root)
git("init", "-q")
files = {"packages/example/file.ts": "export const value = 1\\n"}
for name in ["opencode-core", "platform", "runtime"]:
    files[f"packages/{name}/package.json"] = "{}\\n"
for name, data in files.items():
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data)
git("add", ".")
git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", "commit", "-qm", "fixture base")
base = git("rev-parse", "HEAD").decode().strip()
catalog = root / "positronic/upstream"
catalog.mkdir(parents=True)
for name, value in {
    "audit.json": {"upstreamBase": base},
    "source-map.json": [{"source": "packages/example/file.ts", "target": "packages/example/file.ts", "sha256": hashlib.sha256(b"historical fork").hexdigest()}],
    "families.json": [],
    "patches.json": {"patches": [], "managedPaths": sorted(files)},
}.items():
    (catalog / name).write_text(json.dumps(value))
target = root / "positronic/scripts/positronic-fork.py"
target.parent.mkdir(parents=True)
shutil.copyfile(sys.argv[2], target)
def verify():
    return subprocess.run([sys.executable, str(target), "verify"], cwd=root, capture_output=True)
result = verify()
assert result.returncode == 0, result.stderr.decode()
(root / "packages/example/file.ts").write_text("unreviewed bytes")
assert verify().returncode != 0
(root / "packages/example/file.ts").unlink()
assert verify().returncode != 0
`
  try {
    const result = Bun.spawnSync(["python3", "-c", script, directory, join(root, "positronic/scripts/positronic-fork.py")])
    expect(result.stderr.toString()).toBe("")
    expect(result.exitCode).toBe(0)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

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
