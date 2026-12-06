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

// Welcome: demo or own vault, then whatever bw needs before the vault opens

function renderSetup() {
  const st = ui.state.setup || {};
  const busy = !!st.busy;
  const back = h("button", { class: "abtn ghost", disabled: busy, onclick: () => setup("choose", { mode: "back" }) }, "Back");
  const inForm = st.step === "vault" && authHow() === "page";
  const status = [st.busy && !inForm ? h("p", { class: "note info" }, st.busy) : null, st.error ? h("p", { class: "note err" }, st.error) : null,
    ui.state.unlockError ? h("p", { class: "note err" }, ui.state.unlockError) : null];
  let card;
  if (st.step === "choose") {
    const choice = (mode, ic, title, text) => h("button", { class: "choice", disabled: busy, onclick: () => setup("choose", { mode }) },
      icon(ic), h("b", {}, title), h("span", {}, text));
    card = [h("h1", {}, "Duplicate merger"),
      h("p", {}, "Review the duplicate logins of a Bitwarden vault and merge them. Nothing changes in the vault until you click Apply."),
      h("div", { class: "choices" },
        choice("demo", "pencil", "Try it on demo data", "A made-up vault in memory. Nothing touches a Bitwarden account."),
        choice("vault", "lock", "Use my Bitwarden vault", "Through the official Bitwarden command-line tool, on this computer only."))];
  } else if (st.step === "download") {
    card = [h("h1", {}, "Bitwarden CLI needed"),
      h("p", {}, "This tool works through bw, the official Bitwarden command-line tool, which is not on this computer. "
        + "It can download it from Bitwarden's releases on GitHub and check its SHA-256 before saving it."),
      h("div", { class: "mrow" }, back,
        h("button", { class: "abtn main", disabled: busy, onclick: () => setup("download", {}) }, icon("download"), "Download bw"))];
  } else {
    const loggedIn = !!st.email;
    const server = (st.server || "https://vault.bitwarden.com").replace(/^https?:\/\//, "");
    const how = authHow();
    const pickHow = (v) => { try { localStorage.setItem("bwd.auth", v); } catch {} ui.setupKey = ""; render(); };
    card = how === "page" && st.authNeed ? renderTwoStep(st, loggedIn, busy) : [h("h1", {}, loggedIn ? "Unlock your vault" : "Log in to Bitwarden"),
      h("p", {}, loggedIn ? `Vault of ${st.email}.` : "Your account, through the official Bitwarden command-line tool."),
      loggedIn ? null : h("div", { class: "srv" }, h("span", {}, "Server: ", h("b", {}, server)),
        h("a", { class: "link", onclick: () => { ui.changeServer = !ui.changeServer; ui.setupKey = ""; render(); } }, ui.changeServer ? "Keep it" : "Change")),
      !loggedIn && ui.changeServer ? renderServerChoice(busy) : null,
      h("div", { class: "seg", role: "tablist" },
        h("button", { class: how === "page" ? "on" : "", role: "tab", onclick: () => pickHow("page") }, "Type it here"),
        h("button", { class: how === "terminal" ? "on" : "", role: "tab", onclick: () => pickHow("terminal") }, icon("terminal"), "Type it in a terminal window")),
      ...(how === "page" ? renderAuthForm(st, loggedIn, busy, back) : renderAuthTerminal(st, loggedIn, busy, back))];
  }
  return h("div", { class: "welcome" }, h("div", { class: "wcard" }, card, status, updateNotice()));
}

function authHow() {
  try { return localStorage.getItem("bwd.auth") === "terminal" ? "terminal" : "page"; } catch { return "page"; }
}

const TWO_FACTOR = [["0", "Authenticator app"], ["1", "Email"], ["3", "YubiKey OTP"]];

function sendAuth(need, extra = {}) {
  const a = ui.auth;
  Object.assign(a, extra);
  api("/api/auth", { email: a.email, password: a.password, method: a.method, code: need === "code" ? a.code : "" })
    .catch((err) => toast(err.message))
    .then(() => { a.code = ""; ui.setupKey = ""; load(); });
}

// A main button that turns into a disabled spinner with the busy text while bw works
function busyButton(st, attrs, ic, label) {
  return h("button", { ...attrs, class: "abtn main", disabled: !!st.busy }, st.busy ? h("span", { class: "spin" }) : icon(ic), st.busy || label);
}

function moreInfo(...text) {
  return h("details", { class: "more", open: ui.moreInfo || null, ontoggle: (e) => { ui.moreInfo = e.target.open; } },
    h("summary", {}, "More info"), h("p", { class: "small" }, ...text));
}

function renderTwoStep(st, loggedIn, busy) {
  const a = ui.auth;
  const need = st.authNeed;
  const restart = () => { api("/api/auth/cancel", {}).catch(() => {}).then(() => { a.method = ""; a.code = ""; ui.setupKey = ""; load(); }); };
  const toTerminal = async () => {
    try { await api("/api/unlock", { email: a.email, password: a.password }); } catch (err) { toast(err.message); }
    ui.setupKey = "";
    load();
  };
  const head = h("div", { class: "whead" },
    h("button", { type: "button", class: "ibtn bare", title: "Back to email and password", "aria-label": "Back to email and password", disabled: busy, onclick: restart }, icon("back")),
    h("h1", {}, need === "terminal" ? "New device" : "Two-step login"));
  const who = h("p", {}, loggedIn ? "Vault of " : "Logging in as ", h("b", {}, st.email || a.email), ".");
  if (need === "method") {
    return [head, who, h("div", { class: "methods" }, h("span", {}, "Get the code with:"),
      ...TWO_FACTOR.map(([m, label]) => h("button", { type: "button", class: "choice", disabled: busy, onclick: () => sendAuth(need, { method: m }) },
        busy && a.method === m ? h("span", { class: "spin" }) : null, h("b", {}, label))))];
  }
  if (need === "terminal") {
    return [head, who,
      h("p", {}, "Bitwarden emailed you a code to confirm this new device. The Bitwarden CLI only takes it in its own window: "
        + "a terminal window opens, with your email and password already given, and asks for ", h("b", {}, "the code"), " only."),
      st.unlockPending ? h("p", { class: "note info" }, "Waiting for the terminal window...") : null,
      h("div", { class: "mrow" }, busyButton(st, { type: "button", onclick: toTerminal }, "terminal",
        st.unlockPending ? "Open the window again" : "Open terminal"))];
  }
  const ask = { "0": ["Code from your ", h("b", {}, "authenticator app"), ":"], "1": ["Code from the ", h("b", {}, "email"), " Bitwarden just sent:"],
    "3": [h("b", {}, "Touch your YubiKey"), ":"] }[a.method]
    || ["Two-step login code, from your ", h("b", {}, "authenticator app"), " or the ", h("b", {}, "email"), " Bitwarden just sent:"];
  return [head, who,
    h("form", { class: "authf", onsubmit: (e) => { e.preventDefault(); if (!busy) sendAuth(need); } },
      h("label", { class: "code" }, ...ask,
        h("input", { value: a.code, autocomplete: "one-time-code", inputmode: a.method === "3" ? null : "numeric",
          "aria-label": "Two-step login code", disabled: busy, oninput: (e) => { a.code = e.target.value; }, autofocus: true })),
      h("div", { class: "mrow" }, busyButton(st, { type: "submit" }, loggedIn ? "unlock" : "login", "Continue")))];
}

function renderAuthForm(st, loggedIn, busy, back) {
  const a = ui.auth;
  const bind = (key) => (e) => { a[key] = e.target.value; };
  const pw = h("input", { type: a.show ? "text" : "password", value: a.password, autocomplete: "current-password",
    "aria-label": "Master password", placeholder: "Master password", disabled: busy, oninput: bind("password"),
    autofocus: loggedIn || a.email ? true : null });
  const eye = h("button", { type: "button", class: "ibtn bare", title: a.show ? "Hide" : "Show", "aria-label": a.show ? "Hide the password" : "Show the password",
    onclick: () => { a.show = !a.show; pw.type = a.show ? "text" : "password"; eye.replaceChildren(icon(a.show ? "eyeoff" : "eye")); } },
  icon(a.show ? "eyeoff" : "eye"));
  return [
    h("form", { class: "authf", onsubmit: (e) => { e.preventDefault(); if (!busy) sendAuth(""); } },
      loggedIn ? null : h("input", { type: "email", value: a.email, autocomplete: "username", "aria-label": "Email", placeholder: "Email",
        disabled: busy, oninput: bind("email"), autofocus: !a.email ? true : null }),
      h("span", { class: "pw" }, pw, eye),
      h("div", { class: "mrow" }, back, busyButton(st, { type: "submit" }, loggedIn ? "unlock" : "login", loggedIn ? "Unlock" : "Log in"))),
    moreInfo("Your master password goes from this window to the official Bitwarden CLI, through its environment. "
      + "It stays in memory, is never written to disk or put on a command line, and is forgotten once the vault is open. "
      + "To keep it away from this tool, type it in a terminal window instead.",
      document.documentElement.hasAttribute("data-window") ? null
        : " In a web browser, extensions allowed on this page can read what you type here: prefer this tool's own window, or a terminal window.")];
}

function renderAuthTerminal(st, loggedIn, busy, back) {
  const open = async () => { try { await api("/api/unlock", {}); } catch (err) { toast(err.message); } ui.setupKey = ""; load(); };
  return [
    h("p", {}, loggedIn
      ? ["A terminal window opens. Type your ", h("b", {}, "master password"), " there."]
      : ["A terminal window opens. Bitwarden asks for your ", h("b", {}, "email"), ", ", h("b", {}, "master password"),
        " and ", h("b", {}, "two-step code"), " there."]),
    moreInfo("Only the official Bitwarden CLI reads what you type in that window. "
      + "This tool never sees your master password: it gets back a session key, kept in memory and forgotten when you quit."),
    st.unlockPending ? h("p", { class: "note info" }, "Waiting for the terminal window...") : null,
    h("div", { class: "mrow" }, back,
      h("button", { class: "abtn main", disabled: busy, autofocus: true, onclick: open },
        icon("terminal"), st.unlockPending ? "Open the window again" : "Open terminal"))];
}

function renderServerChoice(busy) {
  const url = h("input", { placeholder: "https://vault.example.com", disabled: busy });
  const pick = (choice) => setup("server", { choice, url: url.value }).then(() => { ui.changeServer = false; });
  return h("div", { class: "servers" },
    h("button", { type: "button", class: "abtn ghost", disabled: busy, onclick: () => pick("com") }, "bitwarden.com"),
    h("button", { type: "button", class: "abtn ghost", disabled: busy, onclick: () => pick("eu") }, "bitwarden.eu"),
    h("span", { class: "own" }, url, h("button", { type: "button", class: "abtn ghost", disabled: busy, onclick: () => pick("own") }, "Use")));
}

async function setup(action, body) {
  try { await api(`/api/setup/${action}`, body); } catch (err) { toast(err.message); }
  ui.setupKey = "";
  load();
}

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

// Group detail: the logins of the group, each merge drawn as a tree under the merged login

const COLS = {
  name: { label: "Login", min: 140, max: 280 }, user: { label: "Username", min: 110, max: 280 },
  uri: { label: "Web address", min: 170, max: 340 }, pw: { label: "Password", min: 110, max: 280 },
  totp: { label: "TOTP", min: 110, max: 280 }, folder: { label: "Folder", min: 80, max: 190 },
  notes: { label: "Notes", min: 100, max: 170 }, fields: { label: "Fields", min: 80, max: 420 },
  atts: { label: "Attachments", min: 110, max: 240 },
};

function columns(g) {
  const items = g.items.map(item);
  const cols = ["name", "user", "uri", "pw"];
  if (items.some((i) => i.hasTotp)) cols.push("totp");
  if (items.some((i) => i.folder)) cols.push("folder");
  if (items.some((i) => i.notesLength)) cols.push("notes");
  if (items.some((i) => i.fields.length)) cols.push("fields");
  if (items.some((i) => i.attachments || i.passkeys)) cols.push("atts");
  return cols;
}

// One swatch for several colors: equal slices, the first one top left for two, centered on top for three and four.
// More would be too thin to tell apart: a blend of the palette in hue order, its tooltip lists them.
const MAX_SLICES = 4;
function pie(colors) {
  if (!Array.isArray(colors)) return colors;
  if (colors.length === 1) return colors[0];
  if (colors.length > MAX_SLICES) return "conic-gradient(var(--s5), var(--s2), var(--s6), var(--s3), var(--s1), var(--s4), var(--s5))";
  const step = 360 / colors.length;
  const stops = colors.map((c, n) => `${c} ${n * step}deg ${(n + 1) * step}deg`).join(", ");
  return `conic-gradient(from ${colors.length === 2 ? -135 : -step / 2}deg, ${stops})`;
}

function palette(keys) {
  const u = [...new Set(keys)];
  return new Map(keys.length > 1 ? u.map((k, i) => [k, `var(--s${(i % 6) + 1})`]) : []);
}

function renderGroup(g) {
  const d = decisionOf(g);
  for (const m of d.merges) m.uid ||= uid();
  const canEdit = editable(g);
  const mode = ui.mode && ui.mode.gid === g.id ? ui.mode : null;
  const items = g.items.map(item);
  const cols = columns(g);
  const differAll = (fn) => new Set(g.items.map(fn)).size > 1;
  const userSame = !differAll((i) => item(i).username.toLowerCase());
  const UP = items.map((i) => uriParts(i.uris[0]?.uri));
  const D = { sub: new Set(UP.map((p) => p.sub)).size > 1, base: new Set(UP.map((p) => p.base)).size > 1,
    path: new Set(UP.map((p) => p.path)).size > 1 };
  const folderSame = !differAll((i) => item(i).folder);
  const attKey = (a) => `${a.name}|${a.size}`;
  const colors = {
    // Always colored, so equal secrets read as equal before they are shown.
    password: palette(g.items.map((i) => g.passwordLabels[i])),
    totp: palette(g.items.map((i) => g.totpLabels[i]).filter(Boolean)),
    notes: palette(g.items.map((i) => g.notesLabels[i]).filter(Boolean)),
    fields: palette(g.items.flatMap((i) => g.fieldLabels[i] || [])),
    atts: palette(items.flatMap((i) => i.attachmentFiles.map(attKey))),
  };
  const anyPasskey = (m) => m.include.some((i) => item(i).passkeys);

  const dh = h("div", { class: "dhead" }, h("h2", {}, groupName(g)));
  if (g.reason) dh.append(h("span", { class: `kind ${g.kind}` }, icon(g.kind === "conflict" ? "split" : "skip"), `${STATE_TIP[g.kind]?.[0] || "Not merged"}: ${g.reason}`));
  if (g.kind === "manual" || g.kind === "rename") dh.append(h("span", { class: "kind mine" }, icon("pencil"), STATE_TIP[g.kind][0]));
  if (g.kind === "rule") dh.append(h("span", { class: "kind rule", title: STATE_TIP.rule[1] }, icon(KIND_ICON.rule), STATE_TIP.rule[0]));
  if (["stale", "failed", "validated", "applied"].includes(g.status)) dh.append(h("span", { class: `kind ${g.status}` }, icon(STATE_ICON[g.status]), STATE_TIP[g.status][0]));
  if (mode) {
    const am = mergeByUid(d, mode.anchor);
    dh.append(h("span", { class: "mhint" }, icon("join"),
      `Check the logins to merge into "${am ? am.name : ""}". Click Done or press Enter to finish.`));
  }
  const notesEls = [];
  if (g.note) notesEls.push(h("div", { class: g.status === "failed" ? "note err" : "note" }, g.note));
  if (g.status === "applied" && g.runId) {
    notesEls.push(h("div", { class: "note info" }, "Applied. ", h("a", { class: "link", onclick: () => openReport(g.runId) }, "Open the report of this run")));
  }

  const wrap = h("div", { class: "gridwrap" });
  const grid = h("div", { class: "grid" });
  wrap.append(grid);
  const shell = h("div", { class: "gridshell" }, wrap);
  const edge = () => {
    ui.scroll = wrap.scrollLeft;
    wrap.classList.toggle("scrolled", wrap.scrollLeft > 0);
    shell.classList.toggle("more", wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 2);
  };
  wrap.addEventListener("scroll", edge);

  grid.append(h("div", { class: "hrow" }, h("div"), h("div"), cols.map((c) => h("div", {}, COLS[c].label,
    c === "name" ? h("span", { class: "sorth", title: "Newest first" }, icon("clock"), icon("down")) : null))));

  // Values

  function chip(kind, id) {
    const shown = ui.show[kind];
    const value = ui.revealed[`${id}:${kind}`];
    const color = colors[kind].get(g[`${kind}Labels`][id]);
    const masked = "•".repeat(g[`${kind}Lengths`]?.[id] || 8);
    const v = h("span", { class: "pwv", title: `${shown ? "Hide" : "Show"} ${kind === "totp" ? "TOTP keys" : "passwords"}` },
      shown && value !== undefined ? value : masked);
    if (color) v.style.setProperty("--sc", color);
    v.addEventListener("click", (e) => {
      e.stopPropagation();
      if (shown || v.classList.contains("arm")) { toggleSecrets(g, kind); return; }
      v.style.width = `${v.offsetWidth}px`;
      v.textContent = "Show";
      v.classList.add("arm");
    });
    v.addEventListener("mouseleave", () => {
      if (!v.classList.contains("arm")) return;
      v.classList.remove("arm");
      v.style.width = "";
      v.textContent = masked;
    });
    return h("span", { class: `chip${shown ? " open" : ""}${color ? " tinted" : ""}` }, v);
  }
  function uriNode(it) {
    const p = uriParts(it.uris[0]?.uri);
    const s = h("span", { class: "cell-txt uri-txt", "data-full": it.uris.length > 1 ? it.uris.map((u) => u.uri).join("\n") : null });
    if (!it.uris.length) s.append(h("span", { class: "same" }, "(none)"));
    else {
      if (p.sub) s.append(h("span", { class: D.sub ? "dif" : "same" }, p.sub));
      s.append(h("span", { class: D.base ? "dif" : "same" }, p.base));
      if (p.path) s.append(h("span", { class: D.path ? "dif" : "same" }, p.path));
    }
    return [s, it.uris.length > 1 ? h("em", { class: "same" }, `+${it.uris.length - 1}`) : null];
  }
  const folderNode = (f) => h("span", { class: `tagf${folderSame ? " same" : ""}` }, icon("folder"), f);
  const swatch = (c) => { const i = h("i", { class: "sw" }); if (c) i.style.background = pie(c); else i.hidden = true; return i; };
  function previewButton(key, ic, label, color, open, title) {
    const b = h("button", { class: "att", title, "data-pk": key },
      swatch(color), icon(ic), label ? h("small", {}, label) : null);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      // The same value can show on the merged login and on the login it comes from: remember which row was clicked.
      const r = b.closest(".r"), at = r.classList.contains("head") ? `m:${r.closest(".merge").dataset.mid}` : `r:${r.dataset.id}`;
      ui.preview = ui.preview?.key === key && ui.preview.at === at ? null : { key, at, ...open };
      render();
      if (ui.preview) loadPreview();
    });
    return b;
  }
  function notesButton(ids, owner) {
    ids = ids.filter((i) => g.notesLabels[i]);
    if (!ids.length) return null;
    const lines = ids.reduce((n, i) => n + (item(i).notesLines || 1), 0);
    const from = new Map();
    for (const i of newest(ids)) {
      const c = colors.notes.get(g.notesLabels[i]);
      from.set(c, [...(from.get(c) || []), item(i).name]);
    }
    const many = from.size > MAX_SLICES;
    const b = previewButton(`n:${owner}`, "note", plural(lines, "line"), [...from.keys()],
      { kind: "notes", ids, title: ids.length > 1 ? "Merged notes" : "Note", sub: ids.length > 1 ? `${ids.length} notes` : item(ids[0]).name },
      many ? `Notes of ${ids.length} logins` : null);
    if (many) b.dataset.swatches = JSON.stringify([...from].map(([c, names]) => [c, names.join(", ")]));
    return b;
  }
  function fieldButtons(ids) {
    const out = [];
    const seen = new Set();
    for (const id of ids) {
      (item(id).fields || []).forEach((f, n) => {
        const label = (g.fieldLabels[id] || [])[n];
        if (seen.has(label)) return;
        seen.add(label);
        out.push(previewButton(`f:${id}:${n}`, FIELD_ICON[f.type] || "fieldText", f.name, colors.fields.get(label),
          { kind: "field", id, index: n, title: f.name, sub: `custom field · ${item(id).name}` }, f.name));
      });
    }
    return out;
  }
  function attButtons(id) {
    if (!id) return [];
    const it = item(id);
    const out = it.attachmentFiles.map((a, n) => previewButton(`a:${id}:${n}`, "clip", null, colors.atts.get(attKey(a)),
      { kind: "attachment", id, file: a, title: a.name, sub: `${a.size} · attached to ${it.name} (${day(it.revision)})` },
      `${a.name} (${a.size})`));
    if (it.passkeys) out.unshift(h("span", { class: "att fld", title: "Passkey, stays on this login. The tool never reads passkeys, so it cannot be opened." }, icon("key")));
    return out;
  }

  // Rows

  const grip = () => h("span", { class: "grip" }, icon("grip"));
  const btn = (cls, ic, title, fn) => h("button", { class: `act-b ${cls}`, title, "aria-label": title,
    onclick: (e) => { e.stopPropagation(); fn(); } }, icon(ic));

  function mergePill(key, m) {
    const on = !!mode && mode.anchor === key;
    if (on) {
      return h("button", { class: "act-b mpill on", "aria-pressed": "true", title: "Stop merging (Esc)",
        onclick: (e) => { e.stopPropagation(); stopMode(); render(); } }, "Done");
    }
    const none = !candidates(g, d, m ? m.uid : null).filter((c) => c !== key).length;
    return h("button", { class: "act-b mpill", "aria-pressed": "false", "aria-label": "Merge", disabled: none,
      title: none ? "Nothing left to merge" : "Merge logins into this one",
      onclick: (e) => {
        e.stopPropagation();
        if (m) { ui.mode = { gid: g.id, anchor: m.uid }; render(); return; }
        const created = { uid: null };
        change(g, (x) => {
          x.trash = x.trash.filter((i) => i !== key);
          const nm = newMerge(g, [key]);
          created.uid = nm.uid;
          ui.mode = { gid: g.id, anchor: nm.uid };
          x.merges.push(nm);
        });
      } }, icon("join"));
  }
  function chooser(target) {
    return h("button", { class: "choose", title: "Add to this merge", onclick: (e) => { e.stopPropagation(); addToAnchor(target); } }, icon("check"));
  }
  function addToAnchor(target) {
    change(g, (x) => {
      const anchor = mergeByUid(x, ui.mode.anchor);
      const src = typeof target === "string" ? [target] : [...mergeByUid(x, target.uid).include];
      for (const id of src) addTo(g, x, anchor, id);
    });
  }

  function loginRow(id, m, last) {
    const it = item(id);
    const trashed = !m && d.trash.includes(id);
    const cand = !!mode && !m && mode.anchor !== id;
    const live = canEdit && !(m && m.done);
    const r = h("div", { class: `r${m ? ` kid${last ? " last" : ""}` : ""}${trashed ? " trashed" : ""}${mode && !m && live ? (cand ? " selectable" : " anchor") : ""}`,
      "data-id": id, "data-drop": live ? (m ? `m:${m.uid}` : `l:${id}`) : null, "data-drag": live && !mode ? id : null });
    if (cand && live) r.addEventListener("click", () => addToAnchor(id));
    const lead = h("div", { class: "c lead" }, grip());
    if (live) {
      if (m) {
        if (!mode || mode.anchor === m.uid) {
          const x = btn("x", "out", "Take out of the merge", () => change(g, (y) => takeOut(y, id)));
          const branch = () => r.querySelector(`.tw path[data-k="${CSS.escape(id)}"]`);
          x.addEventListener("mouseenter", () => branch()?.classList.add("out"));
          x.addEventListener("mouseleave", () => branch()?.classList.remove("out"));
          lead.append(x);
        }
      } else if (cand) lead.append(chooser(id));
      else {
        if (!mode) {
          lead.append(trashed ? btn("t", "undo", "Keep this login", () => change(g, (y) => { y.trash = y.trash.filter((i) => i !== id); }))
            : btn("t", "trash", "Move to the trash", () => change(g, (y) => { y.trash.push(id); })));
        }
        const mp = mergePill(id, null);
        if (!g.items.some((i) => i !== id && !mergeOf(d, i))) mp.style.visibility = "hidden";
        if (trashed) { mp.disabled = true; mp.title = "Keep this login first"; }
        lead.append(mp);
      }
    }
    r.append(lead, h("div", { class: "c tree" }), h("div", { class: "c" }, h("span", { class: "nmwrap" },
      h("span", { class: "nm" }, it.name), h("span", { class: "mod", title: "Last modified" }, icon("clock"), day(it.revision)))));

    const canPick = live && !!m && !mode;
    function cell(key, cls, content, pick) {
      const c = h("div", { class: `c flex ${cls}` });
      if (pick && m && pick.differ) {
        const on = pick.on;
        c.classList.add("pickable", on ? "picked" : "unpicked");
        c.append(h("button", { class: `pick${on ? " on" : ""}`, title: on ? "Used in the merged login" : "Use in the merged login", tabindex: "-1" }, icon("check")));
        if (canPick) c.addEventListener("click", (e) => { e.stopPropagation(); change(g, (y) => pick.apply(mergeOf(y, id))); });
      }
      c.append(...[content].flat().filter(Boolean));
      return c;
    }
    const members = m ? m.include : [];
    const differ = (fn) => new Set(members.map(fn)).size > 1;
    const single = (field, fn, fallback) => ({
      differ: differ(fn), on: m && m[field] === id,
      apply: (x) => { x[field] = x[field] === id ? (fallback ? fallback(x) : id) : id; },
    });
    const multi = (field, fn, show = true) => ({
      differ: show && !!m && !!m[field] && differ(fn), on: m && (m[field] || []).includes(id),
      apply: (x) => { x[field] = x[field].includes(id) ? x[field].filter((i) => i !== id) : [...x[field], id]; },
    });
    const without = (fn) => (x) => x.include.find((i) => !fn(i)) || null;
    for (const c of cols.slice(1)) {
      if (c === "user") r.append(cell(c, userSame ? "same" : "dif", h("span", { class: "cell-txt" }, it.username || "(none)"), single("usernameFrom", (i) => item(i).username.toLowerCase())));
      else if (c === "uri") r.append(cell(c, "uri", uriNode(it), multi("urisFrom", (i) => item(i).uris.map((u) => u.domain || u.uri).join())));
      else if (c === "pw") r.append(cell(c, "pwc", chip("password", id), single("passwordFrom", (i) => g.passwordLabels[i])));
      else if (c === "totp") {
        r.append(cell(c, "pwc", g.totpLabels[id] ? chip("totp", id) : null,
          single("totpFrom", (i) => g.totpLabels[i] || "", without((i) => g.totpLabels[i]))));
      } else if (c === "folder") {
        r.append(cell(c, "", it.folder ? folderNode(it.folder) : null, single("folderFrom", (i) => item(i).folder || "", without((i) => item(i).folder))));
      } else if (c === "notes") r.append(cell(c, "", notesButton([id], id), multi("notesFrom", (i) => g.notesLabels[i] || "", !!g.notesLabels[id])));
      else if (c === "fields") r.append(cell(c, "other", fieldButtons([id]), multi("fieldsFrom", (i) => (g.fieldLabels[i] || []).join(), it.fields.length > 0)));
      else if (c === "atts") {
        const p = single("attachmentsFrom", (i) => item(i).attachmentFiles.map(attKey).join());
        if (m && anyPasskey(m)) p.differ = false;
        r.append(cell(c, "other", attButtons(id), m && m.attachmentsFrom !== undefined ? p : null));
      }
    }
    return r;
  }

  function mergeBlock(m) {
    const live = canEdit && !m.done;
    const block = h("div", { class: `merge${m.done ? " done" : ""}`, "data-mid": m.uid });
    const isAnchor = !!mode && mode.anchor === m.uid;
    const cand = !!mode && !isAnchor && live;
    const head = h("div", { class: `r head${isAnchor ? " anchor" : cand ? " selectable" : ""}`, "data-drop": live ? `m:${m.uid}` : null });
    if (cand) head.addEventListener("click", () => addToAnchor(m));
    const lead = h("div", { class: "c lead" }, h("span", { class: "grip" }));
    if (live && g.kind !== "rename") lead.append(cand ? chooser(m) : mergePill(m.uid, m));
    else lead.append(h("span", { class: "act-b mpill static", title: m.done ? "Already applied" : "Merged login" }, icon("join")));
    head.append(lead, h("div", { class: "c tree" }), h("div", { class: "c" }, h("input", {
      class: "nmi", value: m.name, disabled: !live, "aria-label": "Name of the merged login",
      onclick: (e) => e.stopPropagation(), onpointerdown: (e) => e.stopPropagation(),
      onchange: (e) => {
        const name = e.target.value.trim() || m.name;
        ui.names[`${g.id}:${m.include[0]}`] = name;
        change(g, (x) => { mergeByUid(x, m.uid).name = name; });
      },
    })));
    const src = (field) => (m[field] ? item(m[field]) : null);
    for (const c of cols.slice(1)) {
      if (c === "user") head.append(h("div", { class: `c flex ${userSame ? "same" : ""}` }, h("span", { class: "cell-txt" }, src("usernameFrom")?.username || "")));
      else if (c === "uri") {
        const uris = resultUris(g, m);
        const hosts = [...new Set(uris.map((u) => { const p = uriParts(u); return p.sub + p.base; }))];
        const from = new Set((m.urisFrom || m.include).flatMap((i) => item(i).uris.map((u) => u.uri))).size;
        const note = from > uris.length ? `${from} addresses in the logins, merged by domain into ${uris.length}` : null;
        head.append(h("div", { class: "c flex uri" }, h("span", { class: "cell-txt", "data-full": uris.length > 1 || note ? uris.join("\n") : null, "data-note": note }, hosts[0] || ""),
          uris.length > 1 ? h("em", { class: "same" }, `+${uris.length - 1}`) : null));
      } else if (c === "pw") head.append(h("div", { class: "c flex pwc" }, chip("password", m.passwordFrom)));
      else if (c === "totp") head.append(h("div", { class: "c flex pwc" }, m.totpFrom ? chip("totp", m.totpFrom) : null));
      else if (c === "folder") head.append(h("div", { class: "c flex" }, src("folderFrom")?.folder ? folderNode(src("folderFrom").folder) : null));
      else if (c === "notes") head.append(h("div", { class: "c flex" }, notesButton(m.notesFrom, m.uid)));
      else if (c === "fields") head.append(h("div", { class: "c flex other" }, fieldButtons(m.fieldsFrom || m.include)));
      else if (c === "atts") head.append(h("div", { class: "c flex other" }, attButtons(m.attachmentsFrom || (item(m.keep).passkeys ? m.keep : null))));
    }
    block.append(head);
    m.include.forEach((id, i) => block.append(loginRow(id, m, i === m.include.length - 1)));
    return block;
  }

  const done = new Set();
  for (const id of g.items) {
    const m = mergeOf(d, id);
    if (m) { if (!done.has(m)) { done.add(m); grid.append(mergeBlock(m)); } }
    else grid.append(loginRow(id, null, false));
  }

  dragRows(g, d, grid, wrap);
  const detail = h("div", { class: "group" }, dh, notesEls, shell, h("div", { class: "gap" }));
  attachOverflowTip(wrap);
  afterRender.push(() => {
    fitColumns(grid, cols);
    wrap.scrollLeft = ui.scroll;
    edge();
    drawTrees(grid);
    grid.querySelectorAll(".r.trashed > .c").forEach((c) => { c.style.backgroundPosition = `${-c.offsetLeft}px 0`; });
    placePreview();
  });
  return [detail, renderPreview(), renderActions(g, d, canEdit)];
}

