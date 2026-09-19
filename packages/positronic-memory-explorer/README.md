# @positronic/memory-explorer

Read-only view model for Positronic declarative memory. It exposes graph, list,
timeline, scoped neighbor expansion, and a bounded explicit context payload for
asking an agent about a selected node.

The built-in TUI route is `/memory`: it opens the current project context and
can switch to global or current-session memory. Use `v` for Graph/List/Timeline,
`/` to search, `l` to expand neighbors, and `a` to seed a new agent prompt.
