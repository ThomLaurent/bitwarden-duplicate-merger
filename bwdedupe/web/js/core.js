// UI of the duplicate merger. Every vault value is rendered with textContent, never as HTML.

const OPEN = new Set(["todo", "validated", "stale", "failed"]);
const OPEN_REVIEW = new Set(["todo", "stale", "failed"]);
const FILTERS = [
  ["all", "All", null, () => true],
  ["review", "To review", "pencil", (g) => OPEN_REVIEW.has(g.status)],
  ["validated", "Validated", "check", (g) => g.status === "validated"],
  ["applied", "Applied", "upload", (g) => g.status === "applied"],
];
const STATE_TIP = {
  conflict: ["Needs your choice", "The logins differ (password, TOTP...), so nothing is merged until you decide."],
  rule: ["Merge suggested", "Same username and password"],
  skipped: ["No suggestion", "These logins are never merged on their own (passkeys on several, for example)."],
  manual: ["Your group", "You grouped these logins by hand."],
  rename: ["Rename", "You asked to rename this login after its domain."],
  validated: ["Validated", "Runs when you click Apply."],
  applied: ["Applied", "Done in the vault, see History."],
  stale: ["Changed in the vault", "A login changed since your review."],
  failed: ["Failed", "Bitwarden refused a change."],
};
// The list shows where a group stands; what the rule did shows in the group itself.
const STATE_ICON = { validated: "check", applied: "upload", stale: "warn", failed: "warn" };
const KIND_ICON = { conflict: "split", rule: "join", skipped: "skip", manual: "pencil", rename: "pencil" };

// Tooltips wait for the mouse to rest, then follow at once while it moves from one to the next.
let tipClosed = -Infinity;
const tipWait = () => (performance.now() - tipClosed < 500 ? 0 : 600);
const tipShut = () => { tipClosed = performance.now(); };
const NOTES_SEPARATOR = "\n\n----\n\n";
const FIELD_ICON = { 0: "fieldText", 1: "fieldHidden", 2: "fieldCheckbox", 3: "fieldLinked" };

const pref = (k, v) => {
  try {
    if (v === undefined) return localStorage.getItem(`bwdedupe-${k}`);
    localStorage.setItem(`bwdedupe-${k}`, v);
  } catch { /* storage blocked: the default applies */ }
  return null;
};

const ui = {
  token: "", state: null, view: "review", report: null, filter: "all", query: "", selected: null,
  drafts: {}, saveTimers: {}, history: {}, revealed: {}, show: { password: false, totp: false },
  mode: null, preview: null, scroll: 0, names: {}, themeAsk: false, sideClosed: pref("side") === "1", setupKey: "", changeServer: false,
  auth: { email: "", password: "", method: "", code: "", show: false },
  loginQuery: "", loginScope: "free", picked: new Set(), polling: null, bridge: null,
};

// Helpers

const FIELD_BOX = '<rect x="1.5" y="5" width="16" height="14" rx="3" fill="currentColor"/><path d="M21 4.5v15"/><path d="M19.5 4.5h3"/><path d="M19.5 19.5h3"/>';
const P = {
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3.9L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.9 3.9L20 15"/><path d="M20 20v-5h-5"/>',
  power: '<path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  split: '<path d="M12 20v-6"/><path d="M12 14 6 6"/><path d="m12 14 6-8"/><path d="M6 10V6h4"/><path d="M18 10V6h-4"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  upload: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.5 3.8 3.8 0 0 1-.3 7.5"/><path d="M12 20.5v-8"/><path d="m9 15 3-3 3 3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  out: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  trash: '<path d="M4.5 6.5h15"/><path d="M9.5 6.5V4.5h5v2"/><path d="M6.5 6.5l.8 12a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-12"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g>',
  down: '<path d="M12 5v14"/><path d="m6.5 13.5 5.5 5.5 5.5-5.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  login: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M3.5 12H14"/><path d="m10 8 4 4-4 4"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5"/>',
  terminal: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="m7 9.5 3 2.5-3 2.5"/><path d="M12.5 15H17"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 20 20 4"/>',
  download: '<path d="M12 3.5v11"/><path d="m7.5 10 4.5 4.5 4.5-4.5"/><path d="M4.5 14.5v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3.5"/>',
  clip: '<path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  skip: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/>',
  join: '<path d="M8 20v-5l4-4 4 4v5"/><path d="M12 11V4"/><path d="M8.5 7.5 12 4l3.5 3.5"/>',
  note: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5"/><path d="M9 12h7"/><path d="M9 15.5h7"/>',
  // Custom fields: a filled field box with a text cursor, the type drawn inside.
  fieldText: `${FIELD_BOX}<g class="ink"><path d="M5.5 9.2V8.5h8v.7"/><path d="M9.5 8.5v7"/><path d="M8 15.5h3"/></g>`,
  fieldHidden: `${FIELD_BOX}<g class="ink"><path d="M7.6 11.2V9.9a1.9 1.9 0 0 1 3.8 0v1.3"/><rect class="fill" x="6.2" y="11.2" width="6.6" height="4.6" rx="1"/></g>`,
  fieldCheckbox: `${FIELD_BOX}<g class="ink"><path d="m5.8 12.2 2.6 2.6 4.9-5.3"/></g>`,
  fieldLinked: `${FIELD_BOX}<g class="ink"><path d="M8.2 9.3H7.3a2.7 2.7 0 0 0 0 5.4h.9"/><path d="M10.8 9.3h.9a2.7 2.7 0 0 1 0 5.4h-.9"/><path d="M7.4 12h4.2"/></g>`,
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5"/><path d="m16 7 2.5 2.5"/><path d="m14 9 2 2"/>',
  warn: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5"/><path d="M12 17.5h.01"/>',
  panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  back: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
  external: '<path d="M14 4.5h5.5V10"/><path d="M19.5 4.5 11 13"/><path d="M17.5 13.5v5a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V8A1.5 1.5 0 0 1 6 6.5h5"/>',
};
const SVG = "http://www.w3.org/2000/svg";
function icon(name, cls = "") {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("class", `ico ${name.startsWith("field") ? "field " : ""}${cls}`.trim());
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = P[name]; // static markup, never vault data
  return s;
}

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked" || k === "disabled" || k === "selected" || k === "hidden") el[k] = Boolean(v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

