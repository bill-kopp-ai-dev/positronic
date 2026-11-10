import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileLock, LockBusy } from "../src/file-lock"

test("flock excludes independent processes and survives a writer SIGKILL without replacing its inode", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-flock-"))
  const path = join(directory, "writer.flock")
  const script = join(directory, "writer.ts")
  await writeFile(script, `import { fileLock } from ${JSON.stringify(join(import.meta.dir, "../src/file-lock.ts"))};
    const lock = await fileLock(process.argv[2], 0);
    console.log("ready");
    await new Promise(() => {});`)
  const child = Bun.spawn([process.execPath, script, path], { stdout: "pipe", stderr: "inherit" })
  try {
    const reader = child.stdout.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("ready")
    reader.releaseLock()
    const before = await stat(path)
    await expect(fileLock(path, 0)).rejects.toBeInstanceOf(LockBusy)
    child.kill("SIGKILL")
    await child.exited
    const acquired = await fileLock(path, 0)
    expect(acquired.inode).toBe(String(before.ino))
    expect(acquired.device).toBe(String(before.dev))
    await acquired.close()
    expect((await stat(path)).ino).toBe(before.ino)
    expect(await readFile(path, "utf8")).toBe("")
  } finally {
    if (child.exitCode === null) child.kill("SIGKILL")
    await child.exited
    await rm(directory, { recursive: true, force: true })
  }
})

test("a missing recovery lease is never created and unsafe lock files are rejected", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-flock-"))
  const path = join(directory, "writer.flock")
  try {
    await expect(fileLock(path, 0, true)).rejects.toThrow()
    expect(await Bun.file(path).exists()).toBe(false)
    await writeFile(path, "", { mode: 0o666 })
    // Apply exact mode independently of the caller's umask.
    const { chmod } = await import("node:fs/promises")
    await chmod(path, 0o666)
    await expect(fileLock(path, 0)).rejects.toThrow("private regular file")
  } finally { await rm(directory, { recursive: true, force: true }) }
})
