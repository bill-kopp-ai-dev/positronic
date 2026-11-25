import { Schema } from "effect"
import { InstalledServer } from "./schema"

export type RegistryDiagnostic = { path: string; server?: string; reason: string }

export function diagnoseRegistry(value: unknown): RegistryDiagnostic[] {
  if (!value || typeof value !== "object") return [{ path: "", reason: "must be an object" }]
  if (!("schemaVersion" in value) || value.schemaVersion !== 2) return [{ path: "schemaVersion", reason: "must be 2" }]
  if (!("servers" in value) || !Array.isArray(value.servers)) return [{ path: "servers", reason: "must be an array" }]
  return value.servers.flatMap((server, index) => {
    if (Schema.decodeUnknownOption(InstalledServer)(server)._tag === "Some") return []
    const id = server && typeof server === "object" && "id" in server && typeof server.id === "string" ? server.id : undefined
    if (!server || typeof server !== "object") return [{ path: `servers[${index}]`, server: id, reason: "must be an object" }]
    const fields = ["id", "displayName", "description", "version", "transport", "activated", "scope", "allowedProjects", "revision"]
    const field = fields.find((field) => !(field in server) || (field === "version" && (typeof server.version !== "string" || !server.version.trim())))
    return [{ path: `servers[${index}]${field ? `.${field}` : ""}`, server: id, reason: field === "version" ? "must be a non-empty string" : "has invalid metadata" }]
  })
}
