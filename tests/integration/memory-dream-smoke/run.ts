import { mkdir, mkdtemp, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const opencode = resolve(
  import.meta.dir,
  "../../../source/opencode/packages/opencode",
);
const entry = join(opencode, "src/index.ts");
const backend = Bun.argv.includes("--sqlite") ? "sqlite" : "graphify";
const root = await mkdtemp(
  join(tmpdir(), `positronic-memory-smoke-${backend}-`),
);
const clientHome = join(root, "client");
const env = {
  PATH: process.env.PATH!,
  HOME: root,
  SHELL: "/bin/bash",
  LANG: "C.UTF-8",
  OPENCODE_TEST_HOME: root,
  POSITRONIC_HOME: join(root, "state"),
  POSITRONIC_PROJECTS: join(root, "projects"),
  XDG_CONFIG_HOME: join(root, "config"),
  XDG_CACHE_HOME: join(root, "cache"),
  XDG_DATA_HOME: join(root, "data"),
  XDG_STATE_HOME: join(root, "xdg-state"),
  OPENCODE_MODELS_PATH: join(opencode, "test/tool/fixtures/models-api.json"),
  OPENCODE_DISABLE_DEFAULT_PLUGINS: "true",
  OPENCODE_DISABLE_LSP_DOWNLOAD: "true",
};
const command = (args: string[]) => [
  "bun",
  "--tsconfig-override",
  join(opencode, "tsconfig.json"),
  entry,
  ...args,
];
async function cli(args: string[], cwd = opencode, success = true) {
  const child = Bun.spawn(command(args), {
    cwd,
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  if (success) assert.equal(code, 0, `CLI ${args[0]} ${args[1]}: ${stderr}`);
  return { code, stdout, stderr };
}
const servers: Bun.Subprocess<"ignore", "pipe", "pipe">[] = [];
async function serve() {
  const child = Bun.spawn(
    command(["serve", "--hostname", "127.0.0.1", "--port", "0", "--pure"]),
    { cwd: opencode, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" },
  );
  servers.push(child);
  let output = "";
  const reader = child.stdout.getReader();
  const deadline = setTimeout(() => child.kill(), 20000);
  while (true) {
    const chunk = await reader.read();
    if (chunk.done)
      throw new Error(
        `Server exited: ${output}; ${await new Response(child.stderr).text()}`,
      );
    output += new TextDecoder().decode(chunk.value);
    const match = output.match(/listening on (http:\/\/127\.0\.0\.1:\d+)/);
    if (!match) continue;
    clearTimeout(deadline);
    reader.releaseLock();
    return { child, url: match[1] };
  }
}
async function main() {
  await mkdir(clientHome, { recursive: true });
  await Bun.write(
    join(env.XDG_CONFIG_HOME, "opencode", "opencode.json"),
    JSON.stringify({
      experimental: {
        positronic: {
          memory: {
            backend,
            dream: { enabled: false },
            recall: { enabled: false },
          },
        },
      },
    }),
  );
  const a = JSON.parse(
    (
      await cli([
        "projects",
        "create",
        "demo-a",
        "--format",
        "json",
        "--skip-bootstrap",
        "--skip-git",
      ])
    ).stdout,
  ) as { projectKey: string; projectRoot: string };
  const b = JSON.parse(
    (
      await cli([
        "projects",
        "create",
        "demo-b",
        "--format",
        "json",
        "--skip-bootstrap",
        "--skip-git",
      ])
    ).stdout,
  ) as typeof a;
  await Bun.write(
    join(root, "fact.txt"),
    "deploy checklist from server fixture",
  );
  const saved = JSON.parse(
    (
      await cli(
        [
          "memory",
          "upsert",
          "same",
          "--file",
          join(root, "fact.txt"),
          "--if-absent",
        ],
        a.projectRoot,
      )
    ).stdout,
  ) as { revision: string };
  await cli(
    [
      "memory",
      "upsert",
      "same",
      "--file",
      join(root, "fact.txt"),
      "--if-absent",
    ],
    b.projectRoot,
  );
  let server = await serve();
  const http = async (path: string, body?: unknown) => {
    const response = await fetch(
      `${server.url}/experimental/positronic/${path}`,
      {
        headers: {
          "x-opencode-directory": a.projectRoot,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      },
    );
    return {
      status: response.status,
      value: (await response.json()) as Record<string, unknown>,
    };
  };
  assert.equal((await http("memory/status")).value.backend, backend);
  const ref = {
    context: { scope: "project", projectKey: a.projectKey },
    id: "same",
  };
  assert.equal(
    (await http("memory/node/get", ref)).value.revision,
    saved.revision,
  );
  const changed = await http("memory/node/upsert", {
    ref,
    kind: "fact",
    content: "updated by HTTP fixture",
    expectedRevision: saved.revision,
  });
  assert.equal(changed.status, 200);
  await Bun.write(join(root, "update.txt"), "concurrent CLI fixture");
  const [one, two] = await Promise.all([
    cli(
      [
        "memory",
        "upsert",
        "same",
        "--file",
        join(root, "update.txt"),
        "--expected-revision",
        String(changed.value.revision),
      ],
      a.projectRoot,
      false,
    ),
    http("memory/node/upsert", {
      ref,
      kind: "fact",
      content: "concurrent HTTP fixture",
      expectedRevision: changed.value.revision,
    }),
  ]);
  assert.equal(
    Number(one.code === 0) + Number(two.status === 200),
    1,
    "one CAS writer must win",
  );
  const before = await http("memory/node/get", ref);
  server.child.kill("SIGTERM");
  await server.child.exited;
  server = await serve();
  const after = await http("memory/node/get", ref);
  assert.equal(after.value.revision, before.value.revision);
  assert.equal(
    (after.value.node as { content: string }).content,
    (before.value.node as { content: string }).content,
  );
// A separate process renders the actual Navigator against HTTP with a distinct empty HOME.
  const tui = resolve(opencode, "../tui");
  await symlink(join(tui, "node_modules"), join(root, "node_modules"), "dir");
  const clientScript = join(root, "remote-client.tsx");
  await Bun.write(
    clientScript,
    `/** @jsxImportSource @opentui/solid */
import {testRender,useRenderer} from "@opentui/solid";
import {createDefaultOpenTuiKeymap} from "@opentui/keymap/opentui";
import {MemoryWorkspace} from "${tui}/src/feature-plugins/positronic/memory/workspace";
import {OpencodeKeymapProvider} from "${tui}/src/keymap";
import {api} from "${tui}/test/feature-plugins/positronic/__fixtures__";
import assert from "node:assert/strict";
const calls=[];const values=new Map();
function Harness(){const renderer=useRenderer();const clientApi={...api,renderer,kv:{get:key=>values.get(key),set:(key,value)=>values.set(key,value)},route:{current:{name:"memory-navigator",params:{returnRoute:{name:"home"}}},navigate(){}},ui:{...api.ui,dialog:{open:false,depth:0,clear(){}}},request:async(path,init)=>{calls.push(path);return fetch(process.env.SMOKE_URL+path,{...init,headers:{...init?.headers,"x-opencode-directory":process.env.SMOKE_DIRECTORY}})}};return <OpencodeKeymapProvider keymap={createDefaultOpenTuiKeymap(renderer)}><MemoryWorkspace api={clientApi}/></OpencodeKeymapProvider>}
const app=await testRender(()=> <Harness/>,{width:120,height:40});
await (async()=>{
for(let i=0;i<200;i++){await app.renderOnce();if(app.captureCharFrame().includes("concurrent"))break;await Bun.sleep(10)}
const initial=app.captureCharFrame();assert(initial.includes("concurrent"));assert(initial.includes(process.env.SMOKE_BACKEND));assert(initial.includes("Memory Navigator"));
assert(calls.some(path=>path.endsWith("memory/navigator/status")));assert(calls.some(path=>path.endsWith("memory/explorer")));
assert(!calls.some(path=>path.includes("suggestions")||path.endsWith("dream/run")),"opening Navigator made an unrelated request");
const wide=app.captureCharFrame();await Bun.write(process.env.SMOKE_WIDE,wide);
app.resize(80,24);for(let i=0;i<100;i++){await app.renderOnce();if(app.captureCharFrame().includes("Compact view"))break;await Bun.sleep(5)}const compact=app.captureCharFrame();await Bun.write(process.env.SMOKE_COMPACT,compact);assert(compact.includes("concurrent"),"compact frame lost server content");assert(compact.includes("Compact view"),"compact frame did not use fallback");
app.mockInput.pressKey(" ");for(let i=0;i<100;i++){await app.renderOnce();if(app.captureCharFrame().includes("Dream disabled"))break;await Bun.sleep(5)}
assert(calls.some(path=>path.endsWith("dream/project/settings")),"Dream toggle did not use the project settings endpoint");assert(app.captureCharFrame().includes("Dream disabled"),"Navigator did not refresh persisted Dream preference");
})().finally(()=>app.renderer.destroy());console.log(JSON.stringify({httpOnly:true,tuiRendered:true}));`,
  );
  const remote = Bun.spawn(["bun", clientScript], {
    cwd: tui,
    env: {
      PATH: env.PATH,
      HOME: clientHome,
      POSITRONIC_HOME: clientHome,
      SMOKE_URL: server.url,
      SMOKE_DIRECTORY: a.projectRoot,
      SMOKE_BACKEND: backend,
      SMOKE_WIDE: join(root, "tui-120x40.txt"),
      SMOKE_COMPACT: join(root, "tui-80x24.txt"),
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const remoteDeadline = setTimeout(() => remote.kill("SIGTERM"), 20000);
  const [remoteCode, remoteOutput, remoteError] = await Promise.all([
    remote.exited,
    new Response(remote.stdout).text(),
    new Response(remote.stderr).text(),
  ]);
  clearTimeout(remoteDeadline);
  assert.equal(remoteCode, 0, remoteError);
  assert.equal(JSON.parse(remoteOutput).tuiRendered, true);
  assert.equal(
    await Bun.file(join(clientHome, "memory.sqlite")).exists(),
    false,
  );
  assert.equal(
    (
      await http("memory/node/get", {
        context: { scope: "project", projectKey: b.projectKey },
        id: "same",
      })
    ).status,
    200,
  );
  const run = await http("dream/run", { idempotencyKey: "smoke-run" });
  assert.equal(run.status, 202);
  const replay = await http("dream/run", { idempotencyKey: "smoke-run" });
  assert.equal(replay.value.runID, run.value.runID);
  const audit = await Bun.file(
    join(a.projectRoot, ".positronic/memory/audit.jsonl"),
  ).text();
  assert.equal(audit.includes("deploy checklist"), false);
  await Bun.write(
    join(root, "evidence.json"),
    JSON.stringify(
      {
        backend,
        restart: true,
        contextualIDs: true,
        cliHttpCAS: true,
        clientHomeDifferent: true,
        tuiHttp120x40: true,
        tuiHttp80x24: true,
        navigatorInitialReadOnly: true,
        projectDreamToggle: true,
        durable202: true,
        auditMetadataOnly: true,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ backend, result: "PASS", root }, null, 2));
}
await main().finally(async () => {
  for (const child of servers) {
    if (child.exitCode !== null) continue;
    child.kill("SIGTERM");
    await child.exited;
  }
});
