export * as UpdateHostSystemd from "./update-host-systemd"

import { isAbsolute } from "node:path"
import type { UpdateLedger } from "./update-ledger"

/** User-unit lifecycle for restoration; the independent controller must never
 * be the target. The host configuration fixes both the unit and the target. */
export class Restore {
  constructor(private readonly config: { systemctl: string; unit: string; target: "agent" | "executor"; controllerUnit: string }) {
    if (!isAbsolute(config.systemctl) || !/^[a-zA-Z0-9_.@:-]+\.service$/.test(config.unit) ||
      !/^[a-zA-Z0-9_.@:-]+\.service$/.test(config.controllerUnit) || config.unit === config.controllerUnit)
      throw new Error("invalid systemd host configuration")
  }

  async restore(request: UpdateLedger.Request, restoreFiles: () => Promise<void>) {
    if (request.target !== this.config.target) throw new Error("systemd target mismatch")
    await this.run(["stop", this.config.unit])
    if (await this.state() !== "inactive") throw new Error("systemd target did not stop")
    await restoreFiles()
    await this.run(["daemon-reload"])
    await this.run(["start", this.config.unit])
    if (await this.state() !== "active") throw new Error("systemd target did not start")
  }

  private async state() {
    return this.run(["show", this.config.unit, "--property=ActiveState", "--value"])
  }

  private async run(args: string[]) {
    const child = Bun.spawn([this.config.systemctl, "--user", ...args], { stdin: "ignore", stdout: "pipe", stderr: "ignore" })
    const [exit, output] = await Promise.all([child.exited, new Response(child.stdout).text()])
    if (exit !== 0) throw new Error("systemd user operation failed")
    return output.trim()
  }
}
