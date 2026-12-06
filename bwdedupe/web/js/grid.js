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
