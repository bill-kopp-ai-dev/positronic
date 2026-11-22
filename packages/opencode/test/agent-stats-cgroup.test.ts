import { describe, expect, test } from "bun:test"
import {
  parseByteValue,
  parseCgroup2Mount,
  parseCgroupV2Path,
  parseMemoryEvents,
  parseMemoryPressure,
  parseMemoryStat,
  parseProcessParent,
  parseProcessStartTime,
  parseVmRss,
  resolveCgroupDirectory,
} from "../src/positronic/agent-stats/cgroup"

describe("cgroup v2 path", () => {
  test("reads the unified hierarchy line", () => {
    expect(parseCgroupV2Path("0::/user.slice/user-1000.slice/app.slice/agent.service\n")).toBe(
      "/user.slice/user-1000.slice/app.slice/agent.service",
    )
  })

  test("ignores legacy hierarchies and malformed lines", () => {
    expect(parseCgroupV2Path("12:cpuset:/\n11:memory:/user.slice\n")).toBeUndefined()
    expect(parseCgroupV2Path("0::/\n")).toBe("/")
    expect(parseCgroupV2Path("0::\n")).toBeUndefined()
    expect(parseCgroupV2Path("")).toBeUndefined()
    expect(parseCgroupV2Path("0::relative\n")).toBe("relative")
  })
})

describe("cgroup2 mount", () => {
  test("finds the cgroup2 filesystem among other mounts", () => {
    const mountinfo = [
      "25 30 0:24 / /proc rw,nosuid,nodev,noexec,relatime shared:15 - proc proc rw",
      "31 25 0:26 / /sys/fs/cgroup rw,nosuid,nodev,noexec,relatime shared:9 - cgroup2 cgroup rw",
      "32 25 0:27 / /sys rw,nosuid,nodev,noexec,relatime shared:7 - sysfs sysfs rw",
    ].join("\n")
    expect(parseCgroup2Mount(mountinfo)).toEqual({ root: "/", mountPoint: "/sys/fs/cgroup" })
  })

  test("keeps a namespaced mount root", () => {
    const mountinfo = "31 25 0:26 /docker/abc /sys/fs/cgroup rw - cgroup2 cgroup rw"
    expect(parseCgroup2Mount(mountinfo)).toEqual({ root: "/docker/abc", mountPoint: "/sys/fs/cgroup" })
  })

  test("decodes escaped mount fields", () => {
    const mountinfo = "31 25 0:26 / /sys/fs/cgroup\\040x rw - cgroup2 cgroup rw"
    expect(parseCgroup2Mount(mountinfo)).toEqual({ root: "/", mountPoint: "/sys/fs/cgroup x" })
  })

  test("returns nothing without a cgroup2 mount", () => {
    expect(parseCgroup2Mount("25 30 0:24 / /proc rw - proc proc rw")).toBeUndefined()
    expect(parseCgroup2Mount("")).toBeUndefined()
  })
})

describe("cgroup directory resolution", () => {
  test("joins the mount point with the cgroup path", () => {
    expect(resolveCgroupDirectory({ root: "/", mountPoint: "/sys/fs/cgroup" }, "/user.slice/agent.service")).toBe(
      "/sys/fs/cgroup/user.slice/agent.service",
    )
  })

  test("strips the namespace mount root", () => {
    expect(resolveCgroupDirectory({ root: "/docker/abc", mountPoint: "/sys/fs/cgroup" }, "/docker/abc/app")).toBe(
      "/sys/fs/cgroup/app",
    )
  })

  test("rejects a path outside the mount root", () => {
    expect(resolveCgroupDirectory({ root: "/docker/abc", mountPoint: "/sys/fs/cgroup" }, "/other/app")).toBeUndefined()
    expect(resolveCgroupDirectory({ root: "/", mountPoint: "/sys/fs/cgroup" }, "relative")).toBeUndefined()
  })
})

describe("byte counters", () => {
  test("reads a plain counter", () => {
    expect(parseByteValue("1048576\n")).toBe(1048576)
  })

  test("keeps zero as a measured value", () => {
    expect(parseByteValue("0")).toBe(0)
  })

  test("treats malformed and negative counters as absent", () => {
    expect(parseByteValue("not-a-number")).toBeUndefined()
    expect(parseByteValue("-1")).toBeUndefined()
    expect(parseByteValue("")).toBeUndefined()
    expect(parseByteValue("1.5")).toBeUndefined()
  })
})

describe("memory.stat", () => {
  test("reads the composition counters", () => {
    const content = ["anon 612000000", "file 96000000", "kernel 29000000", "sock 1000", ""].join("\n")
    expect(parseMemoryStat(content)).toEqual({ anon: 612000000, file: 96000000, kernel: 29000000 })
  })

  test("keeps absent counters absent and zero measured", () => {
    expect(parseMemoryStat("anon 0\n")).toEqual({ anon: 0, file: undefined, kernel: undefined })
    expect(parseMemoryStat("")).toEqual({ anon: undefined, file: undefined, kernel: undefined })
  })

  test("ignores malformed lines", () => {
    expect(parseMemoryStat("anon abc\nfile 96\n")).toEqual({ anon: undefined, file: 96, kernel: undefined })
  })
})

describe("memory.events", () => {
  test("reads the event counters", () => {
    const content = ["high 3", "max 1", "oom 0", "oom_kill 0", "low 0", ""].join("\n")
    expect(parseMemoryEvents(content)).toEqual({ high: 3, max: 1, oom: 0, oomKill: 0 })
  })

  test("distinguishes a missing counter from a zero counter", () => {
    expect(parseMemoryEvents("oom 0\n")).toEqual({ high: undefined, max: undefined, oom: 0, oomKill: undefined })
    expect(parseMemoryEvents("")).toEqual({ high: undefined, max: undefined, oom: undefined, oomKill: undefined })
  })
})

describe("memory.pressure", () => {
  test("reads the avg10 percentages", () => {
    const content = [
      "some avg10=1.25 avg60=0.50 avg300=0.10 total=9",
      "full avg10=0.00 avg60=0.00 avg300=0.00 total=0",
      "",
    ].join("\n")
    expect(parseMemoryPressure(content)).toEqual({ someAvg10: 1.25, fullAvg10: 0 })
  })

  test("keeps absent pressure absent", () => {
    expect(parseMemoryPressure("")).toEqual({ someAvg10: undefined, fullAvg10: undefined })
    expect(parseMemoryPressure("some avgX=1.0\n")).toEqual({ someAvg10: undefined, fullAvg10: undefined })
  })
})

describe("process status", () => {
  test("reads the resident set size in bytes", () => {
    expect(parseVmRss("Name:\topencode\nVmRSS:\t  204800 kB\nVmHWM:\t  409600 kB\n")).toBe(204800 * 1024)
  })

  test("keeps an absent or malformed RSS absent", () => {
    expect(parseVmRss("Name:\topencode\n")).toBeUndefined()
    expect(parseVmRss("VmRSS:\tnot-a-number kB\n")).toBeUndefined()
  })

  test("reads the parent pid and the start time from proc stat", () => {
    const stat = "4242 (opencode) S 4200 4242 4242 0 -1 4194304 100 0 0 0 12 3 0 0 20 0 1 0 987654 123456789 456"
    expect(parseProcessParent(stat)).toBe(4200)
    expect(parseProcessStartTime(stat)).toBe("987654")
  })

  test("keeps an unparsable proc stat absent", () => {
    expect(parseProcessParent("not-a-stat")).toBeUndefined()
    expect(parseProcessStartTime("not-a-stat")).toBeUndefined()
  })
})
