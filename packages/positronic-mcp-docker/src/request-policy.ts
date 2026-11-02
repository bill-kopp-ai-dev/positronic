import { Schema } from "effect"

const Milliseconds = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 2_147_483_647 }))

export const Deadline = Schema.Struct({ idleMs: Milliseconds, totalMs: Milliseconds })
export type Deadline = Schema.Schema.Type<typeof Deadline>

export const Policy = Schema.Struct({
  discovery: Schema.optional(Deadline),
  read: Schema.optional(Deadline),
  tool: Schema.optional(Deadline),
  tools: Schema.optional(Schema.Record(Schema.String, Deadline)),
})
export type Policy = Schema.Schema.Type<typeof Policy>

export const Permissions = Schema.Struct({
  resources: Schema.optional(Schema.Array(Schema.String)),
  resourceTemplates: Schema.optional(Schema.Array(Schema.String)),
  prompts: Schema.optional(Schema.Array(Schema.String)),
})
export type Permissions = Schema.Schema.Type<typeof Permissions>

// Discovery/read are bounded requests; tool calls may perform long research jobs.
export const defaults = {
  discovery: { idleMs: 30_000, totalMs: 120_000 },
  read: { idleMs: 60_000, totalMs: 300_000 },
  tool: { idleMs: 300_000, totalMs: 3_600_000 },
} satisfies Record<string, Deadline>

export function deadline(kind: keyof typeof defaults, policy?: Policy, timeout?: number, tool?: string): Deadline {
  return (tool && policy?.tools?.[tool]) || policy?.[kind] || {
    idleMs: timeout ?? defaults[kind].idleMs,
    totalMs: Math.max(timeout ?? 0, defaults[kind].totalMs),
  }
}

export function allows(permissions: Permissions | undefined, kind: keyof Permissions, name: string) {
  const names = permissions?.[kind]
  return names === undefined || names.includes("*") || names.includes(name)
}

export * as RequestPolicy from "./request-policy"
