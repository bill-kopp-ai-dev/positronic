export * as UpdateHostSystemd from "./update-host-systemd"

import { dirname, isAbsolute } from "node:path"
import { lstat, realpath } from "node:fs/promises"
import type { UpdateLedger } from "./update-ledger"

export type Unit = {
  name: string
  fragment: string
  dropIns: readonly string[]
  executables: readonly string[]
  configuration: readonly string[]
  configurationRoots?: readonly string[]
}

/** User-unit lifecycle for restoration; the independent controller must never
 * be the target. The host configuration fixes both the unit and the target. */
export class Restore {
  constructor(
    private readonly config: {
      systemctl: string
      unit: string
      target: "agent" | "executor"
      controllerUnit: string
      units?: readonly Unit[]
      files?: Readonly<Record<string, string>>
      externalFiles?: readonly string[]
    },
  ) {
    if (
      !isAbsolute(config.systemctl) ||
      !/^[a-zA-Z0-9_.@:-]+\.service$/.test(config.unit) ||
      !/^[a-zA-Z0-9_.@:-]+\.service$/.test(config.controllerUnit) ||
      config.unit === config.controllerUnit
    )
      throw new Error("invalid systemd host configuration")
    if (
      config.units &&
      (!config.units.length ||
        !config.units.some((unit) => unit.name === config.unit) ||
        new Set(config.units.map((unit) => unit.name)).size !== config.units.length ||
        config.units.some(
          (unit) => !/^[a-zA-Z0-9_.@:-]+\.service$/.test(unit.name) || unit.name === config.controllerUnit,
        ))
    )
      throw new Error("invalid systemd unit inventory")
  }

  async restore(request: UpdateLedger.Request, restoreFiles: () => Promise<void>) {
    if (request.target !== this.config.target) throw new Error("systemd target mismatch")
    const units = this.config.units?.map((unit) => unit.name) ?? [this.config.unit]
    if (this.config.units) await this.inventory(false)
    for (const unit of [...units].reverse()) {
      await this.run(["stop", unit])
      await this.assertStopped(unit)
    }
    await restoreFiles()
    await this.run(["daemon-reload"])
    if (this.config.units) await this.inventory()
    for (const unit of units) {
      await this.run(["start", unit])
      if ((await this.run(["show", unit, "--property=ActiveState", "--value"])) !== "active")
        throw new Error("systemd target did not start")
    }
  }

  /**
   * Replace the files a unit runs and restart it. The unit is stopped first so
   * the running process never observes a partially written executable.
   */
  async replace(unit: string, replaceFiles: () => Promise<void>) {
    if (!/^[a-zA-Z0-9_.@:-]+\.service$/.test(unit)) throw new Error("invalid systemd unit name")
    await this.run(["stop", unit])
    await this.assertStopped(unit)
    await replaceFiles()
    await this.run(["daemon-reload"])
    await this.run(["start", unit])
    if ((await this.run(["show", unit, "--property=ActiveState", "--value"])) !== "active")
      throw new Error("systemd target did not start")
  }

  /**
   * A stopped unit has no process running it. A unit that failed keeps
   * `failed` as its active state until it is reset, so the process, not the
   * state name, is what proves the unit stopped.
   */
  private async assertStopped(unit: string) {
    const state = await this.run(["show", unit, "--property=ActiveState", "--value"])
    if (state !== "inactive" && state !== "failed") throw new Error("systemd target did not stop")
    if ((await this.mainPID(unit)) !== undefined) throw new Error("systemd target did not stop")
  }

  /** The executable a unit runs, as systemd itself resolves it. */
  async execStart(unit: string) {
    const value = await this.run(["show", unit, "--property=ExecStart", "--value"])
    const match = value.match(/\{[^}]*path=([^;\s]+)/) ?? value.match(/^(\S+)/)
    if (!match) throw new Error("systemd unit does not declare an executable")
    return match[1]!
  }

  async activeState(unit: string) {
    return this.run(["show", unit, "--property=ActiveState", "--value"])
  }

  /** The main process of the unit, which is the process running the executable. */
  async mainPID(unit: string) {
    const value = await this.run(["show", unit, "--property=MainPID", "--value"])
    const pid = Number(value)
    return Number.isInteger(pid) && pid > 0 ? pid : undefined
  }

  /** Refuse to snapshot a different unit or silently omit systemd drop-ins. */
  async checkSource(path: string) {
    const fragment = await this.run(["show", this.config.unit, "--property=FragmentPath", "--value"])
    const dropins = await this.run(["show", this.config.unit, "--property=DropInPaths", "--value"])
    if (!isAbsolute(path) || !isAbsolute(fragment) || dropins || (await realpath(fragment)) !== (await realpath(path)))
      throw new Error("systemd effective unit does not match snapshot source")
  }

