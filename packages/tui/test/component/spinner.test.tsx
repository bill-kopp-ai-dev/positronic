/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { createSignal } from "solid-js"
import { registerOpencodeSpinner } from "../../src/component/register-spinner"

registerOpencodeSpinner()

test("spinner encodes wide frames, changes frames and disposes native resources", async () => {
  const [frames, setFrames] = createSignal(["漢字"])
  const app = await testRender(
    () => <spinner frames={frames()} autoplay={false} color={() => "#abcdef"} />,
    { width: 12, height: 2 },
  )
  try {
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("漢字")
    setFrames(["⠋"])
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("⠋")
    expect(app.captureCharFrame()).not.toContain("漢字")
  } finally {
    await app.dispose()
  }
})