async function toggleSecrets(g, kind) {
  if (ui.show[kind]) {
    ui.show[kind] = false;
    for (const k of Object.keys(ui.revealed)) if (k.endsWith(`:${kind}`)) delete ui.revealed[k];
    render();
    return;
  }
  try {
    const ids = g.items.filter((i) => (kind === "totp" ? g.totpLabels[i] : g.passwordLabels[i]) !== undefined);
    const values = await Promise.all(ids.map((i) => secret(i, kind)));
    ids.forEach((i, n) => { ui.revealed[`${i}:${kind}`] = values[n]; });
    ui.show[kind] = true;
  } catch (err) { toast(err.message); }
  render();
}

// Preview of a note, a custom field or an attachment, under the chip that opened it

async function loadPreview() {
  const p = ui.preview;
  if (!p || p.body !== undefined || p.kind === "attachment") return;
  try {
    let body;
    if (p.kind === "notes") body = (await Promise.all(p.ids.map((i) => secret(i, "notes")))).join(NOTES_SEPARATOR);
    else body = await secret(p.id, "field", p.index);
    if (ui.preview === p) { p.body = body; render(); }
  } catch (err) { toast(err.message); }
}

function renderPreview() {
  const p = ui.preview;
  if (!p) return null;
  const ic = p.kind === "notes" ? "note" : p.kind === "field" ? FIELD_ICON[item(p.id).fields[p.index]?.type] || "fieldText" : "clip";
  let body;
  if (p.kind === "attachment") body = h("p", { class: "small" }, "Attachments are not opened here: bw would have to write the file to disk.");
  else body = p.body === undefined ? h("p", { class: "small" }, "Reading from the vault…") : h("pre", {}, p.body || "(empty)");
  return h("div", { class: "pv", "data-for": p.key },
    h("div", { class: "pvh" }, icon(ic), h("div", { style: "flex:1;min-width:0" }, h("h3", {}, p.title), h("div", { class: "sub" }, p.sub)),
      h("button", { class: "ibtn bare", title: "Close (Esc)", "aria-label": "Close", onclick: () => { ui.preview = null; render(); } }, icon("out"))),
    h("div", { class: "pbody" }, body),
    p.kind === "attachment" ? null : h("div", { class: "pvf" }, "Read from the vault into memory for this preview. Nothing is written to disk."));
}

