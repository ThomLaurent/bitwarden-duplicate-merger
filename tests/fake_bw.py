#!/usr/bin/env python3
"""Stand-in for the `bw` CLI, backed by a JSON file, for tests.

FAKE_VAULT: path of the JSON vault (list of items). The master password is "master",
the session key "fake-session". FAKE_DROP_PASSKEY=1 makes `edit` lose passkeys.
FAKE_LOGGED_OUT=1 starts logged out; FAKE_TWO_STEP=1 makes `login` ask for a two-step code ("123456").
"""

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from bwdedupe.demo import DemoVault  # noqa: E402

VAULT = os.environ["FAKE_VAULT"]
SESSION = "fake-session"


def main(args):
    args = [a for a in args if a != "--nointeraction"]
    unlocked = os.environ.get("BW_SESSION") == SESSION
    cmd = args[0]
    if cmd == "status":
        state = "unauthenticated" if os.environ.get("FAKE_LOGGED_OUT") else "unlocked" if unlocked else "locked"
        print(json.dumps({"status": state, "userId": "user-1", "userEmail": None if state == "unauthenticated" else "jane@test"}))
    elif cmd == "config":
        print("Saved setting `config`.")
    elif cmd in ("unlock", "login"):
        if "--passwordenv" in args:
            password = os.environ.get(args[args.index("--passwordenv") + 1], "")
        else:
            sys.stderr.write("? Master password: [input is hidden] ")
            sys.stderr.flush()
            password = sys.stdin.readline().strip()
        if password != "master":
            sys.exit("Invalid master password.")
        if cmd == "login" and os.environ.get("FAKE_TWO_STEP") and "123456" not in args:
            sys.exit("Code is required.")
        print(SESSION)
    elif not unlocked:
        sys.exit("Vault is locked.")
    else:
        with open(VAULT, encoding="utf-8") as f:
            vault = DemoVault(json.load(f), drop_passkeys=bool(os.environ.get("FAKE_DROP_PASSKEY")))
        try:
            out = vault.handle(args, sys.stdin.read() if cmd == "edit" else None)
        except ValueError as err:
            sys.exit(str(err))
        with open(VAULT, "w", encoding="utf-8") as f:
            json.dump(vault.items, f, indent=1)
        print(out)


if __name__ == "__main__":
    main(sys.argv[1:])
