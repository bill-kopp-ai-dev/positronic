import { expect, test } from "bun:test"
import {
  documentBlocks,
  documentUsage,
  matchingBlocks,
} from "../../../src/feature-plugins/positronic/agent-harness/presentation"

test("reading hides comments, folds prose, preserves hard breaks and literal code", () => {
  const source =
    "# Regras\n\n<!-- hidden\ninstallation -->\n\nOlá **mundo**,\nsegunda linha.  \nQuebra explícita.\n\n`<!-- inline literal -->`\n\n~~~md\n<!-- code literal -->\n~~~\n"
  const blocks = documentBlocks(source)
  const reading = blocks.map((block) => block.reading).join("\n")
  expect(blocks.map((block) => block.source).join("")).toBe(source)
  expect(reading).not.toContain("installation")
  expect(reading).toContain("Olá **mundo**, segunda linha.  \nQuebra explícita.")
  expect(reading).toContain("`<!-- inline literal -->`")
  expect(reading).toContain("~~~md\n<!-- code literal -->\n~~~")
})

test("source retains CRLF, link definitions, tabs, trailing spaces and final newline", () => {
  for (const source of [
    '# Olá 🐱\r\n\r\n[link][ref]\r\n\r\n[ref]: https://example.test "Title"\r\n',
    "\tindented\n\n- item\nlong line  ",
    "# Heading\rA paragraph\r",
    "[ref]: https://example.test\n",
    "\n\n",
    "- item without final newline ",
  ])
    expect(
      documentBlocks(source)
        .map((block) => block.source)
        .join(""),
    ).toBe(source)
})

test("sections use stable distinct block IDs and real source lines; code headings are excluded", () => {
  const blocks = documentBlocks("# Title\n\n## Repeated\n\n```md\n## Literal\n```\n\nRepeated\n--------\n")
  expect(blocks.filter((block) => block.heading).map((block) => [block.heading, block.line])).toEqual([
    ["Title", 0],
    ["Repeated", 2],
    ["Repeated", 8],
  ])
  expect(new Set(blocks.map((block) => block.id)).size).toBe(blocks.length)
})

test("nested lists, quotes, tasks and tables preserve structure and code comments", () => {
  const source =
    "- [x] Item <!-- hidden -->\n  - nested\n\n  ~~~md\n  <!-- literal -->\n  ~~~\n\n> prose\n> continues <!-- hidden -->\n\n| A | B |\n| --- | ---: |\n| yes <!-- hidden --> | `<!-- literal -->` |\n"
  const reading = documentBlocks(source)
    .map((block) => block.reading)
    .join("\n")
  expect(reading).not.toContain("hidden")
  expect(reading).toContain("- [x] Item")
  expect(reading).toContain("- nested")
  expect(reading).toContain("<!-- literal -->")
  expect(reading).toContain("> prose continues")
  expect(reading).toContain("---:")
})

test("search returns visible blocks, is literal and ignores hidden syntax/comments", () => {
  const blocks = documentBlocks(
    "# Olá 🐱\n\n<!-- secret -->\n\n**Texto**\ncontinua [link][ref].\n\nTexto final.\n\n[ref]: https://example.test\n",
  )
  expect(matchingBlocks(blocks, "TEXTO", false)).toHaveLength(2)
  expect(matchingBlocks(blocks, "texto continua", false)).toHaveLength(1)
  expect(matchingBlocks(blocks, "secret", false)).toEqual([])
  expect(matchingBlocks(blocks, "secret", true)).toHaveLength(1)
  expect(matchingBlocks(blocks, "**", false)).toEqual([])
  expect(matchingBlocks(blocks, "**", true)).toHaveLength(1)
  expect(matchingBlocks(blocks, "🐱", false)).toHaveLength(1)
  expect(matchingBlocks(blocks, "[ref]", false)).toEqual([])
  expect(matchingBlocks(blocks, " ", false)).toEqual([])
})

test("limit status distinguishes exact UTF-16 write size and trimmed runtime budget", () => {
  const base = { content: "🐱", writeLimit: 2, runtimeLimit: 2 }
  expect(documentUsage(base as Parameters<typeof documentUsage>[0])).toMatchObject({ percent: 100, warning: false })
  expect(documentUsage({ ...base, content: " 🐱 " } as Parameters<typeof documentUsage>[0])).toMatchObject({
    percent: 200,
    warning: true,
    label: "Over write limit · 200%",
  })
  expect(documentUsage({ ...base, content: "123", writeLimit: 10 } as Parameters<typeof documentUsage>[0]).label).toBe(
    "Context will be truncated",
  )
})