function placePreview() {
  const pv = document.querySelector(".pv");
  if (!pv) return;
  const det = document.querySelector(".detail");
  const at = ui.preview?.at || "";
  const row = at.startsWith("m:") ? det.querySelector(`.merge[data-mid="${CSS.escape(at.slice(2))}"] > .r.head`)
    : det.querySelector(`.r[data-id="${CSS.escape(at.slice(2))}"]`);
  const a = row?.querySelector(`[data-pk="${CSS.escape(pv.dataset.for)}"]`);
  if (!a) { ui.preview = null; pv.remove(); return; }
  a.classList.add("on");
  // Beside the column, so the same column on the other rows stays clickable for a comparison.
  const dr = det.getBoundingClientRect(), cr = a.closest(".c").getBoundingClientRect(), rr = row.getBoundingClientRect();
  const W = pv.offsetWidth, H = pv.offsetHeight;
  const right = cr.right - dr.left + 8, left = cr.left - dr.left - W - 8;
  const x = right + W <= det.clientWidth - 16 ? right : left >= 16 ? left : null;
  if (x !== null) {
    pv.style.left = `${x}px`;
    pv.style.top = `${Math.max(8, Math.min(rr.top - dr.top + det.scrollTop, det.scrollHeight - H - 8))}px`;
  } else {
    pv.style.left = `${Math.max(16, Math.min(cr.right - dr.left - W, det.clientWidth - W - 16))}px`;
    const below = rr.bottom - dr.top + det.scrollTop + 6;
    pv.style.top = `${below + H < det.scrollHeight - 80 || rr.top - dr.top < H + 12 ? below : rr.top - dr.top + det.scrollTop - H - 6}px`;
  }
}

