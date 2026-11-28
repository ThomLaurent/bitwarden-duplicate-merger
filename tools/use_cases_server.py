"""Demo server for docs/USE_CASES.md: the demo vault plus items for the cases it lacks.

Usage: python tools/use_cases_server.py <folder> <port>
Writing an item id to <folder>/touch edits that item in the vault, as if changed on another device.
`bw edit` fails for ln-1, to show a failed group.
"""
import copy, sys, threading, time, datetime
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from bwdedupe import demo
from bwdedupe.demo import DemoBw, DemoVault, JANE
from bwdedupe.server import App
from bwdedupe.state import Session
from bwdedupe.vault import BwError

EXTRA = [
    # same site, same password, different usernames: two accounts, never grouped
    demo.login("tw-1", "Twitch", "jane_plays", "demo-pw-twitch", ["https://www.twitch.tv/login"], "2024-04-04"),
    demo.login("tw-2", "Twitch alt", "jane_streams", "demo-pw-twitch", ["https://twitch.tv"], "2023-04-04"),
    # same login, different TOTP keys
    demo.login("ms-1", "Microsoft", JANE, "demo-pw-ms", ["https://login.live.com"], "2025-06-01", totp="demo-totp-ms-new"),
    demo.login("ms-2", "Outlook", JANE, "demo-pw-ms", ["https://outlook.live.com"], "2022-06-01", totp="demo-totp-ms-old"),
    # attachments on several items
    demo.login("ins-1", "Insurance", JANE, "demo-pw-ins", ["https://espace.assur-demo.fr"], "2024-09-09",
               attachments=[{"id": "a1", "fileName": "contract.pdf", "size": "1000"}]),
    demo.login("ins-2", "Insurance (old)", JANE, "demo-pw-ins", ["https://www.assur-demo.fr"], "2021-09-09",
               attachments=[{"id": "a2", "fileName": "card.jpg", "size": "1000"}]),
    # edited elsewhere after review
    demo.login("sp-1", "Spotify", JANE, "demo-pw-spotify", ["https://accounts.spotify.com"], "2024-02-02"),
    demo.login("sp-2", "spotify.com", JANE, "demo-pw-spotify", ["https://spotify.com"], "2020-02-02"),
    # bw edit fails
    demo.login("ln-1", "LinkedIn", JANE, "demo-pw-linkedin", ["https://www.linkedin.com/login"], "2024-07-07"),
    demo.login("ln-2", "linkedin.com", JANE, "demo-pw-linkedin", ["https://linkedin.com"], "2019-07-07"),
    # single item with a messy name, for the rename
    demo.login("wiki", "my wiki account!!", "jane", "demo-pw-wiki", ["https://en.wikipedia.org/w/index.php?title=Special:UserLogin"], "2023-03-03"),
]

class Bw(DemoBw):
    def __init__(self):
        super().__init__()
        self.vault = DemoVault(copy.deepcopy(demo.ITEMS) + EXTRA)
    def run(self, *args, stdin=None):
        if args[0] == "edit" and args[2] == "ln-1":
            raise BwError("bw edit item ln-1: Something went wrong. (simulated server error)")
        return super().run(*args, stdin=stdin)

folder = Path(sys.argv[1]); folder.mkdir(parents=True, exist_ok=True)
bw = Bw()
session = Session(bw, folder / "bw-dedupe-session.json", folder / "reports")
session.open()
app = App(session, "", demo=True, lock_on_quit=False)
app.serve(int(sys.argv[2]))
trigger = folder / "touch"
def watch():
    while True:
        if trigger.exists():
            item_id = trigger.read_text().strip(); trigger.unlink()
            for i in bw.vault.items:
                if i["id"] == item_id:
                    i["revisionDate"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
                    i["name"] = i["name"] + " (edited on phone)"
        time.sleep(0.2)
threading.Thread(target=watch, daemon=True).start()
print(app.url, flush=True)
app.httpd.serve_forever()
