"""End-to-end tests against a fake `bw` CLI. Run with: python -m unittest discover tests"""

from __future__ import annotations

import contextlib
import hashlib
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from multiprocessing.connection import AuthenticationError, Client
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import bw_dedupe  # noqa: E402
import demo_vault  # noqa: E402
from bwdedupe import bwcli, server, unlock, update, vault, window  # noqa: E402
from bwdedupe.demo import DemoBw  # noqa: E402
from bwdedupe.state import SessionError  # noqa: E402
from bwdedupe.psl import registrable_domain  # noqa: E402
from bwdedupe.rules import default_merge, upgrade_decision  # noqa: E402
from bwdedupe.state import Session  # noqa: E402
from bwdedupe.vault import Bw  # noqa: E402


@unittest.skipIf(os.name == "nt", "the fake bw is a POSIX script")
class FlowTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.vault = self.dir / "vault.json"
        self.vault.write_text(json.dumps(demo_vault.ITEMS), encoding="utf-8")
        self.bw_exe = self.dir / "bw"
        self.bw_exe.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{ROOT / "tests" / "fake_bw.py"}" "$@"\n')
        self.bw_exe.chmod(0o755)
        os.environ["FAKE_VAULT"] = str(self.vault)
        os.environ.pop("FAKE_DROP_PASSKEY", None)

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def session(self, key="fake-session") -> Session:
        s = Session(Bw(str(self.bw_exe), key), self.dir / "work.json", self.dir / "reports")
        s.open()
        return s

    def vault_items(self) -> dict:
        return {i["id"]: i for i in json.loads(self.vault.read_text(encoding="utf-8"))}

    @staticmethod
    def by_domain(s: Session) -> dict:
        return {g["domain"]: g for g in s.groups}

    def apply(self, s: Session, group_ids, backup=False):
        s.start_apply(group_ids, backup)
        while s.progress["running"]:
            time.sleep(0.05)
        return s.data["runs"][-1]

    def test_suggestions(self):
        groups = self.by_domain(self.session())
        kinds = {d: g["kind"] for d, g in groups.items()}
        self.assertEqual(kinds, {
            "amazon.fr": "rule", "github.com": "rule", "netflix.com": "rule", "dropbox.com": "rule",
            "reddit.com": "rule", "steampowered.com": "conflict", "google.com": "skipped",
            "live.com": "conflict", "assur-demo.fr": "skipped", "spotify.com": "rule", "linkedin.com": "rule",
        })
        amazon = groups["amazon.fr"]["decision"]["merges"][0]
        self.assertEqual(amazon["keep"], "amz-1")
        self.assertEqual(amazon["name"], "amazon.fr")
        self.assertEqual([u["uri"] for u in amazon["uris"]],
                         ["https://amazon.fr", "androidapp://com.amazon.mShop.android.shopping"])
        self.assertEqual(groups["github.com"]["decision"]["merges"][0]["totpFrom"], "gh-1")
        self.assertEqual(groups["steampowered.com"]["decision"], {"merges": [], "trash": []})
        session = self.session()
        view = session.group_view(groups["steampowered.com"])
        labels = view["passwordLabels"]
        self.assertEqual(labels["st-1"], labels["st-3"])
        self.assertNotEqual(labels["st-1"], labels["st-2"])
        self.assertEqual(view["passwordLengths"]["st-1"], len(session.items["st-1"].password))
        self.assertNotIn("passwordLengths", session.workfile.read_text(encoding="utf-8"))

    def test_apply_with_user_decisions(self):
        s = self.session()
        groups = self.by_domain(s)
        for d in ("amazon.fr", "github.com", "dropbox.com"):
            s.update_group(groups[d]["id"], groups[d]["decision"], "validated")
        steam = groups["steampowered.com"]
        merge = {"include": ["st-1", "st-2"], "name": "steampowered.com", "urisFrom": ["st-1", "st-2"],
                 "usernameFrom": "st-1", "passwordFrom": "st-1", "totpFrom": None, "notesFrom": [], "folderFrom": "st-1"}
        s.update_group(steam["id"], {"merges": [merge], "trash": ["st-3"]}, "validated")
        # st-1 holds the attachment bw cannot move, so the merge is written on it.
        self.assertEqual(s.group(steam["id"])["decision"]["merges"][0]["keep"], "st-1")
        manual = s.create_group(["eb-1", "eb-2"])
        s.update_group(manual, s.group(manual)["decision"], "validated")
        self.assertEqual(s.rename(["bank"]), 1)

        run = self.apply(s, [g["id"] for g in s.groups], backup=True)
        items = self.vault_items()
        trashed = {i for i, v in items.items() if v.get("deletedDate")}
        self.assertEqual(trashed, {"amz-2", "amz-3", "gh-2", "db-2", "st-2", "st-3", "eb-2"})
        self.assertEqual(items["st-1"]["login"]["password"], "demo-pw-steam-old")
        self.assertEqual(items["st-1"]["folderId"], "f-games")
        self.assertEqual(items["amz-1"]["notes"], "demo-note-prime")
        self.assertTrue(items["amz-1"]["favorite"])
        self.assertEqual(items["db-1"]["notes"], "demo-note-recovery\n\n----\n\ndemo-note-old")
        self.assertEqual(items["bank"]["name"], "mybank.co.uk")
        self.assertEqual([u["uri"] for u in items["eb-1"]["login"]["uris"]], ["https://ebay.fr", "https://ebay.com"])
        self.assertEqual(run["counts"]["stale"], 0)
        self.assertEqual(run["counts"]["byYou"], 3)

        stored = (self.dir / "work.json").read_text(encoding="utf-8")
        stored += Path(run["report"]).read_text(encoding="utf-8")
        for secret in demo_vault.SECRETS:
            self.assertNotIn(secret, stored)

        Path(run["report"]).unlink()
        with mock.patch("webbrowser.open") as browser:
            s.open_report(run["id"])
        browser.assert_called_once_with(Path(run["report"]).resolve().as_uri())
        self.assertTrue(Path(run["report"]).is_file())
        with mock.patch("subprocess.Popen") as popen:
            s.open_report(run["id"], "folder")
        self.assertIn(str(Path(run["report"]).resolve().parent), " ".join(popen.call_args.args[0]))

    def test_resume_flags_changed_items(self):
        s = self.session()
        g = self.by_domain(s)["netflix.com"]
        s.update_group(g["id"], g["decision"], "validated")
        items = json.loads(self.vault.read_text(encoding="utf-8"))
        for i in items:
            if i["id"] == "nf-2":
                i["revisionDate"] = "2099-01-01T00:00:00.000Z"
        self.vault.write_text(json.dumps(items), encoding="utf-8")
        self.assertEqual(self.by_domain(self.session())["netflix.com"]["status"], "stale")

    def test_apply_skips_items_changed_after_review(self):
        s = self.session()
        g = self.by_domain(s)["reddit.com"]
        s.update_group(g["id"], g["decision"], "validated")
        items = json.loads(self.vault.read_text(encoding="utf-8"))
        for i in items:
            if i["id"] == "rd-1":
                i["revisionDate"] = "2099-01-01T00:00:00.000Z"
        self.vault.write_text(json.dumps(items), encoding="utf-8")
        run = self.apply(s, [g["id"]])
        self.assertEqual(run["results"][0]["outcome"], "stale")
        self.assertFalse(any(i.get("deletedDate") for i in self.vault_items().values()))

    def test_lost_passkey_stops_the_merge(self):
        os.environ["FAKE_DROP_PASSKEY"] = "1"
        s = self.session()
        g = self.by_domain(s)["google.com"]
        merge = default_merge([s.items[i] for i in g["items"]], g["domain"])
        s.update_group(g["id"], {"merges": [merge], "trash": []}, "validated")
        run = self.apply(s, [g["id"]])
        self.assertEqual(run["results"][0]["outcome"], "failed")
        self.assertFalse(self.vault_items()["goo-2"].get("deletedDate"))

    def test_several_merges_in_one_group(self):
        s = self.session()
        gid = s.create_group(["eb-1", "eb-2", "rd-1", "rd-2"])
        g = s.group(gid)

        def merge(ids):
            return default_merge([s.items[i] for i in ids], "")
        s.update_group(gid, {"merges": [merge(["eb-1", "eb-2"]), merge(["rd-1", "rd-2"])], "trash": []}, "validated")
        run = self.apply(s, [gid])
        self.assertEqual(run["results"][0]["outcome"], "applied")
        self.assertEqual(len(run["results"][0]["afters"]), 2)
        trashed = {i for i, v in self.vault_items().items() if v.get("deletedDate")}
        self.assertEqual(trashed, {"eb-2", "rd-1"})
        self.assertEqual(g["status"], "applied")

    def test_fields_and_attachments_picked_by_login(self):
        s = self.session()
        steam = self.by_domain(s)["steampowered.com"]
        view = s.group_view(s.group(steam["id"]))
        self.assertEqual(view["fieldLabels"], {"st-1": ["A"], "st-2": [], "st-3": []})
        self.assertEqual(s.secret("st-1", "field", 0), "demo-field-steam")
        merge = {"include": ["st-1", "st-3"], "name": "Steam", "urisFrom": ["st-1", "st-3"], "usernameFrom": "st-1",
                 "passwordFrom": "st-1", "totpFrom": None, "notesFrom": ["st-1"], "folderFrom": "st-1",
                 "fieldsFrom": [], "attachmentsFrom": "st-3"}
        s.update_group(steam["id"], {"merges": [merge], "trash": []}, "validated")
        # The attachments kept decide which login bw edits.
        self.assertEqual(s.group(steam["id"])["decision"]["merges"][0]["keep"], "st-3")
        self.apply(s, [steam["id"]])
        items = self.vault_items()
        self.assertIsNone(items["st-3"]["fields"])
        self.assertEqual(items["st-3"]["name"], "Steam")
        self.assertTrue(items["st-1"].get("deletedDate"))

    def test_password_history_keeps_the_passwords_not_kept(self):
        s = self.session()
        steam = self.by_domain(s)["steampowered.com"]
        merge = {"include": ["st-1", "st-2", "st-3"], "name": "Steam", "urisFrom": ["st-1"], "usernameFrom": "st-2",
                 "passwordFrom": "st-2", "totpFrom": None, "notesFrom": [], "folderFrom": "st-1",
                 "fieldsFrom": [], "attachmentsFrom": "st-1"}
        s.update_group(steam["id"], {"merges": [merge], "trash": []}, "validated")
        self.apply(s, [steam["id"]])
        kept = self.vault_items()["st-1"]
        self.assertEqual(kept["login"]["password"], "demo-pw-steam-new")
        self.assertEqual([h["password"] for h in kept["passwordHistory"]], ["demo-pw-steam-old", "demo-pw-steam-2024"])

    def test_attachment_size_without_size_name(self):
        from bwdedupe.vault import size_name
        self.assertEqual(size_name("1000"), "1000 Bytes")
        self.assertEqual(size_name("48213"), "47.08 KB")
        self.assertEqual(size_name(None), "")

    def test_a_login_cannot_be_in_two_merges(self):
        s = self.session()
        gid = s.create_group(["eb-1", "eb-2", "rd-1"])
        merges = [default_merge([s.items[i] for i in ids], "") for ids in (["eb-1", "eb-2"], ["eb-2", "rd-1"])]
        with self.assertRaises(Exception):
            s.update_group(gid, {"merges": merges, "trash": []}, "validated")

    def test_version_1_decisions_are_upgraded(self):
        old = {"action": "merge", "keep": "a", "include": ["a", "b"], "name": "x", "uris": [], "usernameFrom": "a",
               "passwordFrom": "a", "totpFrom": None, "notesFrom": []}
        self.assertEqual(upgrade_decision(old)["merges"][0]["include"], ["a", "b"])
        self.assertEqual(upgrade_decision(dict(old, action="ignore")), {"merges": [], "trash": []})
        self.assertEqual(upgrade_decision(dict(old, action=None)), {"merges": [], "trash": []})

    def test_server_access_control(self):
        s = self.session()
        app = server.App(s, str(self.bw_exe), lock_on_quit=False)
        app.serve(0)
        threading.Thread(target=app.httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{app.port}"

        def status(path, headers=None, data=None):
            req = urllib.request.Request(base + path, data=data, headers=headers or {})
            try:
                with urllib.request.urlopen(req) as res:
                    return res.status
            except urllib.error.HTTPError as err:
                return err.code

        self.assertEqual(status("/api/state"), 401)
        self.assertEqual(status("/api/state", {"X-Token": app.token}), 200)
        self.assertEqual(status("/api/state", {"X-Token": app.token, "Host": f"evil.test:{app.port}"}), 403)
        self.assertEqual(status("/unlock-callback", data=b'{"token":"guess","session":"x"}', headers={"X-Token": app.token}), 404)
        self.assertEqual(status("/../bwdedupe/state.py"), 404)
        with urllib.request.urlopen(base + "/app.js") as res:
            self.assertEqual(res.read().decode("utf-8"), server.script())
        app.httpd.shutdown()
        app.httpd.server_close()

    def test_page_script_is_every_part_in_order(self):
        parts = sorted(p.stem for p in (server.WEB_DIR / "js").glob("*.js"))
        self.assertEqual(sorted(server.SCRIPTS), parts)
        script = server.script()
        self.assertTrue(script.startswith("// UI of the duplicate merger."))
        self.assertIn("function renderGroup(", script)
        self.assertIn(script, window.page())


    def setup_app(self):
        places = server.Places(self.dir / "work.json", self.dir / "reports")
        app = server.App(None, str(self.bw_exe), lock_on_quit=False, places=lambda demo: places)
        return app

    def wait(self, app):
        while app.busy:
            time.sleep(0.05)

    def test_welcome_unlocks_in_a_terminal_window(self):
        app = self.setup_app()
        self.assertEqual(app.setup_view()["step"], "choose")
        app.choose("vault")
        self.assertEqual((app.step, app.setup_view()["email"]), ("vault", "jane@test"))
        with mock.patch.object(unlock, "open_helper_window") as window:
            app.request_unlock()
        address, key, token = window.call_args.args[1:4]
        self.assertTrue(app.setup_view()["unlockPending"])
        app.receive_session(token, "")
        self.assertEqual(app.unlock_error, "unlock cancelled or failed")
        with self.assertRaises(PermissionError):
            app.receive_session(token, "fake-session")

        # The helper sends the session key back over the pipe or socket, and only with the right key.
        with mock.patch.object(unlock, "open_helper_window") as window:
            app.request_unlock()
        self.assertEqual(window.call_args.args[1:3], (address, key))
        token = window.call_args.args[3]
        with self.assertRaises(AuthenticationError), Client(address, authkey=b"guess"):
            pass
        with mock.patch.object(unlock, "prompt_session", return_value="fake-session"), \
                mock.patch("time.sleep"), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(unlock.run_helper(str(self.bw_exe), address, key, token), 0)
        deadline = time.monotonic() + 5
        while app.step != "ready" and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertEqual(app.step, "ready")
        self.assertTrue(app.session.unlocked)
        app.shutdown()

    def test_welcome_unlocks_in_the_page(self):
        app = self.setup_app()
        app.choose("vault")
        app.authenticate("", "wrong")
        self.wait(app)
        self.assertEqual(app.error, "Invalid master password.")
        with mock.patch.dict(os.environ, {vault.PASSWORD_ENV: "leftover"}):
            self.assertNotIn(vault.PASSWORD_ENV, vault.Bw(str(self.bw_exe)).env())
        app.authenticate("", "master")
        self.wait(app)
        self.assertEqual((app.step, app.error), ("ready", ""))
        self.assertTrue(app.session.unlocked)
        app.shutdown()

    def test_welcome_logs_in_with_two_step_code_in_the_page(self):
        with mock.patch.dict(os.environ, {"FAKE_LOGGED_OUT": "1", "FAKE_TWO_FACTOR": "0,1"}):
            app = self.setup_app()
            app.choose("vault")
            with self.assertRaises(SessionError):
                app.authenticate("", "master")
            for args, need in (((), "method"), (("1",), "code"), (("1", "000000"), "code")):
                app.authenticate("jane@test", "master", *args)
                self.wait(app)
                self.assertEqual(app.setup_view()["authNeed"], need)
            self.assertIn("invalid", app.error)
            os.environ.pop("FAKE_LOGGED_OUT")
            app.authenticate("jane@test", "master", "1", "123 456")
            self.wait(app)
        self.assertEqual((app.step, app.error, app.auth_need), ("ready", "", ""))
        app.shutdown()

    def test_new_device_code_falls_back_to_the_terminal(self):
        with mock.patch.dict(os.environ, {"FAKE_LOGGED_OUT": "1", "FAKE_NEW_DEVICE": "1"}):
            app = self.setup_app()
            app.choose("vault")
            app.authenticate("jane@test", "master")
            self.wait(app)
            self.assertEqual(app.auth_need, "code")
            app.authenticate("jane@test", "master", "", "123456")
            self.wait(app)
        self.assertEqual(app.auth_need, "terminal")
        # The terminal window gets the email and password the page took, so bw only asks for the device code.
        with mock.patch.object(unlock, "open_helper_window") as window:
            app.request_unlock("jane@test", "master")
        self.assertEqual(window.call_args.args[4:], ("jane@test", "master"))
        with mock.patch.dict(os.environ, {"FAKE_LOGGED_OUT": "1", vault.PASSWORD_ENV: "master"}):
            self.assertEqual(unlock.prompt_session(str(self.bw_exe), "jane@test"), "fake-session")
        app.choose("back")
        with mock.patch.object(unlock, "open_helper_window") as window:
            app.request_unlock("jane@test", "master")
        self.assertEqual(window.call_args.args[4:], ("", ""))
        self.assertEqual(app.setup_view()["authNeed"], "")

    def test_window_bridge(self):
        app = server.App(self.session(), str(self.bw_exe), lock_on_quit=False)
        bridge = window.Bridge(app)
        self.assertEqual([n for n in dir(bridge) if not n.startswith("_")], ["call"])
        self.assertTrue(bridge.call("GET", "/api/state")["data"]["unlocked"])
        self.assertEqual(bridge.call("GET", "/api/nope")["status"], 404)
        self.assertEqual(bridge.call("POST", "/api/group/update", {})["status"], 400)
        page = window.page()
        self.assertIn("data-window", page)
        self.assertNotIn('src="app.js"', page)
        self.assertIn("function api(", page)

    def test_web_demo(self):
        spec = importlib.util.spec_from_file_location("web_demo", ROOT / "tools" / "web-demo.py")
        web_demo = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(web_demo)
        out = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, out, True)
        web_demo.build(out)
        self.assertIn('src="pyodide/pyodide.js"', (out / "index.html").read_text(encoding="utf-8"))
        self.assertIn("bwdedupe/server.py", json.loads((out / "bwdedupe.json").read_text(encoding="utf-8")))
        # The page's start code, under CPython: threads run inline, the demo answers through the bridge.
        boot = web_demo.BOOT.replace('"/app"', repr(str(ROOT))) + 'print(call("GET", "/api/state", ""))'
        result = subprocess.run([sys.executable, "-c", boot], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stderr)
        state = json.loads(result.stdout)
        self.assertEqual(state["status"], 200)
        self.assertTrue(state["data"]["demo"])

    def test_welcome_sets_the_server_before_login(self):
        os.environ["FAKE_LOGGED_OUT"] = "1"
        self.addCleanup(os.environ.pop, "FAKE_LOGGED_OUT", None)
        app = self.setup_app()
        app.choose("vault")
        self.assertEqual(app.setup_view()["email"], "")
        with self.assertRaises(SessionError):
            app.set_server("own", "vault.example.com")
        app.set_server("eu", "")

    def test_welcome_demo(self):
        app = self.setup_app()
        app.choose("demo")
        self.assertTrue(app.demo and app.session.unlocked)
        self.assertIn("steampowered.com", {g["domain"] for g in app.session.groups})


