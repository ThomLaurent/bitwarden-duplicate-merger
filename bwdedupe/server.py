"""Local web server for the UI. Bound to 127.0.0.1 and protected by a random token."""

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
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import bwcli, report, unlock
from .demo import DemoBw
from .state import Session, SessionError
from .vault import Bw, BwError

WEB_DIR = Path(__file__).with_name("web")


SERVERS = {"com": "https://vault.bitwarden.com", "eu": "https://vault.bitwarden.eu"}


@dataclass
class Places:
    """Where a session keeps its work file and reports."""
    workfile: Path
    reports: Path


class App:
    """The web server and the start of a session: demo or own vault, bw download, server, login or unlock."""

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
        self.httpd: ThreadingHTTPServer | None = None
        self.port = 0
        self.lock = threading.Lock()
        self.step = "unlock" if session else "choose"
        self.busy = ""
        self.error = ""
        self.bw_status: dict = {}
        self.need_code = False
        self.last_seen = time.monotonic()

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
        return {"step": self.step, "busy": self.busy, "error": self.error, "needCode": self.need_code,
                "email": status.get("userEmail") or "", "server": status.get("serverUrl") or "",
                "terminal": not self.demo and bool(self.exe), "unlockPending": bool(self.unlock_token)}

    def choose(self, mode: str) -> None:
        self.error = ""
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

    def log_in(self, email: str, password: str, method: str, code: str) -> None:
        def work() -> None:
            try:
                key = Bw(self.exe).log_in(email.strip(), password, method, code.strip())
            except BwError as err:
                if "code" in str(err).lower() or "two-step" in str(err).lower():
                    self.need_code = True
                raise
            self.need_code = False
            self.open_session(Bw(self.exe, key))
        self.run_busy("Logging in...", work)

    def unlock(self, password: str) -> None:
        self.run_busy("Unlocking the vault...", lambda: self.open_session(Bw(self.exe, Bw(self.exe).unlock(password))))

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

    # Unlock in a terminal window, for what the page cannot do (new device checks, some two-step methods)

    def request_unlock(self) -> None:
        self.unlock_token = secrets.token_urlsafe(24)
        self.unlock_error = ""
        try:
            unlock.open_helper_window(self.exe, f"http://127.0.0.1:{self.port}/unlock-callback", self.unlock_token)
        except (BwError, OSError) as err:
            self.unlock_token = None
            self.unlock_error = f"could not open a terminal window ({err})."

    def receive_session(self, token: str, key: str) -> None:
        if not self.unlock_token or not hmac.compare_digest(token, self.unlock_token):
            raise PermissionError
        self.unlock_token = None
        if not key:
            self.unlock_error = "unlock cancelled or failed"
            return
        try:
            self.open_session(Bw(self.exe, key))
            if not self.session.unlocked:
                self.unlock_error = "the vault is still locked"
        except (BwError, SessionError) as err:
            self.unlock_error = str(err)
        finally:
            self.busy = ""

    def shutdown(self) -> None:
        bw = self.session.bw if self.session else None
        if self.lock_on_quit and bw and bw.session and not self.demo:
            try:
                bw.lock()
            except BwError:
                pass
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
        if not self.authorized():
            return self.fail(HTTPStatus.UNAUTHORIZED, "unauthorized")
        s = self.app.session
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path == "/api/state":
                data = s.state() if s else {"unlocked": False, "progress": {}}
                if not data["unlocked"]:
                    data["setup"] = self.app.setup_view()
                data["unlockPending"] = bool(self.app.unlock_token)
                data["unlockError"] = self.app.unlock_error
                data["demo"] = self.app.demo
                return self.send_json(data)
            if not s:
                return self.fail(HTTPStatus.CONFLICT, "no vault open yet")
            if url.path == "/api/secret":
                index = int(query.get("index") or 0) if (query.get("index") or "0").isdigit() else -1
                return self.send_json({"value": s.secret(query.get("item", ""), query.get("kind", ""), index)})
            if url.path == "/api/report":
                with s.lock:
                    body = report.render(s.run(query.get("run", ""))).encode("utf-8")
                return self.send(200, body, "text/html; charset=utf-8")
        except SessionError as err:
            return self.fail(HTTPStatus.BAD_REQUEST, str(err))
        self.fail(HTTPStatus.NOT_FOUND, "not found")

    def do_POST(self) -> None:
        if not self.host_ok():
            return self.fail(HTTPStatus.FORBIDDEN, "forbidden")
        path = urlsplit(self.path).path
        try:
            data = self.body()
        except ValueError:
            return self.fail(HTTPStatus.BAD_REQUEST, "invalid request")
        if path == "/unlock-callback":
            try:
                self.app.receive_session(str(data.get("token", "")), str(data.get("session", "")))
            except PermissionError:
                return self.fail(HTTPStatus.FORBIDDEN, "forbidden")
            return self.send_json({"ok": True})
        if not self.authorized():
            return self.fail(HTTPStatus.UNAUTHORIZED, "unauthorized")
        s = self.app.session
        app = self.app
        try:
            if path == "/api/unlock":
                app.request_unlock()
            elif path == "/api/setup/choose":
                app.choose(str(data.get("mode", "")))
            elif path == "/api/setup/download":
                app.download_bw()
            elif path == "/api/setup/server":
                app.set_server(str(data.get("choice", "")), str(data.get("url", "")))
            elif path == "/api/setup/login":
                app.log_in(str(data["email"]), str(data["password"]), str(data.get("method", "")), str(data.get("code", "")))
            elif path == "/api/setup/unlock":
                app.unlock(str(data["password"]))
            elif path == "/api/quit":
                self.send_json({"ok": True})
                app.shutdown()
                return
            elif not s or not s.unlocked:
                return self.fail(HTTPStatus.CONFLICT, "no vault open yet")
            elif path == "/api/group/update":
                s.update_group(data["id"], data["decision"], data["status"])
            elif path == "/api/group/reset":
                s.reset_group(data["id"])
            elif path == "/api/group/remove-item":
                s.remove_item(data["id"], data["item"])
            elif path == "/api/group/create":
                return self.send_json({"id": s.create_group(list(data["items"]))})
            elif path == "/api/rename":
                return self.send_json({"count": s.rename(list(data["items"]))})
            elif path == "/api/refresh":
                with s.lock:
                    s.ensure_idle()
                    s.refresh_items()
                    s.reconcile()
                    s.save()
            elif path == "/api/apply":
                s.start_apply(list(data["groups"]), bool(data.get("backup", True)))
            else:
                return self.fail(HTTPStatus.NOT_FOUND, "not found")
        except (SessionError, BwError, KeyError, TypeError) as err:
            return self.fail(HTTPStatus.BAD_REQUEST, str(err) or "invalid request")
        self.send_json({"ok": True})

    def static(self, path: str) -> None:
        name = "index.html" if path in ("/", "") else path.lstrip("/")
        target = (WEB_DIR / name).resolve()
        if WEB_DIR.resolve() not in target.parents or not target.is_file():
            return self.fail(HTTPStatus.NOT_FOUND, "not found")
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type.endswith("javascript"):
            content_type += "; charset=utf-8"
        self.send(200, target.read_bytes(), content_type)
