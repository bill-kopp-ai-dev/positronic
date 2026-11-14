import { afterEach, describe, expect, test } from "bun:test"
import { batch, createSignal } from "solid-js"
import {
  createProjectIndicator,
  type IndicatorSchedule,
  type IndicatorState,
} from "../../../src/feature-plugins/positronic/project-indicator/store"
import { fit, shortVersion } from "../../../src/feature-plugins/positronic/project-indicator/format"
import { makeSummary, projectSelectionFixture as fixture } from "./__fixtures__"

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()))
const flush = () => Bun.sleep(0)

function setup() {
  const jobs = new Set<{ fn: () => void; ms: number; repeat: boolean }>()
  const clock: IndicatorSchedule = {
    every(fn, ms) {
      const job = { fn, ms, repeat: true }
      jobs.add(job)
      return () => {
        jobs.delete(job)
      }
    },
    after(fn, ms) {
      const job = { fn, ms, repeat: false }
      jobs.add(job)
      return () => {
        jobs.delete(job)
      }
    },
  }
  const calls: {
    path: string
    signal?: AbortSignal | null
    result: ReturnType<typeof Promise.withResolvers<Response>>
  }[] = []
  const errors: IndicatorState["error"][] = []
  const lifecycle = new AbortController()
  const [route, setRoute] = createSignal("home")
  const [sessionID, setSessionID] = createSignal<string>()
  const store = createProjectIndicator({
    request: (path, init) => {
      const result = Promise.withResolvers<Response>()
      calls.push({ path, signal: init?.signal, result })
      return result.promise
    },
    signal: lifecycle.signal,
    route,
    sessionID,
    schedule: clock,
    report: (error) => errors.push(error),
  })
  cleanup.push(store.dispose)
  return {
    ...store,
    calls,
    errors,
    lifecycle,
    setRoute,
    setSessionID,
    jobs,
    respond(value: unknown, status = 200) {
      calls.at(-1)!.result.resolve(Response.json(value, { status }))
    },
    tick(ms: number) {
      Array.from(jobs)
        .filter((job) => job.ms === ms)
        .forEach((job) => {
          if (!job.repeat) jobs.delete(job)
          job.fn()
        })
    },
  }
}

describe("project indicator presentation", () => {
  test.each([
    ["0.1.0-native.abcdef.1234", "0.1.0"],
    ["0.1.0-native.abcdef.dirty.1234", "0.1.0"],
    ["1.18.31-dev.abcdef", "1.18.31"],
    ["12.20.300", "12.20.300"],
    ["1.2.3+metadata", "1.2.3"],
    ["1.2.3-rc.1", "1.2.3"],
    ["local", "local"],
    ["01.2.3-dev", "01.2.3-dev"],
    ["1.2.3garbage", "1.2.3garbage"],
  ])("version %s → %s", (input, expected) => expect(shortVersion(input)).toBe(expected))

  test("clips cells, keeps graphemes and cleans control sequences", () => {
    expect(fit("界界界", 5)).toBe("界界…")
    expect(fit("ábc", 2)).toBe("á…")
    expect(fit("👨‍👩‍👧‍👦abc", 3)).toBe("👨‍👩‍👧‍👦…")
    expect(fit("\x1b[31mred\x1b[0m\n\tline\x00", 30)).toBe("red line")
    expect(fit("hello", 0)).toBe("")
    expect(fit("a\rb\u009b31mred\u009b0m\u0085", 20)).toBe("a bred")
  })
})

