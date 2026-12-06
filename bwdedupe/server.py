"""The UI backend: the JSON API, served to the window directly or to the browser by a local web server.

The web server is bound to 127.0.0.1 and protected by a random token.
"""

from __future__ import annotations

import hmac
import json
import mimetypes
import secrets
import os
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from multiprocessing.connection import AuthenticationError, Listener
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import bwcli, report, unlock
from .demo import DemoBw
from .state import Session, SessionError
from .vault import Bw, BwError

WEB_DIR = Path(__file__).with_name("web")
# The page's script, in parts read in this order. They share one module scope, so the order matters
# only for code that runs at load.
SCRIPTS = ("core", "setup", "review", "group", "rows", "grid", "apply", "views", "events")


def script() -> str:
    """The page's script, app.js: the parts in web/js put end to end, without any build step."""
    return "\n".join((WEB_DIR / "js" / f"{name}.js").read_text(encoding="utf-8") for name in SCRIPTS)


SERVERS = {"com": "https://vault.bitwarden.com", "eu": "https://vault.bitwarden.eu"}
# Two-step login methods the Bitwarden CLI supports, by bw's provider number.
TWO_FACTOR_METHODS = {"0": "Authenticator app", "1": "Email", "3": "YubiKey OTP"}


class NotFound(Exception):
    pass


class NoVault(Exception):
    pass


@dataclass
class Places:
    """Where a session keeps its work file and reports."""
    workfile: Path
    reports: Path


