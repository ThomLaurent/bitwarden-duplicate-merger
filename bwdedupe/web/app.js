// UI of the duplicate merger. Every vault value is rendered with textContent, never as HTML.

const KIND_LABEL = { rule: "rule", conflict: "conflict", skipped: "skipped by the rule", manual: "your group", rename: "rename" };
const STATUS_LABEL = { todo: "to review", validated: "validated", stale: "changed in vault", failed: "failed", applied: "applied" };
const OPEN = new Set(["todo", "validated", "stale", "failed"]);
const undecided = (g) => !g.suggestion.merges.length && ["conflict", "skipped"].includes(g.kind);
const untouched = (d) => !d.merges.length && !d.trash.length;
const FILTERS = [
  ["review", "To review", (g) => ["todo", "stale", "failed"].includes(g.status)],
  ["undecided", "Undecided", (g) => OPEN.has(g.status) && undecided(g) && untouched(g.decision)],
  ["validated", "Validated", (g) => g.status === "validated"],
  ["applied", "Applied", (g) => g.status === "applied"],
  ["all", "All", () => true],
];

const ui = {
  token: "", state: null, view: "review", filter: "review", query: "", selected: null,
  drafts: {}, saveTimers: {}, revealed: {}, loginQuery: "", loginScope: "free", picked: new Set(), polling: null,
  history: {}, mode: null, closed: new Set(), dragId: null,
};

// Helpers

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked" || k === "disabled" || k === "selected") el[k] = Boolean(v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

async function api(path, body) {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "X-Token": ui.token, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = res.headers.get("Content-Type") || "";
  const data = type.startsWith("application/json") ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.error) || res.statusText);
  return data;
}