// Full text over a cell whose content is cut, or over a multi-line value
// Marks a cut cell, or one with several values, for the page's tooltip, which shows its full text.
function attachOverflowTip(wrap) {
  wrap.addEventListener("mouseover", (e) => {
    const t = e.target.closest(".cell-txt, .nm");
    if (!t) return;
    if (t.dataset.full || t.scrollWidth > t.clientWidth) t.dataset.tip = t.dataset.full || t.textContent;
    else delete t.dataset.tip;
  });
}

function fitColumns(grid, cols) {
  grid.style.setProperty("--cols", `84px 0px repeat(${cols.length}, max-content)`);
  const ctx = document.createElement("canvas").getContext("2d");
  const w = cols.map((c) => COLS[c].min);
  for (const r of grid.querySelectorAll(".hrow, .r")) {
    [...r.children].slice(2).forEach((c, i) => {
      if (i >= cols.length) return;
      let need = c.offsetWidth + 2;
      const inp = c.querySelector("input");
      if (inp) { ctx.font = getComputedStyle(inp).font; need = Math.ceil(ctx.measureText(inp.value).width) + 84; }
      w[i] = Math.max(w[i], Math.min(COLS[cols[i]].max, need));
    });
  }
  grid.style.setProperty("--cols", ["84px", "0px", ...w.map((x) => `${x}px`)].join(" "));
}

