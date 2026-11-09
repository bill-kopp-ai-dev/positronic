import { Schema } from "effect"
import { RuntimeImageSchema } from "./runtime-image-schema"

export * as ImageReference from "./image-reference"

export class IdentityError extends Error {
  constructor(
    readonly code:
      | "engine-unavailable"
      | "image-reference-unsupported"
      | "image-identity-unverified"
      | "local-base-invalid",
  ) {
    super(code)
  }
}

const Identity = Schema.Struct({
  imageId: RuntimeImageSchema.Digest,
  hasOnBuild: Schema.Boolean,
  configDigest: RuntimeImageSchema.Digest,
  manifestDigest: RuntimeImageSchema.Digest,
  manifestMediaType: RuntimeImageSchema.ManifestMediaType,
  platform: Schema.Literals(["linux/amd64", "linux/arm64"]),
})

// Fixed commands only. The child sees neither operator Docker config nor credentials.
async function docker(args: string[], home: string) {
  const child = Bun.spawn(["docker", ...args], {
    env: {
      PATH: process.env.PATH,
      HOME: home,
      DOCKER_HOST: process.env.DOCKER_HOST,
      DOCKER_CONTEXT: process.env.DOCKER_CONTEXT,
    },
    stdout: "pipe",
    stderr: "pipe",
    timeout: 10_000,
  })
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const chunks: Uint8Array[] = []
    let size = 0
    const reader = stream.getReader()
    while (true) {
      const next = await reader.read()
      if (next.done) break
      const chunk = next.value
      size += chunk.length
      if (size > 64 * 1024) {
        child.kill()
        throw new IdentityError("image-identity-unverified")
      }
      chunks.push(chunk)
    }
    return Buffer.concat(chunks).toString("utf8")
  }
  const [stdout, stderr, code] = await Promise.all([read(child.stdout), read(child.stderr), child.exited])
  return { stdout, stderr, code }
}

export async function assertBuilder(home: string) {
  const result = await docker(["buildx", "inspect", "default"], home)
  if (result.code !== 0) throw new IdentityError("engine-unavailable")
  if (!/^Driver:\s+docker\s*$/m.test(result.stdout)) throw new IdentityError("image-reference-unsupported")
}

