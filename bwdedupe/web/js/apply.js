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
