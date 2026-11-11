import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { UpdateHostSystemd } from "../src/update-host-systemd"
import { UpdateHostRuntime } from "../src/update-host-runtime"

const request = {
  id: "fixture",
  sessionID: "session",
  target: "agent" as const,
  candidate: { imageId: `sha256:${"a".repeat(64)}`, buildRecord: `sha256:${"b".repeat(64)}`, version: "fixture" },
  previous: { release: `sha256:${"c".repeat(64)}`, config: `sha256:${"d".repeat(64)}` },
}

test("controller rejects a snapshot targeting a different Compose file or overlapping artifacts", async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-host-runtime-"))
  const file = join(root, "controller.json")
  const config = {
    schemaVersion: 2,
    units: [
      {
        name: "agent.service",
        fragment: "service.unit",
        dropIns: [],
        executables: ["host-executable"],
        configuration: ["settings.json", "compose.json"],
      },
    ],
    ledgerDirectory: root,
    publicKeyPath: join(root, "key"),
    candidateDirectory: root,
    snapshotDirectory: root,
    docker: "/usr/bin/docker",
    socket: "/var/run/docker.sock",
    retainedImage: "positronic-update-retained/test:fixture",
    lockDirectory: root,
    composeFile: join(root, "compose.json"),
    projectDirectory: root,
    barrierDirectory: root,
    services: ["agent"],
    releaseServices: ["agent"],
    systemctl: "/usr/bin/systemctl",
    targetUnit: "agent.service",
    target: "agent",
    controllerUnit: "controller.service",
    restoreTargets: {
      "compose.json": join(root, "other.json"),
      "settings.json": join(root, "settings.json"),
      "service.unit": join(root, "agent.service"),
      "host-executable": join(root, "executable"),
    },
  }
  try {
    await writeFile(file, JSON.stringify(config), { mode: 0o600 })
    await expect(UpdateHostRuntime.create(file)).rejects.toThrow("restore targets")
    await writeFile(file, JSON.stringify({ ...config, target: "executor" }), { mode: 0o600 })
    await expect(UpdateHostRuntime.create(file)).rejects.toThrow("host executor update is not supported")
    await writeFile(
      file,
      JSON.stringify({
        ...config,
        restoreTargets: {
          ...config.restoreTargets,
          "compose.json": config.composeFile,
          "settings.json": config.composeFile,
        },
      }),
    )
    await expect(UpdateHostRuntime.create(file)).rejects.toThrow("restore targets")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("systemd restoration refuses controller and target mismatch", async () => {
  expect(
    () =>
      new UpdateHostSystemd.Restore({
        systemctl: "/usr/bin/systemctl",
        unit: "controller.service",
        controllerUnit: "controller.service",
        target: "agent",
      }),
  ).toThrow()
  const restore = new UpdateHostSystemd.Restore({
    systemctl: "/usr/bin/systemctl",
    unit: "fixture.service",
    controllerUnit: "controller.service",
    target: "executor",
  })
  await expect(
    restore.restore(request, async () => {
      throw new Error("must not execute")
    }),
  ).rejects.toThrow("target mismatch")
})

test.skipIf(process.env.POSITRONIC_TEST_SYSTEMD_FIXTURE !== "1")(
  "stops a transient user service before restoring and leaves it stopped on failure",
  async () => {
    const unit = `positronic-p6-fixture-${crypto.randomUUID()}.service`
    const run = Bun.spawn(
      [
        "/usr/bin/systemd-run",
        "--user",
        `--unit=${unit}`,
        "--property=Type=oneshot",
        "--property=RemainAfterExit=yes",
        "/usr/bin/true",
      ],
      { stdout: "ignore", stderr: "pipe" },
    )
    const [started, error] = await Promise.all([run.exited, new Response(run.stderr).text()])
    if (started !== 0) throw new Error(`cannot start isolated systemd fixture: ${error}`)
    try {
      const restore = new UpdateHostSystemd.Restore({
        systemctl: "/usr/bin/systemctl",
        unit,
        controllerUnit: "positronic-update-controller.service",
        target: "agent",
      })
      let calls = 0
      await expect(
        restore.restore(request, async () => {
          const status = Bun.spawn(
            ["/usr/bin/systemctl", "--user", "show", unit, "--property=ActiveState", "--value"],
            { stdout: "pipe", stderr: "ignore" },
          )
          const [exit, output] = await Promise.all([status.exited, new Response(status.stdout).text()])
          expect(exit).toBe(0)
          expect(output.trim()).toBe("inactive")
          calls++
          throw new Error("fixture restore failed")
        }),
      ).rejects.toThrow("fixture restore failed")
      expect(calls).toBe(1)
    } finally {
      const stop = Bun.spawn(["/usr/bin/systemctl", "--user", "stop", unit], { stdout: "ignore", stderr: "ignore" })
      await stop.exited
    }
  },
  30_000,
)

test.skipIf(process.env.POSITRONIC_TEST_SYSTEMD_FIXTURE !== "1")(
  "restarts a versioned temporary user unit after restoring files",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-p6-systemd-unit-"))
    const unit = `positronic-p6-versioned-${crypto.randomUUID()}.service`
    const source = join(root, unit)
    const run = async (args: string[]) => {
      const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" })
      const [exit, output, error] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ])
      if (exit !== 0) throw new Error(`systemd fixture failed: ${error}`)
      return output.trim()
    }
    try {
      await writeFile(
        source,
        `[Unit]\nDescription=Temporary Positronic P6 fixture\n[Service]\nType=simple\nExecStart=/usr/bin/sleep infinity\n`,
      )
      await run(["/usr/bin/systemd-analyze", "--user", "verify", source])
      await run(["/usr/bin/systemctl", "--user", "link", "--runtime", source])
      await run(["/usr/bin/systemctl", "--user", "daemon-reload"])
      await run(["/usr/bin/systemctl", "--user", "start", unit])
      const restore = new UpdateHostSystemd.Restore({
        systemctl: "/usr/bin/systemctl",
        unit,
        controllerUnit: "positronic-update-controller.service",
        target: "agent",
      })
      await restore.checkSource(source)
      await writeFile(join(root, "wrong.service"), "fixture")
      await expect(restore.checkSource(join(root, "wrong.service"))).rejects.toThrow("effective unit")
      let restored = false
      await restore.restore(request, async () => {
        expect(await run(["/usr/bin/systemctl", "--user", "show", unit, "--property=ActiveState", "--value"])).toBe(
          "inactive",
        )
        restored = true
      })
      expect(restored).toBe(true)
      expect(await run(["/usr/bin/systemctl", "--user", "show", unit, "--property=ActiveState", "--value"])).toBe(
        "active",
      )
    } finally {
      await Bun.spawn(["/usr/bin/systemctl", "--user", "disable", "--runtime", "--now", unit], {
        stdout: "ignore",
        stderr: "ignore",
      }).exited
      await Bun.spawn(["/usr/bin/systemctl", "--user", "daemon-reload"], { stdout: "ignore", stderr: "ignore" }).exited
      await rm(root, { recursive: true, force: true })
    }
  },
  30_000,
)
