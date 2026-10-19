import { resolve } from "node:path"
import { copyFile, mkdir } from "node:fs/promises"

const base = "/build/source/opencode/packages/opencode"
const metafile = (await Bun.file(`${base}/dist/opencode-linux-x64/metafile.json`).json()) as {
  inputs: Record<string, unknown>
}
const entries = Object.keys(metafile.inputs)
  .filter((file) => /\.(node|so)$/.test(file))
  .sort()
if (!entries.length) throw new Error("Native build inputs were not recorded")
await mkdir("/native-files", { recursive: true })
const audit = await Promise.all(
  entries.map(async (file, index) => {
    const path = resolve(base, file)
    const header = Bun.spawnSync(["readelf", "-h", path], { stdout: "pipe", stderr: "pipe" })
    const dependencies = Bun.spawnSync(["ldd", path], { stdout: "pipe", stderr: "pipe" })
    if (
      header.exitCode ||
      !header.stdout.toString().includes("Advanced Micro Devices X86-64") ||
      dependencies.stdout.includes("not found")
    ) {
      throw new Error(`Native artifact audit failed: ${file}`)
    }
    await copyFile(path, `/native-files/${index}-${path.split("/").at(-1)}`)
    return {
      file,
      sha256: new Bun.CryptoHasher("sha256").update(await Bun.file(path).arrayBuffer()).digest("hex"),
      elf: header.stdout.toString(),
      ldd: dependencies.stdout.toString().replace(/0x[0-9a-f]+/g, "ASLR"),
    }
  }),
)
await Bun.write("/out/build/native-audit.json", JSON.stringify(audit, null, 2) + "\n")
await Bun.write("/out/build/metafile.json", JSON.stringify(metafile, null, 2) + "\n")
