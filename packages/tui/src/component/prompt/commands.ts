export function parseSlashCommandInput(firstLine: string, restOfInput: string): [string, string] {
  const [command, ...firstLineArgs] = firstLine.trimEnd().split(/\s+/)
  return [command!, [firstLineArgs.join(" "), restOfInput.trim()].filter(Boolean).join("\n")]
}
