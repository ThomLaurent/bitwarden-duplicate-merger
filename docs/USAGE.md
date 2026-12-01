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

A page opens in your browser and guides each step; nothing is asked in the terminal.

1. **Demo data or your vault.** The page always asks first, unless the tool was started with `--demo`.
2. **Bitwarden CLI.** When `bw` is not found, the page offers to download it (see [Bitwarden CLI](#bitwarden-cli)).
3. **Log in or unlock.** Logged out: pick where your account is (bitwarden.com by default, bitwarden.eu, or your own server: the tool runs `bw config server`), then type your email and master password. When Bitwarden asks for a two-step login code, the page shows a method (authenticator app, email, YubiKey) and a code field; with email, log in once without a code so that Bitwarden sends it. Logged in but locked: the master password only.

The master password goes from the page to `bw login` or `bw unlock` through an environment variable of that one `bw` process (`--passwordenv`), never on a command line, in a file or in a log. The tool keeps only the session key.

For a check the page cannot handle (a new device code, for example), **Do it in a terminal window** runs `bw` in a terminal window and sends the session key back to the tool. If `BW_SESSION` holds a valid session key, choosing your vault opens it directly.

The Windows executable has no console window: quit from the page (power button), or close the page and the tool stops by itself after 15 minutes. On macOS and Linux, the terminal window that starts with the tool can also stop it with `Ctrl+C`.

- Run it again from the same folder to resume: decisions are stored in `bw-dedupe-session.json`, reports in `bw-dedupe-reports`. Both go to the current folder, except when the executable starts in your home folder (double-click on macOS and most Linux desktops): then they go next to the executable.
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

The demo vault holds every case in [USE_CASES.md](USE_CASES.md). It also plays two events: after the first sync, one Spotify item is changed as if on another device (the group turns stale at the next sync or apply), and `bw edit` always fails on the LinkedIn item (the group turns failed).

## Review

<img src="screenshots/review-rule.png" alt="Review of a group the rule can merge: three Amazon logins merged into one" width="900">

The list on the left holds the groups, with an icon for their state: merge suggested, needs your choice (the logins differ), left alone by the rule, validated, applied. Hover the icon for its meaning. The filters keep the groups to review, validated or applied. The button next to the search folds the list into a narrow column of icons.

Each group lists its logins in a table, newest first. Logins outside any merge are left untouched: validating a group where nothing is chosen changes nothing, and the rule no longer suggests these logins.

- **Merge** (the arrows button) on a login: check the other logins or merges to add, then click **Done**, press `Enter`, or click outside the table. You can also drag a whole row onto another login or merge; the result shows before you drop it, and dropping a merged login outside the table takes it out. A short horizontal drag scrolls the table instead. A group can hold several merges, for example two separate accounts on the same site.
- A merge is shown as one line, the merged login, with the logins it absorbs below it. Its name is the name of its first login; edit it in place. **✕** on an absorbed login takes it out of the merge.
- Where the absorbed logins differ, click the value to keep: a check marks it, and values not kept are dimmed. Username, password, TOTP key, folder and attachments come from one login; web addresses, notes and custom fields can be kept from several. Unchecking a folder or TOTP key keeps none.
- Passwords and TOTP keys stay hidden. Click one, then **Show**, to show all of them in the group; click again to hide them. Their color tells which logins hold the same value. Notes and custom fields open in a small window when clicked. Attachments show their name and size only: opening them would make `bw` write the file to disk.
- **Trash** on a login outside any merge sends it to the Bitwarden trash, for an account you no longer use.
- A cut value shows in full when you hover it. Columns with no value in the group are hidden; wide tables scroll sideways with the first columns kept in place.
- **Undo** (or `Ctrl+Z`) reverts the last change to the group.
- The sun and moon button switches between the light and dark themes.

The tool edits one login per merge and sends the others to the trash. It edits the login with a passkey if there is one (attachments then stay on it), otherwise the login whose attachments you keep, otherwise the most recently modified. Favorite and master password re-prompt are merged automatically.

Other actions:
- **All logins** tab: select logins to group them by hand (for example `amazon.fr` and `amazon.com`), or rename them after their domain.
- Shortcuts: `J` / `K` next / previous group, `V` validate and go to the next one, `/` search, `Ctrl+Z` undo, `Enter` or `Esc` to end a merge, `Esc` to close a note.

## Apply

**Apply** applies the validated groups only, so you can apply a few groups, check the result in Bitwarden, then continue. Before each group, the tool syncs with Bitwarden and checks that none of its items changed since your review. Changed groups are skipped, listed in the report and come back to review.

An encrypted backup (`bw export --format encrypted_json`) is made first unless you uncheck it. Some `bw` versions ask for the master password again for it: they can only do so when the tool runs in a terminal. Without one, the run stops before changing anything and says so; start the tool from a terminal, or apply without the backup.

## Reports

Each run writes `bw-dedupe-reports/bw-dedupe-report-<date>.html`, which opens without the tool. The **History** tab reopens them. A report shows:
- what differs from the rule: groups you created, resolved or changed, with your decisions;
- what was not applied (item changed in the vault, `bw` error);
- the merges applied as suggested;
- the `bw restore item <id>` commands to bring trashed items back.

## Options

| Option | Effect |
|---|---|
| `--workfile <path>` | Work file holding your decisions. Default: `bw-dedupe-session.json`. |
| `--reports <path>` | Folder for reports and backups. Default: `bw-dedupe-reports`. |
| `--port <n>` | Local port. Default: random. |
| `--no-browser` | Does not open the browser; open the printed link yourself. |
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
| Login fails with a check the page does not offer | Use **Do it in a terminal window**, or run `bw login` yourself, then start the tool again. |
| No terminal window opens | Run `bw unlock`, set `BW_SESSION` and start the tool again. |
| The backup fails without a terminal | Start the tool from a terminal, or uncheck the backup. |
| macOS: "cannot be opened" or "Apple could not verify" | The executable is not signed. System Settings, Privacy & Security, "Open Anyway". Or in a terminal: `xattr -d com.apple.quarantine bw-dedupe-macos-arm64`. |
| Windows SmartScreen warning | The executable is not signed. "More info", then "Run anyway", or run from source. |
| Linux: `GLIBC_x.y not found` | Your distribution is older than the build machine: run from source. |
| A group says "changed in vault" | An item was edited elsewhere since your review. Review it again. |
