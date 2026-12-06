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

// What every row of a group needs: its decision, the mode, the columns, what differs and the swatch colors
function groupContext(g) {
  const d = decisionOf(g);
  for (const m of d.merges) m.uid ||= uid();
  const items = g.items.map(item);
  const differAll = (fn) => new Set(g.items.map(fn)).size > 1;
  const UP = items.map((i) => uriParts(i.uris[0]?.uri));
  return {
    g, d,
    canEdit: editable(g),
    mode: ui.mode && ui.mode.gid === g.id ? ui.mode : null,
    cols: columns(g),
    userSame: !differAll((i) => item(i).username.toLowerCase()),
    folderSame: !differAll((i) => item(i).folder),
    D: { sub: new Set(UP.map((p) => p.sub)).size > 1, base: new Set(UP.map((p) => p.base)).size > 1,
      path: new Set(UP.map((p) => p.path)).size > 1 },
    colors: {
      // Always colored, so equal secrets read as equal before they are shown.
      password: palette(g.items.map((i) => g.passwordLabels[i])),
      totp: palette(g.items.map((i) => g.totpLabels[i]).filter(Boolean)),
      notes: palette(g.items.map((i) => g.notesLabels[i]).filter(Boolean)),
      fields: palette(g.items.flatMap((i) => g.fieldLabels[i] || [])),
      atts: palette(items.flatMap((i) => i.attachmentFiles.map(attKey))),
    },
  };
}

const attKey = (a) => `${a.name}|${a.size}`;

function renderGroup(g) {
  const ctx = groupContext(g);
  const { d, cols, canEdit } = ctx;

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
  const done = new Set();
  for (const id of g.items) {
    const m = mergeOf(d, id);
    if (m) { if (!done.has(m)) { done.add(m); grid.append(mergeBlock(ctx, m)); } }
    else grid.append(loginRow(ctx, id, null, false));
  }

  dragRows(g, d, grid, wrap);
  const detail = h("div", { class: "group" }, groupHead(ctx), groupNotes(g), shell, h("div", { class: "gap" }));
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

function groupHead({ g, d, mode }) {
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
  return dh;
}

function groupNotes(g) {
  const out = [];
  if (g.note) out.push(h("div", { class: g.status === "failed" ? "note err" : "note" }, g.note));
  if (g.status === "applied" && g.runId) {
    out.push(h("div", { class: "note info" }, "Applied. ", h("a", { class: "link", onclick: () => openReport(g.runId) }, "Open the report of this run")));
  }
  return out;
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