class DemoTest(unittest.TestCase):
    def test_demo_vault_merges_in_memory(self):
        folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        s = Session(DemoBw(), folder / "work.json", folder / "reports")
        s.open()
        g = next(g for g in s.groups if g["domain"] == "netflix.com")
        s.update_group(g["id"], g["decision"], "validated")
        s.start_apply([g["id"]], True)
        while s.progress["running"]:
            time.sleep(0.05)
        self.assertEqual(s.data["runs"][-1]["counts"]["stale"], 0)
        self.assertTrue(next(i for i in s.bw.vault.items if i["id"] == "nf-2").get("deletedDate"))
        self.assertFalse(any(i.get("deletedDate") for i in demo_vault.ITEMS))

    def test_demo_shows_stale_and_failed_groups(self):
        folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        s = Session(DemoBw(), folder / "work.json", folder / "reports")
        s.open()
        ids = []
        for domain in ("spotify.com", "linkedin.com", "netflix.com"):
            g = next(g for g in s.groups if g["domain"] == domain)
            s.update_group(g["id"], g["decision"], "validated")
            ids.append(g["id"])
        s.start_apply(ids, True)
        while s.progress["running"]:
            time.sleep(0.05)
        status = {g["domain"]: g["status"] for g in s.groups if g["id"] in ids}
        self.assertEqual(status, {"spotify.com": "stale", "linkedin.com": "failed", "netflix.com": "applied"})


