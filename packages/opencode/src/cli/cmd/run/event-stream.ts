import type { Event, Message, OpencodeClient, Part, SessionStatus } from "@opencode-ai/sdk/v2"

type RecoverOptions = {
  sessionID?: string
  maxRecoveries?: number
}

type SnapshotEvent = Extract<Event, { type: "message.updated" | "message.part.updated" | "session.status" }>

export async function* subscribeRunEvents(client: OpencodeClient, options: RecoverOptions = {}) {
  let failure: unknown
  let recoveries = 0
  let recovering = false
  const seen = new Set<string>()
  const snapshot = new Map<string, string>()

  while (true) {
    const abort = new AbortController()
    failure = undefined
    const events = await client.event.subscribe(undefined, {
      signal: abort.signal,
      sseMaxRetryAttempts: 1,
      onSseError: (error) => {
        failure = error
      },
    })
    const iterator = events.stream[Symbol.asyncIterator]()

    try {
      if (recovering) {
        const connected = await iterator.next()
        if (connected.done) throw new Error("Recovery subscription closed before readiness")
        recovering = false
        const recovered = await recoverSnapshot(client, options.sessionID!, snapshot)
        for (const event of recovered) {
          const key = eventKey(event)
          if (seen.has(key)) continue
          seen.add(key)
          yield event
        }
      }

      while (true) {
        const next = await iterator.next()
        if (next.done) break
        const event = next.value
        const key = eventKey(event)
        if (seen.has(key)) continue
        seen.add(key)
        yield event
      }
    } catch (error) {
      failure = error
    } finally {
      abort.abort()
    }

    if (!options.sessionID || recoveries >= (options.maxRecoveries ?? 3)) {
      throw new Error("Session event stream closed before completion; inspect the session for missing output", {
        cause: failure,
      })
    }

    recoveries += 1
    recovering = true
  }
}

async function recoverSnapshot(
  client: OpencodeClient,
  sessionID: string,
  fingerprints: Map<string, string>,
): Promise<Array<SnapshotEvent>> {
  const [children, statuses] = await Promise.all([client.session.children({ sessionID }), client.session.status()])
  const sessionIDs = [sessionID, ...(children.data ?? []).map((item) => item.id)]
  const messages = await Promise.all(sessionIDs.map((id) => client.session.messages({ sessionID: id, limit: 200 })))
  const output: Array<SnapshotEvent> = []
  for (const response of messages) {
    for (const message of response.data ?? []) {
      const info = message.info as Message
      const messageKey = `message.updated:${info.id}`
      const messageFingerprint = JSON.stringify(info)
      if (fingerprints.get(messageKey) !== messageFingerprint) {
        fingerprints.set(messageKey, messageFingerprint)
        output.push({
          id: `recovery:${messageKey}`,
          type: "message.updated",
          properties: { sessionID: info.sessionID, info },
        })
      }
      for (const part of message.parts as Array<Part>) {
        const partKey = `message.part.updated:${part.id}`
        const partFingerprint = JSON.stringify(part)
        if (fingerprints.get(partKey) === partFingerprint) continue
        fingerprints.set(partKey, partFingerprint)
        output.push({
          id: `recovery:${partKey}`,
          type: "message.part.updated",
          properties: {
            sessionID: info.sessionID,
            part,
            time: Date.now(),
          },
        })
      }
    }
  }

  for (const id of sessionIDs) {
    const status = statuses.data?.[id] as SessionStatus | undefined
    if (!status) continue
    output.push({
      id: `recovery:session.status:${id}:${JSON.stringify(status)}`,
      type: "session.status",
      properties: { sessionID: id, status },
    })
  }
  return output
}

function eventKey(event: Event) {
  if (event.type === "message.updated") return `${event.type}:${event.properties.info.id}:${JSON.stringify(event.properties.info)}`
  if (event.type === "message.part.updated") return `${event.type}:${event.properties.part.id}:${JSON.stringify(event.properties.part)}`
  if (event.type === "session.status") {
    return `${event.type}:${event.properties.sessionID}:${JSON.stringify(event.properties.status)}`
  }
  return event.id
}
