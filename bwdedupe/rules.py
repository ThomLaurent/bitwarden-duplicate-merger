"""Duplicate detection rule, merge decisions and the payload sent to `bw edit`."""

from __future__ import annotations

import copy
import secrets
from collections import Counter, defaultdict
from datetime import datetime, timezone

from .vault import URI_MATCH_DOMAIN, Login

NOTES_SEPARATOR = "\n\n----\n\n"

KIND_RULE = "rule"          # the rule knows how to merge it
KIND_CONFLICT = "conflict"  # same domain and username, but different secrets
KIND_SKIPPED = "skipped"    # the rule refuses to merge it automatically
KIND_MANUAL = "manual"      # group created by the user
KIND_RENAME = "rename"      # single item renamed after its domain at the user's request

def new_group_id() -> str:
    return "g-" + secrets.token_hex(6)


def letter(index: int) -> str:
    return chr(ord("A") + index) if index < 26 else f"#{index + 1}"


def secret_labels(values: dict[str, str]) -> dict[str, str]:
    """Map item id to a letter shared by items holding the same secret, without exposing it."""
    order: dict[str, str] = {}
    labels = {}
    for item_id, value in values.items():
        if not value:
            labels[item_id] = ""
            continue
        if value not in order:
            order[value] = letter(len(order))
        labels[item_id] = order[value]
    return labels


def main_domain(items: list[Login]) -> str:
    counts = Counter(d for i in items for d in i.domains)
    return counts.most_common(1)[0][0] if counts else ""


def rule_uris(items: list[Login], domain: str) -> list[dict]:
    """One base-domain URI per domain (the main one first), plus the non-web URIs (apps, IPs...)."""
    schemes = {u["scheme"] for i in items for u in i.uris if u["domain"]}
    scheme = "http" if schemes == {"http"} else "https"
    domains = [domain] if domain else []
    domains += sorted({u["domain"] for i in items for u in i.uris if u["domain"]} - {domain})
    uris = [{"uri": f"{scheme}://{d}", "match": URI_MATCH_DOMAIN} for d in domains]
    seen = set()
    for i in items:
        for u in i.uris:
            if not u["domain"] and u["uri"] not in seen:
                seen.add(u["uri"])
                uris.append({"uri": u["uri"], "match": u["match"]})
    return uris


def choose_keep(items: list[Login], attachments_from: str | None = None) -> Login:
    """The item `bw edit` writes the merge on: it must hold the passkey or the attachments `bw` cannot move.

    `attachments_from` is the login whose attachments the user keeps; a passkey still wins over it.
    """
    ordered = sorted(items, key=lambda i: i.revision, reverse=True)
    chosen = next((i for i in ordered if i.id == attachments_from), None)
    return (next((i for i in ordered if i.passkeys), None) or chosen
            or next((i for i in ordered if i.attachments), None) or ordered[0])


def field_key(f: dict) -> tuple:
    return f.get("name"), f.get("value"), f.get("type")


def default_merge(items: list[Login], domain: str) -> dict:
    """Prefilled merge: values from the kept item, TOTP and notes from any item that has them."""
    ordered = sorted(items, key=lambda i: i.revision, reverse=True)
    keep = choose_keep(items)
    totp_from = keep if keep.totp else next((i for i in ordered if i.totp), None)
    notes_from = []
    seen_notes = set()
    for i in [keep, *[o for o in ordered if o is not keep]]:
        if i.notes and i.notes not in seen_notes:
            seen_notes.add(i.notes)
            notes_from.append(i.id)
    folder_from = keep if keep.raw.get("folderId") else next((i for i in ordered if i.raw.get("folderId")), None)
    return {
        "keep": keep.id,
        "include": [i.id for i in ordered],
        "name": domain or keep.name,
        "urisFrom": [i.id for i in ordered],
        "uris": rule_uris(ordered, domain),
        "usernameFrom": keep.id,
        "passwordFrom": keep.id,
        "totpFrom": totp_from.id if totp_from else None,
        "notesFrom": notes_from,
        "folderFrom": folder_from.id if folder_from else None,
        "fieldsFrom": [i.id for i in [keep, *[o for o in ordered if o is not keep]] if i.raw.get("fields")],
        "attachmentsFrom": keep.id if any(i.attachments for i in items) else None,
    }


def empty_decision() -> dict:
    return {"merges": [], "trash": []}


def make_group(kind: str, items: list[Login], reason: str = "", merge: bool = False,
               domain: str | None = None) -> dict:
    domain = domain if domain is not None else main_domain(items)
    decision = empty_decision()
    if merge:
        decision["merges"].append(default_merge(items, domain))
    ordered = sorted(items, key=lambda i: i.revision, reverse=True)
    return {
        "id": new_group_id(),
        "kind": kind,
        "domain": domain,
        "reason": reason,
        "items": [i.id for i in ordered],
        "revisions": {i.id: i.revision for i in items},
        "suggestion": copy.deepcopy(decision),
        "decision": decision,
        "status": "todo",
        "note": "",
    }