function toast(message) {
  document.querySelector(".toast")?.remove();
  const el = h("div", { class: "toast" }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}

const clone = (v) => JSON.parse(JSON.stringify(v));
const item = (id) => ui.state.items[id] || { id, name: "(not in vault)", username: "", uris: [], missing: true, fields: [] };
const groupById = (id) => ui.state.groups.find((g) => g.id === id);
const decisionOf = (g) => ui.drafts[g.id] || g.decision;
const date = (iso) => (iso ? iso.slice(0, 16).replace("T", " ") : "");

const groupName = (g) => g.domain || g.decision.merges[0]?.name || item(g.items[0]).name;

const ICONS = {
  refresh: ["M20 11a8 8 0 0 0-14.9-3.9L4 9", "M4 4v5h5", "M4 13a8 8 0 0 0 14.9 3.9L20 15", "M20 20v-5h-5"],
  power: ["M12 3v8", "M6.3 6.3a8 8 0 1 0 11.4 0"],
  clock: ["M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17", "M12 7.5V12l3 2"],
  check: ["m5 12.5 4.5 4.5L19 7.5"],
  undo: ["M9 14 4 9l5-5", "M4 9h10a6 6 0 0 1 0 12h-3"],
  chev: ["m6 9 6 6 6-6"],
  eye: ["M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z", "M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6"],
  eyeoff: ["M4 4l16 16", "M9.9 5.7A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4",
    "M6.4 7.4A16.6 16.6 0 0 0 2.5 12s3.5 6.5 9.5 6.5a9.6 9.6 0 0 0 4.2-.9"],
  out: ["M18 6 6 18", "m6 6 12 12"],
  trash: ["M4.5 6.5h15", "M9.5 6.5V4.5h5v2", "M6.5 6.5l.8 12a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-12"],
  grip: ["M9 6h.01", "M15 6h.01", "M9 12h.01", "M15 12h.01", "M9 18h.01", "M15 18h.01"],
  folder: ["M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"],
  split: ["M12 20v-6", "M12 14 6 6", "m12 14 6-8", "M6 10V6h4", "M18 10V6h-4"],
  neq: ["M5 9h14", "M5 15h14", "M16 5 8 19"],
};
const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
function icon(name, cls = "") {
  return svg("svg", { class: `ico ${cls}`, viewBox: "0 0 24 24", "aria-hidden": "true" },
    ...ICONS[name].map((d) => svg("path", { d })));
}

// Data loading

async function load() {
  try {
    ui.state = await api("/api/state");
  } catch (err) {
    renderFatal(err.message);
    return;
  }
  const running = ui.state.progress && ui.state.progress.running;
  const locked = !ui.state.unlocked;
  if ((running || locked) && !ui.polling) ui.polling = setInterval(load, 1200);
  if (!running && !locked && ui.polling) { clearInterval(ui.polling); ui.polling = null; }
  render();
}

function groupsFiltered() {
  const test = FILTERS.find((f) => f[0] === ui.filter)[2];
  const q = ui.query.trim().toLowerCase();
  const order = { stale: 0, failed: 1, todo: 2, validated: 3, applied: 4 };
  return ui.state.groups
    .filter(test)
    .filter((g) => !q || [g.domain, ...g.decision.merges.map((m) => m.name), ...g.items.flatMap((i) => [item(i).name, item(i).username])]
      .some((v) => (v || "").toLowerCase().includes(q)))
    .sort((a, b) => order[a.status] - order[b.status]
      || (undecided(a) ? 0 : 1) - (undecided(b) ? 0 : 1)
      || (a.domain || "").localeCompare(b.domain || ""));
}

// Rendering

function renderFatal(message) {
  const app = document.getElementById("app");
  app.replaceChildren(h("div", { class: "splash" }, h("h1", {}, "Connection lost"),
    h("p", {}, message), h("p", {}, "Restart the tool, then use the link it prints.")));
}

function render() {
  const app = document.getElementById("app");
  const s = ui.state;
  if (!s.unlocked) {
    app.replaceChildren(renderLocked());
    return;
  }
  const scroll = document.querySelector(".detail, .page")?.scrollTop || 0;
  const listScroll = document.querySelector(".rows")?.scrollTop || 0;
  const body = ui.view === "review" ? renderReview() : ui.view === "logins" ? renderLogins() : renderHistory();
  app.replaceChildren(renderTop(), body);
  if (s.progress && (s.progress.running || s.progress.phase === "finished")) app.append(renderProgress());
  const d = document.querySelector(".detail, .page");
  if (d) d.scrollTop = scroll;
  const r = document.querySelector(".rows");
  if (r) r.scrollTop = listScroll;
}

function renderLocked() {
  const s = ui.state;
  return h("div", { class: "splash" },
    h("h1", {}, "Vault locked"),
    h("p", {}, "A terminal window runs the Bitwarden CLI, which asks for your master password. "
      + "This tool only receives the session key, kept in memory."),
    s.unlockPending ? h("p", {}, "Waiting for the terminal window…") : null,
    s.unlockError ? h("p", { class: "note err" }, s.unlockError) : null,
    h("button", {
      class: "btn primary", onclick: async () => {
        try { await api("/api/unlock", {}); } catch (err) { toast(err.message); }
        load();
      },
    }, s.unlockPending ? "Open the terminal again" : "Unlock in a terminal window"));
}

function renderTop() {
  const s = ui.state;
  const open = s.groups.filter((g) => g.status !== "applied");
  const validated = s.groups.filter((g) => g.status === "validated");
  const applied = s.groups.filter((g) => g.status === "applied").length;
  const total = s.groups.length || 1;
  const tab = (id, label) => h("button", { class: ui.view === id ? "on" : "", onclick: () => { ui.view = id; render(); } }, label);
  return h("header", { class: "top" },
    h("span", { class: "brand" }, "Duplicate merger"),
    s.demo && h("span", { class: "tag demo", title: "Changes stay in memory and are lost when you quit" }, "Demo vault, made-up data"),
    h("nav", { class: "tabs" }, tab("review", `Review (${open.length})`), tab("logins", `All logins (${Object.keys(s.items).length})`),
      tab("history", `History (${s.runs.length})`)),
    h("div", { class: "progress", title: "applied / validated / total groups" },
      h("div", { class: "bar" }, h("i", { class: "a", style: `width:${(applied / total) * 100}%` }),
        h("i", { class: "v", style: `width:${(validated.length / total) * 100}%` })),
      `${applied} applied · ${validated.length} validated · ${s.groups.length}`),
    h("span", { class: "spacer" }),
    h("button", { class: "ibtn", title: "Sync with Bitwarden", "aria-label": "Sync with Bitwarden", onclick: refresh }, icon("refresh")),
    h("button", { class: "btn primary", disabled: !validated.length, onclick: openApplyDialog }, icon("check"), "Apply ",
      h("b", { class: "count" }, validated.length)),
    h("button", { class: "ibtn bare", title: "Quit", "aria-label": "Quit", onclick: quit }, icon("power")));
}

function renderReview() {
  const groups = groupsFiltered();
  if (!groups.some((g) => g.id === ui.selected)) ui.selected = groups[0]?.id || null;
  const counts = Object.fromEntries(FILTERS.map(([id, , test]) => [id, ui.state.groups.filter(test).length]));
  const list = h("aside", { class: "list" },
    h("div", { class: "filters" },
      h("input", {
        class: "search", type: "search", placeholder: "Search domain, name, username", value: ui.query, id: "q",
        oninput: (e) => { ui.query = e.target.value; rerenderList(); },
      }),
      h("div", { class: "chips" }, FILTERS.map(([id, label]) => h("button", {
        class: `chip ${ui.filter === id ? "on" : ""}`, onclick: () => { ui.filter = id; render(); },
      }, `${label} ${counts[id]}`)))),
    h("div", { class: "rows" }, renderRows(groups)));
  const g = ui.selected && groupById(ui.selected);
  return h("div", { class: "main" }, list, h("section", { class: "detail" }, g ? renderGroup(g) : h("div", { class: "empty" },
    ui.state.groups.length ? "Nothing in this filter." : "No duplicates found. Use All logins to group items by hand.")));
}

function renderRows(groups) {
  if (!groups.length) return h("div", { class: "empty" }, "No group.");
  return groups.map((g) => {
    const users = [...new Set(g.items.map((i) => item(i).username).filter(Boolean))];
    return h("div", {
      class: `row ${g.kind} ${g.status} ${g.id === ui.selected ? "sel" : ""}`, title: STATUS_LABEL[g.status],
      onclick: () => { ui.selected = g.id; ui.mode = null; render(); },
    },
    h("span", { class: "t" }, groupName(g)),
    h("span", { class: "k" }, g.status === "validated" || g.status === "applied" ? icon("check")
      : g.kind === "conflict" ? icon("split") : null, g.items.length),
    h("span", { class: "s" }, users.join(", ") || "(no username)", g.reason ? ` · ${g.reason}` : ""));
  });
}

function rerenderList() {
  const rows = document.querySelector(".rows");
  if (rows) rows.replaceChildren(...[renderRows(groupsFiltered())].flat());
}

// Group detail: logins of the group, merges drawn as a tree under the merged login

function editable(g) { return OPEN.has(g.status) && !ui.state.progress?.running; }

const newest = (ids) => [...ids].sort((a, b) => (item(b).revision || "").localeCompare(item(a).revision || ""));

function chooseKeep(ids) {
  const order = newest(ids);
  return order.find((i) => item(i).passkeys) || order.find((i) => item(i).attachments) || order[0];
}

function newMerge(g, ids) {
  const order = newest(ids);
  const keep = chooseKeep(ids);
  const notes = [];
  const seen = new Set();
  for (const i of [keep, ...order.filter((x) => x !== keep)]) {
    const label = g.notesLabels[i];
    if (label && !seen.has(label)) { seen.add(label); notes.push(i); }
  }
  return {
    keep, include: g.items.filter((i) => ids.includes(i)), name: g.domain || item(keep).name, urisFrom: [...ids], uris: [],
    usernameFrom: keep, passwordFrom: keep, totpFrom: g.totpLabels[keep] ? keep : order.find((i) => g.totpLabels[i]) || null,
    notesFrom: notes, folderFrom: item(keep).folder ? keep : order.find((i) => item(i).folder) || null,
  };
}

// Keep each merge consistent after logins move in or out of it.
function settle(g, d) {
  const minimum = g.kind === "rename" ? 1 : 2;
  d.merges = d.merges.filter((m) => m.done || m.include.length >= minimum);
  for (const m of d.merges) {
    if (m.done) continue;
    m.include = g.items.filter((i) => m.include.includes(i));
    const inc = (i) => m.include.includes(i);
    const top = newest(m.include)[0];
    m.keep = chooseKeep(m.include);
    if (!inc(m.usernameFrom)) m.usernameFrom = top;
    if (!inc(m.passwordFrom)) m.passwordFrom = top;
    if (m.totpFrom && !inc(m.totpFrom)) m.totpFrom = null;
    if (m.folderFrom && !inc(m.folderFrom)) m.folderFrom = null;
    m.notesFrom = m.notesFrom.filter(inc);
    if (m.urisFrom) {
      m.urisFrom = m.urisFrom.filter(inc);
      if (!m.urisFrom.length) m.urisFrom = [...m.include];
    }
  }
  const merged = new Set(d.merges.flatMap((m) => m.include));
  d.trash = d.trash.filter((i) => !merged.has(i));
}

const mergeOf = (d, id) => d.merges.find((m) => m.include.includes(id));

function takeOut(d, id) {
  for (const m of d.merges) if (!m.done) m.include = m.include.filter((i) => i !== id);
}

function addTo(d, m, id) {
  if (m.include.includes(id)) return;
  takeOut(d, id);
  m.include.push(id);
  if (m.urisFrom) m.urisFrom.push(id);
}

function mergeWith(g, d, id, targetId) {
  const target = mergeOf(d, targetId);
  if (target) { addTo(d, target, id); return; }
  takeOut(d, id);
  d.merges.push(newMerge(g, [targetId, id]));
}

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

function shortUri(uri) {
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)(.*)$/i.exec(uri || "");
  if (!match) return [uri || "", ""];
  return [match[1], match[2] === "/" ? "" : match[2]];
}

