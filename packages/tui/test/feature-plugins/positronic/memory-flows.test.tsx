import { expect, test } from "bun:test"
import { graphComponents } from "../../../src/feature-plugins/positronic/memory/workspace"
import type { MemoryEdge, MemoryNode, Subgraph } from "../../../src/feature-plugins/positronic/memory/types"

const node = (id: string): MemoryNode => ({
  id,
  content: id,
  scope: "global",
  revision: "r1",
  contributions: [],
  kind: "fact",
  createdAt: "2026-10-12T00:00:00Z",
  updatedAt: "2026-10-12T00:00:00Z",
})

test("Navigator overview groups linked nodes and retains isolated and disconnected components", () => {
  const edges: MemoryEdge[] = [
    { sourceID: "a", targetID: "b", relation: "mentions" },
    { sourceID: "c", targetID: "d", relation: "depends_on" },
  ]
  const graph: Subgraph = {
    nodes: [node("a"), node("b"), node("c"), node("d"), node("isolated")],
    edges,
    revision: "graph-r1",
    truncated: false,
  }

  expect(graphComponents(graph).map((component) => component.nodes.map((item) => item.id))).toEqual([
    ["a", "b"],
    ["c", "d"],
    ["isolated"],
  ])
  expect(graphComponents(graph).map((component) => component.edges.length)).toEqual([1, 1, 0])
})

test("Navigator overview tolerates a missing graph and self-relations", () => {
  expect(graphComponents(undefined)).toEqual([])
  const result = graphComponents({
    nodes: [node("loop")],
    edges: [{ sourceID: "loop", targetID: "loop", relation: "self" }],
    revision: "graph-r1",
    truncated: false,
  })
  expect(result).toHaveLength(1)
  expect(result[0].edges).toHaveLength(1)
})
