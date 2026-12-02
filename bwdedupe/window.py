"""The page in a window of its own, through pywebview and the system web engine.

pywebview ships inside the standalone executables for Windows and macOS. When it is missing
(run from source, Linux executable) or the web engine fails to start, the tool uses the browser.
"""

from __future__ import annotations

import sys

TITLE = "Bitwarden duplicate merger"


def check() -> bool:
    """Whether this build can show a window (used by the release workflow on the built executable)."""
    try:
        from webview.guilib import initialize
        initialize()
    except Exception:  # noqa: BLE001 - missing module or web engine
        return False
    return True


def open_window(app, url: str) -> bool:
    """Show the page until the window is closed. False when no window could be shown."""
    try:
        import webview
    except ImportError:
        return False
    shown = []
    window = webview.create_window(TITLE, url, width=1440, height=900, min_size=(960, 600))

    def closing() -> bool:
        if app.session and app.session.progress.get("running"):
            window.evaluate_js('dispatchEvent(new CustomEvent("bwdedupe-busy"))')
            return False
        return True

    window.events.closing += closing
    window.events.shown += lambda: shown.append(True)
    app.on_quit = window.destroy
    try:
        webview.start(private_mode=True)
    except Exception as err:  # noqa: BLE001 - any engine failure falls back to the browser
        print(f"No window ({err}), using the browser.", file=sys.stderr)
    app.on_quit = None
    return bool(shown)
