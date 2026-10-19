import { Lexer, type Token, type Tokens } from "marked"
import type { HarnessDocument } from "./api"

export const DESCRIPTIONS = {
  agents: { label: "Rules", description: "How the agent should work" },
  soul: { label: "Identity", description: "Personality, approach and communication" },
  user: { label: "Operator", description: "Operator preferences and context" },
} as const

export type DocumentBlock = {
  id: number
  line: number
  source: string
  reading: string
  references: string
  heading?: string
  depth: number
}

// Only a display projection. The controller always sends the original document
// to the editor; comments and whitespace are never changed on the server.
export function documentBlocks(content: string): DocumentBlock[] {
  const normalized = content.replace(/\r\n?/g, "\n")
  const tokens = Lexer.lex(normalized)
  const definitions = Object.entries(tokens.links)
    .map(([label, link]) => `[${label}]: ${link.href}${link.title ? ` "${link.title}"` : ""}`)
    .join("\n")
  // Marked normalizes line endings and omits reference definitions from its
  // token array. Retain both in Source, including gaps between lexer tokens.
  const offsets: number[] = []
  for (let index = 0; index < content.length; index++) {
    offsets.push(index)
    if (content[index] === "\r" && content[index + 1] === "\n") index++
  }
  offsets.push(content.length)
  const blocks: DocumentBlock[] = []
  const position = { offset: 0, line: 0 }
  for (const [index, token] of tokens.entries()) {
    const exact = normalized.indexOf(token.raw, position.offset)
    const start =
      exact >= 0 ? exact : Math.max(position.offset, normalized.indexOf(token.raw.trimEnd(), position.offset))
    if (start > position.offset) {
      blocks.push({
        id: blocks.length,
        line: position.line,
        source: content.slice(offsets[position.offset], offsets[start]),
        reading: "",
        references: "",
        depth: 0,
      })
      position.line += normalized.slice(position.offset, start).split("\n").length - 1
    }
    const end = index === tokens.length - 1 ? normalized.length : Math.min(normalized.length, start + token.raw.length)
    blocks.push({
      id: blocks.length,
      line: position.line,
      source: content.slice(offsets[start], offsets[end]),
      reading: token.type === "space" ? "" : readingBlock(token).trim(),
      references: definitions,
      heading: token.type === "heading" ? visibleText(token).trim() : undefined,
      depth: token.type === "heading" ? token.depth : 0,
    })
    position.offset = end
    position.line += normalized.slice(start, end).split("\n").length - 1
  }
  if (position.offset < normalized.length)
    blocks.push({
      id: blocks.length,
      line: position.line,
      source: content.slice(offsets[position.offset]),
      reading: "",
      references: "",
      depth: 0,
    })
  return blocks
}

function readingBlock(token: Token): string {
  if (token.type === "code") return token.raw
  if (token.type === "space" || token.type === "checkbox") return ""
  if ((token.type === "paragraph" || token.type === "text") && token.tokens)
    return token.tokens.map((part) => readingInline(part)).join("")
  if (token.type === "html") return token.raw.replace(/<!--[\s\S]*?(?:-->|$)/g, "")
  if (token.type === "blockquote" && token.tokens)
    return token.tokens
      .map(readingBlock)
      .join("\n\n")
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n")
  if (token.type === "list") {
    const list = token as Tokens.List
    return list.items
      .map((item, index) => {
        const marker = list.ordered ? `${Number(list.start) + index}. ` : "- "
        const content =
          (item.task ? `[${item.checked ? "x" : " "}] ` : "") +
          item.tokens.map(readingBlock).filter(Boolean).join("\n\n")
        return content
          .split("\n")
          .map((line, index) => (index ? " ".repeat(marker.length) + line : marker + line))
          .join("\n")
      })
      .join(list.loose ? "\n\n" : "\n")
  }
  if (token.type === "table") {
    const table = token as Tokens.Table
    const row = (cells: Tokens.TableCell[]) =>
      `| ${cells.map((cell) => cell.tokens.map((part) => readingInline(part)).join("")).join(" | ")} |`
    return [
      row(table.header),
      `| ${table.align.map((align) => (align === "center" ? ":---:" : align === "right" ? "---:" : "---")).join(" | ")} |`,
      ...table.rows.map(row),
    ].join("\n")
  }
  return Lexer.lexInline(token.raw)
    .map((part) => readingInline(part, false))
    .join("")
}

function visibleText(token: Token): string {
  if (token.type === "html") return token.raw.replace(/<!--[\s\S]*?(?:-->|$)/g, "")
  if ("tokens" in token && token.tokens) return token.tokens.map(visibleText).join("")
  if (token.type === "list") return (token as Tokens.List).items.map(visibleText).join("\n")
  if (token.type === "table") {
    const table = token as Tokens.Table
    return [table.header, ...table.rows]
      .map((row) => row.map((cell) => cell.tokens.map(visibleText).join("")).join(" "))
      .join("\n")
  }
  return "text" in token && typeof token.text === "string" ? token.text : token.type === "br" ? "\n" : ""
}

function readingInline(token: Token, fold = true): string {
  if (token.type === "codespan") return token.raw
  if (token.type === "html") return token.raw.replace(/<!--[\s\S]*?(?:-->|$)/g, "")
  if (token.type === "text") return fold ? token.raw.replace(/\r?\n/g, " ") : token.raw
  if ("tokens" in token && token.tokens) {
    const position = { offset: 0 }
    return token.tokens.reduce((raw, child) => {
      const index = raw.indexOf(child.raw, position.offset)
      if (index < 0) return raw
      const next = readingInline(child, fold)
      position.offset = index + next.length
      return raw.slice(0, index) + next + raw.slice(index + child.raw.length)
    }, token.raw)
  }
  return token.raw
}

/** Results are matching blocks, so navigation always lands on visible text. */
export function matchingBlocks(blocks: DocumentBlock[], query: string, source: boolean) {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return []
  return blocks
    .filter((block) =>
      (source
        ? block.source
        : Lexer.lex(block.reading + (block.references ? `\n\n${block.references}` : ""))
            .map(visibleText)
            .join("\n")
      )
        .toLocaleLowerCase()
        .includes(needle),
    )
    .map((block) => block.id)
}

export function documentUsage(document: HarnessDocument) {
  const write = Math.ceil((document.content.length / document.writeLimit) * 100)
  const runtime = document.content.trim().length > document.runtimeLimit
  return {
    percent: write,
    warning: write > 100 || runtime,
    label:
      write > 100 ? `Over write limit · ${write}%` : runtime ? "Context will be truncated" : `Within limit · ${write}%`,
  }
}
