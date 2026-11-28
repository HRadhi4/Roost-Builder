/* Roost Dashboard: build a wall screen by dragging cards onto it. GPL-3.0 licence. */
const RD_VERSION = "0.1.0";
const GRID = { land: { cols: 12, rows: 8 }, port: { cols: 8, rows: 12 } };
const PRESETS = [
  ["auto", "This screen (found by itself)", 0, 0], ["echo5", "Echo Show 5", 960, 480], ["echo8", "Echo Show 8", 1280, 800], ["echo15", "Echo Show 15", 1920, 1080],
  ["shelly", "Shelly Wall Display", 720, 480], ["nspro", "Sonoff NSPanel Pro", 480, 480], ["esp480", "ESP32 screen 480 × 480", 480, 480], ["esp800", "ESP32 screen 800 × 480", 800, 480],
  ["tablet", "Tablet", 1280, 800], ["phone", "Phone", 844, 390], ["custom", "My own size", 1024, 600],
];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 9);
const helpers = () => (window.loadCardHelpers ? window.loadCardHelpers() : Promise.reject(new Error("no helpers")));
const makeCard = async (config, hass, still) => {
  let el;
  try { const h = await helpers(); el = h.createCardElement(config); } catch (e) { el = document.createElement("div"); el.textContent = "This card could not be shown"; el.style.cssText = "padding:12px;font:14px sans-serif"; }
  if (still) el._still = true;
  if (hass) { try { el.hass = hass; } catch (e) { /* card not ready */ } }
  return el;
};
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const freeSpot = (cards, dir, w, h, skip) => {
  const g = GRID[dir], used = cards.filter((c) => c[dir] && c.id !== skip).map((c) => c[dir]);
  for (let y = 0; y + h <= g.rows; y++) for (let x = 0; x + w <= g.cols; x++) { const r = { x, y, w, h }; if (!used.some((u) => overlap(u, r))) return r; }
  return { x: 0, y: 0, w: Math.min(w, g.cols), h: Math.min(h, g.rows) };
};
const screenSize = (cfg) => {
  const s = cfg.screen || {}, p = PRESETS.find((x) => x[0] === (s.preset || "auto")) || PRESETS[0];
  let w = p[0] === "custom" ? Number(s.w) || 1024 : p[2], h = p[0] === "custom" ? Number(s.h) || 600 : p[3];
  if (p[0] === "auto") { w = Math.max(window.screen.width, window.screen.height); h = Math.min(window.screen.width, window.screen.height); }
  return { w: Math.max(w, h), h: Math.min(w, h), name: p[1] };
};

