// Top bar, then the review screen: the list of groups and the decisions behind them

function renderTop() {
  const s = ui.state;
  const validated = s.groups.filter((g) => g.status === "validated").length;
  const done = s.groups.filter((g) => g.status === "applied").length;
  const total = s.groups.length;
  const on = ui.view === "report" ? "history" : ui.view;
  const tab = (id, label, n) => h("button", { class: on === id ? "on" : "", onclick: () => { ui.view = id; render(); } },
    label, h("b", {}, n));
  const dark = theme() === "dark";
  return h("header", { class: "top" },
    h("span", { class: "brand" }, "Duplicate merger"),
    s.demo && h("span", { class: "tag demo", title: "Changes are lost when you quit" }, "Demo vault, made-up data"),
    h("nav", { class: "tabs" }, tab("review", "Review", s.groups.filter((g) => g.status !== "applied").length),
      tab("logins", "All logins", Object.keys(s.items).length), tab("history", "History", s.runs.length)),
    h("span", { class: "meter", title: `${done} applied, ${validated} validated, ${total} groups`,
      style: `--p:${total ? ((done + validated) / total) * 100 : 0}%` }, h("i"), `${done + validated}/${total}`),
    h("span", { class: "spacer" }),
    updateNotice(),
    h("button", { class: "ibtn", title: dark ? "Light theme" : "Dark theme",
      "aria-label": "Switch theme", onclick: () => { if (dark) { ui.themeAsk = true; render(); } else setTheme("dark"); } },
    icon(dark ? "sun" : "moon")),
    h("button", { class: "ibtn", title: "Sync with Bitwarden", "aria-label": "Sync with Bitwarden", onclick: refresh }, icon("refresh")),
    h("button", { class: "apply", disabled: !validated, onclick: openApplyDialog }, icon("check"), "Apply", h("b", {}, validated)),
    h("button", { class: "ibtn bare", title: "Quit", "aria-label": "Quit", onclick: quit }, icon("power")));
}

function renderThemeAsk() {
  return h("div", { class: "modal-bg", onclick: (e) => { if (e.target === e.currentTarget) { ui.themeAsk = false; render(); } } },
    h("div", { class: "modal" },
      h("h3", {}, icon("sun"), "Bright light ahead"),
      h("p", {}, "Your eyes got used to the dark. The light theme is very white. Squint a little before you continue."),
      h("div", { class: "mrow" },
        h("button", { class: "abtn ghost", onclick: () => { ui.themeAsk = false; render(); } }, "Stay in the dark"),
        h("button", { class: "abtn main", onclick: () => setTheme("light") }, "I'm squinting, go"))));
}

// Review: list of groups on the left, the selected group on the right

function renderReview() {
  const groups = groupsFiltered();
  if (!groups.some((g) => g.id === ui.selected)) select(groups[0]?.id || null);
  const g = ui.selected && groupById(ui.selected);
  return h("div", { class: `body${ui.sideClosed ? " sideclosed" : ""}` }, renderSide(groups),
    h("section", { class: "detail" }, g ? renderGroup(g) : h("div", { class: "empty" },
      ui.state.groups.length ? "Nothing in this filter." : "No duplicates found. Use All logins to group items by hand.")));
}

function select(id) {
  if (ui.selected !== id) {
    ui.revealed = {};
    ui.show = { password: false, totp: false };
    ui.preview = null;
    ui.mode = null;
    ui.scroll = 0;
  }
  ui.selected = id;
}

function renderSide(groups) {
  const counts = Object.fromEntries(FILTERS.map(([id, , , test]) => [id, ui.state.groups.filter(test).length]));
  const stip = h("div", { class: "stip", hidden: true });
  const side = h("aside", { class: `side${ui.sideClosed ? " closed" : ""}` },
    h("div", { class: "shead" },
      h("button", { class: "ibtn sidet", title: ui.sideClosed ? "Show the list" : "Hide the list", "aria-label": "Toggle the list",
        onclick: () => { ui.sideClosed = !ui.sideClosed; pref("side", ui.sideClosed ? "1" : "0"); render(); } }, icon("panel")),
      h("label", { class: "search" }, icon("search"), h("input", {
        type: "search", placeholder: "Search", value: ui.query, id: "q", "aria-label": "Search domain, name, username",
        oninput: (e) => { ui.query = e.target.value; rerenderList(); },
      }))),
    h("div", { class: "filters" }, FILTERS.map(([id, label, ic], i) => [
      h("button", { class: `f-${id}${ui.filter === id ? " on" : ""}`, title: ic ? label : null, onclick: () => { ui.filter = id; render(); } },
        ic ? icon(ic) : `${label} `, counts[id]),
      i === 0 ? h("i", { class: "fdiv" }) : null])),
    h("div", { class: "rows" }, renderRows(groups)),
    stip);
  side.addEventListener("mouseover", (e) => {
    const t = e.target.closest(ui.sideClosed ? ".g" : ".g .k");
    if (!t || (!ui.sideClosed && t.classList.contains("plain"))) { hideSideTip(); return; }
    if (t === stipFor) return;
    hideSideTip();
    stipFor = t;
    stipTimer = setTimeout(() => showSideTip(t), tipWait());
  });
  let stipFor = null, stipTimer = 0;
  function hideSideTip() {
    clearTimeout(stipTimer);
    if (!stip.hidden) tipShut();
    stipFor = null; stip.hidden = true;
  }
  function showSideTip(t) {
    if (!t.isConnected) return;
    const row = t.closest(".g"), g = groupById(row.dataset.id), st = groupState(g);
    const [title, text] = STATE_ICON[st] ? STATE_TIP[st] : ["To review", ""];
    if (ui.sideClosed) stip.replaceChildren(h("b", {}, groupName(g)), h("span", {}, `${row.querySelector(".u").textContent} · ${title}`));
    else stip.replaceChildren(h("b", {}, title), h("span", {}, text));
    const sr = side.getBoundingClientRect(), gr = row.getBoundingClientRect();
    stip.style.left = `${ui.sideClosed ? gr.right - sr.left + 8 : gr.right - sr.left - 262}px`;
    stip.style.top = `${gr.bottom - sr.top + side.scrollTop + 4}px`;
    stip.hidden = false;
  }
  side.addEventListener("mouseleave", hideSideTip);
  side.addEventListener("pointerdown", hideSideTip);
  return side;
}

