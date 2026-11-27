/** @jsxImportSource @opentui/solid */
import { useTheme } from "../../context/theme"
import { operationNote, type OperationState } from "../../util/operation"

/**
 * The line the history shows under a tool call that started an operation.
 *
 * The state of the call and the state of the operation are two things: a call
 * of `bash` or `task` can return a handle while the process or the child
 * keeps running. The line names both and keeps the handle of the operation
 * reachable.
 */
export function OperationNote(props: { state: OperationState; callStatus: string }) {
  const { theme } = useTheme()
  return (
    <box paddingLeft={3}>
      <text paddingLeft={3} fg={props.state.active ? theme.warning : theme.textMuted}>
        ↳ {operationNote(props.state.operation, props.callStatus, props.state.active)}
      </text>
    </box>
  )
}