async function api(path, body) {
  if (ui.bridge) {
    const res = await ui.bridge.call(body === undefined ? "GET" : "POST", path, body ?? null);
    if (res.status !== 200) throw new Error(res.data?.error || `error ${res.status}`);
    return res.data;
  }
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

const secret = (id, kind, index = 0) =>
  api(`/api/secret?item=${encodeURIComponent(id)}&kind=${kind}&index=${index}`).then((r) => r.value);

function toast(message) {
  document.querySelector(".toast")?.remove();
  const el = h("div", { class: "toast" }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}

const clone = (v) => JSON.parse(JSON.stringify(v));
const item = (id) => ui.state.items[id] || { id, name: "(not in vault)", username: "", uris: [], missing: true, fields: [],
  attachmentFiles: [], domains: [] };
const groupById = (id) => ui.state.groups.find((g) => g.id === id);
const decisionOf = (g) => ui.drafts[g.id] || g.decision;
const day = (iso) => (iso ? iso.slice(0, 10) : "");
const date = (iso) => (iso ? iso.slice(0, 16).replace("T", " ") : "");
const groupName = (g) => g.domain || g.decision.merges[0]?.name || item(g.items[0]).name;
const groupState = (g) => (["validated", "applied", "stale", "failed"].includes(g.status) ? g.status : g.kind);
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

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
  if (!locked && ui.auth.password) ui.auth = { email: "", password: "", method: "", code: "", show: false };
  if ((running || locked) && !ui.polling) ui.polling = setInterval(load, 1200);
  if (!running && !locked && ui.polling) { clearInterval(ui.polling); ui.polling = null; }
  render();
}

function groupsFiltered() {
  const test = FILTERS.find((f) => f[0] === ui.filter)[3];
  const q = ui.query.trim().toLowerCase();
  // Groups keep their place when validated or applied; only problems move to the top.
  const order = { stale: 0, failed: 1, todo: 2, validated: 2, applied: 2 };
  const undecided = (g) => (g.suggestion.merges.length ? 1 : 0);
  return ui.state.groups
    .filter(test)
    .filter((g) => !q || [g.domain, ...g.decision.merges.map((m) => m.name), ...g.items.flatMap((i) => [item(i).name, item(i).username])]
      .some((v) => (v || "").toLowerCase().includes(q)))
    .sort((a, b) => order[a.status] - order[b.status] || undecided(a) - undecided(b)
      || (a.domain || "").localeCompare(b.domain || ""));
}

// Theme: the system setting until the user picks one

const theme = () => document.documentElement.dataset.theme
  || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  pref("theme", t);
  ui.themeAsk = false;
  render();
}
if (pref("theme")) document.documentElement.dataset.theme = pref("theme");

// Rendering

function renderFatal(message) {
  document.getElementById("app").replaceChildren(h("div", { class: "splash" }, h("h1", {}, "Connection lost"),
    h("p", {}, message), h("p", {}, "Restart the tool, then use the link it prints.")));
}

function render() {
  const app = document.getElementById("app");
  const s = ui.state;
  if (!s.unlocked) {
    const key = JSON.stringify([s.setup, s.unlockError, s.unlockPending, s.update]);
    if (key === ui.setupKey && app.querySelector(".welcome")) return;
    ui.setupKey = key;
    app.replaceChildren(renderSetup());
    app.querySelector("[autofocus]")?.focus();
    return;
  }
  const keep = [".detail", ".side", ".page"].map((sel) => [sel, document.querySelector(sel)?.scrollTop || 0]);
  const body = ui.view === "review" ? renderReview() : ui.view === "logins" ? renderLogins()
    : ui.view === "report" ? renderReport() : renderHistory();
  app.replaceChildren(renderTop(), body);
  if (ui.themeAsk) app.append(renderThemeAsk());
  // The server keeps the last run's progress: once closed, its window stays closed.
  if (s.progress && (s.progress.running || (s.progress.phase === "finished" && s.progress.started !== ui.closedRun))) app.append(renderProgress());
  for (const [sel, top] of keep) { const el = document.querySelector(sel); if (el) el.scrollTop = top; }
  afterRender.splice(0).forEach((fn) => fn());
}
const afterRender = [];
