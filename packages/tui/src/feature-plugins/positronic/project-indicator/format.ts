import { abbreviateHome } from "../../../runtime"
import { clip } from "../memory/presentation"
import { safeStats, type ProjectSummary } from "../projects/types"
import stripAnsi from "strip-ansi"

export function fit(value: string, width: number) {
  return clip(stripAnsi(value.replace(/[\r\n]/g, " ")).replace(/[\u0080-\u009f]/g, ""), width)
}

export function shortVersion(version: string) {
  return version.match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?=$|[-+])/)?.[0] ?? version
}

export function projectPath(project: ProjectSummary, home: string) {
  const branch = safeStats(project).branch
  return fit(abbreviateHome(project.projectRoot, home) + (branch ? `:${branch}` : ""), Infinity)
}
