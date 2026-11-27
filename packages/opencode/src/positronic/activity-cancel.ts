/**
 * The outcome of a cancel, decided by the state read back by the original
 * identity.
 *
 * The answer of the operation is not the outcome. A cancel that the owner did
 * not honour is reported as requested, never as done, and a state that cannot
 * be read leaves the outcome unconfirmed. The wording is part of the
 * contract: the operator reads this line instead of a code.
 */

export type DelegationState = {
  readonly id: string
  readonly state: string
  readonly outcome?: string
  readonly cancelRequestedAt?: number
}

export type ProcessState = {
  readonly id: string
  readonly state: string
  readonly cancelRequestedAt?: number
}

/** A delegation counts as cancelled only when it is terminal and says so. */
export const delegationCancelled = (delegation: DelegationState) =>
  delegation.state === "terminal" && delegation.outcome === "cancelled"

export const delegationOutcome = (delegation: DelegationState) => {
  if (delegationCancelled(delegation)) return `delegation ${delegation.id} is ${delegation.outcome}`
  if (delegation.cancelRequestedAt !== undefined)
    return `delegation ${delegation.id} is ${delegation.state}; the cancel was requested`
  return `delegation ${delegation.id} is ${delegation.state}; the cancel did not reach it`
}

/** A shell job counts as confirmed once the receipt left the running states. */
export const processConfirmed = (process: ProcessState) => process.state !== "running" && process.state !== "reserved"

export const processOutcome = (process: ProcessState) => {
  if (processConfirmed(process)) return `shell job ${process.id} is ${process.state}`
  if (process.cancelRequestedAt !== undefined)
    return `shell job ${process.id} is ${process.state}; the cancel was requested`
  return `shell job ${process.id} is ${process.state}; the cancel did not reach the process`
}
