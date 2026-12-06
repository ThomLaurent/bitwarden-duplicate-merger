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
