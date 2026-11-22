/**
 * Parsers for the Linux cgroup v2 and proc files the agent stats panel reads.
 *
 * Every parser is total: an unreadable, malformed or negative value becomes
 * absent instead of zero, so the panel can tell "not measured" from "measured
 * zero" and never fills an absence with a fabricated number.
 */

export type Cgroup2Mount = {
  /** Mount root of the cgroup2 filesystem, e.g. `/` for the unified hierarchy. */
  readonly root: string
  /** Absolute mount point of the cgroup2 filesystem, e.g. `/sys/fs/cgroup`. */
  readonly mountPoint: string
}

/** `/proc/self/cgroup` line for the unified hierarchy: `0::/user.slice/…`. */
export function parseCgroupV2Path(content: string): string | undefined {
  for (const line of content.split("\n")) {
    const match = /^0::(\S*)$/.exec(line.trim())
    if (match && match[1]) return match[1]
  }
  return undefined
}

function decodeMountField(value: string) {
  return value.replace(/\\(040|011|012|134)/g, (_match, code: string) =>
    code === "040" ? " " : code === "011" ? "\t" : code === "012" ? "\n" : "\\",
  )
}

/**
 * Locates the cgroup2 mount in `/proc/self/mountinfo`. The mount root differs
 * from `/` inside a cgroup namespace, which is how a container is detected.
 */
export function parseCgroup2Mount(mountinfo: string): Cgroup2Mount | undefined {
  for (const line of mountinfo.split("\n")) {
    const fields = line.trim().split(/\s+/)
    if (fields.length < 10) continue
    const separator = fields.indexOf("-")
    if (separator === -1 || fields[separator + 1] !== "cgroup2") continue
    const root = decodeMountField(fields[3] ?? "")
    const mountPoint = decodeMountField(fields[4] ?? "")
    if (!root || !mountPoint) continue
    return { root, mountPoint }
  }
  return undefined
}

function safeBytes(value: number | undefined) {
  if (value === undefined) return undefined
  if (!Number.isSafeInteger(value) || value < 0) return undefined
  return value
}

/** `key value` files such as `memory.stat`, `memory.events` and `cgroup.procs`. */
export function parseKeyedValues(content: string): Map<string, number> {
  const values = new Map<string, number>()
  for (const line of content.split("\n")) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s+(\d+)\s*$/.exec(line.trim())
    if (!match) continue
    const value = safeBytes(Number(match[2]))
    if (value !== undefined) values.set(match[1]!, value)
  }
  return values
}

export function parseMemoryStat(content: string) {
  const values = parseKeyedValues(content)
  return {
    anon: values.get("anon"),
    file: values.get("file"),
    kernel: values.get("kernel"),
  }
}

export function parseMemoryEvents(content: string) {
  const values = parseKeyedValues(content)
  return {
    high: values.get("high"),
    max: values.get("max"),
    oom: values.get("oom"),
    oomKill: values.get("oom_kill"),
  }
}

/**
 * `memory.pressure` reports `some` and `full` lines with `avg10` in percent:
 * `some avg10=0.00 avg60=0.00 avg300=0.00 total=0`.
 */
export function parseMemoryPressure(content: string) {
  let someAvg10: number | undefined
  let fullAvg10: number | undefined
  for (const line of content.split("\n")) {
    const match = /^(some|full)\s+avg10=([0-9]+(?:\.[0-9]+)?)/.exec(line.trim())
    if (!match) continue
    const value = Number(match[2])
    if (!Number.isFinite(value) || value < 0) continue
    if (match[1] === "some") someAvg10 = value
    else fullAvg10 = value
  }
  return { someAvg10, fullAvg10 }
}

/** Resident set size of the calling process, in bytes, from `/proc/self/status`. */
export function parseVmRss(content: string): number | undefined {
  const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(content)
  if (!match) return undefined
  const kilobytes = Number(match[1])
  if (!Number.isSafeInteger(kilobytes) || kilobytes < 0) return undefined
  return kilobytes * 1024
}

/** Process start time in clock ticks, from field 22 of `/proc/self/stat`. */
export function parseProcessStartTime(content: string): string | undefined {
  const fields = statFields(content)
  const startTime = fields[19]
  return startTime && /^\d+$/.test(startTime) ? startTime : undefined
}

/** Parent process id, from field 4 of `/proc/<pid>/stat`. */
export function parseProcessParent(content: string): number | undefined {
  const fields = statFields(content)
  const parent = fields[1]
  if (!parent || !/^\d+$/.test(parent)) return undefined
  const value = Number(parent)
  return Number.isSafeInteger(value) ? value : undefined
}

/** Fields after the `pid (comm)` prefix, so index 0 is the process state. */
function statFields(content: string): string[] {
  const closing = content.lastIndexOf(")")
  if (closing === -1) return []
  return content.slice(closing + 2).split(" ")
}

/** A single byte counter such as `memory.current` or `memory.swap.current`. */
export function parseByteValue(content: string): number | undefined {
  const match = /^\s*(\d+)\s*$/.exec(content)
  if (!match) return undefined
  return safeBytes(Number(match[1]))
}

/**
 * Resolves the cgroup directory that holds the given cgroup path. The mount
 * root is stripped because a cgroup namespace exposes a subtree as its root.
 */
export function resolveCgroupDirectory(mount: Cgroup2Mount, cgroupPath: string): string | undefined {
  if (!cgroupPath.startsWith("/")) return undefined
  const relative = mount.root === "/" ? cgroupPath : cgroupPath.slice(mount.root.length)
  if (!relative.startsWith("/")) return undefined
  const segments = relative.split("/").filter((segment) => segment.length > 0)
  if (segments.includes("..")) return undefined
  return [mount.mountPoint, ...segments].join("/")
}
