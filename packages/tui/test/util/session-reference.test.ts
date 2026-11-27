import { describe, expect, test } from "bun:test"
import { exactSessionID, loadExactSession, messageSessionReferences } from "../../src/util/session-reference"

describe("session references", () => {
  test("keeps complete session IDs and removes duplicate references", () => {
    expect(messageSessionReferences("Open ses_agenda_42, then `ses_goal_7`. Again ses_agenda_42.")).toEqual([
      "ses_agenda_42",
      "ses_goal_7",
    ])
    expect(messageSessionReferences("ses_ is not a session ID")).toEqual([])
    expect(exactSessionID("ses_")).toBeUndefined()
  })

  test("opens only the exact session the server confirms", async () => {
    const session = { id: "ses_goal_7" }
    expect(await loadExactSession({ sessionID: session.id, get: async () => ({ data: session }) })).toEqual(session)
    expect(await loadExactSession({ sessionID: session.id, get: async () => ({ data: { id: "ses_other" } }) })).toBeUndefined()
    expect(await loadExactSession({ sessionID: session.id, get: () => Promise.reject(new Error("gone")) })).toBeUndefined()
  })
})
