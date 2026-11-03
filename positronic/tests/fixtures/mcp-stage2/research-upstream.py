"""Local synthetic OpenAI/search/HTML upstream; never receives real credentials."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import time
from urllib.parse import urlsplit

calls = []
lock = threading.Lock()
epoch = time.monotonic()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def record(self):
        with lock:
            calls.append({"method": self.command, "path": urlsplit(self.path).path,
                          "elapsedMs": round((time.monotonic() - epoch) * 1000)})
            Path("/state/requests.tmp").write_text(json.dumps(calls))
            Path("/state/requests.tmp").replace("/state/requests.json")
            return sum(call["method"] == "POST" for call in calls)

    def respond(self, payload, mime="application/json"):
        body = (payload if isinstance(payload, str) else json.dumps(payload)).encode()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        self.record()
        source = f"http://{self.headers['Host']}/source"
        if urlsplit(self.path).path.rstrip("/") == "/search":
            self.respond({"results": [{"url": source, "title": "Fixture", "content": "Fixture evidence"}]})
            return
        self.respond("<html><title>Fixture source</title><body><p>" +
                     "Fixture evidence supports bounded reproducible research. " * 240 +
                     "</p></body></html>", "text/html")

    def do_POST(self):
        number = self.record()
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if "embeddings" in self.path:
            self.send_error(501)
            return
        if number == 1:
            time.sleep(31)
        source = f"http://{self.headers['Host']}/source"
        content = ('["fixture research"]' if number == 1 else
                   f"# Fixture report\n\nEvidence supports bounded research. [Fixture]({source}). "
                   "Limitation: synthetic fixture only.")
        base = {"id": "fixture", "created": 1, "model": "fixture"}
        if body.get("stream"):
            self.respond("".join("data: " + json.dumps({**base, "object": "chat.completion.chunk", "choices": [choice]}) + "\n\n"
                         for choice in ({"index": 0, "delta": {"role": "assistant", "content": content}, "finish_reason": None},
                                        {"index": 0, "delta": {}, "finish_reason": "stop"})) + "data: [DONE]\n\n", "text/event-stream")
            return
        self.respond({**base, "object": "chat.completion", "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
                      "usage": {"prompt_tokens": 10, "completion_tokens": 10, "total_tokens": 20}})


server = ThreadingHTTPServer(("0.0.0.0", 8123), Handler)
Path("/state/requests.json").write_text("[]")
Path("/state/ready").touch()
server.serve_forever()
