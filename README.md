<div align="center">

# Bitwarden Duplicate Merger

**Find and merge duplicate logins in your Bitwarden vault, with a review screen before anything changes.**

### [▶ Try the online demo](https://thomlaurent.github.io/bitwarden-duplicate-merger/) · [Download](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)

<sub>Made-up vault, runs in your browser, nothing to install.</sub>

[![tests](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml/badge.svg)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml)
[![release](https://img.shields.io/github/v/release/ThomLaurent/bitwarden-duplicate-merger?label=download)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)
[![demo](https://img.shields.io/badge/demo-try%20in%20your%20browser-orange)](https://thomlaurent.github.io/bitwarden-duplicate-merger/)
![python](https://img.shields.io/badge/python-3.10%2B-blue)
![dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)
![platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)
[![license](https://img.shields.io/badge/license-Unlicense-blue)](LICENSE)

English · [Français](docs/translations/README.fr.md) · [Español](docs/translations/README.es.md) · [Deutsch](docs/translations/README.de.md) · [简体中文](docs/translations/README.zh-CN.md)

<a href="https://thomlaurent.github.io/bitwarden-duplicate-merger/"><img src="docs/screenshots/review-conflict.png" alt="Review screen: three Steam logins with two different passwords, merged into one, where the user picks the password and folder to keep" width="900"></a>

</div>

After importing passwords from a browser or another password manager, a vault often holds the same account several times: `www.amazon.fr`, `login.amazon.fr` and `amazon.fr/ap/signin`, all with the same username and password. Bitwarden has no built-in way to merge them, and doing it by hand for hundreds of logins takes hours.

This tool groups those duplicates, suggests how to merge each group, lets you check and change every decision in a local web page, then applies only what you validated, through the official Bitwarden CLI.

## How it works

1. **Start the tool.** It opens in its own window, or in your browser: try it on demo data, or log in to your vault.
2. **Review the suggestions.** Logins with the same domain and username are grouped. Groups the rule cannot decide alone (different passwords, passkeys...) are flagged for you.
3. **Change anything**: which logins to merge (drag one onto another, several merges per site if needed), name, password, TOTP, folder, notes, custom fields, attachments, URIs, logins to trash. Group logins by hand when needed (`ebay.fr` and `ebay.com`).
4. **Stop and resume any time.** Decisions are saved to a file, even across reboots.
5. **Apply** all validated groups, or a few at a time. A report lists what was done, starting with what you decided differently from the suggestions.

<img src="docs/screenshots/report.png" alt="Merge report: counts of edited and trashed items, then the decisions that differ from the suggestions" width="700">

## Guarantees

- **Your master password stays in memory.** Type it in the page, which hands it to the official Bitwarden CLI through its environment, never to disk or a command line. Or keep it away from the tool entirely: type it in a terminal window where only the CLI reads it, as safe as using `bw` yourself. Either way, the tool keeps the session key `bw` returns in memory only.
- **Secrets are never written to disk or logged.** Passwords, TOTP keys, field values and notes are compared in memory. The page shows one only when you click "show".
- **Nothing changes without your validation**, and only the groups you validated are applied.
- **No stale plan.** Right before each group is applied, the tool checks with Bitwarden that none of its items changed since your review. Changed groups are skipped and reported.
- **Reversible.** Duplicates go to the Bitwarden trash (30 days), kept items keep their ID, attachments and passkeys, and an encrypted backup is made before applying.
- **Local only.** In its window, the page talks to the tool directly, with no open port. In the browser, it is served on `127.0.0.1` with a random token. No network access other than `bw` talking to your Bitwarden server, the download of `bw` below, and one check at launch for a newer release of this tool (it only shows a link; nothing is downloaded).
- **Official Bitwarden CLI.** If `bw` is not installed, the tool offers to download it from Bitwarden's releases on GitHub and checks its SHA-256. It keeps that copy up to date, checking once a month.
- **Small and readable.** About 3,500 lines of Python and JavaScript, standard library only. The Windows and macOS executables add one pinned library, pywebview, for their window.

## Quick start

**Try it first** on a made-up vault, without the Bitwarden CLI or an account: [online demo](https://thomlaurent.github.io/bitwarden-duplicate-merger/), nothing to install, it runs in your browser. Or choose **Try it on demo data** on the first page, or start the tool with `--demo` (for example `python bw_dedupe.py --demo`). Nothing is saved to any vault.

<details open>
<summary><b>Windows</b></summary>

1. Download **`bw-dedupe-windows-x64.exe`** from the [latest release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest).
2. Move it to a folder of its own, for example a new `bw-dedupe` folder in Documents. Your decisions and reports are saved next to it.
3. Double-click it. If Windows shows "Windows protected your PC", click **More info**, then **Run anyway**: the file is not signed.
4. The tool opens in its own window. Choose **Try it on demo data** to look around on a made-up vault, or **Use my Bitwarden vault**.
5. The first time, the page offers to download the official Bitwarden command-line tool. Then pick your server (bitwarden.com, bitwarden.eu or your own) and log in with your email, master password and two-step login code, in the page or, if you prefer, in a terminal window.

Close the window, or use the power button at the top right, to quit. Without the Microsoft Edge WebView2 runtime (part of Windows 10 and 11 unless removed), the tool opens in your browser instead and stops by itself a few minutes after the page is closed.

</details>

<details>
<summary><b>macOS</b></summary>

1. Download **`bw-dedupe-macos-arm64.zip`** from the [latest release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest). It runs on Macs with an Apple chip (M1 or later); on an Intel Mac, run from source.
2. Open the zip if Safari did not already, then move **Bitwarden duplicate merger** to a folder of its own, for example a new `bw-dedupe` folder in Documents. Your decisions and reports are saved next to it.
3. Double-click it. The first time, macOS refuses because the file is not signed: click **Done**, open **System Settings**, then **Privacy & Security**, scroll down and click **Open Anyway**, then confirm.
4. The tool opens in its own window: demo data or your vault, download of the Bitwarden command-line tool the first time, then login.

</details>

<details>
<summary><b>Linux</b></summary>

Download **`bw-dedupe-linux-x64`** from the [latest release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest), then in a terminal:

```bash
chmod +x bw-dedupe-linux-x64
```
```bash
./bw-dedupe-linux-x64
```

Then follow the page that opens in your browser.

</details>

<details>
<summary><b>From source</b> (any system with Python 3.10+)</summary>

Nothing to install:

```bash
git clone https://github.com/ThomLaurent/bitwarden-duplicate-merger
```
```bash
cd bitwarden-duplicate-merger
```
```bash
python bw_dedupe.py
```

</details>

Executables bundle their own Python, so they keep working whatever Python you have, as long as `bw` keeps its commands. Each one is built by GitHub Actions from this repository and can be checked with:

```bash
gh attestation verify bw-dedupe-windows-x64.exe --repo ThomLaurent/bitwarden-duplicate-merger
```

More: [usage guide](docs/USAGE.md) (review, rule, options, undo, troubleshooting).

## Project status

This tool is shared **as is** and will probably not be improved. I built it to clean my own vault, and I thought it better to share it openly than to keep it to myself. I hope it saves you the time and tokens of building the same thing, and above all the hours of merging hundreds of logins by hand.

Tested by hand on Windows only. The macOS and Linux executables are built and pass the automated tests, but have not been tried by hand.

The open issues are my own list of things to do later. Issues and pull requests from others may not get an answer. Forks are welcome: the code is in the public domain ([Unlicense](LICENSE)), and [AGENTS.md](AGENTS.md) explains it to you and to AI coding assistants.

Not affiliated with Bitwarden, Inc. "Bitwarden" is a trademark of Bitwarden, Inc.