function renderGroup(g) {
  const d = decisionOf(g);
  const canEdit = editable(g);
  const mode = ui.mode && ui.mode.gid === g.id ? ui.mode : null;
  const reasonTag = g.reason ? h("span", { class: `kind ${g.kind}` }, g.kind === "conflict" ? icon("split") : null, g.reason) : null;
  const head = h("div", { class: "ghead" },
    h("h2", {}, g.domain || groupName(g)),
    g.kind === "manual" || g.kind === "rename" ? h("span", { class: "tag" }, KIND_LABEL[g.kind]) : null,
    reasonTag,
    g.status !== "todo" ? h("span", { class: `tag ${g.status}` }, STATUS_LABEL[g.status]) : null);
  const notes = [];
  if (g.note) notes.push(h("div", { class: g.status === "failed" ? "note err" : "note" }, g.note));
  if (g.status === "applied") {
    notes.push(h("div", { class: "note info" }, "Applied. ",
      g.runId ? h("a", { class: "link", onclick: () => openReport(g.runId) }, "Open the report of this run") : null));
  }

  const cols = columns(g);
  const shell = h("div", { class: "gridshell" });
  const wrap = h("div", { class: "gridwrap" });
  const grid = h("div", { class: "grid", style: `--cols:${cols.map((c) => c.width).join(" ")}` });
  grid.append(h("div", { class: "hrow" }, h("div"), h("div"),
    cols.slice(2).map((c) => h("div", { class: c.differ ? "diff" : "" }, c.differ ? icon("neq") : null, c.label))));

  const ctx = { g, d, canEdit, mode, cols };
  const done = new Set();
  for (const id of g.items) {
    const m = mergeOf(d, id);
    if (m) {
      if (!done.has(m)) { done.add(m); grid.append(mergeBlock(ctx, m)); }
    } else grid.append(loginRow(ctx, id, null, false));
  }
  wrap.append(grid);
  shell.append(wrap);
  const edge = () => {
    shell.classList.toggle("scrolled", wrap.scrollLeft > 0);
    shell.classList.toggle("more", wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 2);
  };
  wrap.addEventListener("scroll", edge);
  requestAnimationFrame(edge);
  attachPopover(wrap);
  return h("div", { class: "group" }, head, notes, shell, renderActions(g, d, canEdit));
}

// Columns: hidden when no login of the group has a value.
function columns(g) {
  const items = g.items.map(item);
  const differ = (values) => new Set(values).size > 1;
  const cols = [
    { key: "lead", width: "112px" }, { key: "tree", width: "26px" },
    { key: "name", label: "Login", width: "minmax(180px, 1.4fr)" },
    { key: "user", label: "Username", width: "minmax(120px, .8fr)",
      differ: differ(items.map((i) => (i.username || "").trim().toLowerCase())) },
    { key: "uri", label: "Web address", width: "minmax(180px, 1.3fr)" },
    { key: "pw", label: "Password", width: "190px", differ: differ(g.items.map((i) => g.passwordLabels[i] || "")) },
  ];
  if (items.some((i) => i.hasTotp)) cols.push({ key: "totp", label: "TOTP", width: "170px", differ: differ(g.items.map((i) => g.totpLabels[i] || "")) });
  if (items.some((i) => i.notesLength)) cols.push({ key: "notes", label: "Notes", width: "170px", differ: differ(g.items.map((i) => g.notesLabels[i] || "")) });
  if (items.some((i) => i.folder)) cols.push({ key: "folder", label: "Folder", width: "120px" });
  if (items.some((i) => i.fields.length || i.attachments || i.passkeys || i.favorite || i.reprompt)) {
    cols.push({ key: "other", label: "Other", width: "minmax(160px, 1fr)" });
  }
  return cols;
}

