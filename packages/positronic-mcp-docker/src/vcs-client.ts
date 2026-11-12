import { request } from "./bridge"
import type { VcsSchema } from "./vcs-schema"
import type { Receipt } from "./vcs"

export * as VcsClient from "./vcs-client"

export const capabilities = () =>
  request<{
    version: 1
    operations: string[]
    maxActive: number
    repositories: { project: string; repository: string; refs: string[] }[]
  }>("vcs-capabilities")
export const publish = (input: VcsSchema.Publish) =>
  request<Receipt & { receiptSha256?: string }>("vcs-publish", [input])
export const dryRun = (input: VcsSchema.Publish) =>
  request<{ valid: true; commits: string[]; checksSha256: string; reservesRef: false }>("vcs-dry-run", [input])
export const preflight = (input: typeof VcsSchema.Preflight.Type) =>
  request<typeof VcsSchema.PreflightResult.Type>("vcs-preflight", [input])
export const status = (id: string) => request<Receipt & { receiptSha256?: string }>("vcs-status", [id])
export const observe = (input: typeof VcsSchema.Selection.Type) =>
  request<{ remoteOid: string; observedAt: string; graph: "unavailable"; ahead: null; behind: null }>("vcs-observe", [
    input,
  ])
export const reconcile = (id: string) =>
  request<{
    id: string
    attribution: "not-established-by-observation"
    resubmitted: false
    safeToPublishFrom: string | null
  }>("vcs-reconcile", [id])
