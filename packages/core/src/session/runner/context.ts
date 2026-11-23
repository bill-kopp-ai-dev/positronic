export * as SessionRunnerContext from "./context"

import { Message, type Model } from "@opencode-ai/llm"
import { Effect } from "effect"
import type { Database } from "../../database/database"
import { SessionHistory } from "../history"
import { SessionMessage } from "../message"
import { toLLMMessage } from "./to-llm-message"

type DatabaseService = Database.Interface["db"]

export interface Context {
  /** Provider messages, in session order. */
  readonly messages: readonly Message[]
  /** Text of the last user message, used to build the turn context. */
  readonly lastUserText: string
  /** Id of the last user message, used as the assistant parent. */
  readonly lastUserMessageID?: SessionMessage.ID
}

/**
 * Build the provider context from the projected history, one page at a time.
 *
 * Every page is decoded, transformed and released before the next page is
 * read, so the raw rows, the decoded messages and the provider representation
 * of the whole Session never coexist. The provider representation itself is
 * kept, because the request to the provider needs all of it.
 */
export const build = Effect.fnUntraced(function* (
  db: DatabaseService,
  reader: SessionHistory.Reader,
  model: Model,
  limit: number = SessionHistory.PageSize,
) {
  const messages: Message[] = []
  let lastUserText = ""
  let lastUserMessageID: SessionMessage.ID | undefined
  yield* SessionHistory.forEachEntryPage(db, reader, limit, (page) =>
    Effect.sync(() => {
      for (const entry of page) {
        if (entry.message.type === "user") {
          lastUserText = entry.message.text
          lastUserMessageID = entry.message.id
        }
        messages.push(...toLLMMessage(entry.message, model))
      }
    }),
  )
  return {
    messages,
    lastUserText,
    ...(lastUserMessageID ? { lastUserMessageID } : {}),
  } satisfies Context
})