function change(g, fn) {
  const d = clone(decisionOf(g));
  (ui.history[g.id] ||= []).push(clone(d));
  fn(d);
  settle(g, d);
  ui.mode = null;
  ui.drafts[g.id] = d;
  if (g.status === "validated") g.status = "todo";
  render();
  clearTimeout(ui.saveTimers[g.id]);
  ui.saveTimers[g.id] = setTimeout(() => save(g, "todo", true), 400);
}

function undo(g) {
  const past = ui.history[g.id];
  if (!past?.length) return;
  ui.drafts[g.id] = past.pop();
  ui.mode = null;
  if (g.status === "validated") g.status = "todo";
  render();
  clearTimeout(ui.saveTimers[g.id]);
  ui.saveTimers[g.id] = setTimeout(() => save(g, "todo", true), 400);
}

function rowState(mode, key) {
  if (!mode) return "";
  return mode.anchor === key ? " anchor" : mode.chosen.has(key) ? " chosen" : " selectable";
}

function toggleChosen(key) {
  ui.mode.chosen.has(key) ? ui.mode.chosen.delete(key) : ui.mode.chosen.add(key);
  render();
}

function mergeKey(m) { return `m:${m.include[0]}`; }

function confirmMerge(ctx) {
  const { g, d, mode } = ctx;
  const keys = [mode.anchor, ...mode.chosen];
  change(g, (x) => {
    const merges = keys.filter((k) => k.startsWith("m:")).map((k) => mergeOf(x, k.slice(2))).filter(Boolean);
    const logins = keys.filter((k) => !k.startsWith("m:"));
    const target = merges[0];
    if (target) {
      for (const m of merges.slice(1)) for (const id of [...m.include]) addTo(x, target, id);
      for (const id of logins) addTo(x, target, id);
    } else {
      x.trash = x.trash.filter((i) => !logins.includes(i));
      x.merges.push(newMerge(g, logins));
    }
  });
  void d;
}

function mergeButton(ctx, key) {
  const on = ctx.mode && ctx.mode.anchor === key;
  if (on) {
    return [
      h("button", { class: "mpill on", disabled: !ctx.mode.chosen.size, title: "Merge the checked logins",
        onclick: (e) => { e.stopPropagation(); confirmMerge(ctx); } }, "Merge"),
      h("button", { class: "act cancel", title: "Cancel (Esc)", "aria-label": "Cancel",
        onclick: (e) => { e.stopPropagation(); ui.mode = null; render(); } }, icon("out")),
    ];
  }
  return [h("button", { class: "mpill", title: "Merge with other logins",
    onclick: (e) => { e.stopPropagation(); ui.mode = { gid: ctx.g.id, anchor: key, chosen: new Set() }; render(); } }, "Merge")];
}

function chooser(key, on) {
  return h("button", { class: `choose ${on ? "on" : ""}`, title: on ? "Remove from this merge" : "Add to this merge",
    onclick: (e) => { e.stopPropagation(); toggleChosen(key); } }, icon("check"));
}

function dragHandle(ctx, row, id) {
  const grip = h("span", { class: "grip", title: "Drag onto another login to merge" }, icon("grip"));
  grip.addEventListener("mousedown", () => { row.draggable = true; });
  grip.addEventListener("mouseup", () => { row.draggable = false; });
  row.addEventListener("dragstart", (e) => { ui.dragId = id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); });
  row.addEventListener("dragend", () => { ui.dragId = null; row.draggable = false; });
  return grip;
}

function dropTarget(row, onDrop) {
  row.addEventListener("dragover", (e) => { if (!ui.dragId) return; e.preventDefault(); row.classList.add("drop"); });
  row.addEventListener("dragleave", () => row.classList.remove("drop"));
  row.addEventListener("drop", (e) => {
    e.preventDefault();
    row.classList.remove("drop");
    const id = ui.dragId;
    ui.dragId = null;
    if (id) onDrop(id);
  });
}

