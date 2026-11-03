"""Build-time, version-gated repairs for Stage-2 MCP qualification images.

The base images remain unchanged. See the active Stage-2 plan for identities
and qualification results. No runtime monkey patch or credential handling.
"""

import hashlib
import importlib.metadata
import json
from pathlib import Path
import sys

import mcp.shared.session


def replace_once(source, old, new):
    if source.count(old) != 1:
        raise RuntimeError("Unsupported dependency source; preserve the original image")
    return source.replace(old, new, 1)


changes = []


def write_patch(path, source):
    original = path.read_bytes()
    path.write_text(source)
    changes.append({"path": str(path), "before": hashlib.sha256(original).hexdigest(),
                    "after": hashlib.sha256(path.read_bytes()).hexdigest()})


if importlib.metadata.version("mcp") != "1.30.0":
    raise RuntimeError("Only mcp 1.30.0 is qualified by this patch")

path = Path(mcp.shared.session.__file__)
source = replace_once(
    path.read_text(),
    '        assert not self._completed, "Request already responded to"',
    '        if self._completed:\n            return',
)
source = replace_once(
    source,
    '        self._cancel_scope.cancel()\n        self._completed = True',
    '        if self._completed:\n            return\n        self._cancel_scope.cancel()\n        self._completed = True',
)
source = replace_once(source,
    '            AssertionError: If request was already responded to',
    '            Completed requests ignore late responses and cancellation')
write_patch(path, source)

if sys.argv[1:] == ["agentmail"]:
    import percival_agentmail_mcp.tools.messages

    path = Path(percival_agentmail_mcp.tools.messages.__file__)
    source = replace_once(
        path.read_text(),
        '        result = await client.client.inboxes.messages.send(**kwargs)',
        '        # A send must not be retried after an ambiguous HTTP response.\n'
        '        result = await client.client.inboxes.messages.send(\n'
        '            **kwargs, request_options={"max_retries": 0}\n'
        '        )',
    )
    write_patch(path, source)
elif sys.argv[1:]:
    raise RuntimeError("Unknown profile")

Path("/stage2-patch.json").write_text(json.dumps({"mcp": "1.30.0", "changes": changes}, indent=2) + "\n")