class App:
    """The web server and the start of a session: demo or own vault, bw download, server, then login or unlock in the page or a terminal."""

    def __init__(self, session: Session | None, exe: str, lock_on_quit: bool, demo: bool = False,
                 places: Callable[[bool], Places] | None = None):
        self.session = session
        self.exe = exe
        self.demo = demo
        self.lock_on_quit = lock_on_quit
        self.places = places
        self.token = secrets.token_urlsafe(32)
        self.unlock_token: str | None = None
        self.unlock_error = ""
        self.auth_need = ""
        self.httpd: ThreadingHTTPServer | None = None
        self.port = 0
        self.lock = threading.Lock()
        self.step = "unlock" if session else "choose"
        self.busy = ""
        self.error = ""
        self.bw_status: dict = {}
        self.last_seen = time.monotonic()
        self.update: dict | None = None
        self.on_quit: Callable[[], None] | None = None
        self.stopping = False
        self.listener: Listener | None = None
        self.listener_key = secrets.token_bytes(32)

    def serve(self, port: int) -> None:
        app = self

        class Handler(RequestHandler):
            pass

        Handler.app = app
        self.httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
        self.port = self.httpd.server_address[1]

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}/#t={self.token}"

    # Start of a session, step by step in the page

    def setup_view(self) -> dict:
        status = self.bw_status
        return {"step": self.step, "busy": self.busy, "error": self.error,
                "email": status.get("userEmail") or "", "server": status.get("serverUrl") or "",
                "unlockPending": bool(self.unlock_token), "authNeed": self.auth_need}

    def choose(self, mode: str) -> None:
        self.error, self.auth_need = "", ""
        if mode == "demo":
            self.demo = True
            self.exe = ""
            self.lock_on_quit = False
            self.open_session(DemoBw())
        elif mode == "vault":
            self.exe = self.exe or bwcli.resolve(None) or ""
            self.step = "download" if not self.exe else "vault"
            if self.exe:
                self.read_status()
        elif mode == "back":
            self.step = "choose"
        else:
            raise SessionError("unknown choice")

    def run_busy(self, label: str, work: Callable[[], None]) -> None:
        """Run a slow step in the background; the page shows `label` until it ends."""
        with self.lock:
            if self.busy:
                raise SessionError("please wait, the previous step is still running")
            self.busy, self.error = label, ""

        def target() -> None:
            try:
                work()
            except (BwError, SessionError, bwcli.DownloadError) as err:
                # bw's own message, without the command it answers
                self.error = str(err).split(": ", 1)[1] if isinstance(err, BwError) and ": " in str(err) else str(err)
            finally:
                self.busy = ""

        threading.Thread(target=target, daemon=True).start()

    def download_bw(self) -> None:
        def work() -> None:
            self.exe = bwcli.download()
            self.step = "vault"
            self.read_status()
        self.run_busy("Downloading the Bitwarden CLI from Bitwarden's releases on GitHub...", work)

    def read_status(self) -> None:
        self.bw_status = Bw(self.exe).status()
        if self.bw_status.get("status") == "unlocked" and os.environ.get("BW_SESSION"):
            self.open_session(Bw(self.exe, os.environ["BW_SESSION"]))

    def set_server(self, choice: str, url: str) -> None:
        url = SERVERS.get(choice) or url.strip()
        if not url.startswith(("https://", "http://")):
            raise SessionError("the server address must start with https://")
        Bw(self.exe).run("config", "server", url)
        self.read_status()

    def open_session(self, bw: Bw) -> None:
        places = self.places(self.demo) if self.places else None
        if self.session is None or self.session.bw is not bw:
            if places is None:
                raise SessionError("no folder for the work file")
            self.session = Session(bw, places.workfile, places.reports)
        own = not self.busy
        if own:
            self.busy = "Loading the vault..."
        try:
            self.session.open()
        finally:
            if own:
                self.busy = ""
        self.step = "ready" if self.session.unlocked else "vault"
        if not self.session.unlocked:
            self.read_status()

    # Login and unlock in the page: the master password goes to bw through its environment, in memory only.

    def authenticate(self, email: str, password: str, method: str = "", code: str = "") -> None:
        if not password:
            raise SessionError("type your master password")
        logged_in = bool(self.bw_status.get("userEmail"))
        if not logged_in and not email.strip():
            raise SessionError("type your email")
        if method and method not in TWO_FACTOR_METHODS:
            raise SessionError("unknown two-step login method")
        code = code.strip().replace(" ", "")

        def work() -> None:
            bw = Bw(self.exe)
            try:
                key = bw.unlock(password) if logged_in else bw.login(
                    email.strip(), password, int(method) if method else None, code)
            except BwError as err:
                message = str(err)
                if "No provider selected" in message:
                    self.auth_need = "method"
                    raise SessionError("") from None
                if "Code is required" in message:
                    if code:
                        # bw takes the code of a new device check only at its own prompt.
                        self.auth_need = "terminal"
                        raise SessionError("") from None
                    self.auth_need = "code"
                    raise SessionError("") from None
                raise
            self.auth_need = ""
            self.open_session(Bw(self.exe, key))
            if not self.session.unlocked:
                raise SessionError("the vault is still locked")
        self.run_busy("Opening the vault..." if logged_in else "Logging in...", work)

    def cancel_auth(self) -> None:
        self.auth_need, self.error = "", ""

    # Or in a terminal window: bw reads the master password there, this tool never sees it.

    def request_unlock(self, email: str = "", password: str = "") -> None:
        """With the email and password the page took, the terminal window only asks for the new device code."""
        self.unlock_token = secrets.token_urlsafe(24)
        self.unlock_error = ""
        if self.auth_need != "terminal":
            email = password = ""
        try:
            address = self.unlock_listener()
            unlock.open_helper_window(self.exe, address, self.listener_key.hex(), self.unlock_token, email.strip(), password)
        except (BwError, OSError) as err:
            self.unlock_token = None
            self.unlock_error = f"could not open a terminal window ({err})."

    def unlock_listener(self) -> str:
        """Where the terminal window sends the session key back: a named pipe (Windows) or a Unix socket, never a port."""
        with self.lock:
            if self.listener is None:
                self.listener = Listener(authkey=self.listener_key)
                threading.Thread(target=self.wait_for_sessions, args=(self.listener,), daemon=True).start()
            return self.listener.address

    def wait_for_sessions(self, listener: Listener) -> None:
        while True:
            try:
                conn = listener.accept()
            except AuthenticationError:
                continue
            except OSError:
                return
            try:
                with conn:
                    message = json.loads(conn.recv_bytes(4096))
                    self.receive_session(str(message.get("token", "")), str(message.get("session", "")))
            except (OSError, EOFError, ValueError, AttributeError, PermissionError):
                pass

    def receive_session(self, token: str, key: str) -> None:
        if not self.unlock_token or not hmac.compare_digest(token, self.unlock_token):
            raise PermissionError
        self.unlock_token = None
        if not key:
            self.unlock_error = "unlock cancelled or failed"
            return
        try:
            self.open_session(Bw(self.exe, key))
            self.auth_need = ""
            if not self.session.unlocked:
                self.unlock_error = "the vault is still locked"
        except (BwError, SessionError) as err:
            self.unlock_error = str(err)
        finally:
            self.busy = ""

    # The JSON API, served over HTTP to the browser or called directly by the window.

    def handle(self, method: str, path: str, query: dict, data: dict) -> tuple[int, object]:
        """Answer an API call: (HTTP status, JSON-able data or report HTML). /api/quit is answered, then acted on by the caller."""
        try:
            return 200, (self.get(path, query) if method == "GET" else self.post(path, data))
        except NotFound:
            return HTTPStatus.NOT_FOUND, {"error": "not found"}
        except NoVault:
            return HTTPStatus.CONFLICT, {"error": "no vault open yet"}
        except (SessionError, BwError, KeyError, TypeError, ValueError) as err:
            return HTTPStatus.BAD_REQUEST, {"error": str(err) or "invalid request"}

    def get(self, path: str, query: dict):
        s = self.session
        if path == "/api/state":
            data = s.state() if s else {"unlocked": False, "progress": {}}
            if not data["unlocked"]:
                data["setup"] = self.setup_view()
            data["unlockPending"] = bool(self.unlock_token)
            data["unlockError"] = self.unlock_error
            data["demo"] = self.demo
            data["update"] = self.update
            return data
        if path == "/api/ping":
            return {"ok": True}
        if not s:
            raise NoVault
        if path == "/api/secret":
            index = int(query.get("index") or 0) if (query.get("index") or "0").isdigit() else -1
            return {"value": s.secret(query.get("item", ""), query.get("kind", ""), index)}
        if path == "/api/report":
            with s.lock:
                return report.render(s.run(query.get("run", "")))
        raise NotFound

    def post(self, path: str, data: dict):
        s = self.session
        if path == "/api/unlock":
            self.request_unlock(str(data.get("email", "")), str(data.get("password", "")))
        elif path == "/api/auth":
            self.authenticate(str(data.get("email", "")), str(data.get("password", "")),
                              str(data.get("method", "")), str(data.get("code", "")))
        elif path == "/api/auth/cancel":
            self.cancel_auth()
        elif path == "/api/setup/choose":
            self.choose(str(data.get("mode", "")))
        elif path == "/api/setup/download":
            self.download_bw()
        elif path == "/api/setup/server":
            self.set_server(str(data.get("choice", "")), str(data.get("url", "")))
        elif path == "/api/quit":
            pass
        elif not s or not s.unlocked:
            raise NoVault
        elif path == "/api/group/update":
            s.update_group(data["id"], data["decision"], data["status"])
        elif path == "/api/group/reset":
            s.reset_group(data["id"])
        elif path == "/api/group/remove-item":
            s.remove_item(data["id"], data["item"])
        elif path == "/api/group/create":
            return {"id": s.create_group(list(data["items"]))}
        elif path == "/api/rename":
            return {"count": s.rename(list(data["items"]))}
        elif path == "/api/report/open":
            with s.lock:
                s.open_report(str(data["run"]), str(data.get("how", "browser")))
        elif path == "/api/refresh":
            with s.lock:
                s.ensure_idle()
                s.refresh_items()
                s.reconcile()
                s.save()
        elif path == "/api/apply":
            s.start_apply(list(data["groups"]), bool(data.get("backup", True)))
        else:
            raise NotFound
        return {"ok": True}

    def shutdown(self) -> None:
        with self.lock:
            if self.stopping:
                return
            self.stopping = True
        bw = self.session.bw if self.session else None
        if self.lock_on_quit and bw and bw.session and not self.demo:
            try:
                bw.lock()
            except BwError:
                pass
        if self.listener:
            self.listener.close()
        if self.on_quit:
            self.on_quit()
        if self.httpd:
            threading.Thread(target=self.httpd.shutdown, daemon=True).start()


