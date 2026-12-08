"""User-facing diagnostics for native installation operations."""

import argparse
import base64
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import sys
import tempfile


class DiagnosticError(ValueError):
    """An application-authored message safe for the terminal and private log."""


class DiagnosticParser(argparse.ArgumentParser):
    def error(self, _message):
        # argparse may include verbatim values for invalid or unexpected arguments.
        self.print_usage(sys.stderr)
        self.exit(2, "[Preflight] ERROR Invalid options. No deployment changes were applied. Use --help.\n")


class Diagnostics:
    def __init__(self, operation, target, *, persist=True):
        self.operation = operation
        self.stage = "Preflight"
        self.state = "No deployment changes were applied."
        self.next_action = "Correct the reported issue and rerun the same command."
        self.log = None
        self.emit("START", f"{operation} on {target}.")
        if persist:
            try:
                account = Path.home()
                if account.resolve(strict=True) != account:
                    raise ValueError("Redirected account directory")
                if os.name != "nt" and account.stat().st_uid != os.getuid():
                    raise ValueError("Account directory belongs to another user")
                directory = Path(tempfile.mkdtemp(prefix=".positronic-diagnostics-", dir=account))
                if os.name == "nt":
                    # Restrict the new directory before creating a file with diagnostic data.
                    path = str(directory).replace("'", "''")
                    script = (
                        "$ErrorActionPreference = 'Stop'; "
                        "$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value; "
                        f"$acl = Get-Acl -LiteralPath '{path}'; "
                        '$acl.SetSecurityDescriptorSddlForm("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;$sid)", '
                        "[Security.AccessControl.AccessControlSections]::Access); "
                        f"Set-Acl -LiteralPath '{path}' -AclObject $acl"
                    )
                    encoded = base64.b64encode(script.encode("utf-16-le")).decode()
                    binary = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
                    subprocess.run([binary, "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
                                   capture_output=True, check=True, timeout=30)
                elif stat.S_IMODE(directory.stat().st_mode) != 0o700:
                    directory.chmod(0o700)
                path = directory / "operation.log"
                with os.fdopen(
                    os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8"
                ) as stream:
                    stream.write(f"[{operation}] [Preflight] START {operation} on {target}.\n")
                self.log = path
            except (OSError, ValueError, KeyError, subprocess.SubprocessError):
                self.emit("WARNING", "Private diagnostic log unavailable. Diagnostics continue on stderr.")
            if self.log:
                self.emit("INFO", f"Private diagnostic log: {self.log}. It remains after data removal.")

    def emit(self, status, message):
        # Escape control characters in paths and other recorded metadata.
        message = re.sub(r"[\x00-\x1f\x7f-\x9f]", lambda match: ascii(match[0])[1:-1], message)
        line = f"[{self.operation}] [{self.stage}] {status} {message}"
        print(line, file=sys.stderr, flush=True)
        if self.log:
            try:
                with self.log.open("a", encoding="utf-8") as stream:
                    stream.write(line + "\n")
            except OSError:
                self.log = None
                print(f"[{self.operation}] WARNING Private diagnostic log unavailable. "
                      "Diagnostics continue on stderr.", file=sys.stderr, flush=True)

    def begin(self, stage, message):
        self.stage = stage
        self.emit("START", message)

    def done(self, message):
        self.emit("OK", message)

    def fail(self, error):
        if isinstance(error, KeyboardInterrupt):
            self.emit("CANCELLED", f"Operation interrupted. {self.state} {self.next_action}")
            return 130
        # Never render subprocess exceptions, OS filenames, parser input, or database
        # error strings. They can contain arguments, credentials or session contents.
        if isinstance(error, subprocess.TimeoutExpired):
            cause = f"The subprocess exceeded its {error.timeout}s timeout."
        elif isinstance(error, subprocess.CalledProcessError):
            cause = f"The subprocess exited with status {error.returncode}."
        elif isinstance(error, json.JSONDecodeError):
            cause = "A required JSON record is invalid."
        elif isinstance(error, UnicodeError):
            cause = "A required record has invalid text encoding."
        elif isinstance(error, sqlite3.Error):
            cause = f"The database operation failed ({getattr(error, 'sqlite_errorname', 'SQLite error')})."
        elif isinstance(error, OSError):
            detail = os.strerror(error.errno) if error.errno is not None else type(error).__name__
            cause = f"A system or network operation failed ({detail})."
        elif isinstance(error, DiagnosticError):
            cause = str(error)
        else:
            cause = f"A required record or operation is invalid ({type(error).__name__})."
        self.emit("ERROR", f"{cause} {self.state} {self.next_action}")
        return 1