describe("project indicator store", () => {
  test("switching from the operator's Home to a failed session read never retains the operator project", async () => {
    const view = setup()
    await flush()
    view.respond({ projects: [fixture.operator] })
    await flush()
    await flush()
    expect(view.state().active?.projectKey).toBe(fixture.operator.projectKey)
    batch(() => {
      view.setRoute("session")
      view.setSessionID(fixture.sessionA)
    })
    await flush()
    view.respond({}, 403)
    await flush()
    expect(view.state().active).toBeUndefined()
    expect(view.state().error).toBeDefined()
  })

  test("a second global session does not inherit the first session's project", async () => {
    const view = setup()
    await flush()
    view.respond({ projects: [] })
    await flush()
    await flush()
    batch(() => {
      view.setRoute("session")
      view.setSessionID(fixture.sessionA)
    })
    await flush()
    view.respond({ selection: "project", projectKey: fixture.weather.projectKey, revision: 2, directory: fixture.weather.projectRoot, availability: "available" })
    await flush()
    view.respond({ items: [{ summary: fixture.weather }] })
    await flush()
    await flush()
    expect(view.state().active?.projectKey).toBe(fixture.weather.projectKey)
    view.setSessionID(fixture.sessionB)
    await flush()
    view.respond({ selection: "global", revision: 3, directory: "/home/bill/.positronic", availability: "available" })
    await flush()
    expect(view.state().active).toBeUndefined()
    expect(view.state().confirmed).toBeTrue()
  })

  test("reads the effective session placement and discards a prior session response", async () => {
    const view = setup()
    await flush()
    view.respond({ projects: [] })
    await flush()
    view.setSessionID("session-a")
    await flush()
    expect(view.calls.at(-1)?.path).toBe("/experimental/positronic/sessions/session-a/project")
    view.setSessionID("session-b")
    view.respond({ selection: "project", projectKey: "alpha", revision: 1, directory: "/projects/alpha", availability: "available" })
    await flush()
    expect(view.calls.at(-1)?.path).toBe("/experimental/positronic/sessions/session-b/project")
    view.respond({ selection: "global", revision: 2, directory: "/projects", availability: "available" })
    await flush()
    expect(view.state()).toEqual({ active: undefined, confirmed: true, loading: false, revision: 2, directory: "/projects" })
  })

  test("metadata failure keeps the confirmed placement and reports details separately", async () => {
    const view = setup()
    await flush()
    view.respond({ projects: [] })
    await flush()
    batch(() => { view.setRoute("session"); view.setSessionID(fixture.sessionA) })
    await flush()
    view.respond({ selection: "project", projectKey: fixture.weather.projectKey, revision: 5, directory: fixture.weather.projectRoot, availability: "available" })
    await flush()
    view.respond({}, 503)
    await flush()
    expect(view.state()).toMatchObject({ confirmed: true, revision: 5, metadataError: true, active: { projectKey: fixture.weather.projectKey, projectRoot: fixture.weather.projectRoot } })
    expect(view.state().error).toBeUndefined()
  })

  test("older revisions cannot replace a confirmed placement", async () => {
    const view = setup()
    await flush()
    view.respond({ projects: [] })
    await flush()
    batch(() => { view.setRoute("session"); view.setSessionID(fixture.sessionA) })
    await flush()
    view.respond({ selection: "global", revision: 5, directory: "/new", availability: "available" })
    await flush()
    view.refresh()
    await flush()
    view.respond({ selection: "global", revision: 4, directory: "/old", availability: "available" })
    await flush()
    expect(view.state()).toMatchObject({ revision: 5, directory: "/new", loading: false })
  })

  test("loads the opened project, confirms empty and recovers from stale errors", async () => {
    const view = setup()
    expect(view.state()).toEqual({ confirmed: false, loading: true })
    await flush()
    expect(view.calls[0]!.path).toBe("/experimental/positronic/projects/opened")
    const project = makeSummary({ displayName: "Active", open: true })
    view.respond({ projects: [project] })
    await flush()
    expect(view.state().active).toEqual(project)
    view.tick(15_000)
    await flush()
    view.respond({}, 503)
    await flush()
    expect(view.state()).toMatchObject({ active: project, confirmed: true, loading: false, error: "http" })
    view.refresh()
    await flush()
    view.respond({}, 503)
    await flush()
    expect(view.errors).toEqual(["http"])
    view.refresh()
    await flush()
    view.respond({ projects: [] })
    await flush()
    expect(view.state()).toEqual({ active: undefined, confirmed: true, loading: false })
    view.refresh()
    await flush()
    view.respond({}, 503)
    await flush()
    expect(view.errors).toEqual(["http", "http"])
  })

  test.each([
    {},
    { projects: null },
    { projects: [{}] },
    { projects: [makeSummary({ displayName: "A" }), makeSummary({ displayName: "B" })] },
    { projects: [{ ...makeSummary({ displayName: "A" }), stats: { branch: 3 } }] },
  ])("rejects incompatible payload %j without confirming absence", async (payload) => {
    const view = setup()
    await flush()
    view.respond(payload)
    await flush()
    expect(view.state()).toEqual({ confirmed: false, loading: false, error: "payload" })
  })

  test("accepts missing legacy stats without crashing presentation", async () => {
    const view = setup()
    await flush()
    view.respond({ projects: [{ ...makeSummary({ displayName: "Legacy" }), stats: undefined }] })
    await flush()
    expect(view.state().active?.stats.fileCount).toBe(0)
    expect(view.state().error).toBeUndefined()
  })

  test("rejects malformed JSON and sanitizes network failures", async () => {
    const view = setup()
    await flush()
    view.calls[0]!.result.resolve(new Response("not JSON"))
    await flush()
    expect(view.state().error).toBe("payload")
    view.refresh()
    await flush()
    view.calls[1]!.result.reject(new Error("secret path /private/operator/token"))
    await flush()
    expect(view.state().error).toBe("network")
    expect(view.errors).toEqual(["payload", "network"])
  })

  test("coalesces overlapping polls and invalidations, discarding an older response", async () => {
    const view = setup()
    await flush()
    view.tick(15_000)
    view.refresh()
    view.refresh()
    expect(view.calls).toHaveLength(1)
    view.respond({ projects: [makeSummary({ displayName: "Old" })] })
    await flush()
    expect(view.calls).toHaveLength(2)
    expect(view.state().confirmed).toBeFalse()
    expect(view.state().active).toBeUndefined()
    view.respond({ projects: [makeSummary({ displayName: "New" })] })
    await flush()
    expect(view.state().active?.displayName).toBe("New")
    expect(view.jobs.size).toBe(1)
  })

  test("timeout aborts and permits retry, including a late transport response", async () => {
    const view = setup()
    await flush()
    const original = view.calls[0]!
    view.tick(10_000)
    await flush()
    expect(original.signal?.aborted).toBeTrue()
    expect(view.state().error).toBe("timeout")
    view.tick(15_000)
    await flush()
    expect(view.calls).toHaveLength(2)
    view.respond({ projects: [] })
    await flush()
    original.result.resolve(Response.json({ projects: [makeSummary({ displayName: "Late" })] }))
    await flush()
    expect(view.state()).toEqual({ active: undefined, confirmed: true, loading: false })
  })

  test("route exit invalidates and lifecycle abort disposes timers, effects and requests", async () => {
    const view = setup()
    await flush()
    view.respond({ projects: [] })
    await flush()
    view.setRoute("projects")
    view.setRoute("session")
    await flush()
    expect(view.calls).toHaveLength(2)
    view.lifecycle.abort()
    await flush()
    expect(view.jobs.size).toBe(0)
    expect(view.calls[1]!.signal?.aborted).toBeTrue()
    const before = view.state()
    view.respond({ projects: [makeSummary({ displayName: "Discarded" })] })
    view.refresh()
    view.setRoute("projects")
    view.setRoute("home")
    await flush()
    expect(view.state()).toBe(before)
    expect(view.calls).toHaveLength(2)
  })

  test("separate activations own one timer each and start clean after disposal", async () => {
    const first = setup()
    const second = setup()
    await flush()
    first.respond({ projects: [makeSummary({ displayName: "First" })] })
    second.respond({ projects: [] })
    await flush()
    expect(first.state().active?.displayName).toBe("First")
    expect(second.state().active).toBeUndefined()
    expect(first.jobs.size).toBe(1)
    expect(second.jobs.size).toBe(1)
    first.dispose()
    expect(first.jobs.size).toBe(0)
    const next = setup()
    expect(next.state()).toEqual({ confirmed: false, loading: true })
    expect(second.jobs.size).toBe(1)
  })
})
