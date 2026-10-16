/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { BoxRenderable, InputRenderable, ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { Note } from "@positronic/journal/note"
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { useBindings } from "../../../keymap"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { clip } from "../memory/presentation"
import { createJournalNavigation, FILTERS } from "./navigation"
import { createJournalActions, type Action } from "./actions"
import { createJournalInspection } from "./inspection"
import { ConfirmationPanel, HealthPanel, LifecyclePanel } from "./panels"
import { describeError, sanitize, filterLabel, noteContext, noteState, memoryDiagnostic } from "./presentation"
import { MovePanel, MovePicker } from "./move-panel"
import { JournalContent, TechnicalPanel, JournalHelp } from "./reading"

export function JournalWorkspace(props: { api: TuiPluginApi }) {
  const api = props.api
  const params: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  const initial = typeof params?.projectKey === "string" ? params.projectKey : "global"
  const navigation = createJournalNavigation(api, Note.isTargetName(initial) ? initial : "global")
  const dimensions = useTerminalDimensions()
  const [focus, setFocus] = createSignal<"list" | "detail">("list")
  const [mode, setMode] = createSignal<"browse" | "search" | "target" | "help" | "health" | "move">("browse")
  const [section, setSection] = createSignal<"body" | "document" | "lifecycle" | "technical">("body")
  const inspection = createJournalInspection(api, navigation, () => section() === "lifecycle" && mode() === "browse", () => mode() === "health")
  const mutations = createJournalActions(api, navigation, () => {
    inspection.invalidate()
    if (mode() === "health") void inspection.health(true)
  })
  const [search, setSearch] = createSignal("")
  const [destination, setDestination] = createSignal("")
  const [inputError, setInputError] = createSignal("")
  const [listHeight, setListHeight] = createSignal(0)
  let input: InputRenderable | undefined
  let scroll: ScrollBoxRenderable | undefined
  const wide = () => dimensions().width >= 120
  const width = () => Math.max(1, dimensions().width - 6)
  const listWidth = () => (wide() ? Math.min(60, Math.max(36, Math.floor(width() * 0.35))) : width())
  const items = () => navigation.page()?.items ?? []
  const selectedIndex = createMemo(() => items().findIndex((item) => item.noteId === navigation.selectedID()))
  // A ScrollBox alone does not virtualize rows. Render a window within the one
  // fetched page, sized to the actual terminal; keyboard selection moves it.
  const rowCount = () =>
    Math.max(
      1,
      Math.min(
        50,
        Math.floor((dimensions().height - 10) / 2),
        Math.floor(((listHeight() || dimensions().height) - 5) / 2),
      ),
    )
  const start = () => Math.max(0, Math.min(items().length - rowCount(), selectedIndex() - Math.floor(rowCount() / 2)))
  const visible = () => items().slice(start(), start() + rowCount())
  const status = () => {
    const page = navigation.page()
    if (navigation.loading()) return "Loading notes..."
    if (!page) return ""
    return `${page.total} results · Page ${navigation.position()}${page.projectionStatus.index !== "current" || page.projectionStatus.memory !== "synced" ? ` · Index ${page.projectionStatus.index} · Memory ${page.projectionStatus.memory}` : ""}`
  }

  // Debounce search input only while the user is actively editing the search
  // prompt. Tracking the trimmed value keeps the effect tied to the live input
  // while the no-op when `mode() !== "search"` short-circuits before scheduling
  // a timer that the user cannot influence.
  createEffect(() => {
    const value = search().trim().slice(0, 1024)
    if (mode() !== "search") return
    const timer = setTimeout(() => navigation.setText(value), 250)
    onCleanup(() => clearTimeout(timer))
  })
  const body = createMemo(() => navigation.detail()?.body ?? "")
  const document = createMemo(() => navigation.detail()?.document ?? "")
  const contentRevision = createMemo(() => navigation.detail()?.summary.documentRevision)
  createEffect(() => {
    navigation.selectedID()
    section()
    contentRevision()
    scroll?.scrollTo(0)
  })

  function endInput() {
    if (mode() === "search") navigation.setText(search().trim().slice(0, 1024))
    if (mode() === "target") {
      const value = destination().trim()
      if (!Note.isTargetName(value)) {
        setInputError("Enter global or a valid registered project key/name.")
        return
      }
      navigation.setTarget(value)
      setFocus("list")
    }
    input?.blur()
    setInputError("")
    setMode("browse")
  }

  function back() {
    if (api.ui.dialog.open) return
    if (mutations.dialog()) {
      mutations.cancel()
      return
    }
    if (mutations.moveDialog()) {
      mutations.cancelMove()
      return
    }
    if (mode() !== "browse") {
      if (mode() === "search") navigation.setText(search().trim().slice(0, 1024))
      input?.blur()
      setInputError("")
      setMode("browse")
      return
    }
    if (focus() === "detail") {
      setFocus("list")
      return
    }
    navigateToReturnRoute(api)
  }

  function move(amount: number) {
    if (focus() === "detail" || mode() === "help" || mode() === "health") {
      scroll?.scrollBy(amount)
      return
    }
    const item = items()[Math.max(0, Math.min(items().length - 1, selectedIndex() + amount))]
    if (item && item.noteId !== navigation.selectedID()) navigation.select(item.noteId)
  }

  const guard = (action: () => void) => () => {
    if (api.ui.dialog.open || mutations.dialog() || mode() !== "browse") return
    action()
  }
  function refresh() {
    navigation.refresh()
    mutations.inspect()
    // F5 reauthorizes the entire view: clear cached inspection state so the
    // next read returns current data, and reload stats only while the health
    // panel is open to avoid an unrelated HTTP call on every refresh.
    inspection.invalidate()
    if (mode() === "health") void inspection.health(true)
  }
  function begin(action: Action) {
    if (api.ui.dialog.open || mode() !== "browse" || mutations.dialog()) return
    mutations.begin(action)
  }
  const actions = {
    close: back,
    submit: endInput,
    next: () => move(1),
    previous: () => move(-1),
    open: guard(() => {
      if (navigation.selectedID()) setFocus("detail")
    }),
    focus: guard(() => setFocus(focus() === "list" ? "detail" : "list")),
    nextPage: guard(() => navigation.next()),
    previousPage: guard(() => navigation.previous()),
    firstPage: guard(() => navigation.first()),
    refresh: () => {
      if (!api.ui.dialog.open) refresh()
    },
    search: guard(() => {
      setFocus("list")
      setMode("search")
    }),
    clearSearch: () => {
      setSearch("")
      navigation.setText("")
    },
    target: guard(() => {
      setDestination(navigation.target())
      setMode("target")
    }),
    help: guard(() => setMode("help")),
    health: () => {
      if (api.ui.dialog.open || mutations.dialog() || !["browse", "health"].includes(mode())) return
      if (mode() === "health") {
        setMode("browse")
        return
      }
      setMode("health")
      void inspection.health()
    },
    cool: () => begin("cool"),
    activate: () => begin("activate"),
    flag: () => begin("flag"),
    resolve: () => begin("resolve"),
    protect: () => begin("protect"),
    unprotect: () => begin("unprotect"),
    archive: () => begin("archive"),
    restore: () => begin("restore"),
    move: guard(() => {
      if (!navigation.detail() || navigation.detailLoading()) {
        mutations.setNotice("Select an authorized note before opening move. F5 reloads.")
        return
      }
      setMode("move")
    }),
    history: guard(() => {
      if (section() === "lifecycle") inspection.firstHistory()
    }),
    nextHistory: guard(() => {
      if (section() === "lifecycle") inspection.nextHistory()
    }),
    lifecycle: guard(() => {
      setFocus("detail")
      setSection("lifecycle")
    }),
    body: guard(() => {
      setFocus("detail")
      setSection("body")
    }),
    technical: guard(() => {
      setFocus("detail")
      setSection("technical")
    }),
    document: guard(() => {
      setFocus("detail")
      setSection("document")
    }),
    scrollNext: () => scroll?.scrollBy(Math.max(1, dimensions().height - 10)),
    scrollPrevious: () => scroll?.scrollBy(-Math.max(1, dimensions().height - 10)),
    ...Object.fromEntries(
      FILTERS.map((filter, index) => [
        `filter${index}`,
        guard(() => {
          if (focus() === "list") navigation.setFilter(filter)
        }),
      ]),
    ),
  }
  useBindings(() => {
    const bindings =
      api.ui.dialog.open || mutations.dialog() || mutations.moveDialog()
        ? []
        : mode() === "search" || mode() === "target"
          ? [
              ["escape", "close"],
              ["return", "submit"],
              ...(mode() === "search" ? [["ctrl+u", "clearSearch"]] : []),
              ["f5", "refresh"],
            ]
          : mode() === "move"
            ? [
                ["escape", "close"],
                ["f5", "refresh"],
              ]
            : mode() === "help" || mode() === "health"
              ? [
                  ["escape", "close"],
                  ["j,down", "next"],
                  ["k,up", "previous"],
                  ["pagedown", "scrollNext"],
                  ["pageup", "scrollPrevious"],
                  ["f5", "refresh"],
                  ["s", "health"],
                ]
              : [
                  ["escape", "close"],
                  ["j,down", "next"],
                  ["k,up", "previous"],
                  ["return", "open"],
                  ["tab,shift+tab", "focus"],
                  ["n", "nextPage"],
                  ["b", "previousPage"],
                  ["home", "firstPage"],
                  ["f5", "refresh"],
                  ["/", "search"],
                  ["t", "target"],
                  ["p", "protect"],
                  ["shift+p", "unprotect"],
                  ["c", "cool"],
                  ["a", "activate"],
                  ["r", "flag"],
                  ["shift+r", "resolve"],
                  ["shift+x", "archive"],
                  ["shift+u", "restore"],
                  ["m", "move"],
                  ["s", "health"],
                  ["h", "history"],
                  ["shift+h", "nextHistory"],
                  ["?", "help"],
                  ["[", "body"],
                  ["]", "lifecycle"],
                  ["o", "document"],
                  ["i", "technical"],
                  ["ctrl+u", "clearSearch"],
                  ["pagedown", "scrollNext"],
                  ["pageup", "scrollPrevious"],
                  ...FILTERS.map((_, index) => [String(index + 1), `filter${index}`]),
                ]
    return {
      priority: 1,
      commands: Object.entries(actions).map(([name, run]) => ({ name: `journal-navigator.${name}`, title: name, run })),
      bindings: bindings.flatMap(([key, name]) =>
        key.split(",").map((key) => ({ key, cmd: `journal-navigator.${name}` })),
      ),
    }
  })

  return (
    <Frame
      api={api}
      compact
      title="Journal Navigator"
      headerHint={`${clip(navigation.target() === "global" ? "Global" : sanitize(navigation.target()), Math.max(8, dimensions().width - 35))} · t scope`}
      keymap={
        mutations.dialog() || mutations.moveDialog()
          ? "Tab field · ←→ choose · Enter continue · PgUp/Dn · Esc cancel · F5"
          : mode() === "search"
            ? "Enter/Esc apply · Ctrl+U clear · F5 refresh"
            : mode() === "target"
              ? "Enter apply scope · Esc return · F5 refresh"
              : mode() === "move"
                ? "↑↓ destination · Enter review · Esc return · F5"
                : mode() === "health"
                  ? "↑↓ scroll · n next candidates · Home first · F5 · Esc back"
                  : mode() === "help"
                    ? "↑↓ scroll · PgUp/PgDn page · Esc back"
                    : focus() === "detail"
                      ? "Tab list · ↑↓ scroll · m Move · s Health · ? Help · Esc back"
                      : "↑↓ Select · Enter Read · / Search · m Move · s Health · ? Help"
      }
    >
      <Show
        when={!mutations.dialog() && !mutations.moveDialog()}
        fallback={
          <Show
            when={mutations.dialog()}
            keyed
            fallback={
              <Show when={mutations.moveDialog()} keyed>
                {(value) => (
                  <MovePanel
                    api={api}
                    value={value}
                    detail={mutations.moveDetail}
                    actions={mutations}
                    refresh={mutations.refreshMove}
                  />
                )}
              </Show>
            }
          >
            {(value) => (
              <ConfirmationPanel
                api={api}
                value={value}
                detail={navigation.detail}
                actions={mutations}
                refresh={refresh}
              />
            )}
          </Show>
        }
      >
        <box flexDirection="row" flexShrink={0} flexWrap="wrap" gap={1}>
          <For each={FILTERS}>
            {(filter, index) => (
              <text
                bg={navigation.filter() === filter ? api.theme.current.backgroundElement : undefined}
                fg={navigation.filter() === filter ? api.theme.current.primary : api.theme.current.textMuted}
                onMouseDown={() => {
                  if (mode() === "browse" && !api.ui.dialog.open) {
                    navigation.setFilter(filter)
                    setFocus("list")
                  }
                }}
              >{`${navigation.filter() === filter ? "▶" : " "}${index() + 1} ${filterLabel(filter)}`}</text>
            )}
          </For>
        </box>
        <text flexShrink={0} wrapMode="none">
          {clip(status(), width())}
        </text>
        <Show when={mutations.notice()}>
          <text flexShrink={0} fg={api.theme.current.warning}>
            {sanitize(mutations.notice())}
          </text>
        </Show>
        <Show
          when={mutations
            .operations()
            .filter((item) => item.target === navigation.target())
            .at(-1)}
        >
          {(operation) => (
            <text
              flexShrink={0}
              fg={
                operation().state === "done"
                  ? api.theme.current.success
                  : operation().state === "rejected"
                    ? api.theme.current.error
                    : api.theme.current.warning
              }
            >
              {`${operation().state} · ${operation().action}: ${sanitize(operation().message)}`}
            </text>
          )}
        </Show>
        <Show when={navigation.notice()}>
          <text flexShrink={0} fg={api.theme.current.warning}>
            {clip(navigation.notice(), width())}
          </text>
        </Show>
        <Show when={navigation.text() && mode() !== "search"}>
          <text flexShrink={0}>
            Search: {clip(sanitize(navigation.text()), Math.max(8, width() - 36))} · / edit · Ctrl+U clear
          </text>
        </Show>
        <Show when={mode() === "search" || mode() === "target"}>
          <box flexDirection="row" flexShrink={0}>
            <text>{mode() === "search" ? "Search: " : "Scope: "}</text>
            <input
              ref={(value) => {
                input = value
                value.focus()
              }}
              value={mode() === "search" ? search() : destination()}
              placeholder={
                mode() === "search" ? "Search all authorized notes" : "global or registered project key/name"
              }
              flexGrow={1}
              onInput={(value) =>
                mode() === "search" ? setSearch(value.slice(0, 1024)) : setDestination(value.slice(0, 255))
              }
              focusedTextColor={api.theme.current.text}
              cursorColor={api.theme.current.primary}
            />
          </box>
        </Show>
        <Show when={inputError()}>
          <text flexShrink={0} fg={api.theme.current.error}>
            {inputError()}
          </text>
        </Show>
        <Show when={navigation.error()}>
          <text flexShrink={0} fg={api.theme.current.error}>
            {describeError(navigation.error())}
          </text>
        </Show>
        <Show
          when={mode() !== "health"}
          fallback={
            <HealthPanel
              api={api}
              inspection={inspection}
              titleFor={(noteId) => items().find((item) => item.noteId === noteId)?.title}
              scrollRef={(value) => {
                scroll = value
              }}
            />
          }
        >
          <Show
            when={mode() !== "move"}
            fallback={
              <Show when={navigation.detail()}>
                {(detail) => (
                  <MovePicker
                    api={api}
                    detail={detail()}
                    target={navigation.target()}
                    refresh={refresh}
                    cancel={() => setMode("browse")}
                    choose={(value) => {
                      setMode("browse")
                      mutations.beginMove(value)
                    }}
                  />
                )}
              </Show>
            }
          >
            <Show
              when={mode() === "help"}
              fallback={
                <box flexDirection="row" flexGrow={1} minHeight={0}>
                  <Show when={wide() || focus() === "list"}>
                    <box
                      width={wide() && items().length ? listWidth() : "100%"}
                      minHeight={0}
                      flexDirection="column"
                      flexShrink={0}
                      paddingRight={wide() ? 1 : 0}
                      onSizeChange={function (this: BoxRenderable) {
                        setListHeight(this.height)
                      }}
                      onMouseScroll={(event) => {
                        if (mode() !== "browse" || api.ui.dialog.open || !event.scroll) return
                        setFocus("list")
                        move(event.scroll.direction === "up" ? -1 : event.scroll.direction === "down" ? 1 : 0)
                        event.stopPropagation()
                      }}
                    >
                      <text
                        flexShrink={0}
                        fg={focus() === "list" ? api.theme.current.primary : api.theme.current.textMuted}
                      >
                        {focus() === "list" ? "▶ NOTES · focused" : "NOTES · Tab to focus"}
                      </text>
                      <Show when={!navigation.loading() && navigation.page() && !items().length}>
                        <text>
                          {navigation.text()
                            ? "No results for this search. Ctrl+U clears; / edits the query."
                            : `No ${filterLabel(navigation.filter()).toLowerCase()} notes available in this scope. Choose another filter (1–5), t scope or F5 refresh.`}
                        </text>
                      </Show>
                      <For each={visible()}>
                        {(item) => (
                          <box
                            flexDirection="column"
                            height={2}
                            flexShrink={0}
                            backgroundColor={
                              item.noteId === navigation.selectedID() ? api.theme.current.backgroundElement : undefined
                            }
                            onMouseDown={() => {
                              if (mode() !== "browse" || api.ui.dialog.open) return
                              navigation.select(item.noteId)
                              setFocus("detail")
                            }}
                          >
                            <text
                              wrapMode="none"
                              fg={
                                item.noteId === navigation.selectedID()
                                  ? api.theme.current.primary
                                  : api.theme.current.text
                              }
                            >
                              {clip(
                                `${item.noteId === navigation.selectedID() ? "▶" : " "} ${sanitize(item.title)}`,
                                listWidth() - 1,
                              )}
                            </text>
                            <text wrapMode="none" fg={api.theme.current.textMuted}>
                              {clip(noteContext(item, navigation.filter()), listWidth() - 1)}
                            </text>
                          </box>
                        )}
                      </For>
                      <Show when={navigation.page()}>
                        <text flexShrink={0} fg={api.theme.current.textMuted}>
                          {`${items().length ? start() + 1 : 0}–${Math.min(items().length, start() + rowCount())} visible · ${items().length} loaded`}
                        </text>
                        <text flexShrink={0} fg={api.theme.current.textMuted}>
                          {navigation.page()?.total ?? 0} results · Page {navigation.position()}
                        </text>
                        <Show when={navigation.page()?.nextCursor || navigation.hasPrevious()}>
                          <text flexShrink={0} fg={api.theme.current.textMuted}>
                            Page {navigation.position()}
                            {navigation.hasPrevious() ? " · b Previous" : ""}
                            {navigation.page()?.nextCursor ? " · n Next" : ""}
                          </text>
                        </Show>
                      </Show>
                    </box>
                  </Show>
                  <Show when={(wide() && !!items().length) || focus() === "detail"}>
                    <box
                      flexDirection="column"
                      flexGrow={1}
                      minHeight={0}
                      minWidth={0}
                      border={wide() ? ["left"] : []}
                      borderColor={focus() === "detail" ? api.theme.current.primary : api.theme.current.borderSubtle}
                      paddingLeft={wide() ? 1 : 0}
                    >
                      <box flexDirection="row" flexShrink={0} flexWrap="wrap" gap={1}>
                        <For
                          each={
                            [
                              { key: "body", label: "[ Content" },
                              { key: "lifecycle", label: "] Activity" },
                              { key: "technical", label: "i Technical" },
                              { key: "document", label: "o OKF" },
                            ] as const
                          }
                        >
                          {(tab) => (
                            <text
                              fg={
                                focus() === "detail" && section() === tab.key
                                  ? api.theme.current.primary
                                  : api.theme.current.textMuted
                              }
                              bg={section() === tab.key ? api.theme.current.backgroundElement : undefined}
                              onMouseDown={() => {
                                if (mode() === "browse" && !api.ui.dialog.open) {
                                  setFocus("detail")
                                  setSection(tab.key)
                                }
                              }}
                            >
                              {section() === tab.key ? `▶ ${tab.label}` : tab.label}
                            </text>
                          )}
                        </For>
                      </box>
                      <Show when={navigation.detailLoading()}>
                        <text>Loading note...</text>
                      </Show>
                      <Show when={navigation.detailError()}>
                        <text fg={api.theme.current.error}>{describeError(navigation.detailError())}</text>
                      </Show>
                      <scrollbox
                        ref={(value) => {
                          scroll = value
                        }}
                        flexGrow={1}
                        minHeight={0}
                        contentOptions={{ paddingRight: 1 }}
                        scrollX={false}
                      >
                        <Show
                          when={navigation.detail()}
                          fallback={
                            <Show when={!navigation.detailLoading() && !navigation.detailError()}>
                              <text>Select a note to read.</text>
                            </Show>
                          }
                        >
                          {(detail) => (
                            <box flexDirection="column">
                              <text fg={api.theme.current.primary}>{sanitize(detail().summary.title)}</text>
                              <text fg={api.theme.current.textMuted}>
                                {noteState(detail().summary)} · {noteContext(detail().summary)}
                              </text>
                              <Show when={detail().syncStatus !== "synced"}>
                                <box flexDirection="column">
                                  <text fg={api.theme.current.warning}>Sync: {detail().syncStatus}</text>
                                  <Show when={detail().projectionStatus.memoryDiagnostic}>
                                    <text fg={api.theme.current.textMuted}>{memoryDiagnostic(detail().projectionStatus.memoryDiagnostic)}</text>
                                  </Show>
                                </box>
                              </Show>
                              <Show
                                when={section() === "lifecycle"}
                                fallback={
                                  <Show
                                    when={section() === "technical"}
                                    fallback={
                                      <JournalContent
                                        api={api}
                                        content={section() === "body" ? body() : document()}
                                        document={section() === "document"}
                                      />
                                    }
                                  >
                                    <TechnicalPanel detail={detail()} />
                                  </Show>
                                }
                              >
                                <LifecyclePanel detail={detail()} inspection={inspection} />
                                <For
                                  each={mutations
                                    .operations()
                                    .filter(
                                      (item) =>
                                        item.target === navigation.target() && item.noteId === detail().summary.noteId,
                                    )}
                                >
                                  {(operation) => (
                                    <box flexDirection="column">
                                      <text>
                                        {operation.action}: {operation.message}
                                      </text>
                                      <Show when={operation.requestId}>
                                        <text>requestId (status lookup): {operation.requestId}</text>
                                      </Show>
                                      <Show when={operation.result}>
                                        <text>
                                          operationId: {operation.result?.operationId} · state {operation.result?.state}{" "}
                                          · sync {operation.result?.syncStatus}
                                        </text>
                                      </Show>
                                    </box>
                                  )}
                                </For>
                              </Show>
                            </box>
                          )}
                        </Show>
                      </scrollbox>
                    </box>
                  </Show>
                </box>
              }
            >
              <scrollbox
                ref={(value) => {
                  scroll = value
                }}
                flexGrow={1}
                minHeight={0}
              >
                <JournalHelp />
              </scrollbox>
            </Show>
          </Show>
        </Show>
      </Show>
    </Frame>
  )
}
