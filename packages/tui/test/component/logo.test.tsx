import { afterEach, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { onMount } from "solid-js"
import { Logo } from "../../src/component/logo"
import { homeLogo, homeLogoColumns } from "../../src/logo"
import { KVProvider } from "../../src/context/kv"
import { ThemeProvider, useTheme } from "../../src/context/theme"
import { DEFAULT_THEMES, resolveTheme } from "../../src/theme"
import { TuiConfigProvider } from "../../src/config"
import { TestTuiContexts } from "../fixture/tui-environment"
import { createTuiResolvedConfig } from "../fixture/tui-runtime"
import { tmpdir } from "../fixture/fixture"

const renderers: Awaited<ReturnType<typeof testRender>>[] = []
const directories: Awaited<ReturnType<typeof tmpdir>>[] = []

afterEach(async () => {
  renderers.splice(0).forEach((app) => app.renderer.destroy())
  await Promise.all(directories.splice(0).map((directory) => directory[Symbol.asyncDispose]()))
})

async function renderLogo(width = 80, height = 24, mode: "dark" | "light" = "dark") {
  const directory = await tmpdir()
  directories.push(directory)
  await Bun.write(`${directory.path}/kv.json`, "{}")
  const ready = Promise.withResolvers<ReturnType<typeof useTheme>>()
  function Content() {
    const theme = useTheme()
    onMount(() => ready.resolve(theme))
    return (
      <box alignItems="center" paddingLeft={2} paddingRight={2}>
        <Logo />
      </box>
    )
  }
  const app = await testRender(
    () => (
      <TestTuiContexts paths={{ state: directory.path }}>
        <TuiConfigProvider config={createTuiResolvedConfig()}>
          <KVProvider>
            <ThemeProvider mode={mode}>
              <Content />
            </ThemeProvider>
          </KVProvider>
        </TuiConfigProvider>
      </TestTuiContexts>
    ),
    { width, height },
  )
  renderers.push(app)
  await app.renderOnce()
  const theme = await ready.promise
  await app.renderOnce()
  return { ...app, theme }
}

test("mantem as quatro linhas do logo alinhadas", () => {
  for (const lines of Object.values(homeLogo)) {
    expect(lines).toHaveLength(4)
    expect(new Set(lines.map((line) => line.length)).size).toBe(1)
  }
  expect(homeLogoColumns).toBe(61)
})

test("renderiza o logo completo, centralizado e com duas cores", async () => {
  const app = await renderLogo()
  const lines = app
    .captureCharFrame()
    .split("\n")
    .filter((line) => line.trim())
  expect(lines).toHaveLength(4)
  for (const [index, line] of lines.entries()) {
    const expected = [
      homeLogo.left[index],
      homeLogo.right[index],
      homeLogo.bracket[index],
      homeLogo.cursor[index],
    ].join(" ")
    expect(line.trimEnd()).toBe((" ".repeat(10) + expected).trimEnd())
  }
  const spans = app
    .captureSpans()
    .lines.flatMap((line) => line.spans)
    .filter((span) => span.text.trim())
  const palette = resolveTheme(DEFAULT_THEMES.positronic, "dark")
  expect(spans.some((span) => span.fg.equals(palette.textMuted))).toBe(true)
  expect(spans.some((span) => span.fg.equals(palette.primary))).toBe(true)
  expect(lines.at(-1)?.trimEnd().endsWith("▄▄▄")).toBe(true)
})

test("adapta o logo ao redimensionar sem cortar os blocos", async () => {
  const app = await renderLogo(homeLogoColumns + 4)
  expect(app.captureCharFrame()).toContain(homeLogo.left[1])

  app.resize(homeLogoColumns + 3, 24)
  await app.renderOnce()
  expect(app.captureCharFrame()).toContain("<positronic>_")
  expect(app.captureCharFrame()).not.toContain("█")

  app.resize(80, 24)
  await app.renderOnce()
  expect(app.captureCharFrame()).toContain(homeLogo.left[1])
  expect(app.captureCharFrame()).not.toContain("<positronic>")
})

test("usa a marca compacta em terminais baixos", async () => {
  const app = await renderLogo(80, 17)
  expect(app.captureCharFrame()).toContain("<positronic>_")
  expect(app.captureCharFrame()).not.toContain("█")
})

test("mantem contraste no tema claro", async () => {
  const app = await renderLogo(80, 24, "light")
  const spans = app
    .captureSpans()
    .lines.flatMap((line) => line.spans)
    .filter((span) => span.text.trim())
  const palette = resolveTheme(DEFAULT_THEMES.positronic, "light")
  expect(spans.some((span) => span.fg.equals(palette.textMuted))).toBe(true)
  expect(spans.some((span) => span.fg.equals(palette.primary))).toBe(true)
})

test.each([80, 40])("atualiza as cores ao trocar o tema sem remontar o logo (largura %i)", async (width) => {
  const app = await renderLogo(width)
  const frame = app.captureCharFrame()
  for (const name of ["catppuccin", "nord"] as const) {
    expect(app.theme.set(name)).toBe(true)
    await app.renderOnce()
    const palette = resolveTheme(DEFAULT_THEMES[name], "dark")
    const spans = app
      .captureSpans()
      .lines.flatMap((line) => line.spans)
      .filter((span) => span.text.trim())
    expect(spans.some((span) => span.fg.equals(palette.textMuted))).toBe(true)
    expect(spans.some((span) => span.fg.equals(palette.primary))).toBe(true)
    expect(spans.every((span) => span.fg.equals(palette.textMuted) || span.fg.equals(palette.primary))).toBe(true)
    expect(app.captureCharFrame()).toBe(frame)
  }
})
