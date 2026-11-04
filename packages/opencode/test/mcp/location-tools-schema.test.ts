import { expect, test } from "bun:test"
import { McpLocationTools } from "../../src/mcp/location-tools"

for (const dialect of ["http://json-schema.org/draft-07/schema#", "https://json-schema.org/draft/2020-12/schema"]) {
  test(`FastMCP result annotation preserves envelope validation: ${dialect}`, () => {
    const schema = {
      $schema: dialect,
      type: "object",
      properties: { result: { type: "string" } },
      required: ["result"],
      additionalProperties: false,
      "x-fastmcp-wrap-result": true,
    }
    const validate = McpLocationTools.validator(schema)
    expect(validate({ result: "synthetic" })).toBe(true)
    expect(validate({ result: 1 })).toBe(false)
    expect(validate("synthetic")).toBe(false)
    expect(validate({})).toBe(false)
    expect(() => McpLocationTools.validator({ ...schema, "x-fastmcp-wrap-result": "true" })).toThrow()
    expect(schema["x-fastmcp-wrap-result"]).toBe(true)
  })
}

test("2020-12 refs, composition and unevaluated properties retain execution semantics", () => {
  const validate = McpLocationTools.validator({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    $defs: { base: { properties: { value: { type: "integer" } }, required: ["value"] } },
    allOf: [{ $ref: "#/$defs/base" }],
    unevaluatedProperties: false,
  })
  expect(validate({ value: 1 })).toBe(true)
  expect(validate({ value: 1.5 })).toBe(false)
  expect(validate({ value: 1, extra: true })).toBe(false)
  expect(validate({})).toBe(false)
})

test("draft-07 tuples and definitions retain their original dialect", () => {
  const validate = McpLocationTools.validator({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "object",
    definitions: { value: { type: "array", items: [{ type: "string" }, { type: "number" }], additionalItems: false } },
    properties: { value: { $ref: "#/definitions/value" } },
    required: ["value"],
    additionalProperties: false,
  })
  expect(validate({ value: ["synthetic", 1] })).toBe(true)
  expect(validate({ value: [1, "synthetic"] })).toBe(false)
  expect(validate({ value: ["synthetic", 1, true] })).toBe(false)
})

test("validation never coerces types, inserts defaults or removes extra input", () => {
  const validate = McpLocationTools.validator({
    type: "object",
    properties: {
      value: { type: "integer", default: 1 },
      label: { type: "string", format: "email" },
    },
    required: ["value"],
    additionalProperties: false,
  })
  const missing = {}
  const extra = { value: "1", extra: true }
  expect(validate(missing)).toBe(false)
  expect(missing).toEqual({})
  expect(validate(extra)).toBe(false)
  expect(extra).toEqual({ value: "1", extra: true })
  expect(validate({ value: 1, label: "invalid" })).toBe(false)
})

for (const schema of [
  { $schema: "unsupported" },
  { $ref: "https://invalid.example/schema" },
  { type: "object", properties: { value: { $ref: "other.json#value" } } },
  { type: "object", dependentSchemas: { value: { $ref: "external" } } },
  { $async: true, type: "object" },
  { type: "object", properties: { value: { $id: "nested", type: "string" } } },
  { allOf: [{ $schema: "http://json-schema.org/draft-07/schema#" }] },
  { $vocabulary: { "https://invalid.example/required": true } },
  { unknownAssertion: true },
  { type: "string", format: "unsupported-format" },
]) {
  test(`unsupported schema fails closed: ${JSON.stringify(schema)}`, () => {
    expect(() => McpLocationTools.validator(schema)).toThrow()
  })
}

test("annotation objects are data, not schemas to traverse or rewrite", () => {
  const schema = { type: "object", default: { $ref: "synthetic-data" }, examples: [{ $id: "synthetic-data" }] }
  expect(McpLocationTools.validator(schema)({})).toBe(true)
  expect(schema.default).toEqual({ $ref: "synthetic-data" })
})
