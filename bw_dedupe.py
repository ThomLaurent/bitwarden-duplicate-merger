#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Review and merge duplicate Bitwarden logins in a local web UI, through the official `bw` CLI."""

from __future__ import annotations

import argparse
import os
import sys
import tempfile
import threading
import time
import webbrowser
from pathlib import Path

from bwdedupe import bwcli, unlock
from bwdedupe.server import App, Places
from bwdedupe.state import SessionError
from bwdedupe.vault import BwError

IDLE_SECONDS = 3 * 60


def main() -> int:
    parser = argparse.ArgumentParser(description="Review and merge duplicate Bitwarden logins.")
    parser.add_argument("--workfile", type=Path,
                        help="file holding your decisions, used to resume later (default: bw-dedupe-session.json)")
    parser.add_argument("--reports", type=Path, help="folder for reports and backups (default: bw-dedupe-reports)")
    parser.add_argument("--port", type=int, default=0, help="local port (default: random)")
    parser.add_argument("--no-browser", action="store_true", help="do not open the browser")
    parser.add_argument("--keep-unlocked", action="store_true", help="do not lock the vault when quitting")
    parser.add_argument("--bw", help="path of the bw executable (default: found in PATH, or downloaded)")
    parser.add_argument("--demo", action="store_true",
                        help="try the tool on a made-up vault, without bw or a Bitwarden account")
    parser.add_argument("--unlock-helper", nargs=2, metavar=("CALLBACK", "TOKEN"), help=argparse.SUPPRESS)
    args = parser.parse_args()

    if args.unlock_helper:
        exe = bwcli.resolve(args.bw)
        return unlock.run_helper(exe, *args.unlock_helper) if exe else 2

    demo_folder: list[Path] = []

    def places(demo: bool) -> Places:
        if demo:
            if not demo_folder:
                demo_folder.append(Path(tempfile.mkdtemp(prefix="bw-dedupe-demo-")))
            folder = demo_folder[0]
        else:
            folder = data_folder()
        return Places(args.workfile or folder / "bw-dedupe-session.json",
                      args.reports or folder / ("reports" if demo else "bw-dedupe-reports"))

    app = App(None, bwcli.resolve(args.bw) or "", places=places,
              lock_on_quit=not args.keep_unlocked and not os.environ.get("BW_SESSION"))
    try:
        if args.demo:
            app.choose("demo")
    except (BwError, SessionError) as err:
        print(err, file=sys.stderr)
        return 1
    app.serve(args.port)
    print(f"Open {app.url}\nPress Ctrl+C or use Quit in the page to stop.", flush=True)
    if not args.no_browser:
        webbrowser.open(app.url)
    if sys.stdout is None:
        threading.Thread(target=quit_when_idle, args=(app,), daemon=True).start()
    try:
        app.httpd.serve_forever()
    except KeyboardInterrupt:
        app.shutdown()
    print("Stopped.")
    return 0


def quit_when_idle(app: App) -> None:
    """Without a console window, stop a few minutes after the page is closed (the page pings every 50 s)."""
    while True:
        time.sleep(20)
        running = app.session and app.session.progress.get("running")
        if not running and time.monotonic() - app.last_seen > IDLE_SECONDS:
            app.shutdown()
            return


def data_folder() -> Path:
    """Default folder for the work file and reports: the current one, or the executable's when double-clicked.

    macOS and most Linux file managers start a double-clicked executable in the home folder.
    """
    if getattr(sys, "frozen", False) and Path.cwd() == Path.home():
        return Path(sys.executable).resolve().parent
    return Path()


def pause_on_error(code: int) -> int:
    # A double-clicked Windows executable runs in a console window that closes as soon as it exits.
    if code and getattr(sys, "frozen", False) and sys.platform == "win32" and sys.stdin and sys.stdin.isatty():
        input("Press Enter to close this window.")
    return code


if __name__ == "__main__":
    sys.exit(pause_on_error(main()))