def upgrade_decision(d: dict) -> dict:
    """Turn a decision of work file version 1 (one merge, or none) into the current shape."""
    if "merges" in d:
        return d
    merge = {k: d[k] for k in ("keep", "include", "name", "uris", "usernameFrom", "passwordFrom", "totpFrom", "notesFrom")
             if k in d}
    return {"merges": [merge] if d.get("action") == "merge" else [], "trash": []}


def normalize(decision: dict, group: dict, items: dict[str, Login]) -> dict:
    """Fill what the user does not choose: the kept item of each merge, and URIs picked by item."""
    for m in decision["merges"]:
        if m.get("done"):
            continue
        members = [items[i] for i in m["include"] if i in items]
        if not members:
            continue
        m["keep"] = choose_keep(members, m.get("attachmentsFrom")).id
        if "attachmentsFrom" in m:
            m["attachmentsFrom"] = m["keep"] if any(i.attachments for i in members) else None
        if "urisFrom" in m:
            picked = [items[i] for i in m["urisFrom"] if i in items] or members
            m["uris"] = rule_uris(picked, main_domain(members) or group.get("domain") or "")
    return decision


def classify(members: list[Login]) -> tuple[str, str]:
    passwords = {m.password for m in members}
    if len(passwords) > 1:
        return KIND_CONFLICT, f"{len(passwords)} different passwords"
    totps = {m.totp for m in members if m.totp}
    if len(totps) > 1:
        return KIND_CONFLICT, f"{len(totps)} different TOTP keys"
    if any(m.passkeys for m in members):
        return KIND_SKIPPED, "passkey present"
    if sum(1 for m in members if m.attachments) > 1:
        return KIND_SKIPPED, "attachments on several items"
    return KIND_RULE, ""


def suggest_groups(logins: list[Login]) -> list[dict]:
    """Apply the rule: same registrable domain, same username (case-insensitive), same secrets."""
    buckets: dict[tuple[str, str], list[Login]] = defaultdict(list)
    for item in logins:
        if item.domain:
            buckets[(item.domain, item.user_key)].append(item)
    groups = []
    for (domain, _), members in sorted(buckets.items()):
        if len(members) < 2:
            continue
        kind, reason = classify(members)
        groups.append(make_group(kind, members, reason, kind == KIND_RULE, domain))
    return groups


def build_payload(decision: dict, items: dict[str, Login]) -> dict:
    """Full item sent to `bw edit` for one merge, built in memory from fresh vault data."""
    keep = items[decision["keep"]]
    members = [items[i] for i in decision["include"]]
    payload = copy.deepcopy(keep.raw)
    login = payload.setdefault("login", {})
    payload["name"] = decision["name"]
    login["uris"] = [{"uri": u["uri"], "match": u.get("match")} for u in decision["uris"]]
    login["username"] = items[decision["usernameFrom"]].login.get("username")
    login["password"] = items[decision["passwordFrom"]].login.get("password")
    totp_from = decision.get("totpFrom")
    login["totp"] = items[totp_from].login.get("totp") if totp_from else None

    notes = []
    for item_id in decision["notesFrom"]:
        text = items[item_id].notes
        if text and text not in notes:
            notes.append(text)
    payload["notes"] = NOTES_SEPARATOR.join(notes) or None

    if "fieldsFrom" in decision:
        fields, sources = [], [items[i] for i in decision["fieldsFrom"]]
    else:
        fields, sources = list(payload.get("fields") or []), members
    keys = {field_key(f) for f in fields}
    for m in sources:
        for f in m.raw.get("fields") or []:
            key = field_key(f)
            if key not in keys:
                keys.add(key)
                fields.append(f)
    payload["fields"] = fields or None

    payload["favorite"] = any(m.raw.get("favorite") for m in members)
    if "folderFrom" in decision:
        payload["folderId"] = items[decision["folderFrom"]].raw.get("folderId") if decision["folderFrom"] else None
    elif not payload.get("folderId"):
        payload["folderId"] = next((m.raw.get("folderId") for m in members if m.raw.get("folderId")), None)
    payload["reprompt"] = max(int(m.raw.get("reprompt") or 0) for m in members)
    payload["passwordHistory"] = merged_history(members, login["password"])
    return payload


