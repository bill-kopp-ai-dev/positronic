"""Conservative Linux HOME lock inspection (ADR 0051)."""
import json
import os
from pathlib import Path
import socket


def owner_is_dead(path):
    """ADR 0051: identical conservative evidence rules to runtime FileLock."""
    try:
        owner = json.loads(path.read_text())
        if not isinstance(owner, dict) or owner.get("host") != socket.gethostname():
            return False
        pid = owner.get("pid")
        if type(pid) is not int or pid <= 0:
            return False
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return True
        except PermissionError:
            pass
        boot = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
        if not boot or not isinstance(owner.get("boot"), str) or not owner["boot"]:
            return False
        if not isinstance(owner.get("start"), str) or not owner["start"].isascii() or not owner["start"].isdigit():
            return False
        if owner["boot"] != boot:
            return True
        stat = Path(f"/proc/{pid}/stat").read_text()
        start = stat[stat.rfind(")") + 2:].split()[19]
        return start.isascii() and start.isdigit() and owner["start"] != start
    except (OSError, ValueError, IndexError, OverflowError):
        return False
