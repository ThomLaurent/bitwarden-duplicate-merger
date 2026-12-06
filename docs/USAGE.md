# Usage guide

Every situation, with screenshots and diagrams: [use cases](USE_CASES.md).

## Start

Step-by-step instructions for Windows, macOS and Linux are in the [README](../README.md#quick-start).

Standalone executable: double-click it, or run it from a terminal:

```bash
./bw-dedupe-linux-x64
```

From source (Python 3.10 or later, no package to install):

```bash
python bw_dedupe.py
```

The tool opens in its own window and guides each step. Only the master password is typed elsewhere, in a terminal window.

The window uses the system web engine through pywebview, bundled in the Windows and macOS executables: Microsoft Edge WebView2 on Windows, WebKit on macOS. The tool uses your browser instead when pywebview is missing (Linux executable, run from source without it installed), when the web engine fails to start, or with `--browser`.

In its window, the page calls the tool directly through pywebview: no web server, no open port. In the browser, the tool runs a web server on `127.0.0.1`, protected by a random token in the link it opens. From source, `pip install pywebview` gives the window (on Linux it also needs GTK or Qt, see the pywebview documentation).

1. **Demo data or your vault.** The page always asks first, unless the tool was started with `--demo`.
2. **Bitwarden CLI.** When `bw` is not found, the page offers to download it (see [Bitwarden CLI](#bitwarden-cli)).
3. **Log in or unlock.** Logged out: pick where your account is in the page (bitwarden.com by default, bitwarden.eu, or your own server: the tool runs `bw config server`). Then choose where to type your master password:
   - **Type it here** (default): type your email (when logged out) and master password in the page, which has a button to show the password, and paste works. The tool runs `bw login` or `bw unlock` with `--passwordenv`: the password goes to `bw` through that process's environment only, never to disk, a log or a command line, and the tool forgets it once the vault is open. In a web browser, extensions allowed on the page could read it: the tool's own window has none. When your account uses two-step login, the page then asks for the code only, and first for the method when you have several; the back arrow returns to the email and password (authenticator app, email, YubiKey OTP; the CLI supports neither security keys nor Duo). The CLI takes the code of a new device check at its own prompt only: when Bitwarden asks for one, the page opens a terminal window with your email and password already given (on Windows; macOS and some Linux terminals do not pass them on, and `bw` asks for the password again), where you type the code.
   - **Type it in a terminal window**: as safe as using `bw` yourself. **Open terminal** opens a terminal window running `bw login` or `bw unlock`. Bitwarden asks there for your email, master password, two-step login code and any new device check. Only `bw` reads what you type in that window: the tool never receives the master password. The terminal window sends the session key back to the tool through a named pipe (Windows) or a Unix socket (macOS, Linux), never a network port, with a random key that both sides check. The terminal window then closes.

   The page remembers your choice. Either way, the tool keeps the session key in memory only.

If `BW_SESSION` holds a valid session key, choosing your vault opens it directly.

Close the window or use the power button to quit. While changes are being applied, closing the window is refused until the end.

In the browser, the Windows executable has no console window: quit from the page (power button), or close the page and the tool stops by itself about 3 minutes later (the open page pings it every 50 seconds). When started from a terminal, `Ctrl+C` also stops it.

At launch, the tool asks GitHub for the latest release of this tool. When it is newer, a **Version x.y.z available** link opens the release page in your browser. Nothing is downloaded or installed. `--no-update-check` turns this off.

- Run it again from the same folder to resume: decisions are stored in `bw-dedupe-session.json`, reports in `bw-dedupe-reports`. Both go to the current folder, except when the executable starts in your home folder or at the root of the disk (double-click on macOS and most Linux desktops): then they go next to the executable, or next to the app on macOS.
- The vault is locked when you quit, unless `BW_SESSION` was already set or `--keep-unlocked` is passed.
- Self-hosted servers: not tested, but the tool only uses standard `bw` commands.

### Bitwarden CLI

The tool looks for `bw` in this order: `--bw <path>`, your `PATH`, then a copy it downloaded earlier. When none is found, the page offers to download one:

- from the newest stable `cli-v*` release of [bitwarden/clients](https://github.com/bitwarden/clients/releases) on GitHub, for your system;
- checked against the SHA-256 that GitHub publishes for the file, or Bitwarden's own checksum file. Nothing is saved when they differ;
- saved to `%LOCALAPPDATA%\bw-dedupe` (Windows), `~/Library/Caches/bw-dedupe` (macOS) or `~/.cache/bw-dedupe` (Linux).

Once a month, the tool checks for a newer release and updates that copy the same way. If the check fails, it keeps the current copy. A `bw` you installed yourself is never updated. Delete the folder to remove the downloaded copy.

### Demo

`--demo`, or **Try it on demo data** on the first page, starts the tool on a made-up vault, without `bw` or a Bitwarden account: to see how it works, or to audit it. Merges change the demo vault in memory only, and the work file and reports go to a temporary folder.

The same demo runs in a browser, nothing to install: https://thomlaurent.github.io/bitwarden-duplicate-merger/. It is the tool's own code, run by Pyodide (Python compiled to WebAssembly), built by `tools/web-demo.py` and published by the `pages` workflow when `main` changes. There, background steps run inline (no progress while applying), **Show the file in its folder** and **Quit** are hidden, and **Open in the browser** opens the report in a new tab.

The demo vault holds every case in [USE_CASES.md](USE_CASES.md). It also plays two events: after the first sync, one Spotify item is changed as if on another device (the group turns stale at the next sync or apply), and `bw edit` always fails on the LinkedIn item (the group turns failed).

## Review

<img src="screenshots/review-rule.png" alt="Review of a group the rule can merge: three Amazon logins merged into one" width="900">

The list on the left holds the groups. A badge marks validated (green) and applied (blue, sent to the vault) groups, and an icon the groups changed in the vault or failed; hover it for its meaning. What the tool suggests (merge suggested, needs your choice, no suggestion, with the reason) shows at the top of the group. The filter icons match the badges. The list shows all groups by default; the filters keep the groups to review, validated or applied. Groups keep their place when validated or applied, only stale and failed groups move to the top. The selected group is highlighted with a bar on its left. The button next to the search folds the list into a narrow column of icons.

Each group lists its logins in a table, newest first. Logins outside any merge are left untouched: validating a group where nothing is chosen changes nothing, and the rule no longer suggests these logins.

- **Merge** (the arrows button) on a login: check the other logins or merges to add, then click **Done**, press `Enter`, or click outside the table. You can also drag a whole row onto another login or merge; the result shows before you drop it, and dropping a merged login outside the table takes it out. A short horizontal drag scrolls the table instead. A group can hold several merges, for example two separate accounts on the same site.
- A merge is shown as one line, the merged login, with the logins it absorbs below it. Its name is the name of its first login; edit it in place. **✕** on an absorbed login takes it out of the merge.
- Where the absorbed logins differ, click the value to keep: a check marks it, and values not kept are dimmed. Username, password, TOTP key, folder and attachments come from one login; web addresses, notes and custom fields can be kept from several. Web addresses offer a choice only when the logins are on different domains: the merged login gets one base domain URI per domain, so `www.` and `espace.` of the same site give the same result. Hovering the merged web address lists what it gets and how many addresses the logins had. Unchecking a folder or TOTP key keeps none.
- Passwords and TOTP keys stay hidden, as one dot per character so they keep their width when shown. Click one, then **Show**, to show all of them in the group; click again to hide them. Their color tells which logins hold the same value. Merged notes show the color of each note they come from, in slices; past four, a rainbow, whose tooltip lists the logins. Notes, custom fields and attachments open in a small window beside their column when clicked, so the same column on the other logins stays clickable; a click elsewhere closes it. Attachments show their name and size only: opening them would make `bw` write the file to disk.
- **Trash** on a login outside any merge sends it to the Bitwarden trash, for an account you no longer use.
- A cut value shows in full, over the cell, when the mouse rests on it. Tooltips wait a moment the first time, then follow at once from one button to the next. Columns with no value in the group are hidden; wide tables scroll sideways with the first columns kept in place.
- **Undo** (or `Ctrl+Z`) reverts the last change to the group.
- The sun and moon button switches between the light and dark themes.

The tool edits one login per merge and sends the others to the trash. It edits the login with a passkey if there is one (attachments then stay on it), otherwise the login whose attachments you keep, otherwise the most recently modified. Favorite and master password re-prompt are merged automatically. So is the password history: the merged login's history gets the passwords not kept and the history of every login, newest first.

Other actions:
- **All logins** tab: select logins to group them by hand (for example `amazon.fr` and `amazon.com`), or rename them after their domain.
- Shortcuts: `J` / `K` next / previous group, `V` validate and go to the next group to review, `/` search, `Ctrl+Z` undo, `Enter` or `Esc` to end a merge, `Esc` to close a note or a dialog.

## Apply

**Apply** applies the validated groups only, so you can apply a few groups, check the result in Bitwarden, then continue. Before each group, the tool syncs with Bitwarden and checks that none of its items changed since your review. Changed groups are skipped, listed in the report and come back to review.

An encrypted backup (`bw export --format encrypted_json`) is made first unless you uncheck it. Some `bw` versions ask for the master password again for it: they can only do so when the tool runs in a terminal. Without one, the run stops before changing anything and says so; start the tool from a terminal, or apply without the backup.

## Reports

Each run writes `bw-dedupe-reports/bw-dedupe-report-<date>.html`, which opens without the tool. The tool shows the report in its window, and the **History** tab reopens them. Above the report, the folder button shows the file in its folder, and the other button opens it in the browser, to print it or keep it in a tab. A report shows:
- what differs from the suggestions: groups you created, resolved or changed, with your decisions;
- what was not applied (item changed in the vault, `bw` error);
- the merges applied as suggested;
- the `bw restore item <id>` commands to bring trashed items back.

## Options

| Option | Effect |
|---|---|
| `--workfile <path>` | Work file holding your decisions. Default: `bw-dedupe-session.json`. |
| `--reports <path>` | Folder for reports and backups. Default: `bw-dedupe-reports`. |
| `--port <n>` | Local port in the browser. Default: random. |
| `--no-browser` | Opens neither a window nor the browser; open the printed link yourself. |
| `--browser` | Uses the browser even when a window is available. |
| `--no-update-check` | Does not look for a newer release of this tool at launch. |
| `--keep-unlocked` | Does not lock the vault when quitting. |
| `--bw <path>` | Path of the `bw` executable. Default: found in `PATH`, or downloaded (see [Bitwarden CLI](#bitwarden-cli)). |
| `--demo` | Made-up vault, no `bw` or account needed (see [Demo](#demo)). |

## Rule

Two logins are suggested as duplicates when they have:
- the same registrable domain: `login.amazon.fr` and `www.amazon.fr/ap/signin` both give `amazon.fr`. Private suffixes are respected: `alice.github.io` and `bob.github.io` stay separate;
- the same username, ignoring surrounding whitespace and case.

Suggested merge:
- **Kept item**: the one with a passkey, otherwise the one with attachments, otherwise the most recently modified.
- **Name**: the domain, for example `amazon.fr`. Bitwarden already shows the username next to it.
- **URIs**: a single `https://<domain>` URI with "base domain" match detection, plus app URIs (`androidapp://`, etc.). `http` is kept only if all the original URIs used `http`.
- **Taken from the others**: distinct notes (separated by `----`), custom fields, TOTP key if the kept item has none.

The rule does not decide, and leaves the group to you, when:

| Case | Why |
|---|---|
| Different passwords | One may be outdated. |
| Different TOTP keys | Same. |
| A passkey in the group | Passkeys cannot be moved; the tool checks the kept item still has its passkey after the edit and deletes nothing otherwise. |
| Attachments on several items | The CLI cannot move an attachment. |

Never suggested: items with several domains, organization items, items without a usable web URI (app only, IP, `localhost`). The first and last can still be grouped by hand.

## Undo

- **Trashed items**: restore them from the Bitwarden trash within 30 days, or with the commands in the report.
- **Full rollback**, including kept items: re-import the encrypted backup. It can only be imported into the same account. Delete it once you have checked the result.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Download failed` | No access to GitHub (proxy, firewall), or the file did not match its SHA-256. Install the [Bitwarden CLI](https://bitwarden.com/help/cli/) yourself, or pass `--bw <path>`. |
| No terminal window opens | Run `bw unlock`, set `BW_SESSION` and start the tool again. |
| The backup fails without a terminal | Start the tool from a terminal, or uncheck the backup. |
| macOS: "cannot be opened" or "Apple could not verify" | The executable is not signed. System Settings, Privacy & Security, "Open Anyway". Or in a terminal: `xattr -d com.apple.quarantine bw-dedupe-macos-arm64`. |
| Windows SmartScreen warning | The executable is not signed. "More info", then "Run anyway", or run from source. |
| Linux: `GLIBC_x.y not found` | Your distribution is older than the build machine: run from source. |
| A group says "changed in vault" | An item was edited elsewhere since your review. Review it again. |