// ------------------------------------------------------------------ the screen (what the wall display shows)
class RoostDashboard extends HTMLElement {
  static getConfigElement() { return document.createElement("roost-dashboard-editor"); }
  static getStubConfig() { return { screen: { preset: "auto" }, gap: 12, cards: [] }; }
  constructor() { super(); this.attachShadow({ mode: "open" }); this._els = new Map(); }
  setConfig(config) { if (!config) throw new Error("No settings"); this._config = { gap: 12, cards: [], ...config }; this._key = ""; this._draw(); }
  set hass(h) { this._hass = h; this._els.forEach((v) => { try { v.el.hass = h; } catch (e) { /* skip */ } }); }
  getCardSize() { return 12; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }
  connectedCallback() { this._ro = new ResizeObserver(() => this._draw()); this._ro.observe(this); window.addEventListener("resize", this._rs = () => this._draw()); this._draw(); }
  disconnectedCallback() { this._ro?.disconnect(); window.removeEventListener("resize", this._rs); }
  _dir() {
    const c = this._config, w = this.clientWidth || window.innerWidth, h = this._height();
    let d = w >= h ? "land" : "port";
    if (!c.cards.some((x) => x[d]) && c.cards.some((x) => x[d === "land" ? "port" : "land"])) d = d === "land" ? "port" : "land";
    return d;
  }
  _height() { const c = this._config; if (Number(c.height) > 0) return Number(c.height); const top = this.getBoundingClientRect().top; return Math.max(240, window.innerHeight - Math.max(0, top) - 8); }
  async _draw() {
    const c = this._config; if (!c || !this.isConnected) return;
    const dir = this._dir(), g = GRID[dir], h = this._height(), key = `${dir}|${Math.round(h)}|${JSON.stringify(c)}`;
    if (key === this._key) return; this._key = key;
    const shown = c.cards.filter((x) => x[dir] && x.card);
    const root = this.shadowRoot;
    root.innerHTML = `<style>:host{display:block}.g{display:grid;box-sizing:border-box;height:${h}px;gap:${Number(c.gap) || 0}px;padding:${Number(c.gap) || 0}px;grid-template-columns:repeat(${g.cols},minmax(0,1fr));grid-template-rows:repeat(${g.rows},minmax(0,1fr))}
      .c{min-width:0;min-height:0;display:flex}.c>*{flex:1;min-width:0;min-height:0}
      .e{display:grid;place-items:center;height:${h}px;font:16px sans-serif;color:var(--secondary-text-color,#777);text-align:center;padding:24px;box-sizing:border-box}</style>
      ${shown.length ? '<div class="g"></div>' : '<div class="e">This screen is empty. Open this card\'s settings and press “Open the builder”.</div>'}`;
    const grid = root.querySelector(".g"); if (!grid) return;
    const keep = new Map();
    for (const x of shown) {
      const p = x[dir], cell = document.createElement("div"); cell.className = "c";
      cell.style.gridArea = `${p.y + 1} / ${p.x + 1} / span ${p.h} / span ${p.w}`;
      const j = JSON.stringify(x.card); let rec = this._els.get(x.id);
      if (!rec || rec.j !== j) rec = { j, el: await makeCard(x.card, this._hass) };
      keep.set(x.id, rec); cell.appendChild(rec.el); grid.appendChild(cell);
    }
    this._els = keep;
  }
}
customElements.define("roost-dashboard", RoostDashboard);

