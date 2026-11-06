import { Note } from "./note"

export const RULE_VERSION = "journal-quality-v1"

/** Limited suspicion signal, never a language validator or a truth score. */
export function suspiciousFields(content: Pick<Note.Content, "body" | "description">) {
  return (["body", "description"] as const).filter((field) => {
    const prose = (content[field] ?? "")
      .replace(/```[^]*?```|~~~[^]*?~~~/g, " ")
      .replace(/^ {4}.*$|^\s*>.*$/gm, " ")
      .replace(/`[^`]*`|"[^"\n]*"|“[^”\n]*”|「[^」]*」/g, " ")
      .replace(/https?:\/\/\S+/g, " ")
    const latin = prose.match(/\p{Script=Latin}/gu)?.length ?? 0
    const han = prose.match(/\p{Script=Han}/gu)?.length ?? 0
    // Predominantly CJK and Japanese prose are deliberately outside this rule.
    return (
      latin >= 60 &&
      han > 0 &&
      han <= 12 &&
      han / latin < 0.1 &&
      !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(prose)
    )
  })
}

export * as JournalQuality from "./quality"
