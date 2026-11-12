import { Schema } from "effect"

export * as Diagnostics from "./diagnostics"

export const RequirementCause = Schema.Literals([
  "missing",
  "not-directory",
  "not-regular-file",
  "not-executable",
  "permission-denied",
  "symlink-rejected",
  "path-mismatch",
  "unclassified",
])

export const Detail = Schema.Struct({
  reason: Schema.Literals([
    "unclassified",
    "base-unavailable",
    "network-unavailable",
    "name-resolution-failed",
    "registry-authentication",
    "storage-exhausted",
    "dockerfile-invalid",
    "tool-unavailable",
    "timeout",
    "cancelled",
    "output-limit",
    "root",
    "objects",
    "commit",
    "fsck",
    "tree",
    "ancestry",
    "commits",
    "pack",
    "index",
    "hook-missing",
    "hook-invalid",
    "dependency-unavailable",
    "executable-unavailable",
    "sandbox-or-check-failed",
  ]),
  stage: Schema.String.check(Schema.isMaxLength(40)),
  expectedReference: Schema.optional(Schema.String.check(Schema.isMaxLength(320))),
  expectedPath: Schema.optional(Schema.String.check(Schema.isMaxLength(240))),
  exitCode: Schema.optional(Schema.Number),
  stderrBytes: Schema.optional(Schema.Number),
  truncated: Schema.optional(Schema.Boolean),
  requirement: Schema.optional(Schema.Struct({
    kind: Schema.Literals(["hook", "dependency-directory", "runtime", "sandbox", "git-config"]),
    id: Schema.String.check(Schema.isMaxLength(128)),
    cause: RequirementCause,
  })),
})

/** Keep bounded private bytes, emit only constant classifications. Never echo a matched substring. */
export function capture(limit = 32 * 1024) {
  const chunks: Buffer[] = []
  let bytes = 0
  let retained = 0
  return {
    write(chunk: Buffer) {
      bytes += chunk.length
      if (retained >= limit) return
      const value = Buffer.from(chunk.subarray(0, limit - retained))
      retained += value.length
      chunks.push(value)
    },
    finish(stage: string, exitCode: number, reason?: (typeof Detail.Type)["reason"]): typeof Detail.Type {
      const output = Buffer.concat(chunks)
        .toString("utf8")
        .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
      const classified =
        reason ??
        (/no space left on device/i.test(output)
          ? "storage-exhausted"
          : /temporary failure in name resolution|no such host|could not resolve host/i.test(output)
            ? "name-resolution-failed"
            : /network is unreachable|network unreachable|connection timed out/i.test(output)
              ? "network-unavailable"
              : /pull access denied|unauthorized: authentication required/i.test(output)
                ? "registry-authentication"
                : /dockerfile parse error|unknown instruction:/i.test(output)
                  ? "dockerfile-invalid"
                  : "unclassified")
      chunks.length = 0
      return { reason: classified, stage, exitCode, stderrBytes: bytes, truncated: bytes > limit }
    },
  }
}
