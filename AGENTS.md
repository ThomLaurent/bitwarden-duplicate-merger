# AGENTS.md

Guide for AI coding assistants and contributors. Read this before changing code.

## What the tool does

Local web UI to review and merge duplicate Bitwarden logins through the official `bw` CLI.
User-facing docs: `README.md` (pitch, quick start) and `docs/USAGE.md` (full behavior).

## Layout

| Path | Role |
|---|---|
| `bw_dedupe.py` | Entry point: arguments, opens the window, or starts the server and opens the browser, quits when idle in the browser without a console. |
| `bwdedupe/window.py` | The page in a pywebview window (system web engine), calling `App.handle` through pywebview's bridge, without the server; the browser is the fallback. |
| `bwdedupe/update.py` | Looks for a newer release of this tool at launch, to show a link. Downloads nothing. |
| `bwdedupe/bwcli.py` | Finds `bw`, or downloads the official build from Bitwarden's GitHub releases (SHA-256 checked). |
| `bwdedupe/demo.py` | Made-up vault and in-process `bw` stand-in for `--demo`, shared with the tests. |
| `bwdedupe/vault.py` | `Bw` wrapper around the `bw` CLI, `Login` parsing, non-secret item summaries. |
| `bwdedupe/psl.py` + `public_suffix_list.dat` | Registrable domain lookup with the bundled Public Suffix List. |
| `bwdedupe/rules.py` | Duplicate rule, default decisions, `build_payload` for `bw edit`, `describe_differences` for the report. |
| `bwdedupe/state.py` | `Session`: work file, reconciliation with the vault, UI edits, apply runs. |
| `bwdedupe/report.py` | Final HTML report of a run. |
| `bwdedupe/server.py` | JSON API used by the UI (`App.handle`), start steps (demo or vault, bw download, server), and the HTTP server on 127.0.0.1 with token auth for the browser. |
| `bwdedupe/unlock.py` | Login or unlock in a terminal window, where `bw` reads the master password, then sends the session key back over `multiprocessing.connection` (named pipe or Unix socket, authenticated). |
| `bwdedupe/web/` | UI: vanilla JS, no build step, no external resource. The script is split by screen in `web/js/`; `server.script()` puts the parts end to end, in the order of `server.SCRIPTS`, as one module served as `app.js` (inline in the window). A new part goes in that list. |
| `tests/` | `unittest` suite, `fake_bw.py` (stand-in CLI over a JSON file), `demo_vault.py` (writes the demo vault to a file). |
| `docs/translations/` | Translated READMEs. |
| `tools/screenshots.cjs` | Regenerates `docs/screenshots/` with Playwright. |
| `tools/use-cases.cjs` | Regenerates the screenshots of `docs/USE_CASES.md` from the demo. |
| `tools/web-demo.py` | Builds the browser demo: the window's page plus the tool's code run by Pyodide, on the demo vault. `tools/web-demo-check.cjs` smoke-tests it. |
| `packaging/bw-dedupe.spec` | PyInstaller spec for the standalone executables (an app bundle on macOS). |
| `packaging/requirements-*.txt` | pywebview and its dependencies for the Windows and macOS builds, pinned with hashes (`uv pip compile --generate-hashes`). |
| `.github/workflows/` | `tests.yml` (CI), `release.yml` (executables on `v*` tags, with build attestations), `pages.yml` (browser demo on GitHub Pages when `main` changes; Pyodide comes from npm, SHA-256 checked, and is served from the same site). |

## Data model

- A **group** (in the work file) has `items` (ids), `revisions` (id to `revisionDate` at review time), `suggestion` and `decision` (same shape), `kind` (`rule`, `conflict`, `skipped`, `manual`, `rename`) and `status` (`todo`, `validated`, `stale`, `failed`, `applied`).
- A **decision**: `merges` and `trash` (item ids). A merge has `keep`, `include`, `name`, `urisFrom` and `uris`, `usernameFrom`, `passwordFrom`, `totpFrom`, `notesFrom`, `folderFrom`, `fieldsFrom`, `attachmentsFrom`; the UI adds `uid` and `nameOf`. Secrets are referenced by the item they come from, never copied.
- `released`: item ids the user took out; the rule no longer suggests them.
- `runs`: one record per apply, rendered by `report.render`.

## Invariants (do not break)

