import { ManagedServers } from "/home/bill/Projects/alternative-positronic/packages/positronic-mcp-docker/src/managed"
import { Paths } from "/home/bill/Projects/alternative-positronic/packages/positronic-projects/src/paths"
import { mkdir, chmod } from "node:fs/promises"
const root = process.env.E4_ROOT!
await mkdir(`${root}/project`, { recursive: true })
await mkdir(`${root}/data`, { recursive: true })
await chmod(`${root}/data`, 0o777)
const manager = new ManagedServers(Paths.resolvePositronicPaths())
const imageId = "sha256:7b0176b5d17cd3979f424e10136b52df405f7ab4f1786453c03ac5525c0dc667"
await manager.authorizeLocalImage(imageId, 0)
const server = await manager.install({ id: "e4-calendar", displayName: "E4 Calendar", description: "Isolated E4 proof", version: "qualification", scope: "global", source: { type: "local-image", imageId } })
await manager.saveConfig(server.id, undefined, {network:"none", mounts:[{source:`${root}/data`,target:"/fixture",readonly:false}],env:{KHAN_WORKSPACE_DIR:"/fixture",TMPDIR:"/fixture"},allowedTools:["khan_get_status"], permissions:{resources:[],resourceTemplates:[],prompts:[]},resources:{memoryMiB:256,cpus:0.5,cpuShares:256,pidsLimit:64,readOnly:true}},0)
await manager.activate(server.id,true,server.revision)
console.log("Isolated managed MCP ready")
