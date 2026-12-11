"""Drive the actual installed launcher in a native pseudoterminal."""

from contextlib import contextmanager
import os
import select
import subprocess
import time


class Terminal:
    def __init__(self, read, write, status):
        self.read = read
        self.write = write
        self.status = status
        self.output = bytearray()
        self.offset = 0

    def expect(self, marker, seconds=45):
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            index = self.output.find(marker, self.offset)
            if index >= 0:
                self.offset = index + len(marker)
                return
            if not self.poll():
                break
        raise ValueError(
            f"Terminal did not display {marker!r} (exit status: {self.status()}).{self.transcript()}"
        )

    def poll(self):
        try:
            chunk = self.read()
        except EOFError:
            return False
        self.output.extend(chunk)
        return bool(chunk) or self.status() is None

    def wait(self, seconds=30):
        deadline = time.monotonic() + seconds
        while self.status() is None and time.monotonic() < deadline:
            if not self.poll():
                time.sleep(0.05)
        if self.status() != 0:
            raise ValueError(
                f"Terminal did not exit successfully (exit status: {self.status()}).{self.transcript()}"
            )

    def transcript(self):
        if not self.output:
            return ""
        text = bytes(self.output[-4000:]).decode("utf-8", "replace")
        return "\n" + text


@contextmanager
def terminal(command, *, env=None, stdout=None):
    if os.name == "nt":
        from winpty import PtyProcess

        process = PtyProcess.spawn(list(map(str, command)), env=env, dimensions=(32, 140))
        try:
            def read():
                if select.select([process.fileobj], [], [], 0.2)[0]:
                    return process.read(65536).encode()
                return b""

            yield Terminal(read, process.write, lambda: None if process.isalive() else process.exitstatus)
        finally:
            process.close(force=True)
        return

    import errno
    import fcntl
    import pty
    import struct
    import termios

    master, slave = pty.openpty()
    try:
        try:
            fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 32, 140, 0, 0))
            process = subprocess.Popen(command, stdin=slave, stdout=slave if stdout is None else stdout,
                                       stderr=slave, env=env)
        finally:
            os.close(slave)
        try:
            def read():
                if select.select([master], [], [], 0.2)[0]:
                    try:
                        return os.read(master, 65536)
                    except OSError as error:
                        if error.errno != errno.EIO:
                            raise
                        raise EOFError from None
                return b""

            yield Terminal(read, lambda value: os.write(master, value.encode()), process.poll)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)
    finally:
        os.close(master)
