"""A real local HTTP 503 must cause one send attempt, without credentials."""

import asyncio
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading

from agentmail.core.api_error import ApiError
from agentmail.environment import AgentMailEnvironment
from mcp.server.fastmcp import FastMCP
from percival_agentmail_mcp.client import AgentMailClientWrapper
from percival_agentmail_mcp.config import ServerConfig
from percival_agentmail_mcp.tools.messages import register

requests = []


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        requests.append(self.path)
        self.rfile.read(int(self.headers["Content-Length"]))
        self.send_response(503)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"message":"synthetic transient failure"}')


async def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    AgentMailEnvironment.PROD.http = f"http://127.0.0.1:{server.server_port}"
    wrapper = AgentMailClientWrapper(api_key="synthetic-never-sent", timeout=3)
    config = ServerConfig(api_key="synthetic-never-sent", inbox_id="fixture@example.com")
    mcp = FastMCP("stage2-send-regression")
    register(mcp)
    # Invoke the registered production tool function with its real dependencies.
    # Bypass only Context injection; the real SDK performs a real HTTP request.
    tool = mcp._tool_manager.get_tool("mail_send_email").fn.__wrapped__
    try:
        try:
            await tool(None, client=wrapper, config=config, to=["fixture@example.com"], subject="Synthetic", text="Synthetic")
        except ApiError as exc:
            assert exc.status_code == 503
        else:
            raise AssertionError("Synthetic HTTP failure unexpectedly succeeded")
        assert len(requests) == 1, f"Ambiguous send was retried {len(requests)} times"
        print("HTTP 503: exactly one send attempt; no SDK retry")
    finally:
        await wrapper.aclose()
        server.shutdown()
        server.server_close()


asyncio.run(main())
