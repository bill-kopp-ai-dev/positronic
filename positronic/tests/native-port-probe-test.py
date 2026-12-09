#!/usr/bin/env python3
"""The portable bind probe must reject a listener and ignore TIME_WAIT."""

import importlib.util
import socket
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))


def load(name):
    path = Path(__file__).resolve().parents[1] / "scripts" / name
    spec = importlib.util.spec_from_file_location(name.removesuffix(".py").replace("-", "_"), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    portable = load("positronic-native-portable.py")
    diagnostics = load("positronic_native_diagnostics.py")
    if sys.platform != "win32":
        try:
            diagnostics.restrict_windows_directory(".")
        except diagnostics.DiagnosticError as error:
            if "requires Windows" not in str(error):
                raise
        else:
            raise ValueError("A non-Windows account applied a Windows ACL")

    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        listener.listen(1)
        if portable.port_available(port):
            raise ValueError("A listening socket was treated as a free port")
        with socket.socket() as client:
            client.connect(("127.0.0.1", port))
            peer, _ = listener.accept()
            client.close()
            peer.close()
    # The accepted connection is now in TIME_WAIT. SO_REUSEADDR must still bind.
    if sys.platform != "win32" and not portable.port_available(port):
        raise ValueError("TIME_WAIT blocked a bind that the server can make")
    print("Port probe refused a listener and accepted the port after close.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(f"Native port probe: {error}")