class RequestHandler(BaseHTTPRequestHandler):
    app: App
    server_version = "bw-dedupe"
    sys_version = ""

    def log_message(self, *args) -> None:
        # Requests are never logged.
        pass

    def send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, data, status: int = 200) -> None:
        self.send(status, json.dumps(data).encode("utf-8"), "application/json")

    def fail(self, status: int, message: str) -> None:
        self.send_json({"error": message}, status)

    def host_ok(self) -> bool:
        # Rejects DNS rebinding: only our own loopback address is accepted.
        return self.headers.get("Host") in (f"127.0.0.1:{self.app.port}", f"localhost:{self.app.port}")

    def authorized(self) -> bool:
        token = self.headers.get("X-Token") or ""
        ok = hmac.compare_digest(token, self.app.token)
        if ok:
            self.app.last_seen = time.monotonic()
        return ok

    def body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1_000_000:
            raise ValueError("request too large")
        return json.loads(self.rfile.read(length) or b"{}")

    def do_GET(self) -> None:
        if not self.host_ok():
            return self.fail(HTTPStatus.FORBIDDEN, "forbidden")
        url = urlsplit(self.path)
        if not url.path.startswith("/api/"):
            return self.static(url.path)
        self.answer("GET", url.path, {k: v[0] for k, v in parse_qs(url.query).items()}, {})

    def do_POST(self) -> None:
        if not self.host_ok():
            return self.fail(HTTPStatus.FORBIDDEN, "forbidden")
        try:
            data = self.body()
        except ValueError:
            return self.fail(HTTPStatus.BAD_REQUEST, "invalid request")
        self.answer("POST", urlsplit(self.path).path, {}, data)

    def answer(self, method: str, path: str, query: dict, data: dict) -> None:
        if not self.authorized():
            return self.fail(HTTPStatus.UNAUTHORIZED, "unauthorized")
        status, payload = self.app.handle(method, path, query, data)
        if isinstance(payload, str):
            return self.send(status, payload.encode("utf-8"), "text/html; charset=utf-8")
        self.send_json(payload, status)
        if path == "/api/quit" and status == 200:
            self.app.shutdown()

    def static(self, path: str) -> None:
        name = "index.html" if path in ("/", "") else path.lstrip("/")
        if name == "app.js":
            return self.send(200, script().encode("utf-8"), "text/javascript; charset=utf-8")
        target = (WEB_DIR / name).resolve()
        if WEB_DIR.resolve() not in target.parents or not target.is_file():
            return self.fail(HTTPStatus.NOT_FOUND, "not found")
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type.endswith("javascript"):
            content_type += "; charset=utf-8"
        self.send(200, target.read_bytes(), content_type)
