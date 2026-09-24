/**
 * Static analysis guard for the Goal Workshop text-node shapes.
 *
 * The OpenTUI reconciler crashes when a `<text>` renderable receives
 * either:
 *
 *   1. more than one child expression that is not a string, or
 *   2. a `<text>` or `<box>` nested inside another `<text>`, or
 *   3. a mix of literal text and a `{expr}` on the same line.
 *
 * The crash surfaces as
 * `TextNodeRenderable only accepts strings, TextNodeRenderable
 * instances, or StyledText instances` and is only visible at runtime
 * in the TUI. We pin the invariant at the AST level so the bug can't
 * regress silently.
 */
import { describe, expect, test } from "bun:test"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(import.meta.dir, "..", "..", "..", "src", "feature-plugins", "positronic", "goals")

function listTsx(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...listTsx(full))
    else if (entry.endsWith(".tsx")) out.push(full)
  }
  return out
}

type Issue = { file: string; line: number; rule: string; sample: string }

function findIssues(path: string, source: string): Issue[] {
  const issues: Issue[] = []
  const lines = source.split("\n")
  // Build a set of character ranges that fall inside a `{...}`
  // expression so we can skip `<text>` tags used as JSX prop values.
  const exprRanges = expressionRanges(lines)
  const insideExpr = (line: number, col: number): boolean => {
    return exprRanges.some((r) => r.line === line && col >= r.start && col <= r.end)
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ""
    // Skip comment-only lines.
    const trimmed = line.trim()
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) continue

    // Look for `<text` in this line that is NOT inside an expression.
    let searchFrom = 0
    while (true) {
      const idx = line.indexOf("<text", searchFrom)
      if (idx < 0) break
      if (insideExpr(i, idx)) {
        searchFrom = idx + 5
        continue
      }
      // Confirm it's a tag, not a substring.
      const after = line.charAt(idx + 5)
      if (after !== " " && after !== ">" && after !== "/") {
        searchFrom = idx + 5
        continue
      }
      // Find end of tag opening.
      const closeOpen = line.indexOf(">", idx)
      if (closeOpen < 0) {
        searchFrom = idx + 5
        continue
      }
      // Find matching </text>.
      let depth = 1
      let buf = ""
      let cursor = closeOpen + 1
      for (let j = i; cursor !== -1 && j < lines.length && depth > 0; j++) {
        const innerLine = lines[j] ?? ""
        if (j > i) buf += "\n"
        // When j>i, consume the line from start.
        const slice = j === i ? innerLine.slice(closeOpen + 1) : innerLine
        buf += slice
        const openCount = (slice.match(/<text(\s[^>]*)?>/g) ?? []).length
        const closeCount = (slice.match(/<\/text>/g) ?? []).length
        depth += openCount - closeCount
        if (depth === 0) {
          // Trim the trailing closing tag.
          const lastClose = buf.lastIndexOf("</text>")
          if (lastClose >= 0) buf = buf.slice(0, lastClose)
          break
        }
        cursor = -1
      }
      const jsxChildren = countJsxChildren(buf)
      if (jsxChildren >= 2) {
        issues.push({
          file: path,
          line: i + 1,
          rule: "text-multiple-children",
          sample: line.slice(0, 120),
        })
      }
      if (/<text(\s[^>]*)?>/.test(buf)) {
        issues.push({
          file: path,
          line: i + 1,
          rule: "text-nested-text",
          sample: line.slice(0, 120),
        })
      }
      if (/<box(\s[^>]*)?>/.test(buf)) {
        issues.push({
          file: path,
          line: i + 1,
          rule: "text-nested-box",
          sample: line.slice(0, 120),
        })
      }
      searchFrom = closeOpen + 1
    }
  }
  return issues
}

/**
 * Computes (line, [startCol, endCol]) for every `{ ... }` expression
 * across the source. Used to skip `<text>` tags that appear as
 * values of JSX attributes (e.g. `fallback={<text>...</text>}`).
 */
function expressionRanges(lines: string[]): Array<{ line: number; start: number; end: number }> {
  const ranges: Array<{ line: number; start: number; end: number }> = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ""
    let depth = 0
    let start = -1
    for (let c = 0; c < line.length; c++) {
      if (line[c] === "{") {
        if (depth === 0) start = c
        depth++
      } else if (line[c] === "}") {
        depth--
        if (depth === 0 && start >= 0) {
          ranges.push({ line: i, start, end: c })
          start = -1
        }
      }
    }
  }
  return ranges
}

/**
 * Counts top-level JSX children inside a body. Children are delimited
 * by `>`, `<`, `{`, and `}`. Whitespace is ignored. A pure expression
 * like `{x}` counts as 1 child; mixed `text {x}` counts as 2.
 */
function countJsxChildren(body: string): number {
  let count = 0
  let i = 0
  let insideTag = false
  while (i < body.length) {
    const ch = body[i]
    if (ch === "<") {
      // skip until matching '>'
      const next = body.indexOf(">", i)
      if (next < 0) return count
      i = next + 1
      insideTag = false
      continue
    }
    if (ch === "{") {
      // skip expression body matching braces
      let depth = 1
      i++
      while (i < body.length && depth > 0) {
        if (body[i] === "{") depth++
        else if (body[i] === "}") depth--
        i++
      }
      count++
      continue
    }
    if (/\S/.test(ch ?? "")) {
      // literal text run
      count++
      while (i < body.length && body[i] !== "<" && body[i] !== "{") i++
      continue
    }
    i++
    void insideTag
  }
  return count
}

describe("goal workshop — text renderable shapes", () => {
  const files = listTsx(ROOT)
  test(`scans ${files.length} tsx files under goals/`, () => {
    expect(files.length).toBeGreaterThan(0)
  })

  for (const file of files) {
    const source = readFileSync(file, "utf8")
    const issues = findIssues(file, source)
    test(`${file.split("/").pop()}: every <text> is single-child`, () => {
      expect(issues).toEqual([])
    })
  }
})
