# @positronic/memory-graphify

Declarative memory graph service for Positronic. The default Graphify adapter
stores one Graphify-compatible `graph.json` per global or project context under
`$POSITRONIC_HOME/memory/graphify/`. Session nodes remain in their project graph.

Set `experimental.positronic.memory.backend` to `"sqlite"` for the local FTS5
fallback. `GRAPHIFY_MAX_CONTEXTS` defaults to 16 and limits non-global graphs.