// ------------------------------------------------------------------ the settings: one button that opens the builder
class RoostDashboardEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._draw(); }
  set hass(h) { this._hass = h; if (this._b) this._b.hass = h; }
  _draw() {
    const n = (this._config.cards || []).length;
    this.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px;padding:8px 0;font-size:14px">
      <div>${n ? `${n} card${n > 1 ? "s" : ""} on this screen.` : "This screen is empty."} The builder lets you drag cards onto the screen and resize them.</div>
      <button type="button" style="min-height:48px;border-radius:12px;border:0;background:var(--primary-color,#5B3FE0);color:#fff;font:inherit;font-weight:600;cursor:pointer">Open the builder</button></div>`;
    this.querySelector("button").addEventListener("click", () => this.open());
  }
  open() {
    const b = this._b = document.createElement("roost-dashboard-builder");
    b.hass = this._hass; b.config = this._config;
    b.onsave = (cfg) => { this._config = cfg; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: cfg }, bubbles: true, composed: true })); this._draw(); };
    document.body.appendChild(b);
  }
}
customElements.define("roost-dashboard-editor", RoostDashboardEditor);

// ------------------------------------------------------------------ the builder
const BUILTIN = [["clock", "Clock", "Home Assistant's clock", null], ["weather-forecast", "Weather", "Now and the next days", "weather"], ["thermostat", "Thermostat", "An air conditioner", "climate"], ["media-control", "Media", "TV and speakers", "media_player"],
  ["tile", "Tile", "One device", "light"], ["button", "Button", "One tap", "switch"], ["picture-entity", "Camera", "Live view", "camera"], ["entities", "List", "Several devices", "sensor"]];
class RoostDashboardBuilder extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); this._dir = "land"; this._sel = null; this._undo = []; this._redo = []; this._live = new Map(); this._q = ""; }
  set config(c) { this._cfg = clone({ gap: 12, screen: { preset: "auto" }, cards: [], ...c }); this._cfg.type = c.type || "custom:roost-dashboard"; this._cfg.cards.forEach((x) => { x.id ||= uid(); }); }
  set hass(h) { this._hass = h; if (Date.now() - (this._ht || 0) > 3000) { this._ht = Date.now(); this._live.forEach((v) => { try { v.el.hass = h; } catch (e) { /* skip */ } }); } }
  connectedCallback() { this._frame(); this._dlg.showModal?.(); this._catalog().then(() => this._panel()); this._stage(); this._panel(); window.addEventListener("resize", this._rs = () => this._stage()); }
  disconnectedCallback() { window.removeEventListener("resize", this._rs); }
  $(q) { return this.shadowRoot.querySelector(q); }
  _push() { this._undo.push(JSON.stringify(this._cfg)); if (this._undo.length > 60) this._undo.shift(); this._redo = []; }
  _step(from, to) { if (!from.length) return; to.push(JSON.stringify(this._cfg)); this._cfg = JSON.parse(from.pop()); if (!this._cfg.cards.some((c) => c.id === this._sel)) this._sel = null; this._bar(); this._stage(); this._panel(); }

  _frame() {
    this.shadowRoot.innerHTML = `<style>
      :host{--bg:#F3F4FB;--panel:#FFFFFF;--line:#E1E4F2;--line2:#D5D9EC;--text:#1A1F3D;--muted:#4A5178;--soft:#F8F9FE;--chip:#E8EAF7;--okbg:#E6F6EE;--ok:#0B6B43;--okline:#9FDDBF;--tipbg:#FFF6DF;--tip:#5C4300;--badbg:#FFF1F3;--bad:#A3122F;--badline:#F3C2CC;--accent:#5B3FE0}
      @media (prefers-color-scheme: dark){:host{--bg:#0B0D17;--panel:#141831;--line:#242A4D;--line2:#2E3560;--text:#EEF0FF;--muted:#A9B1E3;--soft:#0F1228;--chip:#232A5C;--okbg:#123527;--ok:#7FE0B0;--okline:#1F6B4A;--tipbg:#3A2E0A;--tip:#FFD98A;--badbg:#2A1420;--bad:#FF8FA8;--badline:#5A2238}}
      dialog{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:var(--bg);color:var(--text);font:14px/1.35 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;flex-direction:column}
      dialog:not([open]){display:flex}
      button,select,input{font:inherit;color:inherit}
      button{cursor:pointer}
      .bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 16px;background:var(--panel);border-bottom:1px solid var(--line)}
      .bar b.t{font-size:17px;margin-inline-end:6px}
      .btn,select,input{min-height:44px;padding:0 14px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);box-sizing:border-box}
      .btn:disabled{opacity:.4;cursor:default}
      .btn.go{border:0;background:var(--accent);color:#fff;font-weight:600}
      .seg{display:inline-flex;padding:4px;gap:4px;border-radius:14px;background:var(--chip)}
      .seg button{min-height:36px;padding:0 14px;border-radius:10px;border:0;background:transparent;color:var(--muted);font-weight:600}
      .seg button[aria-pressed=true]{background:var(--panel);color:var(--text);box-shadow:0 1px 3px rgba(26,31,61,.2)}
      .main{flex:1;min-height:0;display:flex}
      .stage{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px;overflow:auto}
      .hint{color:var(--muted);text-align:center}
      .tip{padding:10px 14px;border-radius:14px;background:var(--tipbg);color:var(--tip);max-width:640px}
      .dev{flex:none;border-radius:22px;border:10px solid #14172B;background:var(--ha-bg,#0E1226);box-shadow:0 24px 50px -22px rgba(26,31,61,.55);overflow:hidden;position:relative}
      .in{position:absolute;left:0;top:0;transform-origin:0 0;background:var(--primary-background-color,#111)}
      .w{position:absolute;border-radius:14px;touch-action:none}
      .w .cd{position:absolute;inset:0;overflow:hidden;border-radius:14px;display:flex}.w .cd>*{flex:1;min-width:0}
      .w .ov{position:absolute;inset:0;border-radius:14px;cursor:grab;border:0;background:transparent;padding:0}
      .w.sel .ov{box-shadow:0 0 0 4px #F5B94A}
      .w.clash .ov{box-shadow:0 0 0 4px #F43F6B}
      .w .rz{position:absolute;right:-14px;bottom:-14px;width:36px;height:36px;border-radius:10px;background:#F5B94A;border:4px solid #fff;cursor:nwse-resize;display:none;box-sizing:border-box;touch-action:none}
      .w.sel .rz{display:block}
      .ph{position:absolute;border-radius:14px;border:3px dashed #F5B94A;background:rgba(245,185,74,.15);pointer-events:none}
      .side{flex:none;width:min(380px,42vw);background:var(--panel);border-inline-start:1px solid var(--line);padding:16px;overflow:auto;display:flex;flex-direction:column;gap:12px;box-sizing:border-box}
      .side h2{margin:0;font-size:20px}
      .tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
      .tile{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:16px;border:1px solid var(--line);background:var(--soft);text-align:start;touch-action:none}
      .tile .pv{position:relative;height:96px;border-radius:12px;overflow:hidden;background:var(--primary-background-color,#1A1F3D);pointer-events:none}
      .tile .pv>*{position:absolute;left:0;top:0;width:320px;transform:scale(.5);transform-origin:0 0}
      .tile b{font-size:14px;padding:0 4px}.tile span.d{font-size:12px;color:var(--muted);padding:0 4px 4px}
      .box{padding:14px;border-radius:16px;background:var(--bg);display:flex;flex-direction:column;gap:10px}
      .row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px;padding:8px 12px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);color:var(--muted);text-align:start}
      .row[aria-pressed=true]{border-color:var(--okline);background:var(--okbg);color:var(--ok)}
      .r3{display:flex;gap:8px}.r3 .btn{flex:1;padding:0 8px}
      .bad{border-color:var(--badline);background:var(--badbg);color:var(--bad)}
      .ghost{position:fixed;z-index:10;pointer-events:none;padding:8px 14px;border-radius:12px;background:var(--accent);color:#fff;font-weight:600;transform:translate(-50%,-120%)}
      .ed{border-radius:12px;background:var(--panel);padding:8px}
      @media (max-width:760px){.main{flex-direction:column}.side{width:auto;max-height:46vh;border-inline-start:0;border-top:1px solid var(--line)}}
    </style><dialog><div class="bar"></div><div class="main"><div class="stage"></div><div class="side"></div></div></dialog>`;
    this._dlg = this.$("dialog");
    this._dlg.addEventListener("cancel", (e) => { e.preventDefault(); this._close(); });
    this._bar();
  }

  _bar() {
    const c = this._cfg, pre = c.screen?.preset || "auto";
    this.$(".bar").innerHTML = `<b class="t">Roost Dashboard</b>
      <select aria-label="Screen">${PRESETS.map((p) => `<option value="${p[0]}" ${p[0] === pre ? "selected" : ""}>${esc(p[1])}${p[2] ? ` · ${p[2]} × ${p[3]}` : ""}</option>`).join("")}</select>
      ${pre === "custom" ? `<input aria-label="Width" type="number" min="200" style="width:96px" value="${Number(c.screen.w) || 1024}" data-k="w"><input aria-label="Height" type="number" min="200" style="width:96px" value="${Number(c.screen.h) || 600}" data-k="h">` : ""}
      <span class="seg" role="group" aria-label="Screen direction"><button data-dir="land" aria-pressed="${this._dir === "land"}">Landscape</button><button data-dir="port" aria-pressed="${this._dir === "port"}">Portrait</button></span>
      <button class="btn" data-a="rotate">Rotate</button>
      <select aria-label="Arrange" data-arr="1"><option value="">Arrange…</option><option value="3-1">¾ + ¼</option><option value="1-1">Half + half</option><option value="2-1">⅔ + ⅓</option><option value="grid">Even grid</option></select>
      <span style="flex:1"></span>
      <button class="btn" data-a="undo" ${this._undo.length ? "" : "disabled"}>Undo</button><button class="btn" data-a="redo" ${this._redo.length ? "" : "disabled"}>Redo</button>
      <button class="btn" data-a="close">Cancel</button><button class="btn go" data-a="save">Save</button>`;
    const bar = this.$(".bar");
    bar.querySelector("select").addEventListener("change", (e) => { this._push(); c.screen = { ...c.screen, preset: e.target.value }; this._bar(); this._stage(); });
    bar.querySelectorAll("input[data-k]").forEach((i) => i.addEventListener("change", () => { this._push(); c.screen[i.dataset.k] = Number(i.value) || 600; this._stage(); }));
    bar.querySelectorAll("[data-dir]").forEach((b) => b.addEventListener("click", () => { this._dir = b.dataset.dir; this._bar(); this._stage(); this._panel(); }));
    bar.querySelector("[data-arr]").addEventListener("change", (e) => { if (e.target.value) this._arrange(e.target.value); e.target.value = ""; });
    bar.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => ({
      rotate: () => { this._dir = this._dir === "land" ? "port" : "land"; this._bar(); this._stage(); this._panel(); },
      undo: () => this._step(this._undo, this._redo), redo: () => this._step(this._redo, this._undo), close: () => this._close(),
      save: () => { const out = clone(this._cfg); this.onsave?.(out); this._close(); },
    })[b.dataset.a]()));
  }

  _close() { try { this._dlg.close(); } catch (e) { /* not open */ } this.remove(); }

  // the big part first, the others stacked beside (or under) it; or an even grid
  _arrange(kind) {
    const d = this._dir, g = GRID[d], list = this._cfg.cards.filter((c) => c[d]); if (!list.length) return;
    this._push();
    if (kind === "grid") { const n = list.length, per = Math.ceil(Math.sqrt(n * (g.cols / g.rows))), rows = Math.ceil(n / per), w = Math.floor(g.cols / per), h = Math.floor(g.rows / rows); list.forEach((c, i) => { c[d] = { x: (i % per) * w, y: Math.floor(i / per) * h, w, h }; }); }
    else {
      const [a, b] = kind.split("-").map(Number), long = d === "land" ? g.cols : g.rows, big = Math.round((long * a) / (a + b)), rest = list.slice(1), short = d === "land" ? g.rows : g.cols;
      list[0][d] = d === "land" ? { x: 0, y: 0, w: rest.length ? big : g.cols, h: g.rows } : { x: 0, y: 0, w: g.cols, h: rest.length ? big : g.rows };
      const each = Math.max(1, Math.floor(short / Math.max(1, rest.length)));
      rest.forEach((c, i) => { c[d] = d === "land" ? { x: big, y: i * each, w: long - big, h: i === rest.length - 1 ? short - i * each : each } : { x: i * each, y: big, w: i === rest.length - 1 ? short - i * each : each, h: long - big }; });
    }
    this._bar(); this._stage();
  }

  _geo() {
    const s = screenSize(this._cfg), W = this._dir === "land" ? s.w : s.h, H = this._dir === "land" ? s.h : s.w, st = this.$(".stage");
    const k = Math.min((st.clientWidth - 60) / W, (st.clientHeight - 150) / H, 1.2), g = GRID[this._dir], gap = Number(this._cfg.gap) || 0;
    const cw = (W - gap * (g.cols + 1)) / g.cols, ch = (H - gap * (g.rows + 1)) / g.rows;
    return { W, H, k: Math.max(0.15, k), g, gap, cw, ch, name: s.name, px: (p) => ({ l: gap + p.x * (cw + gap), t: gap + p.y * (ch + gap), w: p.w * cw + (p.w - 1) * gap, h: p.h * ch + (p.h - 1) * gap }) };
  }

  async _stage() {
    const st = this.$(".stage"), G = this._G = this._geo(), d = this._dir, c = this._cfg, shown = c.cards.filter((x) => x[d]);
    const other = c.cards.filter((x) => x[d === "land" ? "port" : "land"]).length;
    st.innerHTML = `<div class="hint">${esc(G.name)} · ${G.W} × ${G.H} · ${d === "land" ? "wide" : "tall"} screen: ${shown.length} card${shown.length === 1 ? "" : "s"}${other !== shown.length ? ` (${other} when turned)` : ""}. Each direction keeps its own cards, sizes and places.</div>
      <div class="dev" style="width:${G.W * G.k}px;height:${G.H * G.k}px"><div class="in" style="width:${G.W}px;height:${G.H}px;transform:scale(${G.k})"></div></div>
      <div class="tip">${this._sel ? "Drag the yellow corner to resize. Drag the card to move it. Tap outside any card to see all cards again." : shown.length ? "Tap a card on the screen to change it, or drag another one in from the list." : "Drag a card from the list onto the screen, or tap it to add it."}</div>`;
    st.onpointerdown = (e) => { if (!e.composedPath().some((n) => n.classList?.contains("w"))) { if (this._sel) { this._sel = null; this._stage(); this._panel(); } } };
    const inn = st.querySelector(".in");
    for (const x of shown) {
      const r = G.px(x[d]), w = document.createElement("div"); w.className = `w${x.id === this._sel ? " sel" : ""}${shown.some((o) => o !== x && overlap(o[d], x[d])) ? " clash" : ""}`; w.dataset.id = x.id;
      w.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.w}px;height:${r.h}px`;
      w.innerHTML = `<div class="cd"></div><button class="ov" aria-label="Select card"></button><span class="rz" role="img" aria-label="Resize"></span>`;
      const j = JSON.stringify(x.card); let rec = this._live.get(x.id);
      if (!rec || rec.j !== j) { rec = { j, el: await makeCard(x.card, this._hass, true) }; this._live.set(x.id, rec); }
      w.querySelector(".cd").appendChild(rec.el); inn.appendChild(w);
      this._drag(w, x, false); this._drag(w, x, true);
    }
  }

  // move (or resize by the corner): only the card being dragged is touched while the finger moves
  _drag(w, x, resize) {
    const h = w.querySelector(resize ? ".rz" : ".ov"), d = this._dir;
    h.addEventListener("pointerdown", (e) => {
      e.stopPropagation(); h.setPointerCapture(e.pointerId);
      const G = this._G, p0 = { ...x[d] }, sx = e.clientX, sy = e.clientY; let p = { ...p0 }, moved = false;
      if (this._sel !== x.id) { this._sel = x.id; this.shadowRoot.querySelectorAll(".w").forEach((n) => n.classList.toggle("sel", n === w)); this._panel(); }
      const mv = (ev) => {
        const dx = Math.round((ev.clientX - sx) / G.k / (G.cw + G.gap)), dy = Math.round((ev.clientY - sy) / G.k / (G.ch + G.gap));
        p = resize ? { ...p0, w: Math.max(1, Math.min(G.g.cols - p0.x, p0.w + dx)), h: Math.max(1, Math.min(G.g.rows - p0.y, p0.h + dy)) }
          : { ...p0, x: Math.max(0, Math.min(G.g.cols - p0.w, p0.x + dx)), y: Math.max(0, Math.min(G.g.rows - p0.h, p0.y + dy)) };
        moved = moved || dx !== 0 || dy !== 0;
        const r = G.px(p); w.style.left = `${r.l}px`; w.style.top = `${r.t}px`; w.style.width = `${r.w}px`; w.style.height = `${r.h}px`;
      };
      const up = () => { h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up);
        if (moved) { this._push(); x[d] = p; this._bar(); } this._stage(); if (moved) this._panel(); };
      h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
    });
  }

  // every card this Home Assistant has: custom ones say so themselves, plus a few of Home Assistant's own
  async _catalog() {
    const hass = this._hass, ids = Object.keys(hass?.states || {}), out = [];
    for (const [t, name, desc, dom] of BUILTIN) { const id = dom ? ids.find((i) => i.startsWith(`${dom}.`)) : null; if (dom && !id) continue;
      out.push({ name, desc, config: t === "entities" ? { type: t, entities: ids.filter((i) => i.startsWith("sensor.")).slice(0, 3) } : t === "weather-forecast" ? { type: t, entity: id, show_forecast: false } : dom ? { type: t, entity: id } : { type: t } }); }
    for (const cc of window.customCards || []) {
      if (!cc?.type || /^roost-dashboard/.test(cc.type)) continue;
      let stub = {}; try { const cls = customElements.get(cc.type); if (cls?.getStubConfig) stub = (await cls.getStubConfig(hass, ids, ids)) || {}; } catch (e) { stub = {}; }
      out.push({ name: cc.name || cc.type, desc: cc.description || "", config: { ...stub, type: `custom:${cc.type}` } });
    }
    this._cat = out;
  }

  _add(item, at) {
    this._push(); const d = this._dir, o = d === "land" ? "port" : "land";
    const card = { id: uid(), card: clone(item.config), land: null, port: null };
    card[d] = at ? { ...at } : freeSpot(this._cfg.cards, d, 4, 3);
    card[o] = freeSpot(this._cfg.cards, o, 4, 3);
    this._cfg.cards.push(card); this._sel = card.id; this._bar(); this._stage(); this._panel();
  }

  _panel() {
    const side = this.$(".side"), sel = this._cfg.cards.find((c) => c.id === this._sel);
    if (!sel) return this._gallery(side);
    const d = this._dir, nm = (this._cat || []).find((x) => x.config.type === sel.card.type)?.name || String(sel.card.type).replace(/^custom:/, "");
    const cnt = (k) => this._cfg.cards.filter((c) => c[k]).length;
    side.innerHTML = `<button class="btn" data-a="back" style="align-self:flex-start">‹ All cards</button><h2>${esc(nm)}</h2>
      <div class="box"><b>Where should it show?</b>
        <button class="row" data-show="land" aria-pressed="${!!sel.land}"><span>When the screen is wide (landscape)</span><b>${sel.land ? "Shown" : "Hidden"}</b></button>
        <button class="row" data-show="port" aria-pressed="${!!sel.port}"><span>When the screen is tall (portrait)</span><b>${sel.port ? "Shown" : "Hidden"}</b></button>
        <span style="color:var(--muted);font-size:13px">Landscape shows ${cnt("land")} · portrait shows ${cnt("port")}.</span></div>
      ${sel[d] ? `<div class="box"><b>Size</b><div class="r3"><button class="btn" data-sz="-1">Smaller</button><button class="btn" data-sz="1">Bigger</button><button class="btn" data-sz="fill">Fill</button></div>
        <span style="color:var(--muted);font-size:13px">${sel[d].w} wide · ${sel[d].h} tall, of ${GRID[d].cols} × ${GRID[d].rows}.</span></div>` : ""}
      <div class="box"><b>Settings of this card</b><div class="ed"></div></div>
      <button class="btn bad" data-a="hide">Remove from this direction</button><button class="btn bad" data-a="del">Delete the card</button>`;
    const re = () => { this._bar(); this._stage(); this._panel(); };
    side.querySelector('[data-a="back"]').addEventListener("click", () => { this._sel = null; this._stage(); this._panel(); });
    side.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { this._push(); const k = b.dataset.show; sel[k] = sel[k] ? null : freeSpot(this._cfg.cards, k, 4, 3, sel.id); if (!sel.land && !sel.port) sel[k] = freeSpot(this._cfg.cards, k, 4, 3, sel.id); re(); }));
    side.querySelectorAll("[data-sz]").forEach((b) => b.addEventListener("click", () => {
      this._push(); const g = GRID[d], p = sel[d], v = b.dataset.sz;
      if (v === "fill") { // grow in every direction until it meets another card or the edge
        const others = this._cfg.cards.filter((c) => c !== sel && c[d]).map((c) => c[d]), ok = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= g.cols && r.y + r.h <= g.rows && !others.some((o) => overlap(o, r));
        let grew = true; while (grew) { grew = false; for (const t of [{ w: 1 }, { h: 1 }, { x: -1, w: 1 }, { y: -1, h: 1 }]) { const r = { x: p.x + (t.x || 0), y: p.y + (t.y || 0), w: p.w + (t.w || 0), h: p.h + (t.h || 0) }; if (ok(r)) { Object.assign(p, r); grew = true; } } }
      } else { p.w = Math.max(1, Math.min(g.cols - p.x, p.w + Number(v))); p.h = Math.max(1, Math.min(g.rows - p.y, p.h + Number(v))); }
      re();
    }));
    side.querySelector('[data-a="hide"]').addEventListener("click", () => { this._push(); sel[d] = null; if (!sel.land && !sel.port) this._cfg.cards = this._cfg.cards.filter((c) => c !== sel); this._sel = null; re(); });
    side.querySelector('[data-a="del"]').addEventListener("click", () => { this._push(); this._cfg.cards = this._cfg.cards.filter((c) => c !== sel); this._sel = null; re(); });
    this._cardEditor(side.querySelector(".ed"), sel);
  }

  // the card's own settings, exactly as it offers them in Home Assistant
  async _cardEditor(box, sel) {
    let ed = null;
    try { const rec = this._live.get(sel.id), cls = rec?.el?.constructor; if (cls?.getConfigElement) ed = await cls.getConfigElement(); } catch (e) { ed = null; }
    if (!box.isConnected) return;
    if (!ed) { box.innerHTML = '<span style="color:var(--muted);font-size:13px">This card has no settings form. You can still change it later from Home Assistant\'s own editor.</span>'; return; }
    try { ed.hass = this._hass; ed.lovelace = { config: { views: [] } }; ed.setConfig(sel.card); } catch (e) { /* editor refuses */ }
    let t = 0;
    ed.addEventListener("config-changed", (ev) => { ev.stopPropagation(); const cfg = ev.detail?.config; if (!cfg) return; clearTimeout(t);
      t = setTimeout(() => { if (JSON.stringify(cfg) === JSON.stringify(sel.card)) return; this._push(); sel.card = cfg; this._bar(); const rec = this._live.get(sel.id);
        try { rec.el.setConfig(cfg); rec.j = JSON.stringify(cfg); } catch (e) { this._stage(); } }, 250); });
    box.innerHTML = ""; box.appendChild(ed);
  }

  _gallery(side) {
    const list = (this._cat || []).filter((x) => !this._q || `${x.name} ${x.desc}`.toLowerCase().includes(this._q));
    if (!side.querySelector(".tiles")) {
      side.innerHTML = `<h2>Cards</h2><span style="color:var(--muted)">Drag a card onto the screen, or tap it to place it in the first free space.</span>
        <input aria-label="Search cards" placeholder="Search cards" value="${esc(this._q)}"><div class="tiles"></div>`;
      side.querySelector("input").addEventListener("input", (e) => { this._q = e.target.value.trim().toLowerCase(); this._gallery(side); });
    }
    const tiles = side.querySelector(".tiles");
    tiles.innerHTML = this._cat ? list.map((x, i) => `<button class="tile" data-i="${i}"><span class="pv"></span><b>${esc(x.name)}</b><span class="d">${esc(x.desc)}</span></button>`).join("") || '<span style="color:var(--muted)">No card with that name.</span>' : '<span style="color:var(--muted)">Finding your cards…</span>';
    // the little pictures are the real cards, made only when they scroll into view
    const io = new IntersectionObserver((es) => es.forEach(async (en) => { if (!en.isIntersecting) return; io.unobserve(en.target); const it = list[Number(en.target.dataset.i)]; if (!it) return;
      const el = await makeCard(it.config, this._hass, true); en.target.querySelector(".pv")?.appendChild(el); }), { root: side, rootMargin: "200px" });
    tiles.querySelectorAll(".tile").forEach((b) => { io.observe(b); this._tileDrag(b, list[Number(b.dataset.i)]); });
  }

  _tileDrag(b, item) {
    b.addEventListener("pointerdown", (e) => {
      const sx = e.clientX, sy = e.clientY; let ghost = null, ph = null, at = null; b.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
        if (!ghost) { ghost = document.createElement("div"); ghost.className = "ghost"; ghost.textContent = item.name; this._dlg.appendChild(ghost); }
        ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`;
        const inn = this.$(".in"), r = inn.getBoundingClientRect(), G = this._G; at = null;
        if (ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom) {
          const w = Math.min(4, G.g.cols), h = Math.min(3, G.g.rows);
          at = { x: Math.max(0, Math.min(G.g.cols - w, Math.floor((ev.clientX - r.left) / G.k / (G.cw + G.gap)) - 1)), y: Math.max(0, Math.min(G.g.rows - h, Math.floor((ev.clientY - r.top) / G.k / (G.ch + G.gap)) - 1)), w, h };
          if (!ph) { ph = document.createElement("div"); ph.className = "ph"; inn.appendChild(ph); }
          const q = G.px(at); ph.style.cssText = `left:${q.l}px;top:${q.t}px;width:${q.w}px;height:${q.h}px`;
        } else if (ph) { ph.remove(); ph = null; }
      };
      const up = () => { b.removeEventListener("pointermove", mv); b.removeEventListener("pointerup", up); b.removeEventListener("pointercancel", up); ghost?.remove(); ph?.remove();
        if (!ghost) this._add(item, null); else if (at) this._add(item, at); };
      b.addEventListener("pointermove", mv); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
    });
  }
}
customElements.define("roost-dashboard-builder", RoostDashboardBuilder);

window.customCards = window.customCards || [];
window.customCards.push({ type: "roost-dashboard", name: "Roost Dashboard", description: "A whole screen you build by dragging cards onto it: one arrangement for a wide screen, another for a tall one.", preview: false });
console.info(`%c ROOST DASHBOARD %c ${RD_VERSION} `, "background:#5B3FE0;color:#fff;border-radius:4px 0 0 4px", "background:#1A1F3D;color:#fff;border-radius:0 4px 4px 0");
