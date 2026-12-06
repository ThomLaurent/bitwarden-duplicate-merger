"""Vault unlock flow. Only `bw` reads the master password; this tool only receives the session key."""

from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
import sys
import time
from multiprocessing.connection import Client
from pathlib import Path

from .vault import PASSWORD_ENV, Bw, BwError


def prompt_session(exe: str, email: str = "") -> str | None:
    """Run `bw login` or `bw unlock` in the current terminal and return the session key.

    With an email, the page already took the master password: bw finds it in its environment and only asks
    for what it cannot take from the page, the new device code. Without the variable, bw asks for the password."""
    status = Bw(exe).status()
    if status.get("status") != "unauthenticated":
        args = ["unlock", "--raw"]
    elif email:
        args = ["login", email, "--passwordenv", PASSWORD_ENV, "--raw"]
    else:
        args = ["login", "--raw"]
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


def run_helper(exe: str, address: str, key: str, token: str, email: str = "") -> int:
    """Entry point of the terminal window opened by the tool."""
    attach_console()
    print("Bitwarden duplicate merger: open your vault.\n"
          "What you type here is read by the official Bitwarden CLI only. The tool gets the session key back.\n")
    try:
        session = prompt_session(exe, email)
    except BwError as err:
        print(err, file=sys.stderr)
        session = None
    os.environ.pop(PASSWORD_ENV, None)
    try:
        with Client(address, authkey=bytes.fromhex(key)) as conn:
            conn.send_bytes(json.dumps({"token": token, "session": session or ""}).encode("utf-8"))
    except (OSError, ValueError) as err:
        print(f"Could not reach the tool: {err}", file=sys.stderr)
        time.sleep(10)
        return 1
    print("Vault unlocked, back to the tool." if session else "Unlock cancelled or failed.")
    time.sleep(3)
    return 0 if session else 1


def open_helper_window(exe: str, address: str, key: str, token: str, email: str = "", password: str = "") -> None:
    """The master password, when the page already took it, goes through the window's environment.
    Windows passes it on; terminals started through a server (macOS Terminal, some Linux ones) do not, and bw asks again."""
    helper = ["--bw", exe, "--unlock-helper", address, key, token, *(["--login-email", email] if email else [])]
    env = dict(os.environ, **({PASSWORD_ENV: password} if password else {}))
    if getattr(sys, "frozen", False):
        cmd = [sys.executable, *helper]
    else:
        cmd = [sys.executable, str(Path(sys.argv[0]).resolve()), *helper]
    if sys.platform == "win32":
        subprocess.Popen(cmd, creationflags=subprocess.CREATE_NEW_CONSOLE, env=env)
        return
    line = " ".join(shlex.quote(c) for c in cmd)
    if sys.platform == "darwin":
        script_text = f'tell application "Terminal" to do script "{line}"\ntell application "Terminal" to activate'
        subprocess.Popen(["osascript", "-e", script_text], env=env)
        return
    for term, flag in (("x-terminal-emulator", "-e"), ("gnome-terminal", "--"), ("konsole", "-e"),
                       ("xfce4-terminal", "-x"), ("kitty", ""), ("alacritty", "-e"), ("xterm", "-e")):
        path = shutil.which(term)
        if path:
            subprocess.Popen([path, *([flag] if flag else []), *cmd], env=env)
            return
    raise BwError("no terminal emulator found: run the tool from a terminal instead")