  /** Observe loaded fragments/drop-ins and references without logging environment values.
   * The caller fingerprints this result, compares it after capture, and stores only hashes. */
  async inventory(requireLoaded = true) {
    if (!this.config.units || !this.config.files) throw new Error("systemd inventory is not configured")
    const result = []
    for (const unit of this.config.units) {
      const values = await this.run([
        "show",
        unit.name,
        "--property=FragmentPath,DropInPaths,ExecCondition,ExecStartPre,ExecStart,ExecStartPost,ExecStop,ExecStopPost,ExecReload,Environment,EnvironmentFiles,Requires,After,NeedDaemonReload",
      ])
      const properties = Object.fromEntries(
        values.split("\n").map((line) => {
          const index = line.indexOf("=")
          return [line.slice(0, index), line.slice(index + 1)]
        }),
      )
      // The effective binding is what must stay stable. Runtime facts such as
      // the process id, the activation time and the order of equivalent
      // dependencies change on every activation and must not be part of it.
      for (const name of ["Requires", "After"]) {
        if (properties[name]) properties[name] = properties[name]!.split(" ").filter(Boolean).sort().join(" ")
      }
      for (const name of Object.keys(properties).filter((key) => key.startsWith("Exec"))) {
        properties[name] = properties[name]!.replace(
          /; start_time=\[[^\]]*\] ; stop_time=\[[^\]]*\] ; pid=\d+ ; code=[^ ;}]+ ; status=[^ ;}]+ }/g,
          "; start_time=[] ; stop_time=[] ; pid=0 ; code= ; status= }",
        )
      }
      const fragment = this.config.files[unit.fragment]
      if (
        !fragment ||
        !isAbsolute(properties.FragmentPath ?? "") ||
        (await realpath(properties.FragmentPath!)) !== (await realpath(fragment))
      )
        throw new Error("systemd effective fragment mismatch")
      const actual = (properties.DropInPaths ?? "").split(" ").filter(Boolean)
      const expected = unit.dropIns.map((id) => this.config.files![id])
      if (expected.some((path) => !path) || JSON.stringify(actual.sort()) !== JSON.stringify(expected.sort()))
        throw new Error("systemd effective drop-in inventory mismatch")
      if (requireLoaded && properties.NeedDaemonReload !== "no") throw new Error("systemd configuration needs reload")
      const references = Object.entries(properties)
        .filter(([name]) => name.startsWith("Exec") || ["Environment", "EnvironmentFiles"].includes(name))
        .map(([, value]) => value)
        .join(" ")
      const tokens = references.split(/[\s=;{}()]+/)
      for (const root of unit.configurationRoots ?? []) {
        const info = await lstat(root)
        if (!isAbsolute(root) || !info.isDirectory() || info.uid !== process.getuid!() || !tokens.includes(root))
          throw new Error("systemd configuration directory reference mismatch")
      }
      for (const id of [...unit.executables, ...unit.configuration]) {
        const path = this.config.files[id]
        if (
          !path ||
          /[\s;"'\\]/.test(path) ||
          (!tokens.includes(path) &&
            !(unit.configuration.includes(id) && unit.configurationRoots?.includes(dirname(path))))
        )
          throw new Error("systemd artifact reference mismatch")
      }
      const referencedPaths = [
        ...new Set([...references.matchAll(/(?:^|[\s=;{}()"])(\/[^\s;{}()"]+)/g)].map((match) => match[1]!)),
      ]
      const external = []
      for (const path of referencedPaths) {
        const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error
        })
        if (info?.isSymbolicLink() && info.uid === process.getuid!())
          throw new Error("unsafe systemd artifact reference")
        if (!info || !info.isFile() || info.uid !== process.getuid!()) continue
        if (Object.values(this.config.files).includes(path)) continue
        if (!this.config.externalFiles?.includes(path) || info.nlink !== 1 || info.mode & 0o022)
          throw new Error("unlisted owner-controlled systemd artifact")
        external.push({
          path,
          device: info.dev,
          inode: info.ino,
          mode: info.mode,
          size: info.size,
        })
      }
      const earlier = this.config.units.slice(0, this.config.units.indexOf(unit)).map((entry) => entry.name)
      const after = (properties.After ?? "").split(" ")
      if (
        this.config.units.some(
          (entry) => entry.name !== unit.name && after.includes(entry.name) && !earlier.includes(entry.name),
        )
      )
        throw new Error("systemd unit order conflicts with dependencies")
      result.push({ unit: unit.name, properties, external })
    }
    return result
  }

  private async run(args: string[]) {
    const child = Bun.spawn([this.config.systemctl, "--user", ...args], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
    })
    const [exit, output] = await Promise.all([child.exited, new Response(child.stdout).text()])
    if (exit !== 0) throw new Error("systemd user operation failed")
    return output.trim()
  }
}