def merged_history(members: list[Login], password: str | None, now: str | None = None) -> list[dict] | None:
    """Password history of the merged login: the passwords not kept and every login's history, newest first."""
    now = now or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    entries = []
    for m in members:
        if m.password:
            entries.append((now, m.password))
        for h in m.raw.get("passwordHistory") or []:
            if h.get("password"):
                entries.append((h.get("lastUsedDate") or "", h["password"]))
    seen, history = {password}, []
    for date, value in sorted(entries, key=lambda e: e[0], reverse=True):
        if value not in seen:
            seen.add(value)
            history.append({"lastUsedDate": date, "password": value})
    return history or None


def validate(decision: dict, group: dict) -> str | None:
    """Return an error message if the decision cannot be applied."""
    items = set(group["items"])
    seen: set[str] = set()
    minimum = 1 if group["kind"] == KIND_RENAME else 2
    for m in decision.get("merges") or []:
        include = set(m.get("include") or [])
        if not include <= items:
            return "unknown item in the group"
        if len(include) < minimum:
            return "a merge needs at least two logins"
        if include & seen:
            return "a login is in two merges"
        seen |= include
        if m.get("keep") not in include:
            return "the kept item must be part of the merge"
        for key in ("usernameFrom", "passwordFrom"):
            if m.get(key) not in include:
                return "username and password must come from a login of the merge"
        for key in ("totpFrom", "folderFrom"):
            if m.get(key) and m[key] not in include:
                return "values must come from logins of the merge"
        if not set(m.get("notesFrom") or []) <= include or not set(m.get("urisFrom") or []) <= include \
                or not set(m.get("fieldsFrom") or []) <= include:
            return "values must come from logins of the merge"
        if m.get("attachmentsFrom") and m["attachmentsFrom"] != m["keep"]:
            return "attachments can only stay on the login that holds the passkey"
        if not (m.get("name") or "").strip():
            return "the name cannot be empty"
        for u in m.get("uris") or []:
            if not (u.get("uri") or "").strip():
                return "empty URI"
    trash = set(decision.get("trash") or [])
    if not trash <= items or trash & seen:
        return "a login to trash must be in the group and outside any merge"
    return None


def describe_differences(group: dict, names: dict[str, str]) -> list[str]:
    """What the user decided differently from the rule, in plain words."""
    s, d = group["suggestion"], group["decision"]

    def label(item_id: str | None) -> str:
        return f'"{names.get(item_id, item_id)}"' if item_id else "none"

    out = []
    if group["kind"] == KIND_MANUAL:
        out.append("group created by you")
    elif group["kind"] == KIND_RENAME:
        out.append("rename requested by you")
    elif not s["merges"]:
        out.append(f"no suggestion ({group['reason']})")
    if not d["merges"] and not d["trash"]:
        if s["merges"]:
            out.append("left untouched by you")
        return out
    suggested = {frozenset(m["include"]): m for m in s["merges"]}
    undecided = not s["merges"] or group["kind"] in (KIND_MANUAL, KIND_RENAME)
    for m in d["merges"]:
        ref = suggested.get(frozenset(m["include"]))
        if ref is None:
            if len(m["include"]) > 1:
                out.append("merged by you: " + ", ".join(label(i) for i in m["include"]))
            ref = {}
        if ref and m["name"] != ref["name"]:
            out.append(f'name "{m["name"]}" instead of "{ref["name"]}"')
        elif not ref and group["kind"] != KIND_RENAME:
            out.append(f'name "{m["name"]}"')
        if ref and [(u["uri"], u.get("match")) for u in m["uris"]] != [(u["uri"], u.get("match")) for u in ref["uris"]]:
            out.append(f'URIs of "{m["name"]}" chosen by you')
        for key, what in (("usernameFrom", "username"), ("passwordFrom", "password"), ("totpFrom", "TOTP key")):
            if not m.get(key) and not ref.get(key):
                continue
            if m.get(key) != ref.get(key) or (undecided and len(m["include"]) > 1):
                out.append(f'{what} of "{m["name"]}" taken from {label(m.get(key))}')
        if ref and m["notesFrom"] != ref["notesFrom"]:
            out.append("notes kept from: " + (", ".join(label(i) for i in m["notesFrom"]) or "none"))
        if ref and "fieldsFrom" in m and set(m["fieldsFrom"]) != set(ref.get("fieldsFrom") or []):
            out.append("custom fields kept from: " + (", ".join(label(i) for i in m["fieldsFrom"]) or "none"))
        if ref and m.get("attachmentsFrom") != ref.get("attachmentsFrom"):
            out.append(f"attachments kept from {label(m.get('attachmentsFrom'))}")
    in_merge = {i for m in d["merges"] for i in m["include"]}
    left = [i for i in group["items"] if i not in in_merge and i not in d["trash"]]
    if s["merges"] and left and len(group["items"]) > 1:
        out.append("left untouched: " + ", ".join(label(i) for i in left))
    if d["trash"]:
        out.append("sent to the trash by you: " + ", ".join(label(i) for i in d["trash"]))
    return out
