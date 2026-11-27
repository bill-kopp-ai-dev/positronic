import type { PermissionRequest, Session } from "@opencode-ai/sdk/v2"

export function permissionSessionIDs(session: Session | undefined, sessions: Session[]) {
  if (!session) return []
  if (session.parentID) return [session.id]
  return sessions.filter((candidate) => candidate.id === session.id || candidate.parentID === session.id).map((candidate) => candidate.id)
}

export function sessionPermissions(
  session: Session | undefined,
  sessions: Session[],
  permissions: Record<string, PermissionRequest[]>,
) {
  return permissionSessionIDs(session, sessions).flatMap((sessionID) => permissions[sessionID] ?? [])
}
