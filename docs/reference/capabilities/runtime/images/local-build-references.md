# Local build references (0033)
A new build automatically names its output and publishes `imageName`, `imageId`, `configDigest`, `manifestDigest`, `manifestMediaType`, `localReference` and `imageResolution`. `imageId` is the Engine identity; in current containerd it may be the manifest. Only a `localReference` with `verified` resolution should feed another build. Raw metadata, labels and environment do not cross the bridge. Discovery advertises `imageReferences` for the new support; advertisement does not probe the Engine. Absence in an older executor means capability is unknown. Old receipts use `legacy`, existing scans use `not-applicable`.

Declare producer IDs in the registered project's `operations.image.localBases` (or static host recipe), use their literal `localReference` values in FROM/COPY, and query `runtime_capabilities(refresh: true)` before submission. The consumer receipt freezes bases and scan/SBOM/gate; bases belong to the same project and the producer gate must have enforced all required severities. The executor validates local references against its supported grammar. A missing or mismatched base yields `base-unavailable`, without inferring this from registry stderr. Do not copy imageId to manifestDigest or manually tag on the host.

The managed maintenance CLI removes only its own eligible reference and returns `referenceRemoved` and `contentRemoved`, which may differ for content with other tags. The result is in `image_job.removal`. Uncertain state is observed through the same request without repeating the effect. Admitted/active dependencies and existing protections block removal; history does not create an eternal lease.

Static recipes manage `localBases` through the same signed policy tool/CLI at project scope, with revision and reset; global defaults reject job IDs. Project-owned fields do not accept duplicate overrides.

[Runtime overview](../README.md) · [MCP contracts](../mcp/mcp-docker.md)