function loginRow(ctx, id, m, last) {
  const { g, d, canEdit, mode } = ctx;
  const it = item(id);
  const trashed = !m && d.trash.includes(id);
  const row = h("div", { class: `r${m ? ` kid${last ? " last" : ""}` : ""}${trashed ? " trashed" : ""}${m ? "" : rowState(mode, id)}` });
  const lead = h("div", { class: "c lead" });
  if (canEdit && !m && !mode) {
    lead.append(dragHandle(ctx, row, id));
    dropTarget(row, (src) => { if (src !== id) change(g, (x) => mergeWith(g, x, src, id)); });
  } else lead.append(h("span", { class: "grip" }));
  if (canEdit && m && !m.done) {
    lead.append(h("button", { class: "act x", title: "Take out of this merge: left untouched", "aria-label": "Take out",
      onclick: () => change(g, (x) => takeOut(x, id)) }, icon("out")));
  } else if (canEdit && !m) {
    if (mode && mode.anchor !== id) {
      lead.append(chooser(id, mode.chosen.has(id)));
      row.addEventListener("click", () => toggleChosen(id));
    } else {
      lead.append(...mergeButton(ctx, id));
      if (!mode) {
        lead.append(trashed
          ? h("button", { class: "act t", title: "Keep this login", "aria-label": "Keep", onclick: () => change(g, (x) => { x.trash = x.trash.filter((i) => i !== id); }) }, icon("undo"))
          : h("button", { class: "act t", title: "Move to the trash", "aria-label": "Move to the trash", onclick: () => change(g, (x) => { x.trash.push(id); }) }, icon("trash")));
      }
    }
  }
  const tree = h("div", { class: "c tree" });
  if (m) {
    tree.append(svg("svg", { class: "trunk", viewBox: "0 0 26 100", preserveAspectRatio: "none", "aria-hidden": "true" },
      svg("line", { x1: "11.5", y1: "0", x2: "11.5", y2: "100", "vector-effect": "non-scaling-stroke" })));
    tree.append(svg("svg", { class: "branch", viewBox: "0 0 30 12", "aria-hidden": "true" }, svg("path", { d: "M11.5 0 Q11.5 10.5 22 10.5 H30" })));
  }
  row.append(lead, tree);

  const canPick = canEdit && m && !m.done && !mode;
  const differ = (key, values) => new Set(values).size > 1;
  const membersOf = m ? m.include : [];
  function cell(key, content, pick) {
    const c = h("div", { class: `c flex ${key}` });
    if (pick) {
      const on = pick.on;
      c.classList.add("pickable");
      if (!on) c.classList.add("unpicked");
      c.append(h("button", { class: `pick ${on ? "on" : ""}`, title: on ? "Used in the merged login" : "Use in the merged login",
        tabindex: "-1" }, icon("check")));
      c.addEventListener("click", () => change(g, (x) => pick.apply(mergeOf(x, id))));
    } else if (["uri", "pw", "totp", "notes", "folder", "user"].includes(key)) c.append(h("span", { class: "slot" }));
    c.append(...[content].flat().filter(Boolean));
    return c;
  }
  const single = (field, values, allowNone) => canPick && differ(field, values) ? {
    on: m[field] === id,
    apply: (x) => { x[field] = x[field] === id && allowNone ? null : id; },
  } : null;
  const multi = (field, values) => canPick && differ(field, values) ? {
    on: (m[field] || []).includes(id),
    apply: (x) => { x[field] = x[field].includes(id) ? x[field].filter((i) => i !== id) : [...x[field], id]; },
  } : null;

  for (const col of ctx.cols.slice(2)) {
    if (col.key === "name") {
      row.append(h("div", { class: "c" }, h("span", { class: "nmwrap" },
        h("span", { class: "nm cell-txt" }, it.name),
        h("span", { class: "mod", title: "Last modified" }, icon("clock"), date(it.revision)))));
    } else if (col.key === "user") {
      row.append(cell("user", h("span", { class: `cell-txt ${col.differ ? "" : "same"}` }, it.username || "(none)"),
        single("usernameFrom", membersOf.map((i) => (item(i).username || "").trim().toLowerCase()))));
    } else if (col.key === "uri") {
      const [hostPart, path] = shortUri(it.uris[0]?.uri);
      const full = it.uris.map((u) => u.uri).join("\n");
      const txt = h("span", { class: "cell-txt", "data-full": it.uris.length > 1 || path ? full : null }, hostPart || "(none)",
        path ? h("em", {}, path) : null);
      row.append(cell("uri", [txt, it.uris.length > 1 ? h("em", { class: "same" }, ` +${it.uris.length - 1}`) : null],
        m && !m.urisFrom ? null : multi("urisFrom", membersOf.map((i) => item(i).uris.map((u) => u.domain || u.uri).join()))));
    } else if (col.key === "pw") {
      row.append(cell("pw", secretChip(g, id, "password", g.passwordLabels[id]),
        single("passwordFrom", membersOf.map((i) => g.passwordLabels[i]))));
    } else if (col.key === "totp") {
      row.append(cell("totp", g.totpLabels[id] ? secretChip(g, id, "totp", g.totpLabels[id]) : h("span", { class: "same" }, "none"),
        single("totpFrom", membersOf.map((i) => g.totpLabels[i] || ""), true)));
    } else if (col.key === "notes") {
      row.append(cell("notes", g.notesLabels[id] ? secretChip(g, id, "notes", g.notesLabels[id]) : h("span", { class: "same" }, "none"),
        g.notesLabels[id] ? multi("notesFrom", membersOf.map((i) => g.notesLabels[i] || "")) : null));
    } else if (col.key === "folder") {
      row.append(cell("folder", it.folder ? folderTag(it.folder) : h("span", { class: "same" }, "none"),
        single("folderFrom", membersOf.map((i) => item(i).folder || ""), true)));
    } else if (col.key === "other") {
      const willTrash = trashed || (m && m.keep !== id);
      row.append(h("div", { class: "c" }, h("span", { class: "cell-txt other" }, otherBits(it, willTrash))));
    }
  }
  return row;
}

function otherBits(it, willTrash) {
  const bits = [];
  if (it.passkeys) bits.push(h("span", { class: willTrash ? "risk" : "" }, "passkey"));
  if (it.attachments) bits.push(h("span", { class: willTrash ? "risk" : "" }, `${it.attachments} attachment(s)`));
  for (const f of it.fields) bits.push(h("span", {}, `field: ${f}`));
  if (it.favorite) bits.push(h("span", {}, "favorite"));
  if (it.reprompt) bits.push(h("span", {}, "re-prompt"));
  return bits.flatMap((b, i) => (i ? [" · ", b] : [b]));
}

const folderTag = (name) => h("span", { class: "tagf" }, icon("folder"), name);

function secretChip(g, id, kind, letter) {
  const key = `${id}:${kind}`;
  const shown = ui.revealed[key];
  const color = letter ? (letter.charCodeAt(0) - 65) % 6 : 0;
  const text = shown !== undefined ? (kind === "notes" ? shown.split("\n")[0] : shown) : "••••••••";
  return h("span", { class: `chip-s ${shown !== undefined ? "open" : ""}` },
    h("i", { class: `sw s${color}` }),
    h("span", { class: "cell-txt", "data-full": shown !== undefined && kind === "notes" ? shown : null }, text),
    h("button", {
      class: "eye", title: shown !== undefined ? "Hide" : "Show", "aria-label": shown !== undefined ? "Hide" : "Show",
      onclick: async (e) => {
        e.stopPropagation();
        if (shown !== undefined) { delete ui.revealed[key]; render(); return; }
        try {
          ui.revealed[key] = (await api(`/api/secret?item=${encodeURIComponent(id)}&kind=${kind}`)).value;
          render();
        } catch (err) { toast(err.message); }
      },
    }, icon(shown !== undefined ? "eyeoff" : "eye")));
}

