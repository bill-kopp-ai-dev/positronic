export type McpItemKind = "overview" | "project" | "catalog" | "profile" | "manifest" | "container"
export type McpActionSpec = { title: string; value: string; description: string; disabled?: boolean }

export function mcpActions(kind: McpItemKind, serverCount = 0): McpActionSpec[] {
  if (kind === "catalog")
    return [
      { title: "Show catalog", value: "show", description: "Reload catalog detail" },
      { title: "List servers", value: "servers", description: "Show servers in this catalog" },
      {
        title: "Inspect server",
        value: "inspect",
        description: "Choose a server",
        disabled: serverCount === 0 ? true : undefined,
      },
      { title: "Verify digest", value: "verify", description: "Compare an expected sha256 digest" },
    ]
  if (kind === "profile") return [{ title: "Show profile", value: "show", description: "Reload Docker profile detail" }]
  if (kind === "project" || kind === "overview")
    return [
      { title: "Preview", value: "preview", description: "Compose the project profile" },
      { title: "Validate", value: "validate", description: "Check catalog, image and tools" },
      {
        title: "Reconcile unavailable",
        value: "reconcile",
        description: "Requires administrative server authorization; use the operator CLI",
        disabled: true,
      },
    ]
  return []
}
