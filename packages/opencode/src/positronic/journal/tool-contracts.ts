import { Schema } from "effect"
import { Note } from "@positronic/journal"

export const Read = Schema.Struct({
  target: Note.TargetName,
  action: Schema.Literals(["list", "search", "read", "index"]),
  noteId: Schema.optional(Note.ID),
  filter: Schema.optional(Note.Filter),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export const Request = Schema.Struct({
  target: Note.TargetName,
  operation: Schema.Literals(["append", "update"]),
}).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export const Append = Schema.Struct({ target: Note.TargetName, ...Note.Append.fields }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export const Update = Schema.Struct({ target: Note.TargetName, noteId: Note.ID, ...Note.Update.fields }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export const Operation = Schema.Struct({
  target: Note.TargetName,
  requestId: Schema.optional(Note.RequestID),
  operationId: Schema.optional(Note.ID),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