function mergeBlock(ctx, m) {
  const { g, canEdit, mode } = ctx;
  const key = mergeKey(m);
  const closed = ui.closed.has(`${g.id}:${key}`);
  const block = h("div", { class: `merge${closed ? " closed" : ""}${m.done ? " done" : ""}` });
  const head = h("div", { class: `r head${rowState(mode, key)}` });
  if (canEdit && !m.done && !mode) dropTarget(head, (src) => change(g, (x) => addTo(x, mergeOf(x, m.include[0]), src)));
  const lead = h("div", { class: "c lead" }, h("span", { class: "grip" }),
    h("button", { class: "act fold", title: closed ? "Expand" : "Collapse", "aria-label": closed ? "Expand" : "Collapse",
      onclick: (e) => { e.stopPropagation(); closed ? ui.closed.delete(`${g.id}:${key}`) : ui.closed.add(`${g.id}:${key}`); render(); } },
    icon("chev")));
  if (canEdit && !m.done && g.kind !== "rename") {
    if (mode && mode.anchor !== key) {
      lead.append(chooser(key, mode.chosen.has(key)));
      head.addEventListener("click", () => toggleChosen(key));
    } else lead.append(...mergeButton(ctx, key));
  }
  const tree = h("div", { class: "c tree" },
    svg("svg", { class: "trunk", viewBox: "0 0 26 100", preserveAspectRatio: "none", "aria-hidden": "true" },
      svg("line", { x1: "11.5", y1: "0", x2: "11.5", y2: "100", "vector-effect": "non-scaling-stroke" })),
    svg("svg", { class: "hubs", viewBox: "0 0 23 20", "aria-hidden": "true" },
      svg("circle", { class: "ring", cx: "11.5", cy: "10", r: "8.5" }), svg("circle", { class: "hub", cx: "11.5", cy: "10", r: "5" })));
  head.append(lead, tree);
  const src = (field) => (m[field] ? item(m[field]) : null);
  for (const col of ctx.cols.slice(2)) {
    if (col.key === "name") {
      head.append(h("div", { class: "c" }, h("input", {
        class: "nmi", value: m.name, disabled: !canEdit || m.done, title: "Name of the merged login", "aria-label": "Name of the merged login",
        onclick: (e) => e.stopPropagation(),
        onchange: (e) => change(g, (x) => { mergeOf(x, m.include[0]).name = e.target.value.trim() || m.name; }),
      })));
    } else if (col.key === "user") {
      head.append(h("div", { class: "c flex" }, h("span", { class: "slot" }), h("span", { class: "cell-txt" }, src("usernameFrom")?.username || "")));
    } else if (col.key === "uri") {
      const uris = resultUris(g, m);
      const [hostPart] = shortUri(uris[0]);
      head.append(h("div", { class: "c flex uri" }, h("span", { class: "slot" }),
        h("span", { class: "cell-txt", "data-full": uris.length > 1 ? uris.join("\n") : null }, hostPart),
        uris.length > 1 ? h("em", { class: "same" }, ` +${uris.length - 1}`) : null));
    } else if (col.key === "pw") {
      head.append(h("div", { class: "c flex" }, h("span", { class: "slot" }), secretChip(g, m.passwordFrom, "password", g.passwordLabels[m.passwordFrom])));
    } else if (col.key === "totp") {
      head.append(h("div", { class: "c flex" }, h("span", { class: "slot" }),
        m.totpFrom ? secretChip(g, m.totpFrom, "totp", g.totpLabels[m.totpFrom]) : h("span", { class: "same" }, "none")));
    } else if (col.key === "notes") {
      head.append(h("div", { class: "c flex" }, h("span", { class: "slot" }),
        m.notesFrom.length ? h("span", { class: "chip-s" }, m.notesFrom.map((i) => h("i", { class: `sw s${(g.notesLabels[i].charCodeAt(0) - 65) % 6}` })),
          h("span", { class: "same" }, m.notesFrom.length > 1 ? ` ${m.notesFrom.length} notes` : " ")) : h("span", { class: "same" }, "none")));
    } else if (col.key === "folder") {
      head.append(h("div", { class: "c flex" }, h("span", { class: "slot" }), m.folderFrom ? folderTag(item(m.folderFrom).folder) : null));
    } else if (col.key === "other") {
      const fields = [...new Set(m.include.flatMap((i) => item(i).fields))];
      head.append(h("div", { class: "c" }, h("span", { class: "cell-txt other" }, fields.map((f) => `field: ${f}`).join(" · "))));
    }
  }
  block.append(head);
  m.include.forEach((id, i) => block.append(loginRow(ctx, id, m, i === m.include.length - 1)));
  return block;
}

// Full text over a cell whose content is cut, or over a multi-line value
function attachPopover(wrap) {
  let tip = null;
  wrap.addEventListener("mouseover", (e) => {
    const t = e.target.closest?.(".cell-txt");
    if (!t) return;
    const full = t.dataset.full;
    if (!full && t.scrollWidth <= t.clientWidth) return;
    const cellEl = t.closest(".c");
    const cr = cellEl.getBoundingClientRect();
    const tr = t.getBoundingClientRect();
    const wr = wrap.getBoundingClientRect();
    const cs = getComputedStyle(t);
    tip?.remove();
    tip = h("div", { class: "tip" }, full || t.textContent);
    Object.assign(tip.style, {
      font: cs.font, color: cs.color, letterSpacing: cs.letterSpacing,
      left: `${tr.left - 11}px`, top: `${cr.top}px`, minWidth: `${cr.right - tr.left + 11}px`,
      maxWidth: `${wr.right - tr.left + 3}px`, minHeight: `${cr.height}px`,
    });
    document.body.append(tip);
    const leave = (ev) => {
      if (ev.relatedTarget && cellEl.contains(ev.relatedTarget)) return;
      tip?.remove();
      tip = null;
      cellEl.removeEventListener("mouseleave", leave);
    };
    cellEl.addEventListener("mouseleave", leave);
  });
  wrap.addEventListener("scroll", () => { tip?.remove(); tip = null; });
}

