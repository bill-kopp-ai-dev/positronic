export function parseSlashCommandInput(firstLine: string, restOfInput: string): [string, string] {
  const [command, ...firstLineArgs] = firstLine.trimEnd().split(/\s+/)
  return [command!, [firstLineArgs.join(" "), restOfInput.trim()].filter(Boolean).join("\n")]
}

export function parseProjectOpen(input: string): { identifier?: string; error?: string } | undefined {
  const match = /^\/project-open(?:\s+([\s\S]*))?$/.exec(input.trim())
  if (!match) return undefined
  const argument = (match[1] ?? "").trim()
  if (!argument) return { error: "informe um nome, chave ou caminho absoluto" }
  const quoted = /^(["'])(.*?)\1$/.exec(argument)
  if (quoted && quoted[2] && !quoted[2].includes(quoted[1]!)) return { identifier: quoted[2] }
  const bracketed = /^<([^<>]+)>$/.exec(argument)
  if (bracketed && bracketed[1]!.trim()) return { identifier: bracketed[1]!.trim() }
  // Tolerate an accidentally unclosed leading delimiter only for a single token.
  const unclosed = /^["'<]([^\s"'<>]+)$/.exec(argument)
  if (unclosed) return { identifier: unclosed[1] }
  if (/^[^\s"'<>][^\s"<>]*$/.test(argument) && !argument.endsWith("'")) return { identifier: argument }
  return { error: "informe exatamente um identificador; use aspas para caminhos com espaços" }
}

export function parseProjectClose(input: string): { error?: string } | undefined {
  const trimmed = input.trim()
  if (!trimmed.startsWith("/project-close")) return undefined
  if (trimmed === "/project-close") return {}
  if (/^\/project-close\s/.test(trimmed)) return { error: "project-close não aceita argumentos" }
  return undefined
}
