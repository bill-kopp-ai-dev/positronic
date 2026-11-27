/** @jsxImportSource @opentui/solid */
import { ScrollBoxRenderable } from "@opentui/core"
import { testRender } from "@opentui/solid"
import { expect, test } from "bun:test"
import { For, createSignal } from "solid-js"
import { createSessionSubmitHandler } from "../../src/routes/session/submit-scroll"

function Fixture(props: { rows: number; scroll: (value: ScrollBoxRenderable) => void }) {
  return (
    <scrollbox ref={props.scroll} stickyScroll={true} stickyStart="bottom" height={3} width={40}>
      <For each={Array.from({ length: props.rows })}>{(_, index) => <text>{`row ${index()}`}</text>}</For>
    </scrollbox>
  )
}

test.each(["compositor", "slot"])("%s jumps to and follows the bottom by default", async () => {
  const [rows, setRows] = createSignal(8)
  let scroll: ScrollBoxRenderable | undefined
  const app = await testRender(() => <Fixture rows={rows()} scroll={(value) => (scroll = value)} />, { width: 40, height: 3 })
  try {
    await app.renderOnce()
    scroll!.scrollTo(2)
    const submit = createSessionSubmitHandler({ preference: () => undefined, toBottom: () => scroll!.scrollTo(scroll!.scrollHeight) })

    submit()
    setRows(12)
    await app.renderOnce()

    expect(scroll!.scrollTop).toBe(Math.max(0, scroll!.scrollHeight - scroll!.viewport.height))
  } finally {
    app.renderer.destroy()
  }
})

test("keep preserves an earlier anchor while the transcript streams", async () => {
  const [rows, setRows] = createSignal(8)
  let scroll: ScrollBoxRenderable | undefined
  const app = await testRender(() => <Fixture rows={rows()} scroll={(value) => (scroll = value)} />, { width: 40, height: 3 })
  try {
    await app.renderOnce()
    scroll!.scrollTo(2)
    const before = scroll!.scrollTop
    const submit = createSessionSubmitHandler({ preference: () => "keep", toBottom: () => scroll!.scrollTo(scroll!.scrollHeight) })

    submit()
    setRows(12)
    await app.renderOnce()

    expect(scroll!.scrollTop).toBe(before)
  } finally {
    app.renderer.destroy()
  }
})

test("keep follows streaming output when already at the bottom", async () => {
  const [rows, setRows] = createSignal(8)
  let scroll: ScrollBoxRenderable | undefined
  const app = await testRender(() => <Fixture rows={rows()} scroll={(value) => (scroll = value)} />, { width: 40, height: 3 })
  try {
    await app.renderOnce()
    const submit = createSessionSubmitHandler({ preference: () => "keep", toBottom: () => scroll!.scrollTo(scroll!.scrollHeight) })

    submit()
    setRows(12)
    await app.renderOnce()

    expect(scroll!.scrollTop).toBe(Math.max(0, scroll!.scrollHeight - scroll!.viewport.height))
  } finally {
    app.renderer.destroy()
  }
})
