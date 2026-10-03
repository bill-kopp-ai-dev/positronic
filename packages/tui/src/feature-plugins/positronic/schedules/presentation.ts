export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export function date(value: number | undefined): string {
  return value === undefined ? "—" : new Date(value).toLocaleString()
}
