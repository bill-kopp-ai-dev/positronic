// Tests the Bun probe, not Effect HTTP middleware. No product runtime imports.
const scenario = { value: "healthy" }
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 4097,
  async fetch(request) {
    if (scenario.value === "timeout") await Bun.sleep(2500)
    if (
      scenario.value === "401" ||
      request.headers.get("authorization") !== `Basic ${Buffer.from("opencode:fixture-only").toString("base64")}`
    )
      return new Response("", { status: 401 })
    if (scenario.value === "redirect") return Response.redirect("http://127.0.0.1:4097/global/health")
    if (scenario.value === "invalid-json") return new Response("not json")
    if (scenario.value === "oversized") return new Response(" ".repeat(17000) + '{"healthy":true,"version":"v"}')
    return Response.json({
      healthy: scenario.value !== "false",
      version: scenario.value === "empty-version" ? "" : "fixture",
    })
  },
})
const cases = ["healthy", "401", "redirect", "invalid-json", "oversized", "false", "empty-version", "timeout"]
for (const name of cases) {
  scenario.value = name
  const child = Bun.spawn(["bun", "/opt/positronic/runtime/healthcheck.ts"], {
    env: {
      ...process.env,
      POSITRONIC_SERVER_PORT: "4097",
      OPENCODE_SERVER_PASSWORD: "fixture-only",
      POSITRONIC_SERVER_PASSWORD_FILE: "",
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  const code = await child.exited
  if (code !== (name === "healthy" ? 0 : 1)) throw new Error(`Probe case failed: ${name}`)
}
server.stop(true)
console.log(JSON.stringify({ probeCases: cases, passed: cases.length }))
