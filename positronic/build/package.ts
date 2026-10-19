import { join } from "node:path"
import { mkdir, readdir, copyFile } from "node:fs/promises"

const root = "/build"
const output = "/out"
await mkdir(join(output, "share/templates"), { recursive: true })
const files = await Array.fromAsync(
  new Bun.Glob("**/*").scan({ cwd: join(root, "positronic/share/templates"), dot: true, onlyFiles: true }),
)
const manifest: { source: string; target?: string; sha256: string }[] = []
for (const file of files.sort()) {
  const source = `share/templates/${file}`
  await mkdir(join(output, source, ".."), { recursive: true })
  await copyFile(join(root, "positronic", source), join(output, source))
  const target =
    file === "identity/AGENTS.md"
      ? "AGENTS.md"
      : file.startsWith("identity/") || file.startsWith("global-skills/")
        ? file
        : file === "project/policy.json"
          ? "policy.json"
          : undefined
  manifest.push({
    source,
    target,
    sha256: new Bun.CryptoHasher("sha256").update(await Bun.file(join(output, source)).arrayBuffer()).digest("hex"),
  })
}
await copyFile(join(root, "positronic/opencode.example.jsonc"), join(output, "share/opencode.jsonc"))
manifest.push({
  source: "share/opencode.jsonc",
  target: "runtime/config/opencode/opencode.jsonc",
  sha256: new Bun.CryptoHasher("sha256")
    .update(await Bun.file(join(output, "share/opencode.jsonc")).arrayBuffer())
    .digest("hex"),
})
// Mirrors used by the compiled runtime must match the distributed templates.
for (const skill of await readdir(join(root, "packages/positronic-skill-workshop/assets"))) {
  const mirror = await Bun.file(
    join(root, "packages/positronic-skill-workshop/assets", skill, "SKILL.md"),
  ).text()
  const template = await Bun.file(join(output, "share/templates/global-skills", skill, "SKILL.md")).text()
  if (mirror !== template) throw new Error(`Skill mirror mismatch: ${skill}`)
}
await Bun.write(join(output, "assets.json"), JSON.stringify(manifest, null, 2) + "\n")
await Bun.write(
  join(output, "build.json"),
  JSON.stringify(
    {
      name: "positronic",
      version: process.env.POSITRONIC_VERSION,
      commit: process.env.POSITRONIC_COMMIT,
      runtime: `bun/${Bun.version}`,
      contractRevision: "pblabs-agent-runtime-v0.1",
      sourceLayout: "monorepo",
      archivedFork: process.env.POSITRONIC_FORK,
      upstreamBase: process.env.POSITRONIC_UPSTREAM,
      patches: await Bun.file(join(root, "positronic/upstream/patches.json")).json(),
      sourceTree: process.env.POSITRONIC_SOURCE_TREE,
      platform: "linux/amd64",
    },
    null,
    2,
  ) + "\n",
)
