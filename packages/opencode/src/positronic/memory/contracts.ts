import { Schema } from "effect"
import { MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"

export const Context = MemoryEvidence.GraphContext.annotate({ parseOptions: { onExcessProperty: "error" } })
export const Ref = Schema.Struct({ context: Context, id: Schema.String }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export const Contribution = Schema.Struct({
  label: Schema.optional(Schema.String),
  content: Schema.String,
  metadata: Schema.optional(MemoryGraph.MemoryMetadata),
  evidence: Schema.optional(MemoryEvidence.Evidence),
})
export const Node = Schema.Struct({
  id: Schema.String,
  scope: Schema.Literal("global"),
  kind: MemoryGraph.MemoryNodeKind,
  content: Schema.String,
  revision: Schema.String,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  contributions: Schema.Array(Contribution),
}).annotate({ identifier: "PositronicGlobalMemoryNode" })
export type Node = Schema.Schema.Type<typeof Node>
export const NodeResult = Schema.Struct({ node: Node, revision: Schema.String })
export const Query = Schema.Struct({
  scope: Schema.Literal("global"),
  filter: Schema.optional(MemoryEvidence.ViewFilter),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Query = Schema.Schema.Type<typeof Query>
export const Page = Schema.Struct({
  items: Schema.Array(NodeResult),
  authorizedTotal: Schema.Number,
  filteredTotal: Schema.Number,
  truncated: Schema.Boolean,
  nextCursor: Schema.optional(Schema.String),
  revision: Schema.String,
})
export type Page = Schema.Schema.Type<typeof Page>
export const OriginScope = Schema.Literals(["global", "project", "session"])
// Mandatory version/target prevent pre-cut mutations from becoming global writes.
export const Save = Schema.Struct({
  version: Schema.Literal(3),
  target: Schema.Literal("global"),
  key: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256), Schema.isPattern(/\S/)),
  originScope: OriginScope,
  nodeID: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256))),
  kind: MemoryGraph.MemoryNodeKind,
  content: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(32000), Schema.isPattern(/\S/)),
  metadata: Schema.optional(MemoryGraph.MemoryMetadata),
  edges: Schema.optional(Schema.Array(MemoryGraph.MemoryEdge).check(Schema.isMaxLength(100))),
  expectedRevision: Schema.optional(Schema.String),
  ifAbsent: Schema.optional(Schema.Boolean),
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Save = Schema.Schema.Type<typeof Save>
export const Confirmation = Schema.Struct({
  version: Schema.Literal(3),
  target: Schema.Literal("global"),
  action: Schema.Literals(["delete", "restore"]),
  evidenceID: Schema.String,
  revision: Schema.String,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Confirmation = Schema.Schema.Type<typeof Confirmation>
export const Delete = Schema.Struct({
  version: Schema.Literal(3),
  target: Schema.Literal("global"),
  evidenceID: Schema.String,
  expectedRevision: Schema.String,
  confirmation: Confirmation,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export const Explorer = Schema.Struct({
  context: Context,
  filter: Schema.optional(MemoryEvidence.ViewFilter),
  view: Schema.Literals(["graph", "list", "timeline", "neighbors"]),
  center: Schema.optional(Schema.String),
  direction: Schema.optional(Schema.Literals(["both", "inbound", "outbound"])),
  nodeLimit: Schema.optional(Schema.Number),
  edgeLimit: Schema.optional(Schema.Number),
  cursor: Schema.optional(Schema.String),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Explorer = Schema.Schema.Type<typeof Explorer>
export const Subgraph = Schema.Struct({
  coverage: Schema.optional(MemoryEvidence.Coverage),
  nodes: Schema.Array(Node),
  edges: Schema.Array(MemoryGraph.MemoryEdge),
  authorizedTotal: Schema.Number,
  filteredTotal: Schema.Number,
  visibleNodes: Schema.Number,
  visibleEdges: Schema.Number,
  truncated: Schema.Boolean,
  nextCursor: Schema.optional(Schema.String),
  revision: Schema.String,
})
export type Subgraph = Schema.Schema.Type<typeof Subgraph>
export * as MemoryContracts from "./contracts"