def bw_zip(name="bw") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("README.txt", "not this one")
        z.writestr(name, "#!/bin/sh\necho 2026.11.0\n")
    return buf.getvalue()


def release(tag, assets, **extra):
    return {"tag_name": tag, "draft": False, "prerelease": False, **extra,
            "assets": [{"name": n, "browser_download_url": f"https://dl.test/{n}", "size": 42_000_000, **a}
                       for n, a in assets.items()]}


class BwCliTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.archive = bw_zip()
        self.digest = "sha256:" + hashlib.sha256(self.archive).hexdigest()

    def test_platforms(self):
        self.assertEqual(bwcli.asset_platform("win32", "ARM64"), "windows")
        self.assertEqual(bwcli.asset_platform("darwin", "arm64"), "macos-arm64")
        self.assertEqual(bwcli.asset_platform("darwin", "x86_64"), "macos")
        self.assertEqual(bwcli.asset_platform("linux", "aarch64"), "linux-arm64")
        self.assertEqual(bwcli.asset_platform("linux", "x86_64"), "linux")

    def test_pick_release(self):
        releases = [
            release("desktop-v2026.11.1", {"bw-windows-2026.11.1.zip": {"digest": self.digest}}),
            release("cli-v2026.12.0", {"bw-windows-2026.12.0.zip": {"digest": self.digest}}, prerelease=True),
            release("cli-v2026.11.0", {"bw-oss-windows-2026.11.0.zip": {"digest": "sha256:AA"},
                                       "bw-windows-2026.11.0.zip": {"digest": "sha256:BB"},
                                       "bw-linux-2026.11.0.zip": {}}),
            release("cli-v2026.10.0", {"bw-macos-arm64-2026.10.0.zip": {"digest": "sha256:cc"}}),
        ]
        win = bwcli.pick_release(releases, "windows")
        self.assertEqual((win.version, win.url, win.sha256), ("2026.11.0", "https://dl.test/bw-windows-2026.11.0.zip", "bb"))
        self.assertEqual(bwcli.pick_release(releases, "macos-arm64").version, "2026.10.0")
        with self.assertRaises(bwcli.DownloadError):
            bwcli.pick_release(releases, "linux")
        releases[2]["assets"].append({"name": "bw-linux-sha256-2026.11.0.txt", "browser_download_url": "https://dl.test/sum"})
        with mock.patch.object(bwcli, "fetch", return_value=b"DD  bw-linux-2026.11.0.zip\n"):
            self.assertEqual(bwcli.pick_release(releases, "linux").sha256, "dd")

    def test_install_checks_the_hash(self):
        target = self.dir / "cache" / "bw"
        good = bwcli.Release("2026.11.0", "https://dl.test/bw.zip", self.digest[len("sha256:"):], 0)
        with mock.patch.object(bwcli, "fetch", return_value=self.archive):
            with self.assertRaises(bwcli.DownloadError):
                bwcli.install(bwcli.Release("2026.11.0", good.url, "00" * 32, 0), target)
            self.assertFalse(target.exists())
            bwcli.install(good, target)
        self.assertEqual(target.read_text(), "#!/bin/sh\necho 2026.11.0\n")
        self.assertTrue(os.access(target, os.X_OK) or os.name == "nt")
        self.assertEqual(bwcli.version_file(target).read_text(), "2026.11.0")

    def test_resolve_and_download(self):
        cached = self.dir / "bw"
        with mock.patch.object(bwcli, "cached_exe", return_value=cached), \
                mock.patch.object(bwcli.shutil, "which", return_value=None), \
                mock.patch.object(bwcli, "latest_release",
                                  return_value=bwcli.Release("2026.11.0", "u", self.digest[len("sha256:"):], 0)), \
                mock.patch.object(bwcli, "fetch", return_value=self.archive), \
                mock.patch("sys.stdout", io.StringIO()):
            self.assertEqual(bwcli.resolve("/opt/bw"), "/opt/bw")
            self.assertIsNone(bwcli.resolve(None))
            self.assertEqual(bwcli.download(), str(cached))
            self.assertEqual(bwcli.resolve(None), str(cached))


