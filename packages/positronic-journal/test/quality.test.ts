import { expect, test } from "bun:test"
import { JournalQuality } from "../src/quality"
import { JournalErrorMessage } from "../src/error-message"
import { Note } from "../src/note"

const prose =
  "O teste de funcionamento confirmou o estado dos servidores de clima e mapas, com respostas válidas para as chamadas realizadas."

test("quality rule flags isolated Han without asserting semantic corruption", () => {
  expect(JournalQuality.suspiciousFields({ body: `${prose} 两条 consultas.` })).toEqual(["body"])
  expect(JournalQuality.suspiciousFields({ body: prose, description: `${prose} 两条 consultas.` })).toEqual([
    "description",
  ])
  for (const body of [
    prose,
    "天气服务正常运行，所有测试已经完成。",
    "English WeatherFully and getStatus are technical identifiers.",
    `${prose} \`两条\``,
    `${prose}\n> 两条`,
    `${prose} “两条”`,
    `${prose}\n\`\`\`text\n两条\n\`\`\``,
    `${prose} https://example.org/两条`,
    `${prose} 日本語の説明です`,
  ])
    expect(JournalQuality.suspiciousFields({ body })).toEqual([])
})

test("errors never echo unknown codes, messages or non-domain diagnostics", () => {
  expect(JournalErrorMessage.message(Note.fail("io", "secret-body-token"))).not.toContain("secret-body-token")
  expect(JournalErrorMessage.message(new Error("secret environment"))).not.toContain("secret environment")
  expect(JournalErrorMessage.message(Note.fail("forbidden", "request-owner"))).toContain("forbidden (request-owner)")
  expect(JournalErrorMessage.message(Note.fail("conflict", "request-expired"))).toContain("conflict (request-expired)")
})
