import { createHash } from "node:crypto"
import { join, resolve } from "node:path"
import { parse } from "jsonc-parser"

const evidence = resolve(process.argv[2] ?? "")
const source = resolve(process.argv[3] ?? "")
if (!process.argv[2] || !process.argv[3]) throw new Error("Usage: bun script/stage2-sbom.ts <build-evidence> <candidate-checkout>")
const record = await Bun.file(join(evidence, "build-record.json")).json() as {
  commit: string; imageId: string; sourceTree: string; arguments: { POSITRONIC_VERSION: string }
  inputs: { path: string; sha256: string }[]
}
const bytes = await Bun.file(join(source, "bun.lock")).text()
const lockSha256 = createHash("sha256").update(bytes).digest("hex")
if (record.inputs.find((item) => item.path === "bun.lock")?.sha256 !== lockSha256) throw new Error("Lock differs from the canonical build inputs")
const lock = parse(bytes) as { packages: Record<string, [string, ...unknown[]]> }
const inventory = Object.values(lock.packages).flatMap((item) => {
  const match = /^(@[^/]+\/[^@]+|[^@/]+)@([^/]+)$/.exec(item[0])
  return match ? [{ name: match[1]!, version: match[2]!, key: item[0].replaceAll("/", "+") }] : []
})
const metafileBytes = await Bun.file(join(evidence, "metafile.json")).text()
const metafile = JSON.parse(metafileBytes) as { inputs: Record<string, unknown> }
const bundled = new Map<string, typeof inventory[number]>()
for (const input of Object.keys(metafile.inputs)) {
  const match = /node_modules\/\.bun\/([^/]+)\/node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(input)
  if (!match) {
    if (input.includes("node_modules/")) throw new Error(`Unresolved dependency input: ${input}`)
    continue
  }
  const item = inventory.find((item) => item.name === match[2] &&
    (item.key === match[1] || match[1]!.startsWith(item.key + "+")))
  if (!item) throw new Error(`Bundled package does not resolve to the pinned lock: ${input}`)
  bundled.set(`${item.name}@${item.version}`, item)
}
if (!bundled.size) throw new Error("No bundled dependency evidence found")
const components = [...bundled.values()].sort((a, b) => a.key.localeCompare(b.key)).map((item) => {
  const purl = `pkg:npm/${item.name.replace("@", "%40")}@${encodeURIComponent(item.version)}`
  return { type: "library", name: item.name, version: item.version, scope: "required", purl, "bom-ref": purl }
})
await Bun.write(join(evidence, "application-sbom.cdx.json"), JSON.stringify({
  bomFormat: "CycloneDX", specVersion: "1.6", version: 1,
  metadata: { component: { type: "application", name: "positronic", version: record.arguments.POSITRONIC_VERSION,
    "bom-ref": record.imageId, properties: [
      { name: "positronic:image-id", value: record.imageId },
      { name: "positronic:commit", value: record.commit },
      { name: "positronic:source-tree", value: record.sourceTree },
      { name: "positronic:bun-lock-sha256", value: lockSha256 },
      { name: "positronic:metafile-sha256", value: createHash("sha256").update(metafileBytes).digest("hex") },
    ] } },
  components,
}, null, 2) + "\n")
await Bun.write(join(evidence, "build-dependency-inventory.json"), JSON.stringify({
  commit: record.commit, imageId: record.imageId, lockSha256,
  scope: "Complete locked npm build inventory; includes packages not bundled in the application",
  packages: inventory,
}, null, 2) + "\n")
console.log(JSON.stringify({ bundledPackages: components.length, lockedBuildPackages: inventory.length, imageId: record.imageId }))
