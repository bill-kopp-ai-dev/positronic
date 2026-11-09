// Deterministic child-process fixture for failure/recovery tests, not a BuildKit substitute.
const args = process.argv.slice(2)
if (args[0] === "ps") process.exit(0)
const home = process.env.HOME!
const state = Bun.file(`${home}/fake-images.json`)
const images: Record<
  string,
  { imageId: string; configDigest: string; manifestDigest: string; manifestMediaType: string; platform: string }
> = (await state.exists()) ? await state.json() : {}
const identity = {
  hasOnBuild: false,
  imageId: `sha256:${"a".repeat(64)}`,
  configDigest: `sha256:${"b".repeat(64)}`,
  manifestDigest: `sha256:${"a".repeat(64)}`,
  manifestMediaType: "application/vnd.oci.image.manifest.v1+json",
  platform: "linux/amd64",
}
const logs = Bun.file(`${home}/fake-commands.json`)
await Bun.write(logs, JSON.stringify([...((await logs.exists()) ? await logs.json() : []), args]))
if (args[0] === "info") {
  console.log("fixture-engine")
  process.exit(0)
}
if (args[0] === "buildx" && args[1] === "inspect") {
  console.log("Driver: docker")
  process.exit(0)
}
if (args[0] === "buildx" && args[1] === "build") {
  const value = (key: string) => args[args.indexOf(key) + 1]
  images[value("--tag")] = identity
  await Bun.write(state, JSON.stringify(images))
  await Bun.write(value("--iidfile"), identity.imageId)
  await Bun.write(
    value("--metadata-file"),
    JSON.stringify({
      "containerimage.digest": identity.manifestDigest,
      "containerimage.descriptor": { digest: identity.manifestDigest, mediaType: identity.manifestMediaType },
      private: "SYNTHETIC_PRIVATE_TOKEN",
    }),
  )
  if (await Bun.file(`${home}/bad-metadata`).exists()) await Bun.write(value("--metadata-file"), "{}")
  if (await Bun.file(`${home}/hold-build`).exists()) await Bun.sleep(5000)
  if (await Bun.file(`${home}/fail-build`).exists()) process.exit(19)
  process.exit(0)
}
if (args[0] === "image" && args[1] === "inspect") {
  const ref = args.at(-1)!
  const entry =
    images[ref] ??
    (ref.startsWith("sha256:")
      ? Object.values(images).find((item) => item.imageId === ref)
      : ref.includes("@")
        ? images[ref.split("@")[0]]
        : undefined)
  if (!entry || (ref.includes("@") && ref.split("@")[1] !== entry.manifestDigest)) {
    console.error("No such image: fixture")
    process.exit(1)
  }
  console.log(args[args.indexOf("--format") + 1] === "{{.Id}}" ? entry.imageId : JSON.stringify(entry))
  process.exit(0)
}
if (args[0] === "image" && args[1] === "rm") {
  if (await Bun.file(`${home}/deny-remove`).exists()) process.exit(1)
  const ref = args.at(-1)!
  if (images[ref]) delete images[ref]
  else
    Object.keys(images)
      .filter((key) => images[key].imageId === ref)
      .forEach((key) => delete images[key])
  await Bun.write(state, JSON.stringify(images))
  process.exit(0)
}
process.exit(2)
