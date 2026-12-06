// Rows of a group: a login, or a merged login with its logins under it. Each function takes the group's context.

// Values

function secretChip({ g, colors }, kind, id) {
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

function uriNode({ D }, it) {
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

const folderNode = ({ folderSame }, f) => h("span", { class: `tagf${folderSame ? " same" : ""}` }, icon("folder"), f);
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

function notesButton({ g, colors }, ids, owner) {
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

function fieldButtons({ g, colors }, ids) {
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

function attButtons({ colors }, id) {
  if (!id) return [];
  const it = item(id);
  const out = it.attachmentFiles.map((a, n) => previewButton(`a:${id}:${n}`, "clip", null, colors.atts.get(attKey(a)),
    { kind: "attachment", id, file: a, title: a.name, sub: `${a.size} · attached to ${it.name} (${day(it.revision)})` },
    `${a.name} (${a.size})`));
  if (it.passkeys) out.unshift(h("span", { class: "att fld", title: "Passkey, stays on this login. The tool never reads passkeys, so it cannot be opened." }, icon("key")));
  return out;
}

// Row controls

const grip = () => h("span", { class: "grip" }, icon("grip"));
const rowButton = (cls, ic, title, fn) => h("button", { class: `act-b ${cls}`, title, "aria-label": title,
  onclick: (e) => { e.stopPropagation(); fn(); } }, icon(ic));

function mergePill({ g, d, mode }, key, m) {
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

function chooser(ctx, target) {
  return h("button", { class: "choose", title: "Add to this merge", onclick: (e) => { e.stopPropagation(); addToAnchor(ctx, target); } }, icon("check"));
}

function addToAnchor({ g }, target) {
  change(g, (x) => {
    const anchor = mergeByUid(x, ui.mode.anchor);
    const src = typeof target === "string" ? [target] : [...mergeByUid(x, target.uid).include];
    for (const id of src) addTo(g, x, anchor, id);
  });
}

// Rows

function loginRow(ctx, id, m, last) {
  const { g, d, mode, canEdit, cols, userSame } = ctx;
  const it = item(id);
  const trashed = !m && d.trash.includes(id);
  const cand = !!mode && !m && mode.anchor !== id;
  const live = canEdit && !(m && m.done);
  const r = h("div", { class: `r${m ? ` kid${last ? " last" : ""}` : ""}${trashed ? " trashed" : ""}${mode && !m && live ? (cand ? " selectable" : " anchor") : ""}`,
    "data-id": id, "data-drop": live ? (m ? `m:${m.uid}` : `l:${id}`) : null, "data-drag": live && !mode ? id : null });
  if (cand && live) r.addEventListener("click", () => addToAnchor(ctx, id));
  const lead = h("div", { class: "c lead" }, grip());
  if (live) {
    if (m) {
      if (!mode || mode.anchor === m.uid) {
        const x = rowButton("x", "out", "Take out of the merge", () => change(g, (y) => takeOut(y, id)));
        const branch = () => r.querySelector(`.tw path[data-k="${CSS.escape(id)}"]`);
        x.addEventListener("mouseenter", () => branch()?.classList.add("out"));
        x.addEventListener("mouseleave", () => branch()?.classList.remove("out"));
        lead.append(x);
      }
    } else if (cand) lead.append(chooser(ctx, id));
    else {
      if (!mode) {
        lead.append(trashed ? rowButton("t", "undo", "Keep this login", () => change(g, (y) => { y.trash = y.trash.filter((i) => i !== id); }))
          : rowButton("t", "trash", "Move to the trash", () => change(g, (y) => { y.trash.push(id); })));
      }
      const mp = mergePill(ctx, id, null);
      if (!g.items.some((i) => i !== id && !mergeOf(d, i))) mp.style.visibility = "hidden";
      if (trashed) { mp.disabled = true; mp.title = "Keep this login first"; }
      lead.append(mp);
    }
  }
  r.append(lead, h("div", { class: "c tree" }), h("div", { class: "c" }, h("span", { class: "nmwrap" },
    h("span", { class: "nm" }, it.name), h("span", { class: "mod", title: "Last modified" }, icon("clock"), day(it.revision)))));

  const canPick = live && !!m && !mode;
  function cell(cls, content, pick) {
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
    if (c === "user") r.append(cell(userSame ? "same" : "dif", h("span", { class: "cell-txt" }, it.username || "(none)"), single("usernameFrom", (i) => item(i).username.toLowerCase())));
    else if (c === "uri") r.append(cell("uri", uriNode(ctx, it), multi("urisFrom", (i) => item(i).uris.map((u) => u.domain || u.uri).join())));
    else if (c === "pw") r.append(cell("pwc", secretChip(ctx, "password", id), single("passwordFrom", (i) => g.passwordLabels[i])));
    else if (c === "totp") {
      r.append(cell("pwc", g.totpLabels[id] ? secretChip(ctx, "totp", id) : null,
        single("totpFrom", (i) => g.totpLabels[i] || "", without((i) => g.totpLabels[i]))));
    } else if (c === "folder") {
      r.append(cell("", it.folder ? folderNode(ctx, it.folder) : null, single("folderFrom", (i) => item(i).folder || "", without((i) => item(i).folder))));
    } else if (c === "notes") r.append(cell("", notesButton(ctx, [id], id), multi("notesFrom", (i) => g.notesLabels[i] || "", !!g.notesLabels[id])));
    else if (c === "fields") r.append(cell("other", fieldButtons(ctx, [id]), multi("fieldsFrom", (i) => (g.fieldLabels[i] || []).join(), it.fields.length > 0)));
    else if (c === "atts") {
      const p = single("attachmentsFrom", (i) => item(i).attachmentFiles.map(attKey).join());
      if (m && m.include.some((i) => item(i).passkeys)) p.differ = false;
      r.append(cell("other", attButtons(ctx, id), m && m.attachmentsFrom !== undefined ? p : null));
    }
  }
  return r;
}

function mergeBlock(ctx, m) {
  const { g, mode, canEdit, cols, userSame } = ctx;
  const live = canEdit && !m.done;
  const block = h("div", { class: `merge${m.done ? " done" : ""}`, "data-mid": m.uid });
  const isAnchor = !!mode && mode.anchor === m.uid;
  const cand = !!mode && !isAnchor && live;
  const head = h("div", { class: `r head${isAnchor ? " anchor" : cand ? " selectable" : ""}`, "data-drop": live ? `m:${m.uid}` : null });
  if (cand) head.addEventListener("click", () => addToAnchor(ctx, m));
  const lead = h("div", { class: "c lead" }, h("span", { class: "grip" }));
  if (live && g.kind !== "rename") lead.append(cand ? chooser(ctx, m) : mergePill(ctx, m.uid, m));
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
    } else if (c === "pw") head.append(h("div", { class: "c flex pwc" }, secretChip(ctx, "password", m.passwordFrom)));
    else if (c === "totp") head.append(h("div", { class: "c flex pwc" }, m.totpFrom ? secretChip(ctx, "totp", m.totpFrom) : null));
    else if (c === "folder") head.append(h("div", { class: "c flex" }, src("folderFrom")?.folder ? folderNode(ctx, src("folderFrom").folder) : null));
    else if (c === "notes") head.append(h("div", { class: "c flex" }, notesButton(ctx, m.notesFrom, m.uid)));
    else if (c === "fields") head.append(h("div", { class: "c flex other" }, fieldButtons(ctx, m.fieldsFrom || m.include)));
    else if (c === "atts") head.append(h("div", { class: "c flex other" }, attButtons(ctx, m.attachmentsFrom || (item(m.keep).passkeys ? m.keep : null))));
  }
  block.append(head);
  m.include.forEach((id, i) => block.append(loginRow(ctx, id, m, i === m.include.length - 1)));
  return block;
}