class DataFolderTest(unittest.TestCase):
    def test_double_clicked_executable_keeps_files_next_to_it(self):
        home = Path(tempfile.gettempdir()).resolve()
        exe = home / "tools" / "bw-dedupe"
        with mock.patch.object(Path, "home", return_value=home), mock.patch.object(Path, "cwd", return_value=home), \
                mock.patch.object(sys, "executable", str(exe)):
            self.assertEqual(bw_dedupe.data_folder(), Path())
            with mock.patch.object(sys, "frozen", True, create=True):
                self.assertEqual(bw_dedupe.data_folder(), exe.parent)
        with mock.patch.object(sys, "frozen", True, create=True):
            self.assertEqual(bw_dedupe.data_folder(), Path())

    def test_macos_app_keeps_files_next_to_the_bundle(self):
        folder = Path(tempfile.gettempdir()).resolve() / "tools"
        exe = folder / "Bitwarden duplicate merger.app" / "Contents" / "MacOS" / "bw-dedupe"
        with mock.patch.object(Path, "cwd", return_value=Path(exe.anchor)), mock.patch.object(sys, "executable", str(exe)), \
                mock.patch.object(sys, "frozen", True, create=True):
            self.assertEqual(bw_dedupe.data_folder(), folder)


class UpdateTest(unittest.TestCase):
    def test_newer_release(self):
        def answer(tag):
            return lambda url, timeout: json.dumps({"tag_name": tag, "html_url": "https://evil.test"}).encode()
        self.assertEqual(update.newer_release("1.0.0", answer("v1.2.0")),
                         {"version": "1.2.0", "url": f"https://github.com/{update.REPO}/releases/tag/v1.2.0"})
        for tag in ("v1.0.0", "v0.9", "nightly", "v1.2.0<script>"):
            self.assertIsNone(update.newer_release("1.0.0", answer(tag)), tag)

        def offline(url, timeout):
            raise OSError("no network")
        self.assertIsNone(update.newer_release("1.0.0", offline))
        self.assertIsNone(update.newer_release("1.0.0", lambda url, timeout: b"not json"))


class PslTest(unittest.TestCase):
    def test_domains(self):
        cases = {
            "login.amazon.fr": "amazon.fr", "www.amazon.co.uk": "amazon.co.uk",
            "alice.github.io": "alice.github.io", "github.io": None, "192.168.1.1": None, "::1": None,
            "localhost": None, "router.lan": None, "a.b.www.ck": "www.ck", "x.y.ck": "x.y.ck",
            "www.münchen.de": "münchen.de", "shop.xn--mnchen-3ya.de": "münchen.de",
        }
        for host, expected in cases.items():
            self.assertEqual(registrable_domain(host), expected, host)


if __name__ == "__main__":
    unittest.main()
