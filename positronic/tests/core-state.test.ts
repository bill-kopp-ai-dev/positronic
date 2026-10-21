import { describe, expect, test } from "bun:test"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { compare, manifest } from "../scripts/positronic-core-state"

describe("F4.0 offline state observations", () => {
  test("hashes bytes/metadata/symlinks and excludes only disposable descendants", () => {
    const root = mkdtempSync(join(tmpdir(), "positronic-f402-state-"))
    try {
      mkdirSync(join(root, "identity"))
      mkdirSync(join(root, "runtime/cache"), { recursive: true })
      mkdirSync(join(root, "runtime/tmp"))
      writeFileSync(join(root, "identity/SOUL.md"), "preserve this identity")
      chmodSync(join(root, "identity/SOUL.md"), 0o600)
      symlinkSync("SOUL.md", join(root, "identity/current"))
      const before = manifest(root)
      writeFileSync(join(root, "runtime/cache/disposable"), "cache")
      writeFileSync(join(root, "runtime/tmp/disposable"), "tmp")
      expect(compare(before, manifest(root))).toMatchObject({ passed: true, added: [], changed: [] })
      expect(before.find(entry => entry.path === "identity/SOUL.md")).toMatchObject({ mode: 0o600, size: 22 })
      expect(before.find(entry => entry.path === "identity/current")).toMatchObject({ type: "symlink", link: "SOUL.md" })
      writeFileSync(join(root, "identity/SOUL.md"), "changed identity")
      expect(compare(before, manifest(root))).toMatchObject({ passed: false, unexpected: ["identity/SOUL.md"], preserved: { identity: false } })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("allows inventoried runtime changes and empty identity/versions; rejects removals and reseeding", () => {
    const root = mkdtempSync(join(tmpdir(), "positronic-f402-diff-"))
    try {
      mkdirSync(join(root, "identity"))
      mkdirSync(join(root, "runtime/state/opencode/locks/example.lock"), { recursive: true })
      writeFileSync(join(root, "runtime/db.sqlite"), "baseline")
      writeFileSync(join(root, "runtime/state/opencode/locks/example.lock/meta.json"), "lock")
      const before = manifest(root)
      writeFileSync(join(root, "runtime/db.sqlite"), "runtime writes")
      mkdirSync(join(root, "identity/versions"))
      expect(compare(before, manifest(root))).toMatchObject({ passed: true, added: ["identity/versions"], changed: ["runtime/db.sqlite"] })
      rmSync(join(root, "runtime/state/opencode/locks/example.lock"), { recursive: true })
      expect(compare(before, manifest(root)).removed).toContain("runtime/state/opencode/locks/example.lock/meta.json")
      expect(compare(before, manifest(root)).passed).toBe(true)
      writeFileSync(join(root, "identity/versions/unexpected"), "seed")
      expect(compare(before, manifest(root)).passed).toBe(false)
      rmSync(join(root, "identity/versions"), { recursive: true })
      rmSync(join(root, "runtime/db.sqlite"))
      const loss = compare(before, manifest(root))
      expect(loss.passed).toBe(false)
      expect(loss.removed).toContain("runtime/db.sqlite")
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("detects owner, mode, type and symlink changes independently of property order", () => {
    const entry = { path: "policy.json", type: "file", uid: 1000, gid: 1000, mode: 0o600, sha256: "abc", size: 3 }
    expect(compare([entry], [{ size: 3, sha256: "abc", mode: 0o600, gid: 1000, uid: 1000, type: "file", path: "policy.json" }]).passed).toBe(true)
    for (const delta of [{ uid: 0 }, { gid: 0 }, { mode: 0o644 }, { type: "symlink", link: "elsewhere" }]) {
      expect(compare([entry], [{ ...entry, ...delta }]).passed).toBe(false)
    }
  })
})
