import { lstat, readFile, readdir } from "node:fs/promises"
import { dirname, posix, resolve, sep } from "node:path"
import { Note } from "./note"
import { Okf } from "./okf"

export interface Diagnostic {
  readonly path: string
  readonly code: string
}

/** Read-only, bounded inspection. Validity never registers files or grants access to their metadata. */
export async function inspect(root: string) {
  const issues: Diagnostic[] = []
  const diagnostics: Diagnostic[] = []
  const documents = new Map<string, string>()
  const absolute = resolve(root)
  // Inspect ancestors too: a configured root through a symlink is not safe to scan.
  const components = absolute.split(sep).filter(Boolean)
  for (let i = 0; i < components.length; i++)
    if ((await lstat(sep + components.slice(0, i + 1).join(sep))).isSymbolicLink())
      return { conformant: false, issues: [{ path: "", code: "unsafe-path" }], diagnostics, documentCount: 0 }
  let count = 0
  let bytes = 0
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
      if (++count > 16384) throw Note.fail("journal-full", "inventory-limit")
      const path = posix.join(directory, entry.name)
      const file = resolve(root, path)
      const info = await lstat(file)
      if (info.isSymbolicLink() || (!info.isDirectory() && !info.isFile())) {
        issues.push({ path, code: "unsafe-path" })
        continue
      }
      if (info.isDirectory()) {
        await walk(path)
        continue
      }
      bytes += info.size
      if (bytes > Note.LIMITS.bundleBytes) throw Note.fail("journal-full", "inventory-limit")
      if (!entry.name.endsWith(".md")) continue
      const reserved = entry.name === "index.md" || entry.name === "log.md"
      if (info.size > (reserved ? Note.LIMITS.responseBytes : Note.LIMITS.documentBytes)) {
        issues.push({ path, code: "payload-too-large" })
        continue
      }
      await Promise.resolve()
        .then(async () => {
          const document = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(file))
          if (!reserved) Okf.parse(document)
          if (entry.name === "index.md") {
            const parsed =
              document.startsWith("---\n") || document.startsWith("---\r\n") ? Okf.frontmatter(document) : undefined
            if (parsed && (directory !== "" || Object.keys(parsed.metadata).some((key) => key !== "okf_version")))
              throw Note.fail("invalid-input", "index-frontmatter")
            if (!/^# .+/m.test(parsed?.body ?? document)) throw Note.fail("invalid-input", "index-structure")
          }
          if (entry.name === "log.md") {
            if (document.startsWith("---") || !/^# .+/m.test(document))
              throw Note.fail("invalid-input", "log-structure")
            for (const match of document.matchAll(/^## (.+)$/gm))
              if (!/^\d{4}-\d{2}-\d{2}$/.test(match[1]) || !Okf.validDate(`${match[1]}T00:00:00Z`))
                throw Note.fail("invalid-input", "log-date")
          }
          documents.set(path, document)
        })
        .catch((cause: unknown) => {
          issues.push({ path, code: cause instanceof Note.Error ? cause.code : "unreadable-document" })
        })
    }
  }
  await walk("")
  for (const [path, document] of documents)
    for (const match of document.matchAll(/\]\(([^\s)]+\.md)(?:#[^)]*)?\)/g)) {
      if (/^[a-z][a-z\d+.-]*:/i.test(match[1])) continue
      const target = match[1].startsWith("/") ? match[1].slice(1) : posix.join(dirname(path), match[1])
      if (!documents.has(posix.normalize(target))) diagnostics.push({ path, code: "broken-link" })
    }
  return { conformant: issues.length === 0, issues, diagnostics, documentCount: documents.size }
}

export * as Conformance from "./conformance"