/* one SVG per row, with dash offsets that keep every branch in phase with the trunk it leaves */
function drawTrees(grid) {
  const X = 37, Rr = 10.5, END = 96;
  const delay = `${-(performance.now() % 1000)}ms`;
  const svgIn = (row, paths) => {
    const s = document.createElementNS(SVG, "svg"), ht = row.offsetHeight;
    s.setAttribute("class", "tw");
    s.setAttribute("width", END + 4);
    s.setAttribute("height", ht);
    s.setAttribute("viewBox", `0 0 ${END + 4} ${ht}`);
    s.style.setProperty("--d", delay);
    for (const [dd, o, key] of paths) {
      const p = document.createElementNS(SVG, "path");
      p.setAttribute("d", dd);
      p.style.setProperty("--o", `${o}px`);
      if (key) p.dataset.k = key;
      s.append(p);
    }
    row.querySelector(".c.lead").prepend(s);
  };
  grid.querySelectorAll("svg.tw").forEach((s) => s.remove());
  const trees = [...grid.querySelectorAll(".merge")].map((b) => [b.querySelector(".r.head"),
    [...b.querySelectorAll(".r.kid, .r.ghost")].filter((r) => r.style.display !== "none"), 16]);
  const lone = grid.querySelector(".r.drop-into:not(.head)");
  if (lone?.nextElementSibling?.classList.contains("ghost")) trees.push([lone, [lone.nextElementSibling], 13]);
  for (const [head, kids, gap] of trees) {
    if (!kids.length) continue;
    const top0 = head.getBoundingClientRect().top;
    const y0 = head.offsetHeight / 2 + gap;
    svgIn(head, [[`M${X} ${y0} V${head.offsetHeight}`, 0]]);
    kids.forEach((kid, i) => {
      const top = kid.getBoundingClientRect().top - top0, ht = kid.offsetHeight, c = ht / 2;
      const last = i === kids.length - 1;
      svgIn(kid, [[`M${X} 0 V${last ? c - Rr : ht}`, top - y0],
        [`M${X} ${c - Rr} Q${X} ${c} ${X + Rr} ${c} H${END}`, top + c - Rr - y0, kid.dataset.id]]);
    });
  }
}

