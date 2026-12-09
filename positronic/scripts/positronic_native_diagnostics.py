"""User-facing diagnostics for native installation operations."""

import argparse
import ctypes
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


def restrict_windows_directory(directory):
    """Replace a directory DACL with the account and SYSTEM, without elevation.

    Set-Acl writes every section of the security descriptor. A standard
    Windows 11 token does not hold SeSecurityPrivilege, so that write fails
    before the installation is registered. Only the DACL is replaced here.
    """
    if sys.platform != "win32":
        raise DiagnosticError("A private Windows ACL requires Windows")
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
    kernel32.CloseHandle.restype = ctypes.c_int
    kernel32.GetCurrentProcess.restype = ctypes.c_void_p
    advapi32.OpenProcessToken.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_void_p)]
    advapi32.OpenProcessToken.restype = ctypes.c_int
    advapi32.GetTokenInformation.argtypes = [
        ctypes.c_void_p, ctypes.c_uint32, ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_uint32)]
    advapi32.GetTokenInformation.restype = ctypes.c_int
    advapi32.ConvertSidToStringSidW.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
    advapi32.ConvertSidToStringSidW.restype = ctypes.c_int
    advapi32.ConvertStringSecurityDescriptorToSecurityDescriptorW.argtypes = [
        ctypes.c_wchar_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p]
    advapi32.ConvertStringSecurityDescriptorToSecurityDescriptorW.restype = ctypes.c_int
    advapi32.GetSecurityDescriptorDacl.argtypes = [
        ctypes.c_void_p, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(ctypes.c_int)]
    advapi32.GetSecurityDescriptorDacl.restype = ctypes.c_int
    advapi32.SetNamedSecurityInfoW.argtypes = [
        ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
    advapi32.SetNamedSecurityInfoW.restype = ctypes.c_uint32

    class SidAndAttributes(ctypes.Structure):
        _fields_ = [("Sid", ctypes.c_void_p), ("Attributes", ctypes.c_uint32)]

    token = ctypes.c_void_p()
    if not advapi32.OpenProcessToken(kernel32.GetCurrentProcess(), 0x0008, ctypes.byref(token)):
        raise DiagnosticError("Cannot identify the current Windows account")
    try:
        length = ctypes.c_uint32()
        advapi32.GetTokenInformation(token, 1, None, 0, ctypes.byref(length))
        buffer = ctypes.create_string_buffer(length.value)
        if not advapi32.GetTokenInformation(token, 1, buffer, length, ctypes.byref(length)):
            raise DiagnosticError("Cannot identify the current Windows account")
        user = ctypes.cast(buffer, ctypes.POINTER(SidAndAttributes)).contents
        sid_text = ctypes.c_void_p()
        if not advapi32.ConvertSidToStringSidW(user.Sid, ctypes.byref(sid_text)):
            raise DiagnosticError("Cannot identify the current Windows account")
        try:
            sid = ctypes.wstring_at(sid_text)
        finally:
            kernel32.LocalFree(sid_text)
    finally:
        kernel32.CloseHandle(token)
    if not re.fullmatch(r"S-1-[0-9-]+", sid):
        raise DiagnosticError("Cannot identify the current Windows account")
    descriptor = ctypes.c_void_p()
    sddl = f"D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;{sid})"
    if not advapi32.ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, 1, ctypes.byref(descriptor), None):
        raise DiagnosticError("Cannot prepare the private Windows ACL")
    try:
        present = ctypes.c_int()
        dacl = ctypes.c_void_p()
        defaulted = ctypes.c_int()
        if not advapi32.GetSecurityDescriptorDacl(descriptor, ctypes.byref(present), ctypes.byref(dacl), ctypes.byref(defaulted)) or not present.value:
            raise DiagnosticError("Cannot prepare the private Windows ACL")
        # SE_FILE_OBJECT, DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION.
        status = advapi32.SetNamedSecurityInfoW(str(directory), 1, 0x80000004, None, None, dacl, None)
    finally:
        kernel32.LocalFree(descriptor)
    if status != 0:
        raise DiagnosticError(f"Windows account operation failed (status {status})")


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
                    restrict_windows_directory(directory)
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
