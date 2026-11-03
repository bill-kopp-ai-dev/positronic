import { Schema } from "effect"

export const ImageID = Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/))
export const Registry = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  revision: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  images: Schema.Array(Schema.Struct({ imageId: ImageID, authorizedAt: Schema.String })),
})
export type Registry = Schema.Schema.Type<typeof Registry>

export * as LocalImageAuthorization from "./local-image-authorization"
