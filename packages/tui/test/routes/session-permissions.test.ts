import { expect, test } from "bun:test"
import type { PermissionRequest, Session } from "@opencode-ai/sdk/v2"
import { permissionSessionIDs, sessionPermissions } from "../../src/routes/session/permissions"

function session(id: string, parentID?: string): Session {
  return {
    id,
    title: id,
    slug: id,
    projectID: "project",
    directory: "/workspace",
    version: "test",
    time: { created: 0, updated: 0 },
    ...(parentID ? { parentID } : {}),
  }
}

function permission(id: string, sessionID: string): PermissionRequest {
  return { id, sessionID, permission: "edit", patterns: [], metadata: {}, always: [] }
}

test("the root aggregates only itself and direct children", () => {
  const root = session("root")
  const child = session("child", "root")
  const grandchild = session("grandchild", "child")
  const permissions = {
    root: [permission("root-request", "root")],
    child: [permission("child-request", "child")],
    grandchild: [permission("grandchild-request", "grandchild")],
  }

  expect(permissionSessionIDs(root, [root, child, grandchild])).toEqual(["root", "child"])
  expect(sessionPermissions(root, [root, child, grandchild], permissions).map((request) => request.id)).toEqual([
    "root-request",
    "child-request",
  ])
})

test("a child shows its own request above its footer", () => {
  const root = session("root")
  const child = session("child", "root")
  const permissions = { root: [permission("root-request", "root")], child: [permission("child-request", "child")] }

  expect(permissionSessionIDs(child, [root, child])).toEqual(["child"])
  expect(sessionPermissions(child, [root, child], permissions).map((request) => request.id)).toEqual(["child-request"])
})