1. No secret (master password, password, TOTP, field value, note content, passkey, session key) is written to disk, logged, printed, or put on a command line. The master password is typed either in the page, then handed to `bw` through `--passwordenv` (the variable is set for that `bw` process only and the tool keeps no reference once the vault is open), or in a terminal window where `bw` alone reads it (`unlock.py`) and the tool only gets the session key back: that mode must stay exactly as safe as using `bw` by hand. The one bridge between them: when `bw` needs a new device code, which it takes at its own prompt only, the page's email and password go to the terminal window through its environment. The work file and reports hold ids, names, usernames, URIs, dates and decisions only. `/api/secret` is the only way the UI reads a secret, on explicit click. Attachments are never opened (`bw` would write them to disk).
2. Payloads go to `bw edit` as base64 on stdin. The session key goes to `bw` through the `BW_SESSION` environment variable.
3. Before applying a group, compare each item's `revisionDate` with `group["revisions"]`. Any difference: skip the group, mark it `stale`.
4. Edit the kept item first; delete (trash) the others only if the edit succeeded and kept passkeys survived.
5. In the window, no server and no port: the page calls the API through pywebview's bridge, which exposes `Bridge.call` only. In the browser, the server binds 127.0.0.1, checks the `Host` header and the `X-Token` header, and does not log requests. The terminal window answers over a named pipe or Unix socket with an authentication key, never a port.
6. Standard library only, Python 3.10+, with one exception: pywebview, optional, pinned with hashes in `packaging/requirements-<os>.txt` and bundled in the Windows and macOS executables. Without it the tool uses the browser. Do not add other dependencies: the tool must keep working years after download.
7. UI code renders vault values with `textContent` (the `h()` helper), never `innerHTML`.
8. No network access besides `bw`, except `bwcli.py`: it downloads `bw` from Bitwarden's GitHub releases only (asking first, then a monthly update) and checks the SHA-256 before saving it. And `update.py`: one request at launch to this repository's latest release, to show a link; it never downloads or runs anything.

## Commands

```bash
python -m unittest discover -s tests -v          # tests, no network, fake bw
python bw_dedupe.py --demo                        # made-up vault, in memory
python tests/demo_vault.py /tmp/demo.json         # same vault in a file, to test the unlock flow
FAKE_VAULT=/tmp/demo.json python bw_dedupe.py --bw ./tests/fake_bw.py   # master password: master
pyinstaller --distpath dist packaging/bw-dedupe.spec   # standalone executable (Windows, macOS: install packaging/requirements-<os>.txt first)
```

Test an executable without a release: Actions, `release`, Run workflow. It builds the three executables and attaches them to the run, without publishing anything. Or build for your own system with `pip install pyinstaller==6.11.1` and the `pyinstaller` command above.

Release: set `__version__` in `bwdedupe/__init__.py`, then push the matching `v*` tag; the workflow fails when they differ. The update notice compares the latest release tag with this version.

Screenshots: a release refreshes `docs/screenshots/` and commits them to `main`. By hand: start the tool with `--demo --no-browser`, then `node tools/screenshots.cjs <printed url> docs/screenshots` (needs `playwright`). The demo badge is hidden in screenshots.

Use cases (`docs/USE_CASES.md`): start the tool with `--demo --no-browser`, then `node tools/use-cases.cjs <printed url> <png dir>`, and convert the PNGs to WebP at 75% into `docs/use-cases/`.

Browser demo: `python tools/web-demo.py site`, put Pyodide's `pyodide.js`, `pyodide.asm.js`, `pyodide.asm.wasm`, `python_stdlib.zip` and `pyodide-lock.json` in `site/pyodide/` (version in `pages.yml`), serve `site` and open it. Code the demo runs must not need threads (they run inline) nor `ssl`.

Refresh the Public Suffix List: download https://publicsuffix.org/list/public_suffix_list.dat over `bwdedupe/public_suffix_list.dat`.

## Conventions

- English everywhere (code, comments, UI, docs). Translated READMEs: `docs/translations/README.<lang>.md`, keep them in sync with `README.md` when its content changes.
- Comments only where a reader of the code needs them.
- Any behavior change: update `docs/USAGE.md` and add or adjust a test in `tests/test_flow.py`.
- Merge a feature branch into `main` with `git merge --no-ff` (message `Merge branch '<name>'`), never a fast-forward, so the history shows which branch brought what.
- Work left for later goes in a GitHub issue on this repository, assigned to the maintainer (`ThomLaurent`), not in a TODO in code or docs. No project board for now.
- Manual testing happens on Windows only. Steps that need macOS or Linux by hand go in their own issue.