function summary(d) {
  const merges = d.merges.filter((m) => !m.done);
  const trash = merges.reduce((n, m) => n + m.include.length - 1, 0) + d.trash.length;
  const parts = [];
  if (merges.length) parts.push(`${merges.length} merge${merges.length > 1 ? "s" : ""}`);
  if (trash) parts.push(`${trash} to trash`);
  return parts.join(" · ") || "no change";
}

function renderActions(g, d, canEdit) {
  if (!canEdit) return null;
  return h("div", { class: "actions" },
    h("button", { class: "btn primary validate", onclick: () => validate(g, true) }, icon("check"),
      g.status === "validated" ? "Validated" : "Validate", h("small", {}, summary(d))),
    g.status === "validated" ? h("button", { class: "btn", onclick: () => save(g, "todo") }, "Unvalidate") : null,
    h("button", { class: "ibtn", title: "Undo (Ctrl+Z)", "aria-label": "Undo", disabled: !ui.history[g.id]?.length, onclick: () => undo(g) }, icon("undo")),
    h("span", { class: "spacer" }),
    h("span", { class: "small" }, h("span", { class: "kbd" }, "V"), " validate  ", h("span", { class: "kbd" }, "J"), " ",
      h("span", { class: "kbd" }, "K"), " next / previous"));
}

async function save(g, status, quiet = false) {
  clearTimeout(ui.saveTimers[g.id]);
  const d = decisionOf(g);
  try {
    await api("/api/group/update", { id: g.id, decision: d, status });
    g.decision = d;
    g.status = status;
    if (ui.drafts[g.id] === d) delete ui.drafts[g.id];
  } catch (err) {
    toast(err.message);
    if (!quiet) throw err;
  }
  if (!quiet) await load();
}

async function validate(g, next) {
  try { await save(g, "validated"); } catch { return; }
  if (next) move(1, g.id);
}

function move(step, fromId = ui.selected) {
  const groups = groupsFiltered();
  if (!groups.length) return;
  const idx = groups.findIndex((g) => g.id === fromId);
  let target = groups[Math.min(Math.max(idx + step, 0), groups.length - 1)];
  if (idx < 0) target = groups[0];
  ui.selected = target.id;
  ui.mode = null;
  render();
}

async function refresh() {
  try { await api("/api/refresh", {}); toast("Synced with Bitwarden."); } catch (err) { toast(err.message); }
  load();
}

async function quit() {
  if (!confirm("Quit the tool? Your decisions are saved and you can resume later.")) return;
  try { await api("/api/quit", {}); } catch { /* server already gone */ }
  document.getElementById("app").replaceChildren(h("div", { class: "splash" }, h("h1", {}, "Stopped"),
    h("p", {}, "Your decisions are saved in the work file. Run the tool again to resume.")));
  if (ui.polling) clearInterval(ui.polling);
}

// Apply

function openApplyDialog() {
  const validated = ui.state.groups.filter((g) => g.status === "validated");
  const merges = validated.flatMap((g) => g.decision.merges.filter((m) => !m.done));
  const trash = merges.reduce((n, m) => n + m.include.length - 1, 0) + validated.reduce((n, g) => n + g.decision.trash.length, 0);
  const left = validated.filter((g) => untouched(g.decision)).length;
  const backup = h("input", { type: "checkbox", checked: true });
  const bg = h("div", { class: "modal-bg", onclick: (e) => { if (e.target === bg) bg.remove(); } },
    h("div", { class: "modal" },
      h("h3", {}, "Apply the validated groups"),
      h("p", {}, `${merges.length} merge(s), ${trash} login(s) sent to the trash, ${left} group(s) left untouched. `
        + "Groups still to review are not touched."),
      h("p", { class: "small" }, "Before each group, the tool checks with Bitwarden that no item changed since your review. "
        + "Changed groups are skipped and listed in the report."),
      h("label", {}, backup, " Make an encrypted backup first (bw may ask for your master password in the terminal)"),
      h("div", { class: "foot" },
        h("button", { class: "btn", onclick: () => bg.remove() }, "Cancel"),
        h("button", {
          class: "btn primary", onclick: async () => {
            bg.remove();
            try {
              await api("/api/apply", { groups: validated.map((g) => g.id), backup: backup.checked });
            } catch (err) { toast(err.message); }
            load();
          },
        }, "Apply"))));
  document.body.append(bg);
}

function renderProgress() {
  const p = ui.state.progress;
  const done = p.phase === "finished";
  return h("div", { class: "modal-bg" }, h("div", { class: "modal" },
    h("h3", {}, done ? "Finished" : "Applying changes…"),
    h("div", { class: "bar", style: "height:8px;margin:12px 0" }, h("i", { class: "a", style: `width:${(p.done / (p.total || 1)) * 100}%` })),
    h("div", { class: "small" }, `${p.done} / ${p.total} · ${p.phase}`),
    p.error ? h("div", { class: "note err" }, p.error) : null,
    done ? h("div", { class: "foot" },
      h("button", { class: "btn", onclick: () => { ui.state.progress = {}; render(); } }, "Close"),
      p.runId ? h("button", { class: "btn primary", onclick: () => { ui.state.progress = {}; render(); openReport(p.runId); } }, "Open the report") : null)
      : h("p", { class: "small" }, "Keep this page and the tool open until the end.")));
}

async function openReport(runId) {
  const tab = window.open("", "_blank");
  try {
    const html = await api(`/api/report?run=${encodeURIComponent(runId)}`);
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    if (tab) tab.location = url; else window.location = url;
  } catch (err) {
    if (tab) tab.close();
    toast(err.message);
  }
}

