# Use cases

Every situation a user meets in the tool, with a screenshot of that state and a diagram of what happens.
Screenshots come from the demo vault (`--demo`), which holds every case below, regenerated with `tools/use-cases.cjs`.

Full behavior: [USAGE.md](USAGE.md).

## Overview

How the rule sorts logins, and where each case below lands.

```mermaid
flowchart TD
    L[Personal login] --> W{Usable web URI,<br/>single domain?}
    W -- "no: IP, localhost, app only,<br/>several domains" --> N[Never suggested<br/><i>case 15</i>]
    W -- yes --> B{Other logins with same<br/>registrable domain<br/>and same username?}
    B -- no --> A[Alone: not suggested<br/><i>cases 10, 11, 13</i>]
    B -- yes --> P{Same password?}
    P -- no --> C1[Conflict: you decide<br/><i>case 4</i>]
    P -- yes --> T{Same TOTP key?}
    T -- no --> C2[Conflict: you decide<br/><i>case 5</i>]
    T -- yes --> K{Passkey, or attachments<br/>on several items?}
    K -- yes --> S[Skipped: you decide<br/><i>cases 6, 7</i>]
    K -- no --> R[Rule merge suggested<br/><i>cases 1, 2, 3</i>]
    A -. "All logins: Group selected" .-> M[Your group<br/><i>case 12</i>]
    A -. "All logins: Rename after domain" .-> RN[Rename<br/><i>case 14</i>]
    O[Organization item] --> X[Ignored entirely]
```

Lifecycle of a group:

```mermaid
stateDiagram-v2
    [*] --> todo: rule, your group
    [*] --> validated: rename
    todo --> validated: Validate
    validated --> todo: Unvalidate, item taken out
    validated --> applied: Apply, nothing changed
    validated --> stale: Apply, item changed in vault
    validated --> failed: Apply, bw error
    todo --> stale: Sync, item changed in vault
    stale --> validated: review again, Validate
    failed --> validated: review again, Validate
    applied --> [*]
```

![Review list with every group kind](use-cases/01-overview.webp)

---

## Groups the rule merges

### 1. Exact duplicates, even with different spelling

Three Amazon logins: same password, username `jane.doe@example.com` once written `Jane.Doe@example.com ` (case and trailing space), URIs on `www.`, `login.` and bare `amazon.fr`, plus an Android app URI.
The rule merges them into the most recent item, named `amazon.fr`, with one base-domain URI and the app URI. The favorite flag, folder and notes are carried over.

```mermaid
flowchart LR
    A1["Amazon<br/>www.amazon.fr/ap/signin<br/>pw A · 2024"] -->|kept| R["amazon.fr<br/>https://amazon.fr (base domain)<br/>androidapp://com.amazon…<br/>pw A · notes · favorite · folder"]
    A2["amazon login<br/>Jane.Doe@… (case, space)<br/>login.amazon.fr + app · notes"] -->|trash| R
    A3["amazon.fr<br/>favorite · 2022"] -->|trash| R
```

![Rule group: three Amazon logins](use-cases/02-exact-duplicates.webp)

### 2. Subdomains, TOTP on one item only

`github.com/login` (with a TOTP key) and `gist.github.com` share the registrable domain `github.com`. The TOTP key is kept, whichever item holds it.

```mermaid
flowchart LR
    G1["GitHub<br/>github.com · pw A · TOTP A"] -->|kept| R["github.com<br/>pw A · TOTP A"]
    G2["gist<br/>gist.github.com · pw A · no TOTP"] -->|trash| R
```

![Rule group: GitHub and gist](use-cases/03-subdomains-totp.webp)

### 3. Different notes and custom fields

Both Dropbox items hold notes. Distinct notes are joined with a `----` separator; custom fields missing from the kept item are added.

```mermaid
flowchart LR
    D1["Dropbox<br/>notes A · field: Recovery email"] -->|kept| R["dropbox.com<br/>notes A ---- notes B<br/>field: Recovery email"]
    D2["dropbox old<br/>notes B"] -->|trash| R
```

