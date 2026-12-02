"""Vault unlock flow. Only `bw` reads the master password; this tool only receives the session key."""

from __future__ import annotations

import json
import shlex
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from .vault import Bw, BwError


def prompt_session(exe: str) -> str | None:
    """Run `bw login` or `bw unlock` in the current terminal and return the session key."""
    status = Bw(exe).status()
    args = ["login", "--raw"] if status.get("status") == "unauthenticated" else ["unlock", "--raw"]
    # bw prompts on stderr, so only the session key is captured.
    proc = subprocess.run([exe, *args], stdout=subprocess.PIPE, text=True)
    key = proc.stdout.strip()
    return key if proc.returncode == 0 and key else None


def attach_console() -> None:
    """Give the helper a console when the tool is built without one (Windows)."""
    if sys.platform == "win32" and sys.stdin is None:
        import ctypes
        ctypes.windll.kernel32.AllocConsole()
        sys.stdin = open("CONIN$", encoding="utf-8")  # noqa: SIM115 - kept open for the life of the helper
        sys.stdout = sys.stderr = open("CONOUT$", "w", encoding="utf-8")  # noqa: SIM115


def run_helper(exe: str, callback: str, token: str) -> int:
    """Entry point of the terminal window opened by the tool."""
    attach_console()
    print("Bitwarden duplicate merger: open your vault.\n"
          "What you type here is read by the official Bitwarden CLI only. The tool gets the session key back.\n")
    try:
        key = prompt_session(exe)
    except BwError as err:
        print(err, file=sys.stderr)
        key = None
    body = json.dumps({"token": token, "session": key or ""}).encode("utf-8")
    request = urllib.request.Request(callback, data=body, method="POST",
                                     headers={"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(request, timeout=10).close()
    except OSError as err:
        print(f"Could not reach the tool: {err}", file=sys.stderr)
        time.sleep(10)
        return 1
    print("Vault unlocked, back to the browser." if key else "Unlock cancelled or failed.")
    time.sleep(3)
    return 0 if key else 1


def open_helper_window(exe: str, callback: str, token: str) -> None:
    if getattr(sys, "frozen", False):
        cmd = [sys.executable, "--bw", exe, "--unlock-helper", callback, token]
    else:
        script = Path(sys.argv[0]).resolve()
        cmd = [sys.executable, str(script), "--bw", exe, "--unlock-helper", callback, token]
    if sys.platform == "win32":
        subprocess.Popen(cmd, creationflags=subprocess.CREATE_NEW_CONSOLE)
        return
    line = " ".join(shlex.quote(c) for c in cmd)
    if sys.platform == "darwin":
        script_text = f'tell application "Terminal" to do script "{line}"\ntell application "Terminal" to activate'
        subprocess.Popen(["osascript", "-e", script_text])
        return
    for term, flag in (("x-terminal-emulator", "-e"), ("gnome-terminal", "--"), ("konsole", "-e"),
                       ("xfce4-terminal", "-x"), ("kitty", ""), ("alacritty", "-e"), ("xterm", "-e")):
        path = shutil.which(term)
        if path:
            subprocess.Popen([path, *([flag] if flag else []), *cmd])
            return
    raise BwError("no terminal emulator found: run the tool from a terminal instead")
