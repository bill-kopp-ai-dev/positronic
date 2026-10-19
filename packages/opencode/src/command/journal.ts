import { Schema } from "effect"
import { Note } from "@positronic/journal"

type Name = "journal-read" | "journal-add"

export const isName = (name: string): name is Name => name === "journal-read" || name === "journal-add"

/** Parse only flags before the delimiter. The note body never becomes options or executable template syntax. */
export function parse(name: Name, raw: string) {
  const options: Record<string, string> = {}
  const allowed = name === "journal-add" ? ["target"] : ["target", "text", "note", "cursor", "limit"]
  let rest = raw.trimStart()
  let delimited = false
  while (rest.startsWith("--")) {
    if (/^--(?:\s|$)/.test(rest)) {
      rest = rest.replace(/^--(?:\s|$)/, "")
      delimited = true
      break
    }
    const flag = /^--([a-z-]+)\s+/.exec(rest)
    if (!flag || !allowed.includes(flag[1])) throw new Error(`Invalid /${name} option; use --target <name|key|global>`)
    if (Object.hasOwn(options, flag[1])) throw new Error(`Duplicate --${flag[1]}`)
    rest = rest.slice(flag[0].length)
    const value = /^("(?:[^"\\]|\\.)*"|'[^']*'|[^\s"']+)(?=\s|$)/.exec(rest)
    if (!value || value[0].startsWith("--")) throw new Error(`Missing value for --${flag[1]}`)
    options[flag[1]] = value[0].startsWith('"')
      ? Schema.decodeUnknownSync(Schema.fromJsonString(Schema.String))(value[0])
      : value[0].startsWith("'")
        ? value[0].slice(1, -1)
        : value[0]
    rest = rest.slice(value[0].length).trimStart()
  }
  const target = options.target === undefined ? undefined : Schema.decodeUnknownSync(Note.TargetName)(options.target)
  if (name === "journal-add") {
    if (Object.keys(options).length && !delimited)
      throw new Error("Use /journal-add --target <name|key|global> -- <text>")
    const sourceText = delimited || Object.keys(options).length ? rest : raw
    if (!sourceText.trim()) throw new Error("/journal-add requires source text")
    return { target, sourceText }
  }
  if (delimited || rest)
    throw new Error("Use /journal-read [--target <name|key|global>] [--text <query> | --note <id>]")
  if (options.note !== undefined && ["text", "cursor", "limit"].some((key) => options[key] !== undefined))
    throw new Error("--note cannot be combined with --text, --cursor or --limit")
  const filter = Schema.decodeUnknownSync(Note.Filter)({
    ...(options.text !== undefined ? { text: options.text } : {}),
    ...(options.cursor !== undefined ? { cursor: options.cursor } : {}),
    limit: options.limit === undefined ? 20 : Number(options.limit),
  })
  return {
    target,
    ...filter,
    ...(options.note !== undefined ? { noteId: Schema.decodeUnknownSync(Note.ID)(options.note) } : {}),
  }
}

export function render(name: Name, template: string, raw: string) {
  // A replacement callback preserves literal $&, $` and $' in source text.
  return template.replaceAll("$ARGUMENTS", () => JSON.stringify(parse(name, raw))).trim()
}

export * as JournalCommand from "./journal"