![Rule group: Dropbox notes](use-cases/04-notes-fields.webp)

---

## Groups the rule leaves to you

### 4. Same login, several passwords

Three Steam logins for `jdoe_gamer`: one password on the newest item (`A`), an older one on the two others (`B`). The rule cannot know which is current, so nothing is selected.

```mermaid
flowchart LR
    S1["Steam help · 2025<br/>pw A"] --> Q{You choose}
    S2["Steam · 2020<br/>pw B · folder Games"] --> Q
    S3["steampowered.com · 2019<br/>pw B"] --> Q
    Q -->|Merge| M["Kept item + password source<br/>picked by you"]
    Q -->|Leave untouched| U["Nothing changes,<br/>never suggested again"]
```

![Conflict: Steam, two passwords, undecided](use-cases/05-different-passwords.webp)

After **Merge** and keeping `Steam help`, the result takes password `A` from it; the two other items go to the trash. Use **show** to compare the values before deciding.

![Conflict resolved: Steam help kept](use-cases/06-different-passwords-resolved.webp)

### 5. Same login, several TOTP keys

`login.live.com` and `outlook.live.com`: same password, two different TOTP keys. Only one can be kept: the one still enrolled at Microsoft. Same choice as case 4, on the TOTP key.

```mermaid
flowchart LR
    M1["Microsoft · TOTP A"] --> Q{Which key is<br/>still enrolled?}
    M2["Outlook · TOTP B"] --> Q
    Q -->|TOTP from Microsoft| R["live.com · TOTP A"]
```

![Conflict: two TOTP keys](use-cases/07-different-totp.webp)

### 6. Passkey in the group

The Google item holds a passkey. `bw` cannot move a passkey, so the merge must keep that item. After the edit, the tool checks the passkey is still there and trashes nothing otherwise.

```mermaid
flowchart LR
    P1["Google · passkey"] -->|must be kept| E[bw edit]
    P2["Gmail"] -->|trash| E
    E --> C{Passkey still<br/>on kept item?}
    C -- yes --> OK[Other items trashed]
    C -- no --> F["failed: nothing deleted,<br/>restore from backup"]
```

![Skipped: passkey present](use-cases/08-passkey.webp)

### 7. Attachments on several items

Both insurance items have an attachment. `bw` cannot move attachments, so a merge would send one file to the trash with its item. Leave the group untouched, or move the file by hand in Bitwarden first. The trashed item's attachment is flagged in red.

```mermaid
flowchart LR
    I1["Insurance · contract.pdf"] -->|kept| R[Kept with contract.pdf]
    I2["Insurance (old) · card.jpg"] -->|trash| T["card.jpg goes to trash too"]
```

![Skipped: attachments on several items](use-cases/09-attachments.webp)

---

## Your own decisions

### 8. Leave untouched

Two Reddit logins the rule would merge, kept separate on purpose. Once applied, they are never suggested again.

```mermaid
flowchart LR
    G[reddit.com group] -->|Leave untouched + Validate| V[validated]
    V -->|Apply| A["applied: no change,<br/>items released"]
```

![Leave untouched](use-cases/10-leave-untouched.webp)

### 9. Take one item out of a group

**✕** on an item removes it from the group; the rule never groups it again. A group left with a single item disappears, and that item is released too (here, both Netflix items).

```mermaid
flowchart LR
    G["netflix.com · 2 items"] -->|✕ on one item| One[1 item left]
    One --> D["Group removed,<br/>both items 'taken out by you'"]
    G3["group · 3 items"] -->|✕ on one item| Two["group · 2 items<br/>back to 'to review'"]
```

![Items taken out](use-cases/11-taken-out.webp)

### 10. Same site, different usernames, same password

`jane_plays` and `jane_streams` on Twitch, same password. These are two accounts: the rule never groups different usernames. If one is in fact obsolete, select both in **All logins** and group them by hand (case 12).

