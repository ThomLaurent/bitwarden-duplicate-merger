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
