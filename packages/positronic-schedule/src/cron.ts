import { ScheduleError } from "./schema"

const fields = [
  { min: 0, max: 59, get: (date: Date) => date.getMinutes() },
  { min: 0, max: 23, get: (date: Date) => date.getHours() },
  { min: 1, max: 31, get: (date: Date) => date.getDate() },
  { min: 1, max: 12, get: (date: Date) => date.getMonth() + 1 },
  { min: 0, max: 7, get: (date: Date) => date.getDay() },
] as const

export function validateCron(expression: string): void {
  const parts = expression.trim().split(/\s+/)
  if (parts.length !== 5) throw invalid(expression, "a cron expression requires five fields")
  parts.forEach((part, index) => parseField(part, fields[index]!))
}

export function nextCronAt(expression: string, after: number): number {
  validateCron(expression)
  const parts = expression.trim().split(/\s+/)
  const date = new Date(after)
  date.setSeconds(0, 0)
  date.setMinutes(date.getMinutes() + 1)
  for (let attempt = 0; attempt < 1_052_640; attempt += 1) {
    if (matches(parts, date)) return date.getTime()
    date.setMinutes(date.getMinutes() + 1)
  }
  throw invalid(expression, "no occurrence exists within two years")
}

function matches(parts: string[], date: Date): boolean {
  const minute = parseField(parts[0]!, fields[0]!)
  const hour = parseField(parts[1]!, fields[1]!)
  const dayOfMonth = parseField(parts[2]!, fields[2]!)
  const month = parseField(parts[3]!, fields[3]!)
  const dayOfWeek = parseField(parts[4]!, fields[4]!)
  if (!minute.values.has(date.getMinutes()) || !hour.values.has(date.getHours()) || !month.values.has(date.getMonth() + 1)) {
    return false
  }
  const dayMatch = dayOfMonth.values.has(date.getDate())
  const weekdayMatch = dayOfWeek.values.has(date.getDay())
  if (dayOfMonth.wildcard || dayOfWeek.wildcard) return dayMatch && weekdayMatch
  return dayMatch || weekdayMatch
}

function parseField(value: string, field: (typeof fields)[number]): { readonly values: ReadonlySet<number>; readonly wildcard: boolean } {
  const values = new Set<number>()
  const parts = value.split(",")
  if (parts.some((part) => !part)) throw invalid(value, "empty list item")
  parts.forEach((part) => {
    const [range, stepText] = part.split("/")
    if (part.split("/").length > 2 || !range) throw invalid(value, "invalid step")
    const step = stepText === undefined ? 1 : Number(stepText)
    if (!Number.isInteger(step) || step < 1) throw invalid(value, "step must be a positive integer")
    const [start, end] = parseRange(range, field, value)
    for (let current = start; current <= end; current += step) values.add(normalize(current, field))
  })
  return { values, wildcard: value === "*" || value.startsWith("*/") }
}

function parseRange(value: string, field: (typeof fields)[number], expression: string): readonly [number, number] {
  if (value === "*") return [field.min, field.max]
  const parts = value.split("-")
  if (parts.length > 2 || parts.some((part) => !/^\d+$/.test(part))) throw invalid(expression, "expected *, a number, or a range")
  const start = Number(parts[0])
  const end = parts.length === 1 ? start : Number(parts[1])
  if (start < field.min || end > field.max || start > end) throw invalid(expression, `value must be between ${field.min} and ${field.max}`)
  return [start, end]
}

function normalize(value: number, field: (typeof fields)[number]): number {
  return field.max === 7 && value === 7 ? 0 : value
}

function invalid(expression: string, message: string): ScheduleError {
  return new ScheduleError({ reason: "invalid-cron", message: `invalid cron ${JSON.stringify(expression)}: ${message}` })
}

export * as Cron from "./cron"