function renderRows(groups) {
  if (!groups.length) return h("div", { class: "empty" }, "No group.");
  return groups.map((g) => {
    const users = [...new Set(g.items.map((i) => item(i).username).filter(Boolean))];
    const st = groupState(g);
    return h("div", {
      class: `g ${st}${g.id === ui.selected ? " sel" : ""}`, "data-id": g.id,
      onclick: () => { select(g.id); render(); },
    },
    h("span", { class: "d" }, groupName(g)),
    h("span", { class: `k${STATE_ICON[st] ? "" : " plain"}` }, STATE_ICON[st] ? icon(STATE_ICON[st]) : h("i", { class: "dot" })),
    h("span", { class: "u" }, users.join(", ") || "(no username)"));
  });
}

function rerenderList() {
  const rows = document.querySelector(".rows");
  if (rows) rows.replaceChildren(...[renderRows(groupsFiltered())].flat());
}

// Decisions, kept in step with rules.py

function editable(g) { return OPEN.has(g.status) && !ui.state.progress?.running; }
const minimum = (g) => (g.kind === "rename" ? 1 : 2);
const newest = (ids) => [...ids].sort((a, b) => (item(b).revision || "").localeCompare(item(a).revision || ""));
let uidSeq = 0;
const uid = () => `m${Date.now().toString(36)}${(uidSeq += 1)}`;

function chooseKeep(ids, attachmentsFrom) {
  const order = newest(ids);
  return order.find((i) => item(i).passkeys) || order.find((i) => i === attachmentsFrom)
    || order.find((i) => item(i).attachments) || order[0];
}

function newMerge(g, ids) {
  const order = newest(ids);
  const keep = chooseKeep(ids);
  const first = [keep, ...order.filter((x) => x !== keep)];
  const notes = [];
  const seen = new Set();
  for (const i of first) {
    const label = g.notesLabels[i];
    if (label && !seen.has(label)) { seen.add(label); notes.push(i); }
  }
  const members = g.items.filter((i) => ids.includes(i));
  return {
    uid: uid(), keep, include: members, name: item(members[0]).name, nameOf: members[0], urisFrom: [...ids], uris: [],
    usernameFrom: keep, passwordFrom: keep, totpFrom: g.totpLabels[keep] ? keep : order.find((i) => g.totpLabels[i]) || null,
    notesFrom: notes, folderFrom: item(keep).folder ? keep : order.find((i) => item(i).folder) || null,
    fieldsFrom: first.filter((i) => item(i).fields.length),
    attachmentsFrom: ids.some((i) => item(i).attachments) ? keep : null,
  };
}

// Keep each merge consistent after logins move in or out of it.
function settle(g, d) {
  const anchor = ui.mode && ui.mode.gid === g.id ? ui.mode.anchor : null;
  for (const m of d.merges) m.uid ||= uid();
  d.merges = d.merges.filter((m) => m.done || m.include.length >= minimum(g) || (m.uid === anchor && m.include.length));
  for (const m of d.merges) {
    if (m.done) continue;
    m.include = g.items.filter((i) => m.include.includes(i));
    const inc = (i) => m.include.includes(i);
    const top = newest(m.include)[0];
    if (m.nameOf === undefined) m.nameOf = m.include[0];
    if (m.nameOf !== m.include[0]) {
      m.nameOf = m.include[0];
      m.name = ui.names[`${g.id}:${m.nameOf}`] ?? item(m.nameOf).name;
    }
    m.keep = chooseKeep(m.include, m.attachmentsFrom);
    if ("attachmentsFrom" in m || m.include.some((i) => item(i).attachments)) {
      m.attachmentsFrom = m.include.some((i) => item(i).attachments) ? m.keep : null;
    }
    if (!inc(m.usernameFrom)) m.usernameFrom = top;
    if (!inc(m.passwordFrom)) m.passwordFrom = top;
    if (m.totpFrom && !inc(m.totpFrom)) m.totpFrom = newest(m.include).find((i) => g.totpLabels[i]) || null;
    if (m.folderFrom && !inc(m.folderFrom)) m.folderFrom = newest(m.include).find((i) => item(i).folder) || null;
    m.notesFrom = m.notesFrom.filter(inc);
    if (m.fieldsFrom) m.fieldsFrom = m.fieldsFrom.filter(inc);
    if (m.urisFrom) {
      m.urisFrom = m.urisFrom.filter(inc);
      if (!m.urisFrom.length) m.urisFrom = [...m.include];
    }
  }
  const merged = new Set(d.merges.flatMap((m) => m.include));
  d.trash = d.trash.filter((i) => !merged.has(i));
}

