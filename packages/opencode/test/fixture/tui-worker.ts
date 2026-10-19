await import("../../src/cli/tui/worker")

postMessage(JSON.stringify({ type: "rpc.event", event: "ready", data: null }))