```mermaid
flowchart LR
    T1["Twitch · jane_plays · pw A"] --> R{Same username?}
    T2["Twitch alt · jane_streams · pw A"] --> R
    R -- no --> N["Not grouped:<br/>two separate accounts"]
    N -.->|if one is obsolete| M[Group selected by hand]
```

![Different usernames on the same site](use-cases/12-different-usernames.webp)

### 11. Same brand, different domains

`ebay.fr` and `ebay.com` are different registrable domains, so the rule does not group them. Select both in **All logins**, then **Group selected**.

![Selecting eBay logins](use-cases/13-manual-group-select.webp)

### 12. Your group

A group you create starts on **Merge** with the rule's defaults; check the kept item, name and URIs. Here both domains are kept as base-domain URIs.

```mermaid
flowchart LR
    E1["eBay · ebay.fr"] --> G["Your group"]
    E2["eBay US · ebay.com"] --> G
    G --> R["ebay.fr<br/>https://ebay.fr + https://ebay.com"]
```

![Manual group for eBay](use-cases/14-manual-group.webp)

### 13. Logins the rule keeps apart: private suffixes

`alice.github.io` and `bob.github.io` are different sites (`github.io` is a public suffix), so they are never grouped even with the same username and password.

![Private suffixes kept apart](use-cases/15-private-suffix.webp)

### 14. Rename a single login after its domain

`my wiki account!!` becomes `wikipedia.org`. The rename is added as a validated group, URIs untouched.

```mermaid
flowchart LR
    W["my wiki account!!<br/>en.wikipedia.org/…"] -->|Rename after domain| R["wikipedia.org<br/>(validated)"]
    R -->|Apply| E[bw edit, nothing trashed]
```

![Rename](use-cases/17-rename.webp)

### 15. Never suggested

**All logins**, **Not in a group**: the router (IP address), the shared login with two domains, the bank and blogs that have no duplicate. Organization items (`Work Slack`) are not listed at all. The first two can still be grouped by hand.

![Logins not in a group](use-cases/16-never-suggested.webp)

---

## Apply and after

### 16. Apply validated groups

Only validated groups are applied. The dialog sums up edits and trashed items; the encrypted backup is checked by default.

```mermaid
sequenceDiagram
    actor U as You
    participant T as Tool
    participant B as bw
    U->>T: Apply validated
    T->>B: export --format encrypted_json (backup)
    T->>B: sync, list items
    loop each validated group
        T->>T: revisionDate unchanged since review?
        alt changed
            T-->>U: stale, skipped
        else unchanged
            T->>B: edit kept item (payload on stdin)
            alt edit ok
                T->>B: delete other items (trash)
                T-->>U: applied
            else error
                T-->>U: failed, nothing deleted
            end
        end
    end
    T-->>U: HTML report
```

![Apply dialog](use-cases/18-apply-dialog.webp)

![Run finished](use-cases/19-apply-finished.webp)

### 17. Report

What differs from the rule, what was not applied, merges applied as suggested, and the `bw restore item` commands.

![Report](use-cases/20-report.webp)

### 18. Item changed in the vault since your review

`spotify.com` was validated, then one item was edited on another device (the demo does this after its first sync). At apply time the revision dates differ: the group is skipped and comes back as **changed in vault**. Review it again and validate.

```mermaid
flowchart LR
    V[validated] -->|item edited on phone| A[Apply]
    A --> C{revisionDate<br/>= review?}
    C -- no --> S["stale: skipped,<br/>listed in report"]
    S -->|review, Validate| V
```

![Stale group](use-cases/21-stale.webp)

### 19. `bw` error

`bw edit` failed on the kept LinkedIn item: nothing was deleted, the group is **failed** with the error, and can be applied again.

```mermaid
flowchart LR
    V[validated] --> E[bw edit kept item]
    E -- error --> F["failed: nothing trashed"]
    F -->|Validate, Apply again| V
```

![Failed group](use-cases/22-failed.webp)

### 20. Applied group and history

Applied groups are read-only and link to their run's report. **History** lists every run and reopens its report.

![Applied group](use-cases/23-applied.webp)

![History](use-cases/24-history.webp)