/* one gesture for two jobs: past a small dead zone, the dominant direction decides
   between scrolling the table (horizontal) and moving the login (vertical) */
let noClick = false;
document.addEventListener("click", (e) => { if (noClick) { e.stopPropagation(); e.preventDefault(); noClick = false; } }, true);

function dragRows(g, d, grid, wrap) {
  let drag = null, over = null;
  const validKey = (key) => {
    if (!drag || !key) return false;
    const v = key.slice(2);
    if (key[0] === "l") return v !== drag.id;
    const m = mergeByUid(d, v);
    return !!m && !m.include.includes(drag.id);
  };
  function clearPreview() {
    over = null;
    grid.querySelectorAll(".ghost").forEach((e) => e.remove());
    if (drag) drag.row.style.display = "";
    grid.querySelectorAll(".drop-into").forEach((e) => e.classList.remove("drop-into"));
    drawTrees(grid);
  }
  function showPreview(key) {
    clearPreview();
    over = key;
    const v = key.slice(2);
    let after;
    if (key[0] === "l") {
      after = grid.querySelector(`.r[data-drop="${CSS.escape(key)}"]`);
      after.classList.add("drop-into");
    } else {
      const block = grid.querySelector(`.merge[data-mid="${CSS.escape(v)}"]`);
      block.querySelector(".r.head").classList.add("drop-into");
      after = block.lastElementChild;
    }
    const src = drag.row, ghost = src.cloneNode(true);
    ghost.style.height = `${src.offsetHeight}px`;
    ghost.style.boxSizing = "border-box";
    ghost.className = "r ghost";
    ghost.removeAttribute("data-drag");
    ghost.removeAttribute("data-id");
    ghost.dataset.drop = key;
    ghost.querySelector(".lead").replaceChildren();
    ghost.querySelectorAll(".pick").forEach((e) => e.remove());
    after.after(ghost);
    drag.row.style.display = "none";
    drawTrees(grid);
  }
  grid.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("input, button")) return;
    const row = e.target.closest(".r[data-drag]");
    const s = { x: e.clientX, y: e.clientY, sl: wrap.scrollLeft, mode: null };
    const move = (ev) => {
      const dx = ev.clientX - s.x, dy = ev.clientY - s.y;
      if (!s.mode) {
        if (Math.hypot(dx, dy) < 6) return;
        s.mode = Math.abs(dx) > Math.abs(dy) ? "scroll" : row ? "drag" : "none";
        if (s.mode === "drag") {
          const rr = row.getBoundingClientRect();
          drag = { id: row.dataset.drag, row, top: rr.top, bottom: rr.bottom };
          row.classList.add("lifted");
          document.getElementById("app").classList.add("dragging-row");
        }
        if (s.mode === "scroll") {
          getSelection()?.removeAllRanges();
          document.getElementById("app").classList.add("scrolling-grid");
        }
      }
      if (s.mode === "scroll") wrap.scrollLeft = Math.round(s.sl - dx);
      if (s.mode !== "drag") return;
      ev.preventDefault();
      if (ev.clientY >= drag.top && ev.clientY < drag.bottom) {
        if (over) clearPreview();
        drag.row.classList.remove("leaving");
        return;
      }
      const hit = document.elementFromPoint(ev.clientX, ev.clientY);
      const inGrid = hit?.closest(".grid");
      const key = inGrid && hit.closest("[data-drop]")?.dataset.drop;
      drag.row.classList.toggle("leaving", !inGrid && !!mergeOf(d, drag.id));
      if (!validKey(key)) { if (over) clearPreview(); return; }
      if (key !== over) showPreview(key);
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      document.getElementById("app").classList.remove("scrolling-grid");
      if (!s.mode) return;
      noClick = true;
      setTimeout(() => { noClick = false; }, 0);
      if (s.mode !== "drag") return;
      const key = over, id = drag.id, leaving = drag.row.classList.contains("leaving");
      clearPreview();
      drag.row.classList.remove("lifted", "leaving");
      document.getElementById("app").classList.remove("dragging-row");
      drag = null;
      if (key) {
        const v = key.slice(2);
        change(g, (x) => (key[0] === "l" ? mergeWith(g, x, id, v) : addTo(g, x, mergeByUid(x, v), id)));
      } else if (leaving) change(g, (x) => takeOut(x, id));
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  });
}

// Footer

function summary(g, d) {
  const merges = d.merges.filter((m) => !m.done && m.include.length >= minimum(g));
  const parts = [];
  if (merges.length) parts.push(g.kind === "rename" ? "rename" : plural(merges.length, "merge"));
  if (d.trash.length) parts.push(`${d.trash.length} removed`);
  return parts.join(" · ") || "no change";
}

function renderActions(g, d, canEdit) {
  const keys = h("span", { class: "keys" }, h("span", { class: "kbd" }, "V"), " validate ", h("span", { class: "kbd" }, "J"),
    h("span", { class: "kbd" }, "K"), " next / previous");
  if (!canEdit) return h("div", { class: "foot" }, keys);
  const undoBtn = h("button", { class: "ibtn", title: "Undo (Ctrl+Z)", "aria-label": "Undo", disabled: !ui.history[g.id]?.length,
    onclick: () => undo(g) }, icon("undo"));
  if (g.status === "validated") {
    return h("div", { class: "foot" }, undoBtn, h("span", { class: "vstate" }, icon("check"), "Validated", h("small", {}, summary(g, d))),
      h("button", { class: "abtn ghost", onclick: () => save(g, "todo") }, "Unvalidate"), keys);
  }
  return h("div", { class: "foot" }, undoBtn,
    h("button", { class: "valid", onclick: () => validate(g, true) }, icon("check"), "Validate", h("small", {}, summary(g, d))), keys);
}