// All logins

function renderLogins() {
  const s = ui.state;
  const q = ui.loginQuery.trim().toLowerCase();
  const all = Object.values(s.items).sort((a, b) => (a.domain || a.name).localeCompare(b.domain || b.name));
  const scoped = all.filter((i) => ui.loginScope === "all" || (ui.loginScope === "free" ? !i.groupId : !!i.groupId));
  const shown = scoped.filter((i) => !q || [i.name, i.username, i.domain, ...i.uris.map((u) => u.uri)]
    .some((v) => (v || "").toLowerCase().includes(q)));
  const limit = 400;
  for (const id of [...ui.picked]) if (!s.items[id]) ui.picked.delete(id);
  const picked = [...ui.picked];
  const scope = (id, label) => h("button", { class: `chip ${ui.loginScope === id ? "on" : ""}`, onclick: () => { ui.loginScope = id; render(); } }, label);
  const rows = shown.slice(0, limit).map((i) => {
    const g = i.groupId && groupById(i.groupId);
    return h("tr", {},
      h("td", {}, h("input", {
        type: "checkbox", checked: ui.picked.has(i.id),
        onchange: (e) => { if (e.target.checked) ui.picked.add(i.id); else ui.picked.delete(i.id); render(); },
      })),
      h("td", {}, i.name), h("td", {}, i.username), h("td", {}, i.domains.join(", ") || h("span", { class: "small" }, "(none)")),
      h("td", { class: "uris" }, i.uris.map((u) => h("div", {}, u.uri))),
      h("td", {}, g ? h("a", { class: "link", onclick: () => { ui.view = "review"; ui.filter = "all"; ui.selected = g.id; render(); } },
        `${groupName(g)} (${STATUS_LABEL[g.status]})`) : i.released ? h("span", { class: "small" }, "taken out by you") : ""));
  });
  return h("main", { class: "page" },
    h("div", { class: "toolbar" },
      h("input", {
        class: "search", type: "search", placeholder: "Search name, username, URI", value: ui.loginQuery,
        oninput: (e) => { ui.loginQuery = e.target.value; render(); document.querySelector(".toolbar .search")?.focus(); },
      }),
      h("div", { class: "chips" }, scope("free", "Not in a group"), scope("grouped", "In a group"), scope("all", "All")),
      h("span", { class: "spacer" }),
      h("span", { class: "small" }, `${picked.length} selected`),
      h("button", {
        class: "btn", disabled: picked.length < 2, title: "Group the selected logins by hand (e.g. amazon.fr and amazon.com)",
        onclick: async () => {
          try {
            const res = await api("/api/group/create", { items: picked });
            ui.picked.clear(); ui.view = "review"; ui.filter = "all"; ui.selected = res.id;
          } catch (err) { toast(err.message); }
          load();
        },
      }, "Group selected"),
      h("button", {
        class: "btn", disabled: !picked.length, title: "Rename the selected logins after their domain (not in a group only)",
        onclick: async () => {
          try {
            const res = await api("/api/rename", { items: picked });
            ui.picked.clear();
            toast(`${res.count} rename(s) added and validated. Review them in Review > Validated.`);
          } catch (err) { toast(err.message); }
          load();
        },
      }, "Rename after domain"),
      picked.length ? h("button", { class: "btn ghost", onclick: () => { ui.picked.clear(); render(); } }, "Clear") : null),
    h("table", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Name"), h("th", {}, "Username"), h("th", {}, "Domain"),
      h("th", {}, "URIs"), h("th", {}, "Group")), rows),
    shown.length > limit ? h("p", { class: "small" }, `${shown.length - limit} more: refine the search.`) : null,
    !shown.length ? h("div", { class: "empty" }, "No login.") : null);
}

// History

function renderHistory() {
  const runs = ui.state.runs;
  return h("main", { class: "page" },
    h("p", { class: "small" }, "Reports are also saved as HTML files and can be opened without the tool. Work file: ",
      h("code", {}, ui.state.workfile)),
    runs.length ? h("table", {}, h("tr", {}, h("th", {}, "Run"), h("th", {}, "Edited"), h("th", {}, "Trashed"),
      h("th", {}, "Decided by you"), h("th", {}, "Not applied"), h("th", {}, "Report file"), h("th", {}, "")),
    runs.map((r) => h("tr", {},
      h("td", {}, date(r.started)), h("td", {}, r.counts.edited ?? 0), h("td", {}, r.counts.trashed ?? 0),
      h("td", {}, r.counts.byYou ?? 0), h("td", {}, (r.counts.stale ?? 0) + (r.counts.failed ?? 0)),
      h("td", { class: "uris" }, r.report || ""),
      h("td", {}, h("button", { class: "btn small", onclick: () => openReport(r.id) }, "Open")))))
      : h("div", { class: "empty" }, "No run yet."));
}

// Keyboard

document.addEventListener("keydown", (e) => {
  if (!ui.state?.unlocked || ui.view !== "review" || document.querySelector(".modal-bg")) return;
  const sel = ui.selected && groupById(ui.selected);
  if (e.key === "Escape" && ui.mode) { ui.mode = null; render(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && sel && editable(sel) && e.target.tagName !== "INPUT") {
    e.preventDefault();
    undo(sel);
    return;
  }
  if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const g = ui.selected && groupById(ui.selected);
  if (e.key === "j") move(1);
  else if (e.key === "k") move(-1);
  else if (e.key === "v" && g && editable(g)) validate(g, true);
  else if (e.key === "/") { e.preventDefault(); document.getElementById("q")?.focus(); }
});

// Start

const fromHash = new URLSearchParams(location.hash.slice(1)).get("t");
if (fromHash) {
  sessionStorage.setItem("bwdedupe-token", fromHash);
  history.replaceState(null, "", location.pathname);
}
ui.token = fromHash || sessionStorage.getItem("bwdedupe-token") || "";
load();
