import { realpathSync } from "fs"
import path from "path"

// These are internal state trees, not globally ignored directory names.
const INTERNAL = ["runtime", "logs"]

export function internalTrees(directory: string): string[] {
  const configured = process.env.POSITRONIC_HOME || (process.env.HOME && path.join(process.env.HOME, ".positronic"))
  if (!configured || !path.isAbsolute(configured) || path.normalize(configured) !== configured) return []
  const canonical = (value: string) => {
    try {
      return realpathSync(value)
    } catch {
      return path.resolve(value)
    }
  }
  if (canonical(directory) !== canonical(configured)) return []
  return INTERNAL.map((name) => path.join(directory, name))
}
