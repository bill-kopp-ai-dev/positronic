import { Schema } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"

export const StorageID = Schema.String.check(Schema.isPattern(/^[a-f0-9-]{36}$/))
export const error = (reason: MemoryGraph.MemoryGraphError["reason"], message: string) =>
  new MemoryGraph.MemoryGraphError({ reason, message })

export * as MemoryStorage from "./storage"