function payload(g, d) {
  const out = clone(d);
  out.merges = out.merges.filter((m) => m.done || m.include.length >= minimum(g));
  return out;
}

async function save(g, status, quiet = false) {
  clearTimeout(ui.saveTimers[g.id]);
  if (ui.mode && ui.mode.gid === g.id && !quiet) stopMode();
  const d = decisionOf(g);
  try {
    await api("/api/group/update", { id: g.id, decision: payload(g, d), status });
    g.decision = d;
    g.status = status;
    if (ui.drafts[g.id] === d && !(ui.mode && ui.mode.gid === g.id)) delete ui.drafts[g.id];
  } catch (err) {
    toast(err.message);
    if (!quiet) throw err;
  }
  if (!quiet) await load();
}

async function validate(g, next) {
  const before = groupsFiltered().map((x) => x.id);
  try { await save(g, "validated"); } catch { return; }
  if (!next) return;
  // The next group still to review below this one, else the first one above it.
  const after = [...before.slice(before.indexOf(g.id) + 1), ...before.slice(0, before.indexOf(g.id))];
  const shown = new Set(groupsFiltered().map((x) => x.id));
  const target = after.find((id) => shown.has(id) && OPEN_REVIEW.has(groupById(id).status)) || after.find((id) => shown.has(id));
  if (target) { select(target); render(); }
}

function move(step, fromId = ui.selected) {
  const groups = groupsFiltered();
  if (!groups.length) return;
  const idx = groups.findIndex((g) => g.id === fromId);
  const target = idx < 0 ? groups[0] : groups[Math.min(Math.max(idx + step, 0), groups.length - 1)];
  select(target.id);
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
  const removed = validated.reduce((n, g) => n + g.decision.trash.length, 0);
  const left = validated.filter((g) => !g.decision.merges.length && !g.decision.trash.length).length;
  const backup = h("input", { type: "checkbox", checked: true });
  const bg = h("div", { class: "modal-bg", onclick: (e) => { if (e.target === bg) bg.remove(); } },
    h("div", { class: "modal" },
      h("h3", {}, icon("check"), "Apply the validated groups"),
      h("p", {}, `${plural(merges.length, "merge")}, ${removed} login(s) removed, ${left} group(s) left untouched. `
        + "Merged logins go to the trash once their merge is saved. Groups still to review are not touched."),
      h("p", { class: "small" }, "Before each group, the tool checks with Bitwarden that no item changed since your review. "
        + "Changed groups are skipped and listed in the report."),
      h("label", { class: "check" }, backup, " Make an encrypted backup first (bw may ask for your master password in the terminal)"),
      h("div", { class: "mrow" },
        h("button", { class: "abtn ghost", onclick: () => bg.remove() }, "Cancel"),
        h("button", {
          class: "abtn main", onclick: async () => {
            bg.remove();
            try {
              await api("/api/apply", { groups: validated.map((g) => g.id), backup: backup.checked });
            } catch (err) { toast(err.message); }
            load();
          },
        }, "Apply"))));
  document.getElementById("app").append(bg);
}

function renderProgress() {
  const p = ui.state.progress;
  const finished = p.phase === "finished";
  return h("div", { class: "modal-bg" }, h("div", { class: "modal" },
    h("h3", {}, finished ? "Finished" : "Applying changes…"),
    h("span", { class: "meter wide", style: `--p:${(p.done / (p.total || 1)) * 100}%` }, h("i")),
    h("div", { class: "small" }, `${p.done} / ${p.total} · ${p.phase}`),
    p.error ? h("div", { class: "note err" }, p.error) : null,
    finished ? h("div", { class: "mrow" },
      h("button", { class: "abtn ghost", onclick: () => { ui.closedRun = p.started; ui.state.progress = {}; render(); } }, "Close"),
      p.runId ? h("button", { class: "abtn main", onclick: () => { ui.closedRun = p.started; ui.state.progress = {}; render(); openReport(p.runId); } }, "Open the report") : null)
      : h("p", { class: "small" }, "Keep this page and the tool open until the end.")));
}

async function openReport(runId) {
  try {
    ui.report = { run: runId, html: await api(`/api/report?run=${encodeURIComponent(runId)}`) };
    ui.view = "report";
    render();
  } catch (err) { toast(err.message); }
}

async function reportAction(how) {
  try { await api("/api/report/open", { run: ui.report.run, how }); } catch (err) { toast(err.message); }
}

function renderReport() {
  const run = ui.state.runs.find((r) => r.id === ui.report?.run);
  const tool = (name, label, onclick) => h("button", { class: "ibtn", title: label, "aria-label": label, onclick }, icon(name));
  return h("main", { class: "reportview" },
    h("div", { class: "reportbar" },
      tool("back", "Back to History", () => { ui.view = "history"; ui.report = null; render(); }),
      h("span", { class: "small" }, run ? `Run of ${date(run.started)}` : ""),
      h("span", { class: "spacer" }),
      tool("folder", "Show the file in its folder", () => reportAction("folder")),
      tool("external", "Open in the browser", () => reportAction("browser"))),
    // The report is a static page from the tool; the sandbox still keeps any script out.
    h("iframe", { class: "report", sandbox: "", title: "Report", srcdoc: (ui.report?.html || "").replace("<html ", `<html data-theme="${theme()}" `) }));
}

function updateNotice() {
  const u = ui.state.update;
  return u && h("a", { class: "tag update", href: u.url, target: "_blank", rel: "noopener",
    title: "Opens the release page, downloads nothing" }, `Version ${u.version} available`);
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
  const scope = (id, label) => h("button", { class: ui.loginScope === id ? "on" : "", onclick: () => { ui.loginScope = id; render(); } }, label);
  const rows = shown.slice(0, limit).map((i) => {
    const g = i.groupId && groupById(i.groupId);
    return h("tr", {},
      h("td", {}, h("input", {
        type: "checkbox", checked: ui.picked.has(i.id), "aria-label": `Select ${i.name}`,
        onchange: (e) => { if (e.target.checked) ui.picked.add(i.id); else ui.picked.delete(i.id); render(); },
      })),
      h("td", {}, i.name), h("td", {}, i.username), h("td", {}, i.domains.join(", ") || h("span", { class: "same" }, "(none)")),
      h("td", { class: "uris" }, i.uris.map((u) => h("div", {}, u.uri))),
      h("td", {}, g ? h("a", { class: "link", onclick: () => { ui.view = "review"; ui.filter = "all"; select(g.id); render(); } },
        `${groupName(g)} (${STATE_TIP[groupState(g)][0].toLowerCase()})`) : i.released ? h("span", { class: "same" }, "taken out by you") : ""));
  });
  return h("main", { class: "page" },
    h("div", { class: "toolbar" },
      h("label", { class: "search" }, icon("search"), h("input", {
        type: "search", placeholder: "Search name, username, URI", value: ui.loginQuery,
        oninput: (e) => { ui.loginQuery = e.target.value; render(); document.querySelector(".toolbar input")?.focus(); },
      })),
      h("div", { class: "filters" }, scope("free", "Not in a group"), scope("grouped", "In a group"), scope("all", "All")),
      h("span", { class: "spacer" }),
      h("span", { class: "small" }, `${picked.length} selected`),
      h("button", {
        class: "abtn", disabled: picked.length < 2, title: "For logins not grouped for you",
        onclick: async () => {
          try {
            const res = await api("/api/group/create", { items: picked });
            ui.picked.clear(); ui.view = "review"; ui.filter = "all"; select(res.id);
          } catch (err) { toast(err.message); }
          load();
        },
      }, "Group selected"),
      h("button", {
        class: "abtn", disabled: !picked.length, title: "Name them after their domain",
        onclick: async () => {
          try {
            const res = await api("/api/rename", { items: picked });
            ui.picked.clear();
            toast(`${res.count} rename(s) added and validated. Review them in Review, Validated.`);
          } catch (err) { toast(err.message); }
          load();
        },
      }, "Rename after domain"),
      picked.length ? h("button", { class: "abtn ghost", onclick: () => { ui.picked.clear(); render(); } }, "Clear") : null),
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
      h("td", {}, h("button", { class: "abtn", onclick: () => openReport(r.id) }, "Open")))))
      : h("div", { class: "empty" }, "No run yet."));
}

