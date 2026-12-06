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
