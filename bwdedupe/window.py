"""The page in a window of its own, through pywebview and the system web engine.

The page calls the API directly through pywebview's bridge: no web server, no open port.
pywebview ships inside the standalone executables for Windows and macOS. When it is missing
(run from source, Linux executable) or the web engine fails to start, the tool uses the browser.
"""

from __future__ import annotations

import sys
import threading
from urllib.parse import parse_qs, urlsplit

TITLE = "Bitwarden duplicate merger"


def available() -> bool:
    try:
        import webview  # noqa: F401
    except ImportError:
        return False
    return True


def check() -> bool:
    """Whether this build can show a window (used by the release workflow on the built executable)."""
    try:
        from webview.guilib import initialize
        initialize()
    except Exception:  # noqa: BLE001 - missing module or web engine
        return False
    return True


def page() -> str:
    """index.html with its stylesheet and script inline, marked for the bridge."""
    from .server import WEB_DIR
    html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
    css = (WEB_DIR / "style.css").read_text(encoding="utf-8")
    js = (WEB_DIR / "app.js").read_text(encoding="utf-8")
    return (html.replace('<html lang="en">', '<html lang="en" data-window>')
            .replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
            .replace('<script type="module" src="app.js"></script>', f'<script type="module">{js}</script>'))


class Bridge:
    """What the page can call. pywebview exposes public methods only, so the app stays private."""

    def __init__(self, app):
        self._app = app

    def call(self, method: str, path: str, body=None) -> dict:
        url = urlsplit(path)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        status, data = self._app.handle(method, url.path, query, body or {})
        if url.path == "/api/quit" and status == 200:
            # Answer first, then close the window.
            threading.Timer(0.2, self._app.shutdown).start()
        return {"status": int(status), "data": data}


def open_window(app) -> bool:
    """Show the page until the window is closed. False when no window could be shown."""
    try:
        import webview
    except ImportError:
        return False
    shown = []
    window = webview.create_window(TITLE, html=page(), js_api=Bridge(app), width=1440, height=900,
                                   min_size=(960, 600))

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
