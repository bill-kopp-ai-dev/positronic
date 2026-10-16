import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import { createEffect, createMemo, createSignal, untrack } from "solid-js"
import type { DocumentId } from "./api"
import type { createHarnessController } from "./layout"
import { documentBlocks, matchingBlocks } from "./presentation"

export function createHarnessReader(state: ReturnType<typeof createHarnessController>) {
  const [source, setSource] = createSignal(false)
  const [text, setText] = createSignal("")
  const [match, setMatch] = createSignal(0)
  const [section, setSection] = createSignal<number>()
  const [progress, setProgress] = createSignal(0)
  const blocks = createMemo(() => documentBlocks(state.entries[state.active()].document?.content ?? ""))
  const sections = createMemo(() => blocks().filter((block) => block.heading))
  const lines = createMemo(() => {
    if (!source()) return []
    const ids = new Map<number, number[]>()
    blocks().forEach((block) => ids.set(block.line, [...(ids.get(block.line) ?? []), block.id]))
    return (state.entries[state.active()].document?.content ?? "")
      .split(/\r\n?|\n/)
      .map((content, index) => ({ content, ids: ids.get(index) ?? [] }))
  })
  const matches = createMemo(() => matchingBlocks(blocks(), text(), source()))
  const selectedMatch = () => (text().trim() ? matches()[match()] : undefined)
  const anchors = new Map<number, BoxRenderable>()
  const scroll = { box: undefined as ScrollBoxRenderable | undefined, pending: undefined as number | undefined }
  const positions = {
    agents: { reading: 0, source: 0 },
    soul: { reading: 0, source: 0 },
    user: { reading: 0, source: 0 },
  }
  const view = () => (source() ? "source" : "reading")
  createEffect(() => {
    blocks()
    const position = positions[state.active()][view()]
    scroll.pending = position
    setMatch(0)
  })
  createEffect(() => {
    const mode = state.mode()
    if (mode === "browse") scroll.pending = untrack(() => positions[state.active()][view()])
    if (mode !== "browse" && mode !== "search" && mode !== "busy") scroll.pending = 0
  })
  function remember() {
    if (scroll.box) positions[state.active()][view()] = scroll.box.scrollTop
  }
  function jump(id: number | undefined) {
    const node = id === undefined ? undefined : anchors.get(id)
    if (!scroll.box || !node) return
    scroll.pending = undefined
    scroll.box.scrollTo(Math.max(0, scroll.box.scrollTop + node.y - scroll.box.viewport.y))
    remember()
  }
  function query(value: string) {
    setText(value)
    setMatch(0)
    jump(matches()[0])
  }
  return {
    source,
    text,
    blocks,
    sections,
    lines,
    matches,
    selectedMatch,
    section,
    progress,
    query,
    jump,
    matchLabel: () =>
      !text().trim()
        ? "Type to search"
        : matches().length
          ? `Match ${match() + 1}/${matches().length} · n/N navigate`
          : "No matches",
    select(id: DocumentId) {
      if (state.blocked()) return
      remember()
      setText("")
      state.select(id)
    },
    toggleSource() {
      if (state.mode() !== "browse") return
      remember()
      setSource((value) => !value)
    },
    moveMatch(delta: number) {
      if (state.mode() !== "browse" || !matches().length) return
      setMatch((value) => (value + delta + matches().length) % matches().length)
      jump(selectedMatch())
    },
    moveSection(delta: number) {
      if (state.mode() !== "browse" || !sections().length) return
      const index = sections().findIndex((item) => item.id === section())
      jump(sections()[Math.max(0, Math.min(sections().length - 1, index + delta))]?.id)
    },
    attach(box: ScrollBoxRenderable) {
      scroll.box = box
    },
    anchor(id: number, node: BoxRenderable) {
      anchors.set(id, node)
      return () => {
        if (anchors.get(id) === node) anchors.delete(id)
      }
    },
    sync() {
      if (!scroll.box || state.entries[state.active()].loading || state.entries[state.active()].error) return
      if (scroll.pending !== undefined) {
        scroll.box.scrollTo(scroll.pending)
        scroll.pending = undefined
      }
      if (state.mode() !== "browse" && state.mode() !== "search") return
      const maximum = Math.max(0, scroll.box.scrollHeight - scroll.box.viewport.height)
      setProgress(maximum ? Math.round((scroll.box.scrollTop / maximum) * 100) : 100)
      setSection(
        sections().findLast((item) => {
          const node = anchors.get(item.id)
          return node && node.y <= scroll.box!.viewport.y + 1
        })?.id ?? sections()[0]?.id,
      )
      remember()
    },
  }
}
