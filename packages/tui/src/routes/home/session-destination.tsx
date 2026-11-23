import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  useContext,
  type Accessor,
  type ParentProps,
  type Setter,
} from "solid-js"
import { useSync } from "../../context/sync"
import { useTuiPaths } from "../../context/runtime"

function createSessionID() {
  return `ses_${crypto.randomUUID().replaceAll("-", "")}`
}

function createMessageID() {
  return `msg_${crypto.randomUUID().replaceAll("-", "")}`
}

export function createHomeCreationIntent() {
  return { token: crypto.randomUUID(), sessionID: createSessionID(), messageID: createMessageID() }
}

export type HomeSessionDestination =
  | { type: "directory"; directory: string; subdirectory: boolean; projectKey?: string; displayName?: string }
  | { type: "new" }

type Context = {
  destination: Accessor<HomeSessionDestination | undefined>
  explicitDestination: Accessor<HomeSessionDestination | undefined>
  setDestination: Setter<HomeSessionDestination | undefined>
  workspaceID: Accessor<string | undefined>
  setWorkspaceID: Setter<string | undefined>
  sessionID: Accessor<string | undefined>
  setSessionID: Setter<string | undefined>
  forgetSession: () => void
  intent: Accessor<string>
  capture: () => { token: string; sessionID: string; messageID: string; destination: HomeSessionDestination }
  begin: () => void
  isCurrent: (token: string) => boolean
  mark: (state: "creating" | "created" | "admitting" | "delivered" | "uncertain") => void
  state: Accessor<"ready" | "creating" | "created" | "admitting" | "delivered" | "uncertain">
  clear: () => void
}

const HomeSessionDestinationContext = createContext<Context>()

export function HomeSessionDestinationProvider(props: ParentProps) {
  const sync = useSync()
  const paths = useTuiPaths()
  const [selected, setDestination] = createSignal<HomeSessionDestination>()
  const [workspaceID, setWorkspaceID] = createSignal<string>()
  const [sessionID, setSessionID] = createSignal<string>()
  const initial = createHomeCreationIntent()
  const [intent, setIntent] = createSignal(initial.token)
  const [creationID, setCreationID] = createSignal(initial.sessionID)
  const [messageID, setMessageID] = createSignal(initial.messageID)
  const [state, setState] = createSignal<"ready" | "creating" | "created" | "admitting" | "delivered" | "uncertain">("ready")
  const destination = createMemo<HomeSessionDestination>(
    () => selected() ?? { type: "directory", directory: sync.path.directory || paths.cwd, subdirectory: false },
  )
  createEffect(() => {
    const current = selected()
    sync.session.setListDirectory(current?.type === "directory" ? current.directory : undefined)
  })
  const begin = () => {
    const next = createHomeCreationIntent()
    setIntent(next.token)
    setCreationID(next.sessionID)
    setMessageID(next.messageID)
    setSessionID(undefined)
    setState("ready")
  }
  const capture = () => ({ token: intent(), sessionID: creationID(), messageID: messageID(), destination: destination() })
  return (
    <HomeSessionDestinationContext.Provider
      value={{
        destination,
        explicitDestination: selected,
        setDestination,
        workspaceID,
        setWorkspaceID,
        sessionID,
        setSessionID,
        forgetSession: () => setSessionID(undefined),
        intent,
        capture,
        begin,
        isCurrent: (token) => token === intent(),
        mark: setState,
        state,
        clear: () => setDestination(undefined),
      }}
    >
      {props.children}
    </HomeSessionDestinationContext.Provider>
  )
}

export function useHomeSessionDestination() {
  return useContext(HomeSessionDestinationContext)
}
