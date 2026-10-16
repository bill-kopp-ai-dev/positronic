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
import { describeError, sanitize } from "./presentation"
import { MovePanel, MovePicker } from "./move-panel"

export function JournalWorkspace(props: { api: TuiPluginApi }) {
  const api = props.api
  const params: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  const initial = typeof params?.projectKey === "string" ? params.projectKey : "global"
  const navigation = createJournalNavigation(api, Note.isTargetName(initial) ? initial : "global")
  const dimensions = useTerminalDimensions()
  const [focus, setFocus] = createSignal<"list" | "detail">("list")
  const [mode, setMode] = createSignal<"browse" | "search" | "target" | "help" | "health" | "move">("browse")
  const [section, setSection] = createSignal<"body" | "document" | "lifecycle">("body")
  const inspection = createJournalInspection(api, navigation, () => section() === "lifecycle" && mode() === "browse")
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
  const listWidth = () => (wide() ? Math.min(40, Math.max(32, Math.floor(width() * 0.28))) : width())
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
        Math.floor(((listHeight() || dimensions().height) - 2) / 2),
      ),
    )
  const start = () => Math.max(0, Math.min(items().length - rowCount(), selectedIndex() - Math.floor(rowCount() / 2)))
  const visible = () => items().slice(start(), start() + rowCount())
  const status = () => {
    const page = navigation.page()
    if (navigation.loading()) return "Loading notes..."
    if (!page) return ""
    return `${page.total} matching · page ${navigation.position()} · index ${page.projectionStatus.index} · memory ${page.projectionStatus.memory}`
  }

  createEffect(() => {
    const value = search().trim().slice(0, 1024)
    if (mode() !== "search") return
    const timer = setTimeout(() => navigation.setText(value), 250)
    onCleanup(() => clearTimeout(timer))
  })
  createEffect(() => {
    navigation.selectedID()
    section()
    navigation.detail()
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
    if (mode() === "health" || inspection.stats()) void inspection.health(true)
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
        mutations.beginMove("Active")
        mutations.cancelMove()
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
      if (focus() === "detail") setSection("body")
    }),
    document: guard(() => {
      if (focus() === "detail") setSection("document")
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
              ["f5", "refresh"],
            ]
          : mode() === "move"
            ? []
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
      headerHint={clip(sanitize(navigation.target()), Math.max(8, dimensions().width - 32))}
      keymap={clip(
        mode() === "search" || mode() === "target"
          ? "Enter apply · Esc return · F5 refresh"
          : mode() === "move"
            ? "j/k choose destination · Enter review · Esc return"
          : focus() === "detail"
            ? "[ body · ] lifecycle · o OKF · m move · s health · ? help"
            : "Enter read · / search · t target · m move · s health · F5 · ?",
        width(),
      )}
    >
      <Show when={!mutations.dialog() && !mutations.moveDialog()} fallback={
        <Show when={mutations.dialog()} keyed fallback={<Show when={mutations.moveDialog()} keyed>{(value) =>
          <MovePanel api={api} value={value} detail={mutations.moveDetail} actions={mutations} refresh={mutations.refreshMove} />
        }</Show>}>
          {(value) => <ConfirmationPanel api={api} value={value} detail={navigation.detail} actions={mutations} refresh={refresh} />}
        </Show>
      }>
        <text flexShrink={0} wrapMode="none" fg={api.theme.current.primary}>
          {clip(
            FILTERS.map(
              (filter, index) => `${index + 1} ${navigation.filter() === filter ? `[${filter}]` : filter}`,
            ).join(" · "),
            width(),
          )}
        </text>
        <text flexShrink={0} wrapMode="none">
          {clip(status(), width())}
        </text>
        <Show when={mutations.notice()}>
          <text flexShrink={0} fg={api.theme.current.warning}>
            {clip(mutations.notice(), width())}
          </text>
        </Show>
        <Show
          when={mutations
            .operations()
            .filter((item) => item.target === navigation.target())
            .at(-1)}
        >
          {(operation) => (
            <text flexShrink={0} fg={api.theme.current.warning}>
              {clip(`${operation().action} ${operation().noteId}: ${operation().message}`, width())}
            </text>
          )}
        </Show>
        <Show when={navigation.notice()}>
          <text flexShrink={0} fg={api.theme.current.warning}>
            {clip(navigation.notice(), width())}
          </text>
        </Show>
        <Show when={navigation.text() && mode() !== "search"}>
          <text flexShrink={0} wrapMode="none">
            {clip(`Search: ${sanitize(navigation.text())}`, width())}
          </text>
        </Show>
        <Show when={mode() === "search" || mode() === "target"}>
          <box flexDirection="row" flexShrink={0}>
            <text>{mode() === "search" ? "Search: " : "Target: "}</text>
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
              scrollRef={(value) => {
                scroll = value
              }}
            />
          }
        >
          <Show when={mode() !== "move"} fallback={<Show when={navigation.detail()}>{(detail) => <MovePicker api={api} detail={detail()}
            refresh={refresh} cancel={() => setMode("browse")} choose={(value) => { setMode("browse"); mutations.beginMove(value) }} />}</Show> }>
          <Show
            when={mode() === "help"}
            fallback={
              <box flexDirection="row" flexGrow={1} minHeight={0}>
                <Show when={wide() || focus() === "list"}>
                  <box
                    width={wide() ? listWidth() : "100%"}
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
                      Notes · {focus() === "list" ? "focused" : "Tab to focus"}
                    </text>
                    <Show when={!navigation.loading() && navigation.page() && !items().length}>
                      <text>No matching authorized notes.</text>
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
                            {clip(
                              `${item.lifecycle}${item.protected ? " · protected" : ""}${item.pendingReview ? " · review pending" : ""}${item.archived ? " · archived" : ""}`,
                              listWidth() - 1,
                            )}
                          </text>
                        </box>
                      )}
                    </For>
                    <text flexShrink={0} fg={api.theme.current.textMuted} wrapMode="none">
                      {clip(
                        `${items().length ? start() + 1 : 0}–${Math.min(items().length, start() + rowCount())} / ${items().length} loaded${navigation.page()?.nextCursor ? " · n next" : ""}${navigation.hasPrevious() ? " · b back" : ""}`,
                        listWidth() - 1,
                      )}
                    </text>
                  </box>
                </Show>
                <Show when={wide() || focus() === "detail"}>
                  <box
                    flexDirection="column"
                    flexGrow={1}
                    minHeight={0}
                    minWidth={0}
                    border={wide() ? ["left"] : false}
                    borderColor={api.theme.current.borderSubtle}
                    paddingLeft={wide() ? 1 : 0}
                  >
                    <text flexShrink={0} fg={api.theme.current.primary}>
                      {section() === "body"
                        ? "Read only · Body"
                        : section() === "document"
                          ? "Read only · Canonical OKF document"
                          : "Lifecycle and reviews · maintenance"}
                    </text>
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
                            <text>
                              {sanitize(detail().summary.type)} · {sanitize(detail().summary.generatedAt)}
                            </text>
                            <text>noteId: {detail().summary.noteId}</text>
                            <text>revision: {detail().summary.documentRevision}</text>
                            <text>
                              {detail().summary.lifecycle} · {detail().summary.status}
                              {detail().summary.protected ? " · protected" : ""}
                              {detail().summary.pendingReview ? " · review pending" : ""}
                              {detail().summary.archived ? " · archived" : ""}
                            </text>
                            <text fg={api.theme.current.warning}>
                              Sync: {detail().syncStatus} · index {detail().projectionStatus.index} · memory{" "}
                              {detail().projectionStatus.memory}
                            </text>
                            <Show
                              when={section() === "lifecycle"}
                              fallback={
                                <text marginTop={1}>
                                  {sanitize(section() === "body" ? detail().body : detail().document)}
                                </text>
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
                                        operationId: {operation.result?.operationId} · state {operation.result?.state} ·
                                        sync {operation.result?.syncStatus}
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
              <text>{`Journal Navigator · help

1 Active · 2 Cold · 3 Protected · 4 Pending Review · 5 Archived
Filters overlap. Search applies to the complete authorized journal.
/ Search incrementally · Enter/Esc keep search
t Choose global or a registered project key/name
j/k or arrows Select note · Enter Read detail
Tab / Shift+Tab Switch list and detail
[ Content · ] Lifecycle, reviews, rights and journal audit
o Canonical OKF document, including sources and links
c Cool · a Reactivate · r Flag review · R Resolve/reopen review
p Protect · P Unprotect · X Archive · U Restore archived note
s Storage statistics / aging diagnostics · h/H first/next audit page
Actions require current rights, reason and exact revision.
Protection, archive and restore also require typed note identity.
F5 inspects uncertain commits using the same requestId.
Protected notes remain reviewable; related actions are suggestions.
↑↓ / PageUp / PageDown Scroll detail
n Next page · b Previous page · Home First page
F5 Refresh and reauthorize · Esc Back / return to origin
m Select a destination category and review effects before mutation.
Categories overlap; protection and pending reviews are preserved.
Each change requires a reason and MOVE <Destination> <noteId>.
Restore commits first; reread and confirm any remaining effect separately.

Pages contain up to 50 notes. Use n to load more history.
Back navigation keeps the last 32 pages; Home restarts the list.
Content and links are displayed as inert text.
Use /journal-add in a session to request a new note.`}</text>
            </scrollbox>
          </Show>
          </Show>
        </Show>
      </Show>
    </Frame>
  )
}