/** Only selected identity fields: never Config, labels, env or raw metadata. */
export async function inspect(reference: string, home: string) {
  const result = await docker(
    [
      "image",
      "inspect",
      "--format",
      '{"imageId":{{json .Id}},"manifestDigest":{{json .Descriptor.digest}},"manifestMediaType":{{json .Descriptor.mediaType}},"configDigest":{{json (index .Descriptor.annotations "config.digest")}},"platform":"{{.Os}}/{{.Architecture}}","hasOnBuild":{{if index .Config "OnBuild"}}true{{else}}false{{end}}}',
      reference,
    ],
    home,
  )
  if (result.code !== 0) {
    if (/No such image:/i.test(result.stderr)) return undefined
    if (/template parsing error|error calling|can't evaluate|map has no entry/i.test(result.stderr))
      throw new IdentityError("image-reference-unsupported")
    throw new IdentityError("engine-unavailable")
  }
  const value = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(result.stdout)
  const identity = Schema.decodeUnknownOption(Identity)(value._tag === "Some" ? value.value : undefined)
  if (identity._tag === "None") throw new IdentityError("image-identity-unverified")
  return identity.value
}

export function metadata(raw: string) {
  if (Buffer.byteLength(raw) > 64 * 1024) throw new IdentityError("image-identity-unverified")
  const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(raw)
  const parsed = Schema.decodeUnknownOption(
    Schema.Struct({
      "containerimage.digest": RuntimeImageSchema.Digest,
      "containerimage.config.digest": Schema.optional(RuntimeImageSchema.Digest),
      "containerimage.descriptor": Schema.Struct({
        digest: RuntimeImageSchema.Digest,
        mediaType: RuntimeImageSchema.ManifestMediaType,
        platform: Schema.optional(Schema.Struct({ os: Schema.String, architecture: Schema.String })),
      }),
    }),
  )(json._tag === "Some" ? json.value : undefined)
  if (
    parsed._tag === "None" ||
    parsed.value["containerimage.digest"] !== parsed.value["containerimage.descriptor"].digest
  )
    throw new IdentityError("image-identity-unverified")
  return parsed.value
}

/** Deliberately restricted local-base mode, not a general Dockerfile parser.
 * Literal FROMs/stage aliases and COPY --from are supported; expansion,
 * heredocs, alternate escapes/frontends, RUN mounts and ADD are refused.
 * Other external images must be literal pinned registry references.
 */
export function validateDockerfile(text: string, bases: readonly (typeof RuntimeImageSchema.LocalBase.Type)[]) {
  const fail = () => {
    throw new IdentityError("local-base-invalid")
  }
  if (text.includes("\0") || /<<|^\s*#\s*(syntax|escape)\s*=/im.test(text)) fail()
  const stages: string[] = []
  const used = new Set<string>()
  const external = (value: string, numeric = false) => {
    if (value === "scratch" || stages.includes(value.toLowerCase())) return
    if (numeric && /^\d+$/.test(value) && Number(value) < stages.length) return
    if (bases.some((base) => base.localReference === value)) {
      used.add(value)
      return
    }
    if (!/^[a-z0-9][a-z0-9._:/-]*@sha256:[a-f0-9]{64}$/.test(value) || value.includes("positronic-build/")) fail()
  }
  for (const line of text.replace(/\\\r?\n/g, " ").split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue
    const instruction = line.match(/^\s*([a-z]+)\s+(.+)$/i)
    if (!instruction) fail()
    const name = instruction![1].toUpperCase()
    const value = instruction![2]
    if (name === "FROM") {
      const from = value.match(/^(\S+)(?:\s+AS\s+([a-z][a-z0-9_-]*))?\s*$/i)
      if (!from || from[1].includes("\\") || from[1].includes("$") || from[1].startsWith("--")) fail()
      external(from![1])
      const stage = from![2]?.toLowerCase() ?? `__stage_${stages.length}`
      if (stages.includes(stage)) fail()
      stages.push(stage)
      continue
    }
    if (
      !stages.length ||
      name === "ONBUILD" ||
      name === "ADD" ||
      /--mount\b/i.test(value) ||
      (name === "RUN" && /^--/.test(value.trim()))
    )
      fail()
    if (name === "COPY") {
      if (value.includes("\\") || value.includes("$") || /--from(?:\s|$)/i.test(value)) fail()
      const from = value.match(/(?:^|\s)--from=(\S+)/i)
      if (from) external(from[1], true)
    }
  }
  if (!stages.length || bases.some((base) => !used.has(base.localReference))) fail()
}

export async function imageId(reference: string, home: string) {
  const result = await docker(["image", "inspect", "--format", "{{.Id}}", reference], home)
  if (result.code !== 0) {
    if (/No such image:/i.test(result.stderr)) return undefined
    throw new IdentityError("engine-unavailable")
  }
  const parsed = Schema.decodeUnknownOption(RuntimeImageSchema.Digest)(result.stdout.trim())
  if (parsed._tag === "None") throw new IdentityError("image-identity-unverified")
  return parsed.value
}

export async function remove(reference: string, home: string) {
  return (await docker(["image", "rm", reference], home)).code === 0
}

export async function inUse(id: string, home: string) {
  const result = await docker(["ps", "--all", "--filter", `ancestor=${id}`, "--format", "{{.ID}}"], home)
  if (result.code !== 0 || !/^(?:[a-f0-9]{12,64}\n?)*$/.test(result.stdout))
    throw new IdentityError("engine-unavailable")
  return result.stdout.trim().length > 0
}