const mergeOf = (d, id) => d.merges.find((m) => m.include.includes(id));
const mergeByUid = (d, key) => d.merges.find((m) => m.uid === key);

function takeOut(d, id) {
  for (const m of d.merges) if (!m.done) m.include = m.include.filter((i) => i !== id);
}

function addTo(g, d, m, id) {
  if (m.include.includes(id)) return;
  takeOut(d, id);
  d.trash = d.trash.filter((i) => i !== id);
  m.include.push(id);
  if (m.urisFrom) m.urisFrom.push(id);
  const label = g.notesLabels[id];
  if (label && !m.notesFrom.some((i) => g.notesLabels[i] === label)) m.notesFrom.push(id);
  if (m.fieldsFrom && item(id).fields.length) m.fieldsFrom.push(id);
  if (!m.totpFrom && g.totpLabels[id]) m.totpFrom = id;
  if (!m.folderFrom && item(id).folder) m.folderFrom = id;
}

function mergeWith(g, d, id, targetId) {
  const target = mergeOf(d, targetId);
  if (target) { addTo(g, d, target, id); return; }
  takeOut(d, id);
  d.trash = d.trash.filter((i) => i !== targetId && i !== id);
  d.merges.push(newMerge(g, [targetId, id]));
}

function candidates(g, d, anchor) {
  return [...g.items.filter((i) => !mergeOf(d, i) && !(anchor && mergeByUid(d, anchor)?.include.includes(i))),
    ...d.merges.filter((m) => !m.done && m.uid !== anchor)];
}

function stopMode() {
  const g = ui.mode && groupById(ui.mode.gid);
  ui.mode = null;
  if (g && ui.drafts[g.id]) settle(g, ui.drafts[g.id]);
}

function change(g, fn) {
  const d = clone(decisionOf(g));
  (ui.history[g.id] ||= []).push(clone(d));
  fn(d);
  settle(g, d);
  if (ui.mode && (!mergeByUid(d, ui.mode.anchor) || !candidates(g, d, ui.mode.anchor).length)) {
    ui.mode = null;
    settle(g, d);
  }
  ui.drafts[g.id] = d;
  if (g.status === "validated") g.status = "todo";
  render();
  scheduleSave(g);
}

function undo(g) {
  const past = ui.history[g.id];
  if (!past?.length) return;
  ui.drafts[g.id] = past.pop();
  ui.mode = null;
  if (g.status === "validated") g.status = "todo";
  render();
  scheduleSave(g);
}

function scheduleSave(g) {
  clearTimeout(ui.saveTimers[g.id]);
  ui.saveTimers[g.id] = setTimeout(() => save(g, "todo", true), 400);
}

// The URIs bw edit receives, as rules.rule_uris builds them
function ruleUris(g, ids) {
  const items = ids.map(item);
  const domain = g.domain || "";
  const schemes = new Set(items.flatMap((i) => i.uris.filter((u) => u.domain).map((u) => u.scheme)));
  const scheme = schemes.size === 1 && schemes.has("http") ? "http" : "https";
  const others = [...new Set(items.flatMap((i) => i.uris.map((u) => u.domain)).filter((x) => x && x !== domain))].sort();
  const hasMain = items.some((i) => i.uris.some((u) => u.domain === domain));
  const out = [...(hasMain && domain ? [domain] : []), ...others].map((x) => `${scheme}://${x}`);
  for (const i of items) for (const u of i.uris) if (!u.domain && !out.includes(u.uri)) out.push(u.uri);
  return out;
}
const resultUris = (g, m) => (m.urisFrom ? ruleUris(g, m.urisFrom) : m.uris.map((u) => u.uri));

function uriParts(uri) {
  const match = /^([a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/i.exec(uri || "");
  const host = match[2] || "";
  if (!match[1] || /^[\d.]+(:\d+)?$/.test(host)) return { sub: "", base: (uri || "").replace(/^https?:\/\//, ""), path: "" };
  const labels = host.split(".");
  const base = labels.slice(-2).join(".");
  return { sub: labels.length > 2 ? `${labels.slice(0, -2).join(".")}.` : "", base, path: match[3] === "/" ? "" : match[3] };
}
