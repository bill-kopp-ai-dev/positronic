import { constants, openSync, readFileSync, fstatSync, closeSync } from "node:fs"

export function secret(variable: string, file: string | undefined) {
  const direct = process.env[variable]
  if (!file) return direct
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  const stat = fstatSync(fd)
  if (!stat.isFile() || stat.size > 16384) {
    closeSync(fd)
    throw new Error("invalid secret file")
  }
  const value = readFileSync(fd, "utf8").replace(/\r?\n$/, "")
  closeSync(fd)
  if (!value || value.includes("\0") || value.includes("\n") || value.includes("\r")) {
    throw new Error("invalid secret bytes")
  }
  if (direct !== undefined && direct !== value) throw new Error("secret file/environment conflict")
  return value
}

export function port() {
  const value = process.env.POSITRONIC_SERVER_PORT ?? "4096"
  if (!/^[1-9][0-9]{0,4}$/.test(value) || Number(value) > 65535) throw new Error("invalid server port")
  return value
}

export function password() {
  const value = secret("OPENCODE_SERVER_PASSWORD", process.env.POSITRONIC_SERVER_PASSWORD_FILE)
  if (!value) throw new Error("server password required")
  return value
}

export const providers = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  groq: "GROQ_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
} as const
