import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/unstable/httpapi"
import { Harness } from "@positronic/global-agent"

export class HarnessInvalid extends Schema.ErrorClass<HarnessInvalid>("HarnessInvalid")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 400 },
) {}
export class HarnessForbidden extends Schema.ErrorClass<HarnessForbidden>("HarnessForbidden")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 403 },
) {}
export class HarnessConflict extends Schema.ErrorClass<HarnessConflict>("HarnessConflict")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 409 },
) {}
export class HarnessTooLarge extends Schema.ErrorClass<HarnessTooLarge>("HarnessTooLarge")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 413 },
) {}
export class HarnessUnavailable extends Schema.ErrorClass<HarnessUnavailable>("HarnessUnavailable")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 503 },
) {}
export class HarnessStorage extends Schema.ErrorClass<HarnessStorage>("HarnessStorage")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 500 },
) {}
export const HarnessErrors = [
  HarnessInvalid,
  HarnessForbidden,
  HarnessConflict,
  HarnessTooLarge,
  HarnessUnavailable,
  HarnessStorage,
] as const
export const IdentityUpdateRequest = Schema.Struct({ soul: Schema.String }).annotate({
  identifier: "PositronicAgentIdentityUpdate",
})

export const HarnessResponse = Schema.Struct({ ...Harness.Document.fields, editable: Schema.Boolean }).annotate({
  identifier: "PositronicHarnessDocument",
})
export const HarnessParams = Schema.Struct({ document: Harness.DocumentId })
export const harnessEndpoints = [
  HttpApiEndpoint.get("harnessDocument", "/experimental/positronic/agent/harness/:document", {
    params: HarnessParams,
    success: HarnessResponse,
    error: HarnessErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.agent.harness.read",
      summary: "Read a complete global harness document",
    }),
  ),
  HttpApiEndpoint.put("writeHarnessDocument", "/experimental/positronic/agent/harness/:document", {
    params: HarnessParams,
    payload: Harness.WriteInput.annotate({ identifier: "PositronicHarnessWrite" }),
    success: HarnessResponse,
    error: HarnessErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.agent.harness.edit",
      summary: "Edit a global harness document with revision checking",
      description:
        "Trusted local host channel only, including trusted host plugins. HTTP attach is read only. Retains exact previous bytes before atomic publication.",
    }),
  ),
] as const
