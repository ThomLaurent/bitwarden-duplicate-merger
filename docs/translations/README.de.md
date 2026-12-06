<div align="center">

# Bitwarden Duplicate Merger

**Findet und führt doppelte Zugangsdaten in deinem Bitwarden-Tresor zusammen, mit einer Prüfansicht vor jeder Änderung.**

### [▶ Online-Demo ausprobieren](https://thomlaurent.github.io/bitwarden-duplicate-merger/) · [Herunterladen](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)

<sub>Erfundener Tresor, im Browser, ohne Installation.</sub>

[![tests](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml/badge.svg)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml)
[![release](https://img.shields.io/github/v/release/ThomLaurent/bitwarden-duplicate-merger?label=download)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)
[![demo](https://img.shields.io/badge/demo-try%20in%20your%20browser-orange)](https://thomlaurent.github.io/bitwarden-duplicate-merger/)
![python](https://img.shields.io/badge/python-3.10%2B-blue)
![dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)
[![license](https://img.shields.io/badge/license-Unlicense-blue)](../../LICENSE)

[English](../../README.md) · [Français](README.fr.md) · [Español](README.es.md) · Deutsch · [简体中文](README.zh-CN.md)

<a href="https://thomlaurent.github.io/bitwarden-duplicate-merger/"><img src="../screenshots/review-conflict.png" alt="Prüfansicht: drei Steam-Zugangsdaten mit zwei verschiedenen Passwörtern" width="900"></a>

</div>

Nach einem Import aus dem Browser oder einem anderen Passwortmanager enthält ein Tresor oft dasselbe Konto mehrfach: `www.amazon.de`, `login.amazon.de` und `amazon.de/ap/signin`, mit gleichem Benutzernamen und Passwort. Bitwarden kann sie nicht zusammenführen, und bei Hunderten von Einträgen dauert das von Hand Stunden.

Dieses Tool gruppiert die Duplikate, schlägt für jede Gruppe eine Zusammenführung vor, lässt dich jede Entscheidung auf einer lokalen Webseite prüfen und ändern und wendet dann nur das an, was du bestätigt hast, über die offizielle Bitwarden-CLI.

## Ablauf

1. **Tool starten.** Es öffnet sich in einem eigenen Fenster oder im Browser: Probiere es mit Demodaten aus oder melde dich bei deinem Tresor an.
2. **Vorschläge prüfen.** Zugangsdaten mit gleicher Domain und gleichem Benutzernamen werden gruppiert. Gruppen, die die Regel nicht allein entscheiden kann (verschiedene Passwörter, Passkeys...), werden markiert.
3. **Alles anpassen**: welche Einträge zusammengeführt werden (einen auf einen anderen ziehen, bei Bedarf mehrere pro Website), Name, Passwort, TOTP, Ordner, Notizen, benutzerdefinierte Felder, Anhänge, URIs, Einträge für den Papierkorb. Bei Bedarf manuell gruppieren (`ebay.de` und `ebay.com`).
4. **Jederzeit unterbrechen und fortsetzen.** Entscheidungen werden in einer Datei gespeichert, auch über Neustarts hinweg.
5. **Anwenden**: alle bestätigten Gruppen oder nur einige. Ein Bericht zeigt das Ergebnis, beginnend mit den Entscheidungen, die von der Regel abweichen.

## Garantien

- **Dein Master-Passwort bleibt im Speicher.** Tippe es in die Seite, die es über ihre Umgebung an die offizielle Bitwarden-CLI weitergibt, nie auf die Festplatte oder in eine Kommandozeile. Oder halte es ganz vom Tool fern: Tippe es in ein Terminal-Fenster, in dem nur die CLI es liest, so sicher wie `bw` selbst zu benutzen. In beiden Fällen behält das Tool den Sitzungsschlüssel, den `bw` zurückgibt, nur im Speicher.
- **Keine Geheimnisse auf der Festplatte oder in Logs.** Passwörter, TOTP-Schlüssel, Felder und Notizen werden im Speicher verglichen. Die Seite zeigt einen Wert nur, wenn du auf "show" klickst.
- **Nichts ändert sich ohne deine Bestätigung**, und nur bestätigte Gruppen werden angewendet.
- **Kein veralteter Plan.** Direkt vor jeder Gruppe prüft das Tool bei Bitwarden, dass sich seit deiner Prüfung nichts geändert hat. Sonst wird die Gruppe übersprungen und gemeldet.
- **Umkehrbar.** Duplikate landen im Bitwarden-Papierkorb (30 Tage), behaltene Einträge behalten ID, Anhänge und Passkeys, und vor dem Anwenden wird ein verschlüsseltes Backup erstellt.
- **Nur lokal.** Im eigenen Fenster spricht die Seite direkt mit dem Tool, ohne offenen Port. Im Browser läuft sie auf `127.0.0.1` mit einem Zufallstoken. Kein Netzwerkzugriff außer `bw` zu deinem Bitwarden-Server, dem unten beschriebenen Download von `bw` und einer Prüfung beim Start auf ein neueres Release dieses Tools (sie zeigt nur einen Link; nichts wird heruntergeladen).
- **Offizielle Bitwarden-CLI.** Ist `bw` nicht installiert, bietet das Tool an, es aus den Bitwarden-Releases auf GitHub herunterzuladen, und prüft die SHA-256-Prüfsumme. Diese Kopie hält es aktuell und prüft dafür einmal im Monat.
- **Klein und lesbar.** Rund 3.500 Zeilen Python und JavaScript, nur Standardbibliothek. Die ausführbaren Dateien für Windows und macOS enthalten zusätzlich eine fest versionierte Bibliothek, pywebview, für ihr Fenster.

## Schnellstart

**Erst ausprobieren** mit einem erfundenen Tresor, ohne Bitwarden-CLI oder Konto: [Online-Demo](https://thomlaurent.github.io/bitwarden-duplicate-merger/), ohne Installation, sie läuft in deinem Browser. Oder wähle **Try it on demo data** auf der ersten Seite, oder starte das Tool mit `--demo` (zum Beispiel `python bw_dedupe.py --demo`). Es wird nichts in einem Tresor gespeichert.

<details open>
<summary><b>Windows</b></summary>

1. Lade **`bw-dedupe-windows-x64.exe`** aus dem [neuesten Release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest) herunter.
2. Leg die Datei in einen eigenen Ordner, zum Beispiel einen neuen Ordner `bw-dedupe` unter Dokumente. Deine Entscheidungen und Berichte werden daneben gespeichert.
3. Doppelklicke sie. Zeigt Windows „Der Computer wurde durch Windows geschützt“, klicke auf **Weitere Informationen** und dann auf **Trotzdem ausführen**: Die Datei ist nicht signiert.
4. Das Tool öffnet sich in einem eigenen Fenster. Wähle **Try it on demo data**, um dich in einem erfundenen Tresor umzusehen, oder **Use my Bitwarden vault**.
5. Beim ersten Mal bietet die Seite an, das offizielle Bitwarden-Kommandozeilentool herunterzuladen. Danach wählst du deinen Server (bitwarden.com, bitwarden.eu oder dein eigener) und meldest dich mit E-Mail, Master-Passwort und dem Code der zweistufigen Anmeldung an, in der Seite oder, wenn du willst, in einem Terminal-Fenster.

Zum Beenden schließe das Fenster oder nutze den Ein/Aus-Knopf oben rechts. Ohne die Microsoft-Edge-WebView2-Runtime (Teil von Windows 10 und 11, sofern nicht entfernt) öffnet sich das Tool stattdessen im Browser und beendet sich wenige Minuten nachdem die Seite geschlossen wurde.

</details>

<details>
<summary><b>macOS</b></summary>

1. Lade **`bw-dedupe-macos-arm64.zip`** aus dem [neuesten Release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest) herunter. Es läuft auf Macs mit Apple-Chip (M1 oder neuer); auf einem Intel-Mac starte es aus dem Quellcode.
2. Öffne die ZIP-Datei, falls Safari das nicht schon getan hat, und leg **Bitwarden duplicate merger** in einen eigenen Ordner, zum Beispiel einen neuen Ordner `bw-dedupe` unter Dokumente. Deine Entscheidungen und Berichte werden daneben gespeichert.
3. Doppelklicke die Datei. Beim ersten Mal lehnt macOS sie ab, weil sie nicht signiert ist: Klicke auf **Fertig**, öffne die **Systemeinstellungen**, dann **Datenschutz & Sicherheit**, scrolle nach unten, klicke auf **Dennoch öffnen** und bestätige.
4. Das Tool öffnet sich in einem eigenen Fenster: Demo oder dein Tresor, beim ersten Mal Download des Bitwarden-Kommandozeilentools, dann Anmeldung.

</details>

<details>
<summary><b>Linux</b></summary>

Lade **`bw-dedupe-linux-x64`** aus dem [neuesten Release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest) herunter, dann im Terminal:

```bash
chmod +x bw-dedupe-linux-x64
```
```bash
./bw-dedupe-linux-x64
```

Folge dann der Seite, die sich im Browser öffnet.

</details>

<details>
<summary><b>Aus dem Quellcode</b> (jedes System mit Python 3.10+)</summary>

Ohne Installation:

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

Die ausführbaren Dateien bringen ihr eigenes Python mit und funktionieren daher unabhängig von deiner Python-Version, solange `bw` seine Befehle beibehält. Jede wird von GitHub Actions aus diesem Repository gebaut und lässt sich prüfen mit:

```bash
gh attestation verify bw-dedupe-windows-x64.exe --repo ThomLaurent/bitwarden-duplicate-merger
```

Mehr (auf Englisch): [Benutzerhandbuch](../USAGE.md).

## Projektstatus

Dieses Tool wird **so wie es ist** geteilt und wird wahrscheinlich nicht weiterentwickelt. Ich habe es gebaut, um meinen eigenen Tresor aufzuräumen, und wollte es lieber offen teilen als für mich behalten. Ich hoffe, es erspart dir Zeit und Tokens für einen Nachbau und vor allem die Stunden, Hunderte von Einträgen von Hand zusammenzuführen.

Nur unter Windows von Hand getestet. Die ausführbaren Dateien für macOS und Linux werden gebaut und bestehen die automatischen Tests, wurden aber nicht von Hand ausprobiert.

Die offenen Issues sind meine eigene Liste für später. Issues und Pull Requests von anderen bleiben möglicherweise unbeantwortet. Forks sind willkommen: Der Code ist gemeinfrei ([Unlicense](../../LICENSE)), und [AGENTS.md](../../AGENTS.md) erklärt ihn dir und KI-Programmierassistenten.

Nicht mit Bitwarden, Inc. verbunden. "Bitwarden" ist eine Marke von Bitwarden, Inc.