// Keyboard and clicks outside the table

document.addEventListener("click", (e) => {
  if (ui.mode && !e.target.closest(".gridshell, .modal-bg")) { stopMode(); render(); }
});
// Captured, so a click on a row that stops its event still closes the preview; the click itself goes on.
document.addEventListener("click", (e) => {
  if (!ui.preview || e.target.closest(".pv, .att")) return;
  ui.preview = null;
  document.querySelector(".pv")?.remove();
  document.querySelectorAll(".att.on").forEach((b) => b.classList.remove("on"));
}, true);

// One tooltip for the whole page, in place of the browser's; the list has its own.
const gtip = h("div", { class: "stip gtip", hidden: true });
document.body.append(gtip);
let tipFor = null, tipTimer = 0;
function hideTip() {
  clearTimeout(tipTimer);
  if (!gtip.hidden) tipShut();
  tipFor = null; gtip.hidden = true;
}
// Hidden as soon as its element is no longer hovered, also when the page redraws under a still mouse.
function watchTip() {
  if (!tipFor) return;
  if (!tipFor.isConnected || !tipFor.matches(":hover")) { hideTip(); return; }
  requestAnimationFrame(watchTip);
}
document.addEventListener("mouseover", (e) => {
  const t = e.target.closest?.("[title], [data-tip]");
  if (!t || t.closest(".g") || document.querySelector(".dragging-row")) { if (tipFor && !tipFor.contains(e.target)) hideTip(); return; }
  if (t.hasAttribute("title")) {
    t.dataset.tip = t.title;
    if (!t.hasAttribute("aria-label") && !t.textContent.trim()) t.setAttribute("aria-label", t.title);
    t.removeAttribute("title");
  }
  if (t === tipFor) return;
  if (!t.dataset.tip) { hideTip(); return; }
  hideTip();
  tipFor = t;
  tipTimer = setTimeout(() => {
    if (!t.isConnected) return;
    // A cut cell keeps its look in the tooltip: the parts of a web address that differ stay marked.
    const cell = t.matches(".cell-txt, .nm") && !t.dataset.full;
    if (cell) gtip.replaceChildren(...[...t.childNodes].map((n) => n.cloneNode(true)));
    else gtip.textContent = t.dataset.tip;
    if (t.dataset.note) gtip.append(h("div", { class: "tipnote" }, t.dataset.note));
    if (t.dataset.swatches) {
      for (const [c, name] of JSON.parse(t.dataset.swatches)) {
        const sw = h("i", { class: "sw" });
        sw.style.background = c;
        gtip.append(h("div", { class: "tipsw" }, sw, name));
      }
    }
    gtip.classList.toggle("mono", t.classList.contains("uri-txt") || (!!t.dataset.full && !!t.closest(".uri")));
    gtip.classList.toggle("inplace", cell);
    const cs = getComputedStyle(t);
    gtip.style.fontSize = cell ? cs.fontSize : "";
    gtip.style.lineHeight = cell ? cs.lineHeight : "";
    gtip.hidden = false;
    const r = t.getBoundingClientRect(), W = gtip.offsetWidth, H = gtip.offsetHeight;
    if (cell) {
      // Over the cut text itself, so it only grows to the right and hides no other row.
      const g = getComputedStyle(gtip), dx = parseFloat(g.paddingLeft) + parseFloat(g.borderLeftWidth);
      const dy = parseFloat(g.paddingTop) + parseFloat(g.borderTopWidth);
      gtip.style.left = `${Math.max(8, Math.min(r.left - dx, innerWidth - W - 8))}px`;
      gtip.style.top = `${Math.max(8, Math.min(r.top - dy, innerHeight - H - 8))}px`;
    } else {
      // A cell's text starts where the cell's does.
      const g = getComputedStyle(gtip), dx = parseFloat(g.paddingLeft) + parseFloat(g.borderLeftWidth);
      const left = t.matches(".cell-txt, .nm") ? r.left - dx : r.left + r.width / 2 - W / 2;
      gtip.style.left = `${Math.max(8, Math.min(left, innerWidth - W - 8))}px`;
      gtip.style.top = `${r.bottom + 6 + H < innerHeight - 8 ? r.bottom + 6 : r.top - H - 6}px`;
    }
    watchTip();
  }, tipWait());
});
addEventListener("pointerdown", () => { hideTip(); tipClosed = -Infinity; }, true);
addEventListener("scroll", hideTip, true);
addEventListener("blur", hideTip);
// Events first: the hover state and animation frames can lag in a page framed by another one.
document.addEventListener("mouseout", (e) => { if (tipFor && !tipFor.contains(e.relatedTarget)) hideTip(); });
document.addEventListener("pointermove", (e) => { if (tipFor && !tipFor.contains(e.target)) hideTip(); }, true);

document.addEventListener("keydown", (e) => {
  // Escape leaves a dialog the way its secondary button does (Cancel, Close).
  const leave = e.key === "Escape" && document.querySelector(".modal-bg .abtn.ghost");
  if (leave) { e.preventDefault(); leave.click(); return; }
  if (!ui.state?.unlocked || ui.view !== "review" || document.querySelector(".modal-bg")) return;
  const sel = ui.selected && groupById(ui.selected);
  const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName);
  if (e.key === "Escape" && (ui.mode || ui.preview)) { if (ui.mode) stopMode(); else ui.preview = null; render(); return; }
  if (e.key === "Enter" && ui.mode && !typing) { e.preventDefault(); stopMode(); render(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && sel && editable(sel) && !typing) {
    e.preventDefault();
    undo(sel);
    return;
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "j") move(1);
  else if (e.key === "k") move(-1);
  else if (e.key === "v" && sel && editable(sel)) validate(sel, true);
  else if (e.key === "/") { e.preventDefault(); document.getElementById("q")?.focus(); }
});

addEventListener("bwdedupe-busy", () => toast("Changes are being applied. Wait for the end before closing the window."));

addEventListener("resize", () => { if (ui.state?.unlocked && ui.view === "review") render(); });

// Start

if (document.documentElement.hasAttribute("data-window")) {
  // In the tool's own window, the page calls the API through pywebview: no server, no token.
  const start = () => { ui.bridge = window.pywebview.api; load(); };
  if (window.pywebview?.api?.call) start();
  else addEventListener("pywebviewready", start, { once: true });
} else {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get("t");
  if (fromHash) {
    sessionStorage.setItem("bwdedupe-token", fromHash);
    history.replaceState(null, "", location.pathname);
  }
  ui.token = fromHash || sessionStorage.getItem("bwdedupe-token") || "";
  load();
  // Keeps the tool running while the page is open; browsers still fire this about once a minute in a hidden tab.
  setInterval(() => api("/api/ping").catch(() => {}), 50000);
}
