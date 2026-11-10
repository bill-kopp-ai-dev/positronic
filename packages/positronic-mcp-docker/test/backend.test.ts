import { expect, test } from "bun:test"

const bridge = new URL("../src/bridge.ts", import.meta.url).pathname

test("Docker direct selection retains the authenticated host bridge for other capabilities", async () => {
  const child = Bun.spawn([process.execPath, "-e", `import { enabled, dockerEnabled } from ${JSON.stringify(bridge)}; console.log(JSON.stringify([enabled(),dockerEnabled()]));`], {
    env: { ...process.env, POSITRONIC_MCP_EXECUTOR_SOCKET: "/fixture/bridge.sock", POSITRONIC_MCP_DOCKER_BACKEND: "direct", DOCKER_HOST: "unix:///var/run/docker.sock", DOCKER_CONTEXT: undefined },
    stdout: "pipe", stderr: "inherit",
  })
  expect(await new Response(child.stdout).json()).toEqual([true, false])
  expect(await child.exited).toBe(0)
})

for (const environment of [
  { POSITRONIC_MCP_DOCKER_BACKEND: "direct", DOCKER_HOST: "tcp://remote:2375" },
  { POSITRONIC_MCP_DOCKER_BACKEND: "direct", DOCKER_HOST: "unix:///var/run/docker.sock", DOCKER_CONTEXT: "other" },
  { POSITRONIC_MCP_DOCKER_BACKEND: "invalid" },
  { POSITRONIC_MCP_DOCKER_BACKEND: "bridge", POSITRONIC_MCP_EXECUTOR_SOCKET: undefined },
]) test(`invalid backend configuration fails closed: ${JSON.stringify(environment)}`, async () => {
  const child = Bun.spawn([process.execPath, "-e", `import { dockerEnabled } from ${JSON.stringify(bridge)}; dockerEnabled();`], {
    env: { ...process.env, POSITRONIC_MCP_EXECUTOR_SOCKET: undefined, DOCKER_CONTEXT: undefined, ...environment }, stdout: "ignore", stderr: "ignore",
  })
  expect(await child.exited).not.toBe(0)
})
