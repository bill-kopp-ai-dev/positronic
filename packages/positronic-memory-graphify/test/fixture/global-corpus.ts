import { MemoryEvidence } from "../../src/evidence"
import type { Commit } from "../../src/global-adapter"

const grant = (projectKeys: readonly string[], global = true): MemoryEvidence.Grant => ({
  projectKeys,
  global,
  sessionIDs: ["session-shared"],
})
export function principal(projectKeys: readonly string[], id = "operator"): MemoryEvidence.Principal {
  const grants = grant(projectKeys)
  return {
    id,
    authorizationRevision: "policy-v1",
    administrative: false,
    read: grants,
    write: grants,
    traverse: grants,
    provenance: grants,
  }
}
export const admin = { ...principal(["A", "B"]), administrative: true }
export const readerA = principal(["A"])
export const sharedID = MemoryEvidence.entityID("repo:architecture", "entity", "component:memory-store")
export function entry(
  projectKey: string | undefined,
  key = "same-source-id",
  content = `knowledge ${projectKey ?? "global"}`,
  nodeID = sharedID,
): Commit {
  const origin: MemoryEvidence.Origin = {
    version: 1,
    kind: projectKey ? "session" : "manual",
    id: key,
    projectKey,
    sessionID: projectKey ? "session-shared" : undefined,
    resolution: "verified",
  }
  const id = MemoryEvidence.evidenceID(origin, "source-v1", "extractor-v1")
  const access: MemoryEvidence.Access = { visibility: projectKey ? "project" : "global" }
  const now = "2026-10-13T00:00:00.000Z"
  const semanticKey = nodeID === sharedID ? "component:memory-store" : `fixture:${nodeID}`
  const structuralID = MemoryEvidence.entityID("repo:architecture", "entity", semanticKey)
  const target = { type: "node" as const, nodeID: structuralID }
  return {
    ifAbsent: true,
    evidence: {
      version: 1,
      id,
      revision: "server-owned",
      origin,
      sourceRevision: "source-v1",
      fingerprint: `fingerprint-${key}`,
      extractorVersion: "extractor-v1",
      observedAt: now,
      validity: "valid",
      access,
    },
    nodes: [
      {
        id: structuralID,
        domain: "repo:architecture",
        semanticKey,
        kind: "entity",
        revision: "server-owned",
        createdAt: now,
        updatedAt: now,
      },
    ],
    supports: [
      {
        version: 1,
        id: MemoryEvidence.supportID(id, target),
        evidenceID: id,
        target,
        access,
        label: content,
        content,
        metadata: { description: content },
      },
    ],
  }
}
export function corpus() {
  return [
    entry("A"),
    entry("B", "same-source-id", "secret-B"),
    entry(
      undefined,
      "human-note",
      "global human memory",
      MemoryEvidence.entityID("human:notes", "entity", "note:global"),
    ),
  ]
}
