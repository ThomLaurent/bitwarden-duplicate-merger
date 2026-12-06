#!/usr/bin/env python3
"""Stand-in for the `bw` CLI, backed by a JSON file, for tests.

FAKE_VAULT: path of the JSON vault (list of items). The master password is "master",
the session key "fake-session". FAKE_DROP_PASSKEY=1 makes `edit` lose passkeys.
FAKE_LOGGED_OUT=1 starts logged out. FAKE_TWO_FACTOR lists the two-step login methods (0 app, 1 email),
whose code is "123456". FAKE_NEW_DEVICE=1 asks for a new device code, which bw only takes at its prompt.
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
        opt = lambda name: args[args.index(name) + 1] if name in args else None  # noqa: E731
        if opt("--passwordenv"):
            password = os.environ.get(opt("--passwordenv"), "")
        else:
            sys.stderr.write("? Master password: [input is hidden] ")
            sys.stderr.flush()
            password = sys.stdin.readline().strip()
        if password != "master":
            sys.exit("Invalid master password." if cmd == "unlock" else "Username or password is incorrect. Try again.")
        methods = [m for m in os.environ.get("FAKE_TWO_FACTOR", "").split(",") if m]
        if cmd == "login" and methods:
            if opt("--method") is None and len(methods) > 1:
                sys.exit("Login failed. No provider selected.")
            if not opt("--code"):
                sys.exit("Code is required.")
            if opt("--code") != "123456":
                sys.exit("Two-step token is invalid. Try again.")
        elif cmd == "login" and os.environ.get("FAKE_NEW_DEVICE"):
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
