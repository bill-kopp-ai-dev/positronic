/** Share an outstanding read; release it on both success and failure. */
export function singleFlight<T>(read: () => Promise<T>) {
  let pending: Promise<T> | undefined
  return () => {
    if (pending) return pending
    pending = read().finally(() => {
      pending = undefined
    })
    return pending
  }
}
