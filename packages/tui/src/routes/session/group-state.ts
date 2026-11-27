import { createSignal } from "solid-js"

/**
 * Expansion state of the grouped history.
 *
 * The state is keyed by the group identity, so it survives the window updates
 * that push messages out and the page changes that replace the window: a group
 * that leaves the window keeps its state and returns expanded when the page
 * that holds it comes back.
 */
export function createGroupState() {
  const [expanded, setExpanded] = createSignal<Readonly<Record<string, boolean | undefined>>>({})

  return {
    isExpanded: (id: string) => expanded()[id] === true,
    toggle: (id: string) =>
      setExpanded((current) => ({
        ...current,
        [id]: !current[id],
      })),
    expand: (id: string) =>
      setExpanded((current) => (current[id] === true ? current : { ...current, [id]: true })),
    collapse: (id: string) =>
      setExpanded((current) => (current[id] === false ? current : { ...current, [id]: false })),
  }
}
