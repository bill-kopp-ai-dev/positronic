import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import {
  CAPSULE_SCHEMA_VERSION,
  createCapsule,
  DEFAULT_SENSITIVE_PATHS,
  projectTemplatesDir,
  readCapsule,
  SensitivePathError,
  updateInstructions,
  updatePolicy,
  validateSensitivePath,
  validateSensitivePaths,
} from "../src/capsule"

const layer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

async function withTempProject<T>(fn: (projectRoot: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "positronic-projects-capsule-"))
  const projectRoot = join(dir, "demo")
  try {
    await Effect.runPromise(
      createCapsule({ projectRoot, options: { now: () => 1700000000000 } }).pipe(Effect.provide(layer)),
    )
    return await fn(projectRoot)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service>): Promise<A> =>
  Effect.runPromise(effect.pipe(Effect.provide(layer)))

describe("capsule", () => {
  test("creates a complete capsule with default policy and instructions", async () => {
    await withTempProject(async (projectRoot) => {
      const configRaw = await readFile(join(projectRoot, ".positronic", "project.json"), "utf8")
      const config = JSON.parse(configRaw)
      expect(config.schemaVersion).toBe(CAPSULE_SCHEMA_VERSION)
      expect(config.displayName).toBe("demo")
      expect(config.createdAt).toBe(1700000000000)

      const policyRaw = await readFile(join(projectRoot, ".positronic", "policy.json"), "utf8")
      const policy = JSON.parse(policyRaw)
      expect(policy.trust).toBe("full")

      const instructions = await readFile(join(projectRoot, ".positronic", "PROJECT.md"), "utf8")
      expect(instructions.startsWith("# demo\n")).toBe(true)
      const agents = await readFile(join(projectRoot, "AGENTS.md"), "utf8")
      expect(agents).toContain("memory-navigation-workflow")
      expect(agents).toContain(projectRoot)
    })
  })

  test("preserves canonical and lowercase instructions already present in cloned trees", async () => {
    for (const filename of ["AGENTS.md", "agents.md"]) {
      const root = await mkdtemp(join(tmpdir(), "positronic-projects-agents-"))
      const projectRoot = join(root, "demo")
      try {
        await mkdir(projectRoot)
        await Bun.write(join(projectRoot, filename), "# Maintainer rules\n")
        await run(createCapsule({ projectRoot }))
        expect(await readFile(join(projectRoot, filename), "utf8")).toBe("# Maintainer rules\n")
        if (filename === "agents.md") {
          expect(await Bun.file(join(projectRoot, "AGENTS.md")).exists()).toBe(false)
        }
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    }
  })

  test("projectTemplatesDir() resolves to <repo>/positronic/share/templates/project", () => {
    const dir = projectTemplatesDir()
    expect(dir).toBeDefined()
    expect(dir).toContain("/positronic/share/templates/project")
    expect(dir).not.toMatch(/\/home\/bill\/Projects\/positronic\//)
  })

  test("projectTemplatesDir() honours POSITRONIC_PROJECT_TEMPLATES_DIR", () => {
    const previous = process.env["POSITRONIC_PROJECT_TEMPLATES_DIR"]
    const target = join(tmpdir(), "positronic-projects-tpl-override")
    try {
      process.env["POSITRONIC_PROJECT_TEMPLATES_DIR"] = target
      expect(projectTemplatesDir()).toBe(resolve(target))
    } finally {
      if (previous === undefined) delete process.env["POSITRONIC_PROJECT_TEMPLATES_DIR"]
      else process.env["POSITRONIC_PROJECT_TEMPLATES_DIR"] = previous
    }
  })

  test("seeds the capsule from F3.1.scaffold-project install templates when present", async () => {
    const dir = await projectTemplatesDir()
    if (!dir) return
    const projectRoot = join(await mkdtemp(join(tmpdir(), "positronic-projects-tpl-")), "demo")
    try {
      await Effect.runPromise(createCapsule({ projectRoot, options: { now: () => 1700000000000 } }).pipe(Effect.provide(layer)))

      const instructions = await readFile(join(projectRoot, ".positronic", "PROJECT.md"), "utf8")
      expect(instructions).toContain("Standing permissions (PERMISSIVE defaults)")
      expect(instructions).toContain("trust: \"full\"")
      expect(instructions).toContain("Standing rules")
      expect(instructions).toContain("Operator scratchpad")
      expect(instructions).toContain("Project memory discipline")
      // placeholders were substituted, not leaked.
      expect(instructions).not.toContain("{{displayName}}")
      expect(instructions).not.toContain("{{projectRoot}}")
      expect(instructions).not.toContain("{{name}}")
      expect(instructions).toContain(projectRoot)

      const policy = JSON.parse(await readFile(join(projectRoot, ".positronic", "policy.json"), "utf8"))
      expect(policy).toMatchObject({ trust: "full", default: "allow" })
      expect(policy.rules).toEqual([])

      const config = JSON.parse(await readFile(join(projectRoot, ".positronic", "project.json"), "utf8"))
      expect(config).toMatchObject({ schemaVersion: CAPSULE_SCHEMA_VERSION, displayName: "demo" })
      expect(config.createdAt).toBe(1700000000000)
      expect(typeof config.description).toBe("string")
    } finally {
      await rm(join(projectRoot, ".."), { recursive: true, force: true })
    }
  })

  test("capsule overrides: caller options win over the F3 templates", async () => {
    const dir = await projectTemplatesDir()
    if (!dir) return
    const projectRoot = join(await mkdtemp(join(tmpdir(), "positronic-projects-override-")), "demo")
    try {
      await Effect.runPromise(
        createCapsule({
          projectRoot,
          options: {
            displayName: "Custom Display",
            instructions: "# Custom\n\nOperator-written instructions.",
            policy: { trust: "minimal", default: "ask", rules: [] },
            now: () => 1700000000000,
          },
        }).pipe(Effect.provide(layer)),
      )

      const instructions = await readFile(join(projectRoot, ".positronic", "PROJECT.md"), "utf8")
      expect(instructions).toContain("# Custom\n\nOperator-written instructions.")

      const policy = JSON.parse(await readFile(join(projectRoot, ".positronic", "policy.json"), "utf8"))
      expect(policy).toEqual({ trust: "minimal", default: "ask", rules: [] })

      const config = JSON.parse(await readFile(join(projectRoot, ".positronic", "project.json"), "utf8"))
      expect(config.displayName).toBe("Custom Display")
    } finally {
      await rm(join(projectRoot, ".."), { recursive: true, force: true })
    }
  })

  test("readCapsule round-trips", async () => {
    await withTempProject(async (projectRoot) => {
      const capsule = await run(readCapsule(projectRoot))
      expect(capsule.projectRoot).toBe(projectRoot)
      expect(capsule.config.displayName).toBe("demo")
      expect(capsule.policy.trust).toBe("full")
      expect(capsule.instructions.length).toBeGreaterThan(0)
    })
  })

  test("updateInstructions writes via atomic temp file", async () => {
    await withTempProject(async (projectRoot) => {
      await run(updateInstructions({ projectRoot, instructions: "# updated\n" }))
      const onDisk = await readFile(join(projectRoot, ".positronic", "PROJECT.md"), "utf8")
      expect(onDisk).toBe("# updated\n")
    })
  })

  test("updatePolicy persists trust", async () => {
    await withTempProject(async (projectRoot) => {
      await run(updatePolicy({ projectRoot, policy: { trust: "minimal" } }))
      const onDisk = await readFile(join(projectRoot, ".positronic", "policy.json"), "utf8")
      expect(JSON.parse(onDisk)).toEqual({ trust: "minimal" })
    })
  })

  test("readCapsule accepts an extended policy hierarchy document", async () => {
    await withTempProject(async (projectRoot) => {
      await writeFile(
        join(projectRoot, ".positronic", "policy.json"),
        JSON.stringify({
          schemaVersion: 1,
          trust: "minimal",
          default: "ask",
          rules: [{ permission: "bash", pattern: "rm -rf *", action: "deny" }],
        }),
      )

      const capsule = await run(readCapsule(projectRoot))

      expect(capsule.policy).toMatchObject({ trust: "minimal", default: "ask" })
      expect(capsule.policy.rules).toEqual([{ permission: "bash", pattern: "rm -rf *", action: "deny" }])
    })
  })

  test("missing project.json fails as CapsuleError", async () => {
    const dir = await mkdtemp(join(tmpdir(), "positronic-projects-empty-"))
    const projectRoot = join(dir, "empty")
    try {
      const exit = await run(readCapsule(projectRoot).pipe(Effect.exit))
      expect(exit._tag).toBe("Failure")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe("DEFAULT_SENSITIVE_PATHS", () => {
  test("covers .env files both at the root and inside subdirectories", () => {
    expect(DEFAULT_SENSITIVE_PATHS).toContain(".env")
    expect(DEFAULT_SENSITIVE_PATHS).toContain("**/.env")
    expect(DEFAULT_SENSITIVE_PATHS).toContain(".env.*")
    expect(DEFAULT_SENSITIVE_PATHS).toContain("**/.env.*")
  })

  test("covers ssh keys and credentials", () => {
    expect(DEFAULT_SENSITIVE_PATHS).toContain("**/id_rsa")
    expect(DEFAULT_SENSITIVE_PATHS).toContain("**/id_ed25519")
    expect(DEFAULT_SENSITIVE_PATHS).toContain("**/.ssh/**")
    expect(DEFAULT_SENSITIVE_PATHS).toContain("**/credentials.json")
  })

  test("includes a secrets directory marker at any depth", () => {
    expect(DEFAULT_SENSITIVE_PATHS).toContain("secrets/**")
    expect(DEFAULT_SENSITIVE_PATHS).toContain("**/secrets/**")
  })

  test("every default is itself a valid pattern", () => {
    for (const pattern of DEFAULT_SENSITIVE_PATHS) {
      expect(validateSensitivePath(pattern)).toBeUndefined()
    }
  })
})

describe("validateSensitivePath", () => {
  test("accepts a plain relative POSIX pattern", () => {
    expect(validateSensitivePath(".env")).toBeUndefined()
    expect(validateSensitivePath("**/.ssh/id_rsa")).toBeUndefined()
    expect(validateSensitivePath("secrets/**")).toBeUndefined()
  })

  test("rejects empty patterns", () => {
    const error = validateSensitivePath("")
    expect(error).toBeInstanceOf(SensitivePathError)
    expect(error?.reason).toBe("empty")
  })

  test("rejects NUL bytes", () => {
    const error = validateSensitivePath(".env\u0000.txt")
    expect(error).toBeInstanceOf(SensitivePathError)
    expect(error?.reason).toBe("nul")
  })

  test("rejects absolute paths (POSIX, Windows, UNC)", () => {
    expect(validateSensitivePath("/etc/passwd")?.reason).toBe("absolute")
    expect(validateSensitivePath("C:/secrets")?.reason).toBe("absolute")
    expect(validateSensitivePath("C:\\secrets")?.reason).toBe("absolute")
    expect(validateSensitivePath("\\secrets")?.reason).toBe("absolute")
  })

  test("rejects .. segments", () => {
    const error = validateSensitivePath("../secrets")
    expect(error).toBeInstanceOf(SensitivePathError)
    expect(error?.reason).toBe("traversal")
  })

  test("rejects middle empty segments", () => {
    const error = validateSensitivePath("a//b")
    expect(error).toBeInstanceOf(SensitivePathError)
    expect(error?.reason).toBe("empty")
  })

  test("allows a trailing slash (directory marker)", () => {
    expect(validateSensitivePath("secrets/")).toBeUndefined()
  })
})

describe("validateSensitivePaths", () => {
  test("returns undefined when every pattern is acceptable", () => {
    expect(validateSensitivePaths([".env", "**/.ssh/**"])).toBeUndefined()
  })

  test("returns the first invalid pattern", () => {
    const error = validateSensitivePaths([".env", "/abs", "**/id_rsa"])
    expect(error).toBeInstanceOf(SensitivePathError)
    expect(error?.pattern).toBe("/abs")
    expect(error?.reason).toBe("absolute")
  })
})
