/* Roost Builder: build a wall screen by dragging cards onto it. GPL-3.0 licence. */
const RD_VERSION = "0.12.1";
// two grids: simple (12 × 8) and fine (24 × 16, for small strips and rows of buttons)
const GRIDS = { simple: { land: { cols: 12, rows: 8 }, port: { cols: 8, rows: 12 } }, fine: { land: { cols: 24, rows: 16 }, port: { cols: 16, rows: 24 } } };
const gridOf = (cfg) => GRIDS[cfg?.grid === "fine" ? "fine" : "simple"];
// the grid of the screen open in the builder (one builder at a time)
const GRID = { land: { ...GRIDS.simple.land }, port: { ...GRIDS.simple.port } };
// extra margins around the cards and the space between columns (a copied dashboard keeps Home Assistant's)
const marginsOf = (c) => ({ l: Number(c?.margin?.l) || 0, r: Number(c?.margin?.r) || 0, t: Number(c?.margin?.t) || 0, b: Number(c?.margin?.b) || 0 });
const colGapOf = (c) => (c?.col_gap != null ? Number(c.col_gap) || 0 : Number(c?.gap) || 0);
const unit = () => GRID.land.cols / 12; // 1 on the simple grid, 2 on the fine one
const useGrid = (cfg) => { const g = gridOf(cfg); GRID.land = { ...g.land }; GRID.port = { ...g.port }; };
const PRESETS = [
  ["auto", "This screen (found by itself)", 0, 0], ["echo5", "Echo Show 5", 960, 480], ["echo8", "Echo Show 8", 1280, 800], ["echo15", "Echo Show 15", 1920, 1080],
  ["shelly", "Shelly Wall Display", 720, 480], ["nspro", "Sonoff NSPanel Pro", 480, 480], ["esp480", "ESP32 screen 480 × 480", 480, 480], ["esp800", "ESP32 screen 800 × 480", 800, 480],
  ["round240", "Round ESP32 screen 240 × 240", 240, 240, true], ["round360", "Round screen 360 × 360", 360, 360, true], ["round466", "Round screen 466 × 466", 466, 466, true], ["round480", "Round ESP32 screen 480 × 480", 480, 480, true],
  ["tablet", "Tablet", 1280, 800], ["phone", "Phone", 844, 390], ["car", "Car-style kiosk", 1280, 720], ["carwide", "Wide car-style kiosk", 1920, 720], ["custom", "My own size", 1024, 600],
];
// A round screen (a round TFT on an ESP32): the cards and bars stay inside the circle, in the square that fits in it
const isRound = (c) => !!(PRESETS.find((x) => x[0] === c?.screen?.preset)?.[4] || c?.screen?.round);
const roundInset = (c, W, H) => (isRound(c) ? Math.round(Math.min(W, H) * 0.146) : 0);
// Home Assistant can swap in its own list of known elements after this file ran, and that list forgets what was
// added before. So everything is added, then checked again for a few seconds and added again if it was forgotten.
const DEFS = [];
const defineAll = () => { for (const [n, c] of DEFS) if (!customElements.get(n)) { try { customElements.define(n, c); } catch (e) { /* already known */ } } };
const SCREEN_TYPES = ["custom:roost-builder-screen", "custom:roost-dashboard"];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 9);
const helpers = () => (window.loadCardHelpers ? window.loadCardHelpers() : Promise.reject(new Error("no helpers")));
// Home Assistant only loads its card tools and the installed cards (Roost Cards and the rest) on dashboard pages.
// The Roost Builder page is not one, so it loads them itself, once.
let lovelaceReady = null;
const ensureLovelace = (hass) => {
  if (lovelaceReady || !hass) return lovelaceReady || Promise.resolve();
  return (lovelaceReady = (async () => {
    try {
      if (!window.loadCardHelpers) {
        const main = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main")?.shadowRoot;
        const R = main?.querySelector("partial-panel-resolver")?.routerOptions?.routes || {};
        const k = ["lovelace", ...Object.keys(R)].find((x) => R[x]?.load && (x === "lovelace" || hass.panels?.[x]?.component_name === "lovelace"));
        if (k) await R[k].load();
      }
    } catch (e) { /* the dashboard tools could not be loaded */ }
    // the words the card settings use (their labels) also only come with dashboard pages
    try { const ha = document.querySelector("home-assistant"); await (ha?.hass || hass).loadFragmentTranslation?.("lovelace"); } catch (e) { /* labels stay plain */ }
    try {
      const res = await hass.callWS({ type: "lovelace/resources" });
      const have = new Set([...document.querySelectorAll("script[src],link[href]")].map((n) => { try { return new URL(n.src || n.href, location.href).pathname; } catch (e) { return ""; } }));
      await Promise.all((res || []).map(async (r) => {
        let u; try { u = new URL(r.url, location.href); } catch (e) { return; }
        if (have.has(u.pathname)) return;
        if (r.type === "css") { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = u.href; document.head.appendChild(l); return; }
        if (r.type === "module") { try { await import(u.href); } catch (e) { /* a broken card stays out */ } return; }
        await new Promise((ok) => { const s = document.createElement("script"); s.src = u.href; s.onload = s.onerror = ok; document.head.appendChild(s); });
      }));
    } catch (e) { /* not an admin, or no dashboards in storage mode */ }
    await new Promise((r) => setTimeout(r, 300)); // the cards finish registering themselves
  })());
};
// inside Home Assistant's own page, so its newer cards can reach the states of your devices
const mountBuilder = (b) => (document.querySelector("home-assistant")?.shadowRoot || document.body).appendChild(b);
// a card that draws nothing until it is needed (a pop-up, an alert, a bar pinned to the screen) gets a note instead
const noteIfEmpty = (el, box) => setTimeout(() => { if (!el.isConnected || el.getBoundingClientRect().height > 3 || box.querySelector(".nt")) return;
  const n = document.createElement("span"); n.className = "nt"; n.textContent = "This card shows only when it is needed"; box.appendChild(n); }, 1500);
const freshHass = (h) => document.querySelector("home-assistant")?.hass || h;
// One look for every card on a screen ("Window glass", "Frosted glass"); a card that has its own background setting keeps it
const lookOf = (card, all, glass) => { if (glass && glass !== "none" && all && all !== "own") { const o = lookOf(card, all); const g = (x) => (x && x.surface === all && x !== card && !x.glass_style ? { ...x, glass_style: glass } : x);
    return o && o.type === STACK && Array.isArray(o.cards) ? { ...o, cards: o.cards.map((it) => (it?.card ? { ...it, card: g(it.card) } : it)) } : g(o); } const t = String(card?.type || "").replace(/^custom:/, "");
  if (all && all !== "own" && card?.type === STACK && Array.isArray(card.cards)) return { ...card, cards: card.cards.map((it) => (it?.card ? { ...it, card: lookOf(it.card, all) } : it)) }; // cards inside a stack too
  if (!all || all === "own" || !isRoostCard(card?.type) || card.surface) return card;
  if (t === "roost-nav" || t === "roost-top-bar") return all === "glass" && (!card.background || card.background === "glass") ? { ...card, surface: all } : card; // the bars turn to window glass too
  return NO_POP.includes(t) ? card : { ...card, surface: all }; };
const makeCard = async (config, hass, still) => {
  await ensureLovelace(hass);
  let el;
  try { const h = await helpers(); el = h.createCardElement(config); } catch (e) { el = document.createElement("div"); el.textContent = "This card could not be shown"; el.style.cssText = "padding:12px;font:14px sans-serif"; }
  if (still) el._still = true;
  if (hass) { try { el.hass = hass; } catch (e) { /* card not ready */ } }
  return el;
};
// backgrounds: Home Assistant's own, ready-made ones in the Roost style, one colour, or a picture
const BG_PRESETS = {
  night: ["Night sky", "radial-gradient(120% 90% at 20% 0%,#2B2F6B 0%,#141733 45%,#0B0D17 100%)"],
  dusk: ["Dusk", "linear-gradient(160deg,#3B1F5C 0%,#7A2E5E 45%,#E0743A 100%)"],
  ocean: ["Ocean", "linear-gradient(160deg,#0B2545 0%,#13456E 50%,#1F8A9E 100%)"],
  forest: ["Forest", "linear-gradient(160deg,#0E2A22 0%,#1D4A3A 55%,#4C7A4A 100%)"],
  sand: ["Sand", "linear-gradient(160deg,#F6EFE4 0%,#EADBC3 60%,#D9C3A0 100%)"],
  cloud: ["Cloud", "linear-gradient(160deg,#FFFFFF 0%,#EEF1F8 55%,#DCE2F0 100%)"],
  // soft, out-of-focus colour fields: what window glass looks best on
  glow: ["Evening glow", "radial-gradient(circle at 18% 22%,#F2A65A 0,transparent 30%),radial-gradient(circle at 78% 12%,#D77A9C 0,transparent 28%),radial-gradient(circle at 52% 58%,#3E6FC4 0,transparent 40%),radial-gradient(circle at 88% 78%,#C56C8E 0,transparent 30%),radial-gradient(circle at 20% 88%,#E09A55 0,transparent 26%),radial-gradient(circle at 60% 96%,#243A7A 0,transparent 34%),#1A2140"],
  sunset: ["Sunset haze", "radial-gradient(circle at 20% 18%,#FF9E6B 0,transparent 34%),radial-gradient(circle at 76% 24%,#F0638A 0,transparent 32%),radial-gradient(circle at 50% 70%,#8A4FA8 0,transparent 40%),radial-gradient(circle at 86% 88%,#FFB86B 0,transparent 28%),radial-gradient(circle at 12% 84%,#5B3A8C 0,transparent 34%),#3A2247"],
  dawn: ["Dawn", "radial-gradient(circle at 24% 20%,#F7C9B6 0,transparent 34%),radial-gradient(circle at 74% 16%,#C9A2D9 0,transparent 32%),radial-gradient(circle at 50% 62%,#8FB4E8 0,transparent 40%),radial-gradient(circle at 84% 84%,#F4B3A0 0,transparent 30%),radial-gradient(circle at 14% 86%,#7E8FD0 0,transparent 34%),#5B6FA8"],
  oceanmist: ["Ocean mist", "radial-gradient(circle at 22% 24%,#2E8FB8 0,transparent 34%),radial-gradient(circle at 76% 18%,#4FC4C0 0,transparent 30%),radial-gradient(circle at 54% 64%,#1E5E96 0,transparent 42%),radial-gradient(circle at 86% 86%,#7AD9D0 0,transparent 26%),radial-gradient(circle at 14% 84%,#17447A 0,transparent 36%),#0E2C4A"],
  aurora: ["Aurora", "radial-gradient(circle at 20% 26%,#3BE0A8 0,transparent 28%),radial-gradient(circle at 64% 14%,#5B8CFF 0,transparent 32%),radial-gradient(circle at 82% 56%,#B66BFF 0,transparent 30%),radial-gradient(circle at 40% 78%,#1FB0C8 0,transparent 34%),radial-gradient(circle at 10% 84%,#2A3F9A 0,transparent 34%),#0C1830"],
  forestlight: ["Forest light", "radial-gradient(circle at 22% 20%,#8FC46B 0,transparent 30%),radial-gradient(circle at 74% 22%,#E8D27A 0,transparent 26%),radial-gradient(circle at 50% 64%,#2F7D52 0,transparent 42%),radial-gradient(circle at 86% 84%,#5FA36A 0,transparent 30%),radial-gradient(circle at 12% 86%,#1E5236 0,transparent 36%),#12301F"],
  rose: ["Rose", "radial-gradient(circle at 22% 22%,#F28FB0 0,transparent 32%),radial-gradient(circle at 76% 18%,#B77BE0 0,transparent 30%),radial-gradient(circle at 52% 64%,#E0607F 0,transparent 38%),radial-gradient(circle at 86% 86%,#F7B7A6 0,transparent 28%),radial-gradient(circle at 12% 84%,#6B3A8C 0,transparent 34%),#3A1F3E"],
  city: ["City lights", "radial-gradient(circle at 12% 62%,#FFB870 0,transparent 12%),radial-gradient(circle at 28% 74%,#FFD29A 0,transparent 10%),radial-gradient(circle at 44% 60%,#FF9A5A 0,transparent 11%),radial-gradient(circle at 60% 78%,#FFC98A 0,transparent 12%),radial-gradient(circle at 76% 64%,#FFAE6B 0,transparent 10%),radial-gradient(circle at 90% 76%,#FFD9A8 0,transparent 11%),radial-gradient(circle at 36% 30%,#2A3F6E 0,transparent 40%),radial-gradient(circle at 74% 22%,#3A4D7E 0,transparent 36%),#101726"],
  storm: ["Storm", "radial-gradient(circle at 22% 22%,#5E6E86 0,transparent 36%),radial-gradient(circle at 76% 18%,#8A97AA 0,transparent 30%),radial-gradient(circle at 52% 64%,#3A475C 0,transparent 44%),radial-gradient(circle at 86% 86%,#6B7A92 0,transparent 30%),radial-gradient(circle at 12% 84%,#2A3444 0,transparent 36%),#1C2330"],
  midnight: ["Midnight", "radial-gradient(circle at 22% 22%,#2A2F7A 0,transparent 36%),radial-gradient(circle at 78% 16%,#4A2F86 0,transparent 30%),radial-gradient(circle at 52% 66%,#122A66 0,transparent 44%),radial-gradient(circle at 88% 86%,#3A1F6E 0,transparent 30%),#070B1C"],
  drive: ["Evening drive", "linear-gradient(180deg,#D98AA6 0%,#EFA0AE 42%,#9C6E9E 72%,#2A2140 100%)"],
  peach: ["Peach (light)", "radial-gradient(circle at 20% 20%,#FFD2B8 0,transparent 36%),radial-gradient(circle at 76% 18%,#F7C6D9 0,transparent 32%),radial-gradient(circle at 52% 64%,#FFE6C2 0,transparent 42%),radial-gradient(circle at 86% 86%,#E9D2F2 0,transparent 30%),radial-gradient(circle at 12% 84%,#FCE0D0 0,transparent 36%),#F6EDE6"],
  skylight: ["Sky (light)", "radial-gradient(circle at 20% 20%,#BFDDF8 0,transparent 36%),radial-gradient(circle at 76% 18%,#D9E6FB 0,transparent 32%),radial-gradient(circle at 52% 64%,#CFEAF2 0,transparent 42%),radial-gradient(circle at 86% 86%,#F2E6F8 0,transparent 30%),radial-gradient(circle at 12% 84%,#C9E0F4 0,transparent 36%),#EAF2FB"],
};
const bgLayer = (bg) => {
  const b = bg || {}, k = b.kind || "none";
  if (k === "color") return `background:${/^#[0-9a-f]{3,8}$/i.test(b.color || "") ? b.color : "#14172B"}`;
  if (k === "preset") return `background:${(BG_PRESETS[b.preset] || BG_PRESETS.night)[1]}`;
  if (k === "scheme") { const w = window.RoostSchemes?.wall?.() || ""; return w ? `background:${w}` : `background:${BG_PRESETS.night[1]}`; } // the wallpaper of the colour scheme in use
  if (k === "image" && b.url) return `background:#000 url("${String(b.url).replace(/["\\()\s]/g, encodeURIComponent)}") center/cover no-repeat;filter:blur(${Math.max(0, Math.min(30, Number(b.blur) || 0))}px);transform:scale(${b.blur ? 1.06 : 1})`;
  return "";
};
const bgShade = (bg) => (bg?.kind === "image" && bg.url ? Math.max(0, Math.min(85, Number(bg.dim) || 0)) / 100 : 0);
const minutesOfDay = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const isNight = (n) => { if (!n?.on) return false; const a = minutesOfDay(n.from), b = minutesOfDay(n.to); if (a == null || b == null) return false;
  const d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return a <= b ? m >= a && m < b : m >= a || m < b; };
// the wall screen: Home Assistant's top bar and side bar hidden while this screen is open (never while editing)
let wallWait = 0, wallTimer = 0;
const EXITS = { "bottom-right": "Bottom right", "bottom-left": "Bottom left", "top-left": "Top left", "top-right": "Top right" };
// does the screen already have a full screen button of its own (navigation bar, chips, a button card)?
// A button shown only to some people (or under some conditions) does not count: the wall tablet may be signed in as someone else.
const hasFullButton = (c) => { let found = false;
  const walk = (o) => { if (found || !o || typeof o !== "object") return; if (Array.isArray(o)) { o.forEach(walk); return; }
    const limited = (Array.isArray(o.users) && o.users.length) || (Array.isArray(o.visibility) && o.visibility.length);
    if (!limited && (["action", "does", "special", "tap_action_type"].some((k) => o[k] === "fullscreen") || o.show_fullscreen === true || /^custom:roost-full/.test(o.type || ""))) { found = true; return; }
    if (!limited) Object.values(o).forEach(walk); };
  walk(c); return found; };
const wallMode = (on, cfg) => {
  // Roost Cards may load a moment after this file: wait for it, so its full screen (which every exit button
  // switches) is the one used. Only if it never comes does this screen hide the bars itself.
  if (on && !window.RoostFull && wallWait < 40) { clearTimeout(wallTimer); wallWait++; wallTimer = setTimeout(() => wallMode(on, cfg), 250); }
  const ha = document.querySelector("home-assistant"), mainRoot = ha?.shadowRoot?.querySelector("home-assistant-main")?.shadowRoot;
  const drawerRoot = mainRoot?.querySelector("ha-drawer")?.shadowRoot, panel = mainRoot?.querySelector("partial-panel-resolver ha-panel-lovelace, ha-panel-lovelace");
  const root = panel?.shadowRoot?.querySelector("hui-root"), rootShadow = root?.shadowRoot;
  const editing = !!(root?.lovelace?.editMode || /[?&]edit=1/.test(location.search)), show = on && !editing;
  const put = (where, css) => { if (!where) return; let el = where.querySelector?.("#roost-dash-wall"); if (!show || !css) { el?.remove(); return; }
    if (!el) { el = document.createElement("style"); el.id = "roost-dash-wall"; where.appendChild(el); } el.textContent = css; };
  // With Roost Cards installed, its own full screen hides the top bar and side menu, so the full screen buttons
  // (in the navigation bar, chips and buttons) can switch it off and on again; once switched off it stays off here.
  const RF = window.RoostFull;
  if (RF && show) { try { const d = RF.dash();
    // a screen with no full screen button of its own gets Roost Cards' small floating one, so there is always a way out
    if (cfg && !hasFullButton(cfg)) RF.fab = { dash: d, position: cfg.exit_button || "bottom-right", allowed: true, fromScreen: true };
    else if (RF.fab?.fromScreen) RF.fab = null;
    if (RF.remembered(d) !== "0" && !RF.exitedThisVisit(d) && !RF.isOn()) RF.set(true, { hide_header: true, hide_sidebar: true }, "auto");
    else RF.apply(); } catch (e) { /* older Roost Cards */ } }
  if (RF && !show) { try { if (RF.fab?.fromScreen) { RF.fab = null; RF.apply(); } } catch (e) { /* older Roost Cards */ } }
  const own = !RF && wallWait >= 40, full = own || !!RF?.isOn?.();
  // the wall screen is exactly one screen tall: no page scroll bar beside it
  put(rootShadow, !full ? "" : `${own ? ".header{display:none!important}:host{--header-height:0px!important}" : ""}#view,hui-view-container{${own ? "padding-top:0!important;" : ""}min-height:100vh!important;max-height:100vh!important;overflow:hidden!important}`);
  put(mainRoot, own ? ":host{--ha-sidebar-width:0px!important}ha-drawer{--mdc-drawer-width:0px!important;--ha-sidebar-width:0px!important}ha-sidebar{display:none!important}" : "");
  put(drawerRoot, own ? ".mdc-drawer{display:none!important}.mdc-drawer-app-content{margin-left:0!important;margin-inline-start:0!important;padding-inline-start:0!important}" : "");
};
// a navigation bar floats over the screen at one of nine spots instead of taking a space like a card
const FLOATS = /^custom:roost-(nav|float)$/;
// Roost Float: cards that float over the screen, each only when it is wanted; it gets a box at the spot it floats to
const FLOAT_CARD = /^custom:roost-(float|switcher)$/; // Roost Float, and Roost Switcher (one card at a time) which sits in the same kind of box
const FLOAT_SIZES = { small: [340, 0.34], medium: [440, 0.45], large: [560, 0.6] };
const SPOTS = [["top-left", "↖"], ["top", "↑"], ["top-right", "↗"], ["left", "←"], ["center", "•"], ["right", "→"], ["bottom-left", "↙"], ["bottom", "↓"], ["bottom-right", "↘"]];
const SPOT_NAMES = { "top-left": "Top left", top: "Top", "top-right": "Top right", left: "Left", center: "Middle", right: "Right", "bottom-left": "Bottom left", bottom: "Bottom", "bottom-right": "Bottom right" };
// a screen can have several pages to swipe between: the first page's cards are "cards", the others are in "pages"
// The colour scheme of a page (Roost Cards holds the schemes), and the page the clock says should be showing now:
// a page with a start time comes by itself at that time and stays until the next page's time.
const schemeOf = (c, i) => (c?.schemes || [])[i] || c?.scheme || "";
const hasSchemes = (c) => !!(c?.scheme || (c?.schemes || []).some(Boolean) || (c?.page_hours || []).some(Boolean));
const clockPage = (c, now = new Date()) => { const hs = (c?.page_hours || []).map((t, i) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ""); return m ? [Number(m[1]) * 60 + Number(m[2]), i] : null; }).filter(Boolean).sort((a, b) => a[0] - b[0]);
  if (!hs.length) return null; const n = now.getHours() * 60 + now.getMinutes(); let at = hs[hs.length - 1][1]; for (const [m, i] of hs) if (m <= n) at = i; return at; };
const pagesOf = (c) => [c?.cards || [], ...(c?.pages || []).map((p) => p?.cards || [])];
const MARKS = { dots: "Dots", lines: "Lines", numbers: "Numbers", none: "None" };
const flat = (cards, dir) => cards.filter((c) => c[dir] && !c.float);
// where a floating bar sits, in screen pixels: a bar across at the top, bottom or middle, a rail down the sides
const floatBox = (card, at, W, H, gap, ins = 0) => {
  if (ins > 0) { const r = floatBox(card, at, W - 2 * ins, H - 2 * ins, gap); return { ...r, l: r.l + ins, t: r.t + ins }; }
  const a = SPOT_NAMES[at] ? at : "bottom", n = Math.max(1, (card?.items || []).length || 3), side = a === "left" || a === "right";
  if (FLOAT_CARD.test(card?.type || "")) { const [fw, fh] = FLOAT_SIZES[card.float_size] || FLOAT_SIZES.medium, m = 24, col0 = card.deck === "column" || /switcher$/.test(card.type || ""), row0 = card.deck === "row"; // 24: the same distance from the edge as a full-height side rail, so both sides match;
    // all at once: one under another takes the height of the screen, side by side takes its width
    const w = row0 ? W - 2 * m : Math.min(W - 2 * m, col0 ? Math.round(fw * 0.9) : fw), h = col0 ? H - 2 * m : Math.max(140, Math.min(H - 2 * m, Math.round(H * fh)));
    const col = a.includes("left") ? 0 : a.includes("right") ? 2 : 1, row = a.startsWith("top") ? 0 : a.startsWith("bottom") ? 2 : 1;
    return { l: [m, (W - w) / 2, W - w - m][col], t: [m, (H - h) / 2, H - h - m][row], w, h }; }
  // Roost Nav's task bar look runs the whole length of its edge: across the top or bottom, or down a side
  if (card?.look === "taskbar") { const pad = card.tb_shape === "island" || card.tb_shape === "floating" ? 12 : 0, th = Math.max(40, Number(card?.bar_height) || 54) + 4, tw = 64;
    return side ? { l: a === "left" ? pad : W - tw - pad, t: pad, w: tw, h: H - 2 * pad } : { l: pad, t: a.startsWith("top") ? pad : a.startsWith("bottom") ? H - th - pad : (H - th) / 2, w: W - 2 * pad, h: th }; }
  const m = side ? (card?.rail_style === "full" ? 24 : 16) : 14; // the same distance from the edge as Roost Nav keeps when pinned
  const lab = card?.show_labels !== false, bh = Math.max(40, Number(card?.bar_height) || 54); // Roost Nav's own bar height
  const full = side && card?.rail_style === "full";
  const w = side ? bh + 20 : Math.min(W - 2 * m, n * (lab ? 104 : 72) + 24), h = full ? H - 2 * m : side ? Math.min(H - 2 * m, n * (lab ? 86 : 64) + 24) : bh + 16;
  const col = a.includes("left") ? 0 : a.includes("right") ? 2 : 1, row = a.startsWith("top") ? 0 : a.startsWith("bottom") ? 2 : 1;
  return { l: [m, (W - w) / 2, W - w - m][col], t: [m, (H - h) / 2, H - h - m][row], w, h };
};
// a navigation bar placed in a space before it could float now floats, at the spot nearest where it was
const floatNav = (x, grid = GRID) => { if (x.float || !FLOATS.test(x.card?.type || "")) return x; x.float = true;
  ["land", "port"].forEach((k) => { const p = x[k]; if (p) x[k] = { at: p.x == null ? "bottom" : spotAt(p.x + p.w / 2, p.y + p.h / 2, grid[k].cols, grid[k].rows) }; }); return x; };
// a bar on an edge (not a corner or the middle) leaves room, so it never covers a card ("leave room" in its settings)
const roomFor = (cards, dir, W, H, gap, ins = 0) => {
  const pad = { l: 0, r: 0, t: 0, b: 0 }, m = Math.max(12, Number(gap) || 0);
  for (const x of cards) { const p = x[dir]; if (!x.float || !p || x.card?.push_content === false || FLOAT_CARD.test(x.card?.type || "")) continue;
    const edge = x.card?.look === "taskbar" ? (/^top/.test(p.at) ? "top" : /^bottom/.test(p.at) ? "bottom" : p.at) : p.at; // a task bar in a corner spot still spans its edge
    const r = floatBox(x.card, p.at, W, H, gap, ins), k = { left: "l", right: "r", top: "t", bottom: "b" }[edge]; if (!k) continue;
    // as much room as Roost Nav leaves on a dashboard: just past the rail, or the bar's height and a little more
    pad[k] = Math.max(pad[k], k === "l" ? r.l + r.w + 4 : k === "r" ? W - r.l + 4 : k === "t" ? r.t + r.h + 14 : H - r.t + 14) - (Number(gap) || 0); }
  // on a round screen every side keeps at least the space outside the square in the circle
  if (ins > 0) for (const k of ["l", "r", "t", "b"]) pad[k] = Math.max(pad[k], ins - (Number(gap) || 0));
  return pad;
};
const spotAt = (x, y, W, H) => { const col = x < W / 3 ? 0 : x > (2 * W) / 3 ? 2 : 1, row = y < H / 3 ? 0 : y > (2 * H) / 3 ? 2 : 1; return SPOTS[row * 3 + col][0]; };
// Should the cards shrink to fit their places? Yes when the screen says so; on its own setting ("auto", the default)
// only on small screens (an ESP32 panel, a phone), where a cut-off card is worse than a smaller one.
const fitOn = (c, W, H) => c?.fit === true || (c?.fit !== false && Math.min(W || 0, H || 0) > 0 && Math.min(W, H) < 700);
// a card taller (or wider) than its place is made smaller, evenly, until it fits whole; it still fills its place
const fitCell = (cell, el) => {
  if (!cell || !el) return;
  // measured at its own height (not stretched to its place), then shrunk evenly if it is taller or wider than the place
  Object.assign(el.style, { zoom: "", minHeight: "0", minWidth: "", alignSelf: "flex-start", height: "auto" });
  const W = cell.clientWidth, H = cell.clientHeight; if (!W || !H) { Object.assign(el.style, { minHeight: "", alignSelf: "", height: "" }); return; }
  const h = Math.max(el.offsetHeight, el.scrollHeight), w = Math.max(el.offsetWidth, el.scrollWidth), k = Math.min(1, H / h, W / w);
  Object.assign(el.style, { alignSelf: "", height: "" });
  if (k < 0.995) {
    // a smaller card is drawn wider inside, and a card whose picture grows with its width grows taller again: measure and shrink again until it fits
    let z = Math.max(0.25, k);
    for (let i = 0; i < 5; i++) {
      Object.assign(el.style, { zoom: String(z), minWidth: `${W / z}px`, minHeight: "0", alignSelf: "flex-start", height: "auto" });
      const hz = Math.max(el.offsetHeight, el.scrollHeight) * z; if (hz <= H + 1 || z <= 0.25) break;
      z = Math.max(0.25, z * (H / hz) * 0.995);
    }
    Object.assign(el.style, { alignSelf: "", height: "", minHeight: `${H / z}px` });
  }
  else el.style.minHeight = "";
};
// Cards made for one line of a wall, or that draw their own full scene, look after their own space.
const OWN_SPACE = /^roost-(nav|top-bar|title|float|page|fullscreen|theme|popup|alerts|switcher|swipe|orbit|river|deck|sky|map|photos|hero|atelier.*)$/;
// Puts what a card shows in the middle of its face. It is kept beside the card's own style, so it stays when the card redraws.
let MID = null; try { MID = new CSSStyleSheet(); MID.replaceSync(":host([data-mid])>.card,:host([data-mid])>ha-card{align-content:center!important}:host([data-mid=col])>.card,:host([data-mid=col])>ha-card{justify-content:center!important}:host([data-rr])>.card,:host([data-rr])>ha-card{border-radius:var(--rb-rr)!important}"); } catch (e) { MID = null; /* an old browser: the card stays at the top */ }
// Makes the best of the place a card has: a card with room to spare grows evenly (up to 1.6 times) and what is left over
// is shared above and below it; a card only a little too tall gets smaller instead of being cut. A card that already
// spreads over its place (a map, a graph that stretches, a switch) is left as it is.
const fitPlace = (cell, el, { grow = true, shrink = true, small = false } = {}) => {
  if (!cell || !el || !el.shadowRoot || OWN_SPACE.test(el.localName) || cell.closest(".oh")) { if (small && cell && el) fitCell(cell, el); return; }
  const clear = () => Object.assign(el.style, { zoom: "", flex: "", minHeight: "", minWidth: "", alignSelf: "", height: "", width: "", margin: "" }), cs = getComputedStyle(cell);
  const W = cell.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), H = cell.clientHeight; if (!(W > 0) || !(H > 0)) return;
  el.removeAttribute("data-mid"); el.removeAttribute("data-rr");
  // in the builder the whole screen is drawn smaller: sizes are read at the screen's own scale
  const S = cell.getBoundingClientRect().height / (cell.offsetHeight || 1) || 1, tall = (n) => n.getBoundingClientRect().height / S;
  const at = (k) => { Object.assign(el.style, { zoom: String(k), flex: "none", minHeight: "0", minWidth: "0", alignSelf: "flex-start", height: "auto", width: `${W / k}px` }); return tall(el); };
  const words = () => { let n = 0, lines = 0; const f = [...el.shadowRoot.children].find((n) => n.matches(".card,ha-card")); if (!f) return [0, 0]; const w = document.createTreeWalker(f, NodeFilter.SHOW_TEXT), g = document.createRange();
    for (let t; (t = w.nextNode());) { if (!t.data.trim() || t.parentElement.localName === "style") continue; g.selectNodeContents(t); const q = g.getClientRects().length; if (q) { n++; lines += q; } } return [n, lines]; };
  const h = at(1); if (!h) { clear(); return; }
  if (h > H + 6) {
    if (!shrink) { clear(); return; }
    // a little too tall: evenly smaller, and still easy to read
    if (H / h >= 0.8) { clear(); fitCell(cell, el); if ((Number(el.style.zoom) || 1) >= 0.75) return; }
    // a card with a picture gets taller as it gets wider: made narrower (and only then smaller), in the middle, it shows whole
    const size = (z, w) => { Object.assign(el.style, { zoom: String(z), flex: "none", minHeight: "0", minWidth: "0", alignSelf: "flex-start", height: "auto", width: `${w / z}px`, margin: "" }); return tall(el); };
    size(1, W); const all = words();
    if (size(1, W * 0.7) < h * 0.85) for (const z of [1, 0.85, 0.7]) {
      let lo = Math.min(W, Math.max(150 * z, W * 0.4)), hi = W; if (size(z, lo) > H || words()[0] < all[0]) continue;
      for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (size(z, m) <= H) lo = m; else hi = m; }
      clear(); Object.assign(el.style, { zoom: String(z), flex: "none", minHeight: "0", width: `${lo / z}px`, margin: "0 auto" }); return;
    }
    clear(); if (small || H / h >= 0.72) fitCell(cell, el); return;
  }
  if (!grow) { clear(); return; }
  // stretched over its place: does something in it already reach the bottom?
  clear(); const face = [...el.shadowRoot.children].find((n) => n.matches(".card,ha-card")), box = (face || el).getBoundingClientRect(), fs = face && getComputedStyle(face);
  const kids = [...(face || el.shadowRoot).children].filter((n) => !/^(style|link|script|template)$/i.test(n.tagName) && !/absolute|fixed/.test(getComputedStyle(n).position) && n.offsetHeight > 0);
  const end = Math.max(box.top, ...kids.map((n) => n.getBoundingClientRect().bottom)) + (fs ? parseFloat(fs.paddingBottom) || 0 : 0) * S;
  if ((box.bottom - end) / S < 16) return;
  // it grows only as far as its words stay whole: nothing wraps to a new line or disappears to make it bigger
  let k = 1;
  if (h < H * 0.93) { at(1); const w1 = words(), ok = (m) => { const b = at(m); if (!(b <= H && b / m <= h * 1.02)) return false; const w = words(); return w[0] >= w1[0] && w[1] <= w1[1]; };
    let lo = 1, hi = 1.6; if (ok(hi)) lo = hi; else for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } k = lo < 1.05 ? 1 : lo; clear(); }
  if (k > 1) Object.assign(el.style, { zoom: String(k), minWidth: "0", minHeight: `${H / k}px` });
  if (!face) { Object.assign(el.style, { alignSelf: "center", minHeight: "0", height: "auto" }); return; } // no face of its own: the card itself sits in the middle
  if (!MID) return;
  try { if (!el.shadowRoot.adoptedStyleSheets.includes(MID)) el.shadowRoot.adoptedStyleSheets = [...el.shadowRoot.adoptedStyleSheets, MID]; } catch (e) { return; }
  // the corners stay as round as those of the cards beside it
  if (k > 1) { const c0 = parseFloat(fs.borderTopLeftRadius) || 0; el.removeAttribute("data-rr"); el.style.setProperty("--rb-rr", `${c0 / k}px`); if (c0) el.setAttribute("data-rr", ""); }
  if (kids[0] && kids[0].getBoundingClientRect().top - face.getBoundingClientRect().top < 4) return; // a picture that starts at the very top stays there
  el.setAttribute("data-mid", /flex/.test(fs.display) && /^column/.test(fs.flexDirection) ? "col" : "");
};
// A card set to fill the screen takes the whole screen (on a round one, the whole circle) and sits in the middle.
// It is then made bigger or smaller, evenly, until it is as tall and as wide as the screen allows.
const fullMargin = (x, W, H) => (x?.full_margin !== undefined && x.full_margin !== "" && Number.isFinite(Number(x.full_margin)) ? Math.max(0, Math.min(120, Number(x.full_margin))) : Math.round(Math.min(W, H) * 0.03));
const fullBox = (x, W, H) => { const m = fullMargin(x, W, H); return { l: m, t: m, w: Math.max(40, W - 2 * m), h: Math.max(40, H - 2 * m) }; };
const fitFull = (cell, el) => {
  if (!cell || !el) return;
  const W = cell.clientWidth, T = cell.getBoundingClientRect().height; if (!W || !T) return;
  Object.assign(el.style, { flex: "none", minHeight: "0", minWidth: "0", height: "auto", alignSelf: "center" });
  const at = (k, w) => { el.style.zoom = String(k); el.style.width = `${w / k}px`; return el.getBoundingClientRect().height; };
  const find = (lo, hi, ok) => { for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } return lo; };
  const tol = Math.max(1, T * 0.01), h1 = at(1, W); let k = 1, w = W;
  // shorter than the screen: bigger (and so narrower inside) until it is as tall as the screen
  if (h1 < T - tol) { if (at(4, W) > T) k = find(1, 4, (m) => at(m, W) <= T); }
  // taller: smaller, evenly, so it still covers the screen from side to side; a dial, which keeps its shape whatever its size, is made narrower instead
  else if (h1 > T + tol) { if (at(0.4, W) <= T) k = find(0.4, 1, (m) => at(m, W) <= T); else if (at(1, W * 0.3) <= T) w = find(W * 0.3, W, (m) => at(1, m) <= T); else k = find(0.2, 0.4, (m) => at(m, W) <= T); }
  at(k, w);
};
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// Cards never sit on each other: a card let go over another goes to the nearest free place of its size, and a card
// pulled bigger stops at the largest size that still fits. Only when the screen is full does it stay (red outline).
const placeNear = (cards, dir, p, skip, resize, p0) => {
  const g = GRID[dir], used = flat(cards, dir).filter((c) => c.id !== skip).map((c) => c[dir]).filter(Boolean), free = (r) => !used.some((u) => overlap(u, r));
  if (free(p)) return p;
  if (resize) { let best = null; for (let w = p.w; w >= 1; w--) for (let h = p.h; h >= 1; h--) { const r = { ...p, w, h }; if (free(r) && (!best || w * h > best.w * best.h)) best = r; } return best || p0; }
  let best = null, bd = Infinity;
  for (let y = 0; y + p.h <= g.rows; y++) for (let x = 0; x + p.w <= g.cols; x++) { const r = { x, y, w: p.w, h: p.h }; if (!free(r)) continue; const dd = (x - p.x) ** 2 + (y - p.y) ** 2; if (dd < bd) { bd = dd; best = r; } }
  return best || p;
};
// the first free place of a size on another screen's grid (not the one being edited)
const freeIn = (cards, g, dir, w, h) => { w = Math.min(w, g.cols); h = Math.min(h, g.rows); const used = (cards || []).filter((c) => !c.float && c[dir]).map((c) => c[dir]);
  for (let y = 0; y + h <= g.rows; y++) for (let x = 0; x + w <= g.cols; x++) { const r = { x, y, w, h }; if (!used.some((u) => overlap(u, r))) return r; } return { x: 0, y: 0, w, h }; };
// a card copied for another screen: kept in this browser until it is pasted on the other screen (no dashboard is written)
const SHELF = "roost-builder-copied";
const shelfGet = () => { try { const o = JSON.parse(localStorage.getItem(SHELF) || "null"); return o && o.item && typeof o.item === "object" ? o : null; } catch (e) { return null; } };
const shelfPut = (o) => { try { if (o) localStorage.setItem(SHELF, JSON.stringify(o)); else localStorage.removeItem(SHELF); return true; } catch (e) { return false; } };
const freeSpot = (cards, dir, w, h, skip) => {
  const g = GRID[dir], used = flat(cards, dir).filter((c) => c.id !== skip).map((c) => c[dir]);
  for (let y = 0; y + h <= g.rows; y++) for (let x = 0; x + w <= g.cols; x++) { const r = { x, y, w, h }; if (!used.some((u) => overlap(u, r))) return r; }
  return { x: 0, y: 0, w: Math.min(w, g.cols), h: Math.min(h, g.rows) };
};
const screenSize = (cfg) => {
  const s = cfg.screen || {}, p = PRESETS.find((x) => x[0] === (s.preset || "auto")) || PRESETS[0];
  let w = p[0] === "custom" ? Number(s.w) || 1024 : p[2], h = p[0] === "custom" ? Number(s.h) || 600 : p[3];
  if (p[0] === "auto") { w = Math.max(window.screen.width, window.screen.height); h = Math.min(window.screen.width, window.screen.height); }
  return { w: Math.max(w, h), h: Math.min(w, h), name: p[1] };
};

// ------------------------------------------------------------------ a stack: one column of a copied dashboard
// Its cards sit under each other (side by side where they shared a row), with the spacing of Home Assistant's own
// dashboards, so a copied column looks the same as on the dashboard it came from.
// an icon button: its name shows in a small label when the pointer rests on it (and is read out by screen readers)
const ib = (icon, tip, attrs = "", cls = "") => `<button class="btn ib${cls ? " " + cls : ""}" ${attrs} aria-label="${esc(tip)}" data-tip="${esc(tip)}"><ha-icon icon="${icon}"></ha-icon></button>`;
const TIP_CSS = `.tipx{position:fixed;z-index:50;pointer-events:none;padding:6px 10px;border-radius:10px;font-size:12px;font-weight:600;line-height:1.3;max-width:240px;
  background:var(--tip-bg,#1A1F3D);color:var(--tip-fg,#fff);box-shadow:0 8px 20px -8px rgba(0,0,0,.5);opacity:0;transition:opacity .1s}.tipx.on{opacity:1}`;
// one label per page, placed under (or over) the button and kept inside the window
// a button with a picture and a word
const wb = (icon, text, attrs = "", cls = "") => `<button class="btn wt${cls ? " " + cls : ""}" ${attrs}><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
// the cards in groups, so nobody has to scroll through all of them
const GROUPS = [["", "All", "mdi:view-grid-outline"],
  ["lights", "Lights", "mdi:lightbulb-outline", "tile light buttons scene scenes moods row remote automations modes kids"],
  ["climate", "Heating", "mdi:thermostat", "thermostat fan air water-heater weather curtain sun"],
  ["safety", "Safety", "mdi:shield-home-outline", "lock alarm doorbell camera garage curtain sensors presence alerts"],
  ["media", "Media", "mdi:music", "media announce photos moments title"],
  ["rooms", "Rooms", "mdi:sofa-outline", "room rooms room-list panel tour atelier-rooms atelier-rooms-plus 3d-home map orbit river deck sky"],
  ["day", "Family", "mdi:calendar", "people clock prayer agenda todo timer notes sleep medicine deliveries bins sun weather kitchen kids hero"],
  ["machines", "Machines", "mdi:washing-machine", "vacuum laundry printer fridge ev plant pool tank pet nursery irrigation grocy kitchen"],
  ["numbers", "Energy", "mdi:chart-line", "energy flow graph gauge batteries backup ha-backup network wifi files device values timeline activity"],
  ["bars", "Bars", "mdi:view-dashboard-edit-outline", "chips top-bar nav now popup page float switcher fullscreen swipe title hero panel"]].map(([k, n, i, t]) => [k, n, i, new Set((t || "").split(" "))]);
// a small drawing of a ready screen: its real places, or a sketch for the ones that are one big card
const SKETCH = {
  car: '<rect x="0" y="0" width="96" height="60" rx="6" opacity=".22"/><path d="M4 44C24 30 40 52 58 34S84 12 94 20" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/><rect x="4" y="6" width="9" height="48" rx="4"/><rect x="62" y="6" width="30" height="20" rx="4"/><rect x="62" y="30" width="30" height="24" rx="4" opacity=".7"/>',
  orbit: '<circle cx="48" cy="30" r="13"/><circle cx="48" cy="30" r="25" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".5"/><rect x="6" y="10" width="20" height="14" rx="4" opacity=".7"/><rect x="6" y="36" width="20" height="14" rx="4" opacity=".7"/><rect x="70" y="10" width="20" height="14" rx="4" opacity=".7"/><rect x="70" y="36" width="20" height="14" rx="4" opacity=".7"/>',
  river: '<path d="M0 32C20 20 30 44 50 32S80 20 96 32" fill="none" stroke="currentColor" stroke-width="3"/><rect x="6" y="4" width="22" height="16" rx="4" opacity=".7"/><rect x="38" y="42" width="22" height="15" rx="4" opacity=".7"/><rect x="68" y="3" width="22" height="16" rx="4" opacity=".7"/>',
  deck: '<rect x="18" y="4" width="60" height="42" rx="6" opacity=".25"/><rect x="12" y="9" width="72" height="42" rx="6" opacity=".45"/><rect x="6" y="15" width="84" height="42" rx="6"/>',
  sky: '<g><circle cx="20" cy="18" r="3"/><circle cx="44" cy="34" r="4"/><circle cx="70" cy="16" r="3"/><circle cx="80" cy="44" r="3"/><circle cx="26" cy="48" r="2.5"/></g><path d="M20 18 44 34 70 16M44 34 80 44M44 34 26 48" fill="none" stroke="currentColor" stroke-width="1" opacity=".6"/><circle cx="8" cy="40" r="1"/><circle cx="56" cy="8" r="1"/><circle cx="88" cy="28" r="1"/>' };
const boxesSvg = (boxes) => `<svg viewBox="0 0 96 60" fill="currentColor" aria-hidden="true">${boxes.map(([x, y, w, h, f]) => `<rect x="${(x * 96 + 1).toFixed(1)}" y="${(y * 60 + 1).toFixed(1)}" width="${Math.max(2, w * 96 - 2).toFixed(1)}" height="${Math.max(2, h * 60 - 2).toFixed(1)}" rx="3" opacity="${f ? 1 : 0.62}"/>`).join("")}</svg>`;
const sketchOf = (key) => { if (SKETCH[key]) return `<svg viewBox="0 0 96 60" fill="currentColor" aria-hidden="true">${SKETCH[key]}</svg>`;
  const T = TEMPLATES[key]; return boxesSvg((T?.[3] || []).filter((c) => typeof c[1] === "number").map(([, x, y, w, h]) => [x / 24, y / 16, w / 24, h / 16])); };
// the first page of a screen as it is laid out
const sketchCard = (card) => { const g = gridOf(card).land, P = gridOf(card).port, list = card.cards || [], land = list.some((c) => c.land && !c.float), k = land ? "land" : "port", G = land ? g : P;
  const big = list.find((c) => /^custom:roost-(orbit|river|deck|sky)$/.test(c.card?.type || "")); if (big) return sketchOf(big.card.type.slice(13));
  return boxesSvg([...list.filter((c) => c[k] && !c.float && typeof c[k].w === "number").map((c) => [c[k].x / G.cols, c[k].y / G.rows, c[k].w / G.cols, c[k].h / G.rows]),
    ...list.filter((c) => c.float && c[k]).map((c) => { const at = c[k].at || "bottom"; return at === "left" ? [0.01, 0.06, 0.08, 0.88, 1] : at === "right" ? [0.6, 0.06, 0.38, 0.88, 1] : [0.2, /top/.test(at) ? 0.02 : 0.86, 0.6, 0.12, 1]; })]); };
const SAYT = { home: "Weather, clock, switches and people", kitchen: "Timers, lists and the weather", entrance: "Doorbell, locks and who is home", bedroom: "Clock, sleep, light and AC", car: "A map with cards beside it, like a car's screen", orbit: "One big dial with your cards round it", river: "Your day as a line, each card at its hour", deck: "Your rooms as a pile of sheets", sky: "Your rooms as stars", majlis: "Prayer times, music, light and AC" };
const tips = (root, box = root) => {
  root.__tipBox = box; if (root.__tips) return; root.__tips = true;
  const t = document.createElement("div"); t.className = "tipx"; t.setAttribute("role", "tooltip");
  const st = document.createElement("style"); st.textContent = TIP_CSS; root.appendChild(st);
  let cur = null;
  const hide = () => { cur = null; t.classList.remove("on"); };
  root.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const b = e.composedPath().find((n) => n.dataset?.tip); if (!b) { hide(); return; } if (b === cur) return; cur = b;
    const into = root.__tipBox?.isConnected ? root.__tipBox : root; if (t.parentNode !== into) into.appendChild(t);
    if (!st.isConnected) root.appendChild(st);
    t.textContent = b.dataset.tip; const r = b.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
    const below = r.bottom + 8 + h < window.innerHeight; t.style.top = `${below ? r.bottom + 8 : r.top - 8 - h}px`;
    t.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`; t.classList.add("on");
  });
  // on a touch screen: press and hold a button to read its name (the tap that follows does nothing)
  let hold = 0, held = false;
  root.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") return; const b = e.composedPath().find((n) => n.dataset?.tip); if (!b) return; held = false; clearTimeout(hold);
    hold = setTimeout(() => { held = true; cur = null; b.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, composed: true, pointerType: "mouse" })); setTimeout(hide, 1600); }, 450); }, true);
  const stop = () => clearTimeout(hold);
  root.addEventListener("pointerup", stop, true); root.addEventListener("pointercancel", stop, true); root.addEventListener("pointermove", (e) => { if (e.pointerType === "touch" && (Math.abs(e.movementX) + Math.abs(e.movementY)) > 6) stop(); }, true);
  root.addEventListener("click", (e) => { if (held) { held = false; e.stopPropagation(); e.preventDefault(); } }, true);
  root.addEventListener("contextmenu", (e) => { if (e.composedPath().some((n) => n.dataset?.tip)) e.preventDefault(); }, true);
  root.addEventListener("pointerout", (e) => { if (!e.relatedTarget || !e.composedPath().includes(cur) || !cur?.contains(e.relatedTarget)) hide(); });
  root.addEventListener("pointerdown", hide);
};
const STACK = "custom:roost-builder-stack";
// what a group of cards is called in the lists: a row, a column or a grid of so many cards
const stackName = (card, lower) => { const l = card?.cards || [], k = l.length, parts = l.map((i) => Number(i.part) || 1);
  const t = `${k > 1 && parts.every((v) => Math.abs(v - 1 / k) < 0.001) ? "A row" : parts.every((v) => v < 1) ? "A grid" : "A column"} of ${k} cards`; return lower ? t[0].toLowerCase() + t.slice(1) : t; };
// a card's items when it joins a column: a group gives its own cards (a row inside stays a row), any other card is itself
const itemsOf = (c) => (c.card?.type === STACK ? (c.card.cards || []).map(clone) : [{ card: clone(c.card) }]);
// The builder's own icons are drawn from the Roost icon pack (it comes with Roost Cards). Only the builder's buttons and
// labels change: icons you pick for your screens and cards are kept exactly as chosen.
const roostIconOf = (icon) => { const m = /^mdi:(.+)$/.exec(String(icon || "")); const r = m && window.RoostIcons?.map?.[m[1]]; return r ? `roost:${r}` : null; };
const swapIcons = (root) => {
  const fix = (el) => { const v = el.getAttribute("icon"); const r = v && roostIconOf(v); if (r) el.setAttribute("icon", r); };
  const scan = (n) => { if (n.nodeType !== 1) return; if (n.localName === "ha-icon") fix(n); n.querySelectorAll?.("ha-icon[icon^='mdi:']").forEach(fix); };
  const all = () => root.querySelectorAll("ha-icon[icon^='mdi:']").forEach(fix);
  root._roostRescan = all;
  all(); if (!window.RoostIcons) [1500, 5000, 12000].forEach((t) => setTimeout(all, t));
  new MutationObserver((list) => { for (const m of list) { if (m.type === "attributes") fix(m.target); else m.addedNodes.forEach(scan); } })
    .observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["icon"] });
};

class RoostBuilderStack extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); this._els = []; }
  setConfig(c) { if (!c || !Array.isArray(c.cards)) throw new Error("No cards"); const j = JSON.stringify(c); if (j === this._j) return; this._j = j; this._c = c; this._build(); }
  set hass(h) { this._hass = h; this._els.forEach((e) => { try { e.hass = h; } catch (x) { /* not ready */ } }); }
  getCardSize() { return 6; }
  async _build() {
    const c = this._c, gap = c.gap != null ? Number(c.gap) || 0 : 8, root = this.shadowRoot, n = (this._n = (this._n || 0) + 1);
    root.innerHTML = `<style>:host{display:block;box-sizing:border-box;padding:0 ${Number(c.inset) || 0}px${c.fill ? ";height:100%" : ""}}${c.fill ? ".s{height:100%}.s>.r{flex:1 1 0;min-height:0}.r>div{overflow:auto;scrollbar-width:none}.r>div::-webkit-scrollbar{display:none}.r>div>*{flex:1 0 auto!important;min-height:100%}" : ""}.s{display:flex;flex-direction:column;gap:${gap}px}.r{display:flex;gap:${gap}px;align-items:stretch}.r>div{min-width:0;display:flex;flex-direction:column}.r>div>*{flex:1 0 auto;min-width:0}</style><div class="s"></div>`;
    const s = root.querySelector(".s"), els = (this._els = []); let row = null, used = 0;
    for (const it of c.cards) {
      const part = Math.max(0.05, Math.min(1, Number(it?.part) || 1));
      if (!row || used + part > 1.001) { if (row && used < 0.999) row.appendChild(Object.assign(document.createElement("div"), { style: `flex:${1 - used} 1 0` })); row = document.createElement("div"); row.className = "r"; s.appendChild(row); used = 0; }
      const cell = document.createElement("div"); cell.style.flex = `${part} 1 0`; row.appendChild(cell); used += part;
      const el = await makeCard(it?.card || {}, this._hass); if (n !== this._n) return; cell.appendChild(el); els.push(el); if (this._hass) { try { el.hass = this._hass; } catch (e) { /* not ready */ } }
    }
    if (row && used < 0.999) row.appendChild(Object.assign(document.createElement("div"), { style: `flex:${1 - used} 1 0` }));
  }
}
DEFS.push(["roost-builder-stack", RoostBuilderStack]);

// ------------------------------------------------------------------ the screen (what the wall display shows)
class RoostDashboard extends HTMLElement {
  static getConfigElement() { return document.createElement("roost-builder-screen-editor"); }
  static getStubConfig() { return { screen: { preset: "auto" }, gap: 12, cards: [] }; }
  constructor() { super(); this.attachShadow({ mode: "open" }); this._els = new Map(); }
  setConfig(config) { if (!config) throw new Error("No settings"); this._raw = config; if (this.isConnected) setTimeout(() => this._idle(), 0); this._config = { gap: 12, ...config, cards: (config.cards || []).map((x) => floatNav(clone(x), gridOf(config))), pages: (config.pages || []).map((p) => ({ ...p, cards: (p?.cards || []).map((x) => floatNav(clone(x), gridOf(config))) })) }; this._key = ""; this._draw(); }
  set hass(h) { const was = !!this._hass?.user?.is_admin; this._hass = h; if (this._bld?.isConnected) this._bld.hass = h; this._els.forEach((v) => { try { v.el.hass = h; } catch (e) { /* skip */ } }); this._applyWhen(); if (!!h?.user?.is_admin !== was) { this._key = ""; this._draw(); } }

  // opened from the screen itself: a screen Roost Builder made is edited on the Roost Builder page, which saves only its own
  // dashboards; a screen card put on any other dashboard is changed through that dashboard's own card editor
  async _openBuilder() {
    const h = this._hass, first = location.pathname.split("/")[1] || "lovelace", url_path = first === "lovelace" ? null : first;
    let mine = false;
    try { const conf = await h.callWS({ type: "lovelace/config", url_path }); mine = !!url_path && isRoost(conf) && JSON.stringify(conf.views[0].cards[0]) === JSON.stringify(this._raw); } catch (e) { mine = false; }
    if (mine) { history.pushState(null, "", `/roost-builder?edit=${encodeURIComponent(url_path)}`); window.dispatchEvent(new CustomEvent("location-changed")); return; }
    this._note = "To change this screen, edit the dashboard with the pencil at the top, open this card's settings and press “Open the builder”.";
    this._key = ""; this._draw();
  }
  // A bar set to float over the cards: the cards run on under it, and each one it covers can be scrolled up past it,
  // so nothing stays hidden (like the tab bar of a phone app). A bar that keeps its own space needs none of this.
  _under() {
    const root = this.shadowRoot, bars = [...root.querySelectorAll(".f[data-over]")].filter((b) => /bottom/.test(b.dataset.over) && b.style.display !== "none");
    root.querySelectorAll(".c").forEach((cell) => { if (!cell.firstElementChild || this._fit) return;
      const r = cell.getBoundingClientRect(); let below = 0;
      for (const b of bars) { const q = b.getBoundingClientRect(); if (q.right <= r.left || q.left >= r.right || q.top >= r.bottom || q.bottom <= r.top) continue; below = Math.max(below, r.bottom - q.top + 8); }
      cell.classList.toggle("uo", below > 0); cell.style.setProperty("--under", `${below}px`); });
  }

  // cards set to show only sometimes come and go with the time, the person and the devices
  _applyWhen() { if (!this._whens?.size) return; this.shadowRoot.querySelectorAll("[data-cid]").forEach((n) => { const ok = whenOk(this._whens.get(n.dataset.cid), this._hass); n.style.display = ok ? "" : "none"; }); }
  getCardSize() { return 12; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }
  connectedCallback() {
    this.dataset.roostScreen = ""; // Roost Cards keep to their own space inside it
    this._ro = new ResizeObserver(() => this._draw()); this._ro.observe(this); window.addEventListener("resize", this._rs = () => this._draw());
    window.addEventListener("location-changed", this._lc = () => { setTimeout(() => wallMode(!!this._config?.wall && this.isConnected, this._config), 80); this._hash(); });
    // #page-2 in an address (for example a button of the navigation bar) opens that page
    window.addEventListener("hashchange", this._hc = () => this._hash());
    window.addEventListener("roost-full-changed", this._fc = () => setTimeout(() => { this._key = ""; this._draw(); }, 120)); // the top bar came or went: the screen fits again
    this._tick = setInterval(() => { if (this.isConnected && this.offsetWidth) this._place?.(); this._night(); this._applyWhen(); this._clock(); }, 30000); this._draw();
    // the colour scheme changed: the wallpaper behind the cards fades to the new one
    window.addEventListener("roost-scheme", this._sch = () => { const b = this.shadowRoot?.querySelector(".bg"); if (!b || this._config?.background?.kind !== "scheme") return;
      const old = b.cloneNode(false); old.style.zIndex = "0"; b.after(old); b.style.cssText = bgLayer(this._config.background);
      try { old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: "ease-out" }).onfinish = () => old.remove(); } catch (e) { old.remove(); } });
    // any touch, key or mouse move counts as someone being there
    this._act = () => { if (Date.now() - (this._actAt || 0) > 1000 || this.shadowRoot.querySelector(".saver:not([hidden])")) { this._actAt = Date.now(); this._idle(); } };
    ["pointerdown", "keydown", "wheel", "touchstart"].forEach((t) => window.addEventListener(t, this._act, { passive: true, capture: true })); this._idle();
  }
  // the page the clock asks for: when its time comes the screen goes there by itself (and stays if you then pick another)
  _clock() { const cp = clockPage(this._config); if (cp == null || !this.goPage) return; if (this._clockPg !== cp) { this._clockPg = cp; this.goPage(cp); } }
  disconnectedCallback() { window.removeEventListener("roost-scheme", this._sch); if (hasSchemes(this._config)) window.RoostSchemes?.set(""); ["pointerdown", "keydown", "wheel", "touchstart"].forEach((t) => window.removeEventListener(t, this._act, { capture: true })); clearTimeout(this._idleT); clearInterval(this._svT); this._ro?.disconnect(); window.removeEventListener("resize", this._rs); window.removeEventListener("location-changed", this._lc); window.removeEventListener("hashchange", this._hc); window.removeEventListener("roost-full-changed", this._fc); clearInterval(this._tick); wallMode(false); }
  _hash() { const m = /^#page-(\d+)$/.exec(location.hash); if (m && this.goPage) this.goPage(Number(m[1]) - 1); }
  // dim at night; a touch brightens it for half a minute
  // the screen saver: a big clock (on photos, if chosen) after a while untouched; a touch brings the cards back
  _idle() {
    const sv = this._config?.saver; clearTimeout(this._idleT); this._saverOff(); if (!sv?.after || this._bld?.isConnected) return;
    this._idleT = setTimeout(() => this._saverOn(), Number(sv.after) * 60000);
  }
  _saverOn() {
    const sv = this._config?.saver; if (!sv?.after || this._bld?.isConnected || !this.isConnected) return;
    const root = this.shadowRoot; let el = root.querySelector(".saver");
    if (!el) { el = document.createElement("div"); el.className = "saver"; el.innerHTML = '<div class="ph"></div><div class="sc"><b></b><span></span></div>'; root.appendChild(el);
      el.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); this._idle(); }); }
    const pics = String(sv.photos || "").split(/\n+/).map((x) => x.trim()).filter((x) => /^(\/local\/|https?:\/\/|\/media\/|\/api\/)/.test(x));
    let k = 0; const own = this._hass?.locale?.language || undefined, l = langOf(this._hass), loc = own && own.toLowerCase().startsWith(l) ? own : l === "en" && !/^(ar|fr|es|ru|zh)/i.test(own || "") ? own : l;
    const draw = () => { const d = new Date(); el.querySelector("b").textContent = d.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit" });
      el.querySelector("span").textContent = d.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
      if (sv.look === "photos" && pics.length) { if (!(d.getSeconds() % 30) || !el.dataset.pic) { el.dataset.pic = "1"; el.querySelector(".ph").style.backgroundImage = `url("${pics[k++ % pics.length].replace(/"/g, "")}")`; } } };
    draw(); clearInterval(this._svT); this._svT = setInterval(draw, 1000); el.hidden = false;
  }
  _saverOff() { clearInterval(this._svT); const el = this.shadowRoot?.querySelector(".saver"); if (el) el.hidden = true; }
  _night() {
    const sh = this.shadowRoot.querySelector(".nt"); if (!sh) return;
    const n = this._config.night, dark = isNight(n) && Date.now() > (this._wake || 0);
    sh.style.opacity = dark ? String(Math.max(10, Math.min(95, Number(n.level) || 60)) / 100) : "0";
  }
  _dir() {
    const c = this._config, w = this.clientWidth || window.innerWidth, h = this._height();
    let d = w >= h ? "land" : "port";
    const all = pagesOf(c).flat();
    if (!all.some((x) => x[d]) && all.some((x) => x[d === "land" ? "port" : "land"])) d = d === "land" ? "port" : "land";
    return d;
  }
  _height() { const c = this._config; if (Number(c.height) > 0) return Number(c.height); const top = this.getBoundingClientRect().top; return Math.max(240, window.innerHeight - Math.max(0, top) - (c.wall || document.getElementById("roost-full-doc") ? 0 : 8)); }
  async _draw() {
    if (this._config?.motion) window.RoostMotion = this._config.motion; // one movement level for every card on the screen
    const c = this._config; if (!c || !this.isConnected) return;
    const dir = this._dir(), g = gridOf(c)[dir], W = this.clientWidth || window.innerWidth, key = `${dir}|${Math.round(this._height())}|${Math.round(W)}|${JSON.stringify(c)}`;
    if (key === this._key) return; this._key = key; const gen = this._gen = (this._gen || 0) + 1; // a newer drawing replaces this one
    const admin = !!this._hass?.user?.is_admin, gap = Number(c.gap) || 0;
    // a bar shown on every page is drawn once, over the pages, and stays still while they are swiped
    const shared = (c.cards || []).filter((x) => x.all_pages && x.float && x[dir] && x.card);
    const pages = pagesOf(c).map((cards) => cards.filter((x) => x[dir] && x.card && !(x.all_pages && x.float))).filter((p, i) => i === 0 || p.length);
    const many = pages.length > 1, mark = many ? MARKS[c.pager] ? c.pager : "dots" : "none", H = this._height(), h = H - (mark === "none" ? 0 : 30);
    const any = shared.length > 0 || pages.some((p) => p.length), root = this.shadowRoot;
    // the edit pen sits just above a bar along the bottom, so it never covers the bar's buttons or clock
    let penB = mark === "none" ? 10 : 36;
    for (const x of [...shared, ...pages.flat()]) { if (!x.float || !/^bottom/.test(x[dir]?.at || "") || FLOAT_CARD.test(x.card?.type || "")) continue;
      try { const r = floatBox(x.card, x[dir].at, W, h, gap); if (r && Number.isFinite(r.t)) penB = Math.max(penB, Math.round(h - r.t + 10)); } catch (e) { /* a bar it cannot measure keeps the usual place */ } }
    wallMode(!!c.wall, c);
    root.innerHTML = `<style>:host{display:block;position:relative}.wrap{position:relative;overflow:hidden;height:${H}px}
      .bg,.sh,.nt{position:absolute;inset:0;pointer-events:none}.sh{background:#000;opacity:${bgShade(c.background)}}.nt{background:#000;opacity:0;transition:opacity .6s}
      ${isRound(c) ? `:host{display:block;clip-path:circle(${Math.min(W, h) / 2}px at 50% ${h / 2}px)}` : ""}
      .pgs{position:relative;display:flex;height:${h}px;overflow-x:${many ? "auto" : "hidden"};overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain}.pgs::-webkit-scrollbar{display:none}
      .pg{position:relative;flex:0 0 100%;height:${h}px;scroll-snap-align:start;scroll-snap-stop:always}
      .g{direction:ltr;position:relative;display:grid;box-sizing:border-box;height:${h}px;gap:${gap}px ${colGapOf(c)}px;grid-template-columns:repeat(${g.cols},minmax(0,1fr));grid-template-rows:repeat(${g.rows},minmax(0,1fr))}
      .c{min-width:0;min-height:0;display:flex;overflow:${fitOn(c, W, h) ? "hidden" : "auto"};scrollbar-width:none;border-radius:var(--ha-card-border-radius,12px)}.c::-webkit-scrollbar{display:none}.c>*{flex:1 0 auto;min-width:0;min-height:100%}.c.oh{align-items:flex-start}.c.oh>*{min-height:0}.c.uo>*{min-height:calc(100% + var(--under,0px))}.c.oh.uo{padding-bottom:var(--under,0px)}.f{position:absolute;z-index:2;display:flex}.f>*{flex:1;min-width:0;min-height:0}.c.full{position:absolute;z-index:1;align-items:center;justify-content:center;overflow:hidden;border-radius:0}.c.full>*{flex:none;min-height:0}
      .mk{position:absolute;left:0;right:0;bottom:0;height:30px;display:flex;align-items:center;justify-content:center;gap:6px;z-index:3}
      .mk button{all:unset;cursor:pointer;display:flex;align-items:center;justify-content:center;min-width:22px;height:22px;color:var(--secondary-text-color,#9AA3D9);font:600 12px sans-serif}
      .mk button i{display:block;width:8px;height:8px;border-radius:4px;background:currentColor;opacity:.45;transition:width .12s,opacity .12s}
      .mk.lines button i{width:16px;height:4px;border-radius:2px}.mk button[aria-current=true]{color:var(--primary-color,#8B6CFF)}.mk button[aria-current=true] i{opacity:1;width:18px}.mk.lines button[aria-current=true] i{width:28px}
      .mk.numbers button{min-width:26px;height:22px;border-radius:11px;padding:0 6px;box-sizing:border-box}.mk.numbers button[aria-current=true]{background:var(--primary-color,#8B6CFF);color:#fff}
      .e{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;height:${H}px;font:16px sans-serif;color:var(--secondary-text-color,#777);text-align:center;padding:24px;box-sizing:border-box}
      .ob{min-height:52px;padding:0 24px;border-radius:16px;border:0;background:var(--primary-color,#5B3FE0);color:#fff;font:600 16px sans-serif;cursor:pointer}
      .saver{position:fixed;inset:0;z-index:9999;background:#05060C;color:#fff;display:flex;align-items:flex-end;justify-content:flex-start;cursor:none}.saver[hidden]{display:none}
      .saver .ph{position:absolute;inset:0;background:center/cover no-repeat;opacity:.85;transition:background-image .6s}.saver .ph::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,rgba(0,0,0,.65),transparent 55%)}
      .saver .sc{position:relative;padding:6vmin;display:flex;flex-direction:column;gap:1vmin;font-family:Inter,system-ui,sans-serif}.saver b{font-size:18vmin;font-weight:300;line-height:1;letter-spacing:-.02em}.saver span{font-size:4vmin;opacity:.8}
      .pen{position:absolute;right:10px;bottom:${penB}px;z-index:4;width:44px;height:44px;border-radius:22px;border:0;background:rgba(0,0,0,.35);color:#fff;font:20px sans-serif;cursor:pointer;opacity:0;transition:opacity .12s}
      .pen.show{opacity:.85}.pen:hover,.pen:focus-visible{opacity:1}.note{font-size:14px;max-width:420px}.note.pn{position:absolute;right:10px;bottom:${penB + 52}px;z-index:4;padding:10px 14px;border-radius:14px;background:rgba(0,0,0,.75);color:#fff;font:14px/1.4 sans-serif}</style>
      <div class="wrap"><div class="bg" style="${bgLayer(c.background)}"></div><div class="sh"></div>
      ${any ? `<div class="pgs">${pages.map((p, i) => `<div class="pg" data-pg="${i}"><div class="g"></div></div>`).join("")}</div>
        ${mark === "none" ? "" : `<div class="mk ${mark}" role="tablist">${pages.map((p, i) => `<button role="tab" data-go="${i}" aria-label="Page ${i + 1}">${mark === "numbers" ? i + 1 : "<i></i>"}</button>`).join("")}</div>`}`
      : `<div class="e"><div>This screen is empty.</div>${admin ? '<button class="ob" data-open="1">Open Roost Builder</button>' : "<div>Ask the person who looks after Home Assistant to set it up.</div>"}${this._note ? `<div class="note">${this._note}</div>` : ""}</div>`}
      ${any && admin && !c.hide_edit ? `<button class="pen" data-open="1" aria-label="Open Roost Builder" title="Open Roost Builder">✎</button>${this._note ? `<div class="note pn" role="status">${this._note}</div>` : ""}` : ""}<div class="nt"></div></div>`; TR = langOf(this._hass); localize(root, TR !== "en");
    root.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", (e) => { if (b.classList.contains("pen") && !this._penWas) { e.preventDefault(); return; } this._openBuilder(); }));
    // the edit button stays out of sight so it never covers a bar or a card; a touch or a mouse move shows it for a few seconds
    { const pen = root.querySelector(".pen"); if (pen) { const show = () => { pen.classList.add("show"); clearTimeout(this._penT); this._penT = setTimeout(() => pen.classList.remove("show"), 3500); };
      root.querySelector(".wrap").addEventListener("pointerdown", () => { this._penWas = pen.classList.contains("show") || matchMedia("(hover: hover)").matches && pen.matches(":hover"); show(); }, true);
      root.querySelector(".wrap").addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") show(); });
      pen.addEventListener("focus", () => { this._penWas = true; show(); }); } }
    root.querySelector(".wrap").addEventListener("pointerdown", () => { if (isNight(c.night)) { this._wake = Date.now() + 30000; this._night(); setTimeout(() => this._night(), 30500); } }, true);
    this._night();
    const strip = root.querySelector(".pgs"); if (!strip) return;
    // swiping between pages; the marker shows which one is in view and takes you to a page when tapped
    const mark1 = () => { const i = Math.round(Math.abs(strip.scrollLeft) / Math.max(1, strip.clientWidth)); this._page = i; root.querySelectorAll("[data-go]").forEach((b) => b.setAttribute("aria-current", String(+b.dataset.go === i)));
      // each page can wear its own colour scheme; the bar's button for the page in view lights up too. It waits until
      // the page has stopped moving, then holds the page in place while every card redraws in the new colours
      if (hasSchemes(c)) { clearTimeout(this._schT); this._schT = setTimeout(() => { const at = this._page; if (this._schPg === at) return; this._schPg = at;
        window.RoostSchemes?.set(schemeOf(c, at));
        const hold = () => { const rtl = getComputedStyle(strip).direction === "rtl"; strip.scrollTo({ left: (rtl ? -1 : 1) * at * strip.clientWidth, behavior: "instant" }); }; hold(); requestAnimationFrame(hold);
        if (pages.length > 1 && location.hash !== `#page-${at + 1}`) { try { history.replaceState(history.state, "", `${location.pathname}${location.search}#page-${at + 1}`); window.dispatchEvent(new Event("roost-taskbar")); } catch (e) { /* stays */ } } }, 90); } };
    this.goPage = (i) => { const n = Math.max(0, Math.min(pages.length - 1, i)); const rtl = getComputedStyle(strip).direction === "rtl"; strip.scrollTo({ left: (rtl ? -1 : 1) * n * strip.clientWidth, behavior: "instant" }); this._page = n; mark1(); };
    strip.addEventListener("scroll", () => { cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(mark1); }, { passive: true });
    root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => this.goPage(+b.dataset.go)));
    const keep = new Map(), cells = [], fulls = []; this._whens = new Map();
    for (const [pi, list] of pages.entries()) {
      const pg = root.querySelector(`[data-pg="${pi}"]`), grid = pg.querySelector(".g"), pad = roomFor(list.concat(shared), dir, W, h, gap, roundInset(c, W, h));
      const mg = marginsOf(c); grid.style.padding = `${pad.t + gap + mg.t}px ${pad.r + gap + mg.r}px ${pad.b + gap + mg.b}px ${pad.l + gap + mg.l}px`;
      for (const x of list) {
        const p = x[dir], cell = document.createElement("div");
        if (x.float) { const r = floatBox(x.card, p.at, W, h, c.gap, roundInset(c, W, h)); cell.className = "f"; if (x.card?.push_content === false) cell.dataset.over = p.at; if (x.when) { cell.dataset.cid = x.id; this._whens.set(x.id, x.when); } cell.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.w}px;height:${r.h}px`; }
        else if (x.full) { const r = fullBox(x, W, h); cell.className = "c full"; if (x.when) { cell.dataset.cid = x.id; this._whens.set(x.id, x.when); } cell.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.w}px;height:${r.h}px`; fulls.push(cell); }
        else { cell.className = x.own_height ? "c oh" : "c"; if (x.when) { cell.dataset.cid = x.id; this._whens.set(x.id, x.when); } cell.style.gridArea = `${p.y + 1} / ${p.x + 1} / span ${p.h} / span ${p.w}`; if (x.grow === false) cell.dataset.grow = "no"; if (Number(x.pad) > 0) cell.style.padding = `0 ${Number(x.pad)}px`; cells.push(cell); }
        const j = JSON.stringify(x.card) + (c.cards_surface || "") + (c.cards_glass || ""); let rec = this._els.get(x.id);
        if (!rec || rec.j !== j) { rec = { j, el: await makeCard(lookOf(x.card, c.cards_surface, c.cards_glass), this._hass) }; if (gen !== this._gen) return; this._els.set(x.id, rec); }
        keep.set(x.id, rec); cell.appendChild(rec.el); (x.float || x.full ? pg : grid).appendChild(cell);
      }
    }
    for (const x of shared) {
      const r = floatBox(x.card, x[dir].at, W, h, c.gap, roundInset(c, W, h)), cell = document.createElement("div"); cell.className = "f"; if (x.card?.push_content === false) cell.dataset.over = x[dir].at; cell.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.w}px;height:${r.h}px`;
      const j = JSON.stringify(x.card) + (c.cards_surface || "") + (c.cards_glass || ""); let rec = this._els.get(x.id);
      if (!rec || rec.j !== j) { rec = { j, el: await makeCard(lookOf(x.card, c.cards_surface, c.cards_glass), this._hass) }; if (gen !== this._gen) return; this._els.set(x.id, rec); }
      keep.set(x.id, rec); cell.appendChild(rec.el); strip.after(cell);
    }
    this._els = keep; this._applyWhen(); requestAnimationFrame(() => this._under()); setTimeout(() => this._under(), 1600);
    const want = /^#page-(\d+)$/.exec(location.hash), cp = clockPage(c), first = cp != null && this._clockPg == null; if (cp != null && this._clockPg == null) this._clockPg = cp;
    this._schPg = null; this.goPage(first ? cp : want ? Number(want[1]) - 1 : this._page || 0);
    // a card only a little taller than its space spills into the gap instead of being cut; a much taller one scrolls,
    // or, when the screen is set to fit, gets smaller until it fits
    [350, 1200, 2600].forEach((t) => setTimeout(() => { if (gen === this._gen) fulls.forEach((cell) => fitFull(cell, cell.firstElementChild)); }, t));
    this._fit = fitOn(c, W, h); this._place = () => cells.forEach((cell) => { const el = cell.firstElementChild; if (!el || !cell.isConnected || !cell.clientHeight) return; fitPlace(cell, el, { grow: cell.dataset.grow !== "no", shrink: c.fit !== false, small: this._fit }); });
    setTimeout(() => { if (gen === this._gen) this._place(); }, 400); setTimeout(() => { if (gen === this._gen) this._place(); }, 3500);
    clearTimeout(this._fitT); this._fitT = setTimeout(() => { if (gen !== this._gen) return; this._place(); cells.forEach((cell) => { const el = cell.firstElementChild; if (!el) return;
      if (this._fit) return;
      const o = cell.scrollHeight - cell.clientHeight; cell.style.overflow = o > 0 && o <= Math.max(6, gap) ? "visible" : ""; }); }, 1500);
  }

}
DEFS.push(["roost-builder-screen", RoostDashboard]);
// screens saved before the name changed keep working
DEFS.push(["roost-dashboard", class extends RoostDashboard {}]);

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
    const b = this._b = document.createElement("roost-builder-studio");
    b.hass = this._hass; b.config = this._config; b.draftKey = location.pathname.split("/")[1] || "lovelace";
    b.onsave = (cfg) => { this._config = cfg; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: cfg }, bubbles: true, composed: true })); this._draw(); };
    mountBuilder(b);
  }
}
DEFS.push(["roost-builder-screen-editor", RoostDashboardEditor]);

// ------------------------------------------------------------------ the builder
// only Roost Cards: the builder uses the Roost Cards installed in Home Assistant, never Home Assistant's own cards


// ------------------------------------------------------------------ Arabic
// When Home Assistant (or this screen's Roost language button) is set to Arabic, the builder speaks Arabic and runs
// right to left. The cards keep the places you gave them on the screen; each card's own words follow Roost Cards.
const AR = {"Grow and sit in the middle of its place":"تكبر وتتوسط مكانها","A card a little too tall shrinks to fit. A much taller one scrolls, except on small screens.":"البطاقة الأطول قليلاً تصغر لتناسب مكانها. والأطول بكثير تُمرَّر، إلا على الشاشات الصغيرة.","More":"المزيد","One very big card":"بطاقة كبيرة جداً","One big card":"بطاقة كبيرة","Two halves":"نصفان","All the same size":"كلها بنفس الحجم","Bars":"الأشرطة","Energy":"الطاقة","Machines":"الأجهزة","Family":"العائلة","Rooms":"الغرف","Media":"الوسائط","Safety":"الأمان","Heating":"التكييف","Lights":"الإضاءة","Wide":"عريضة","Tall":"طويلة","Tidy all cards in one tap":"رتّب كل البطاقات بلمسة","How it looks on a wide screen":"كيف تبدو على شاشة عريضة","How it looks on a tall screen, like a phone":"كيف تبدو على شاشة طويلة كالهاتف","Not saved yet":"لم يُحفظ بعد","All saved":"كل شيء محفوظ","How it works":"كيف يعمل","Got it":"فهمت","Saved":"تم الحفظ","See it":"شاهدها","It could not be saved.":"تعذر الحفظ.","It could not be made.":"تعذر إنشاؤها.","Add a card":"أضف بطاقة","Drag it from the list, or tap it. Groups above the list help you find it.":"اسحبها من القائمة أو المسها. المجموعات فوق القائمة تساعدك على إيجادها.","Move it":"حرّكها","Drag the card. The dashed places show where it can go.":"اسحب البطاقة. الأماكن المتقطعة تبيّن أين يمكن وضعها.","Resize it":"غيّر حجمها","Pull the yellow corner, or pick Small, Medium or Large.":"اسحب الزاوية الصفراء، أو اختر صغير أو متوسط أو كبير.","Change it":"غيّرها","Tap a card: its device, colours and settings open at the side.":"المس بطاقة: يُفتح جهازها وألوانها وإعداداتها في الجانب.","More pages":"صفحات أكثر","Press + above the screen. On the wall you swipe between pages.":"اضغط + فوق الشاشة. على الجدار تنتقل بين الصفحات بالسحب.","Wide and tall":"عريضة وطويلة","A tablet can be turned. Each way keeps its own places; one tap makes one from the other.":"يمكن تدوير الجهاز. لكل اتجاه أماكنه، ولمسة واحدة تصنع أحدهما من الآخر.","Made a mistake?":"أخطأت؟","Undo brings back every step. Nothing changes on the wall until you press Save.":"التراجع يعيد كل خطوة. لا يتغير شيء على الجدار حتى تضغط حفظ.","Start from a ready screen":"ابدأ من شاشة جاهزة","Its cards use your own devices. You can change anything after.":"بطاقاتها تستخدم أجهزتك. يمكنك تغيير أي شيء بعدها.","Drag your first card here":"اسحب أول بطاقة إلى هنا","This page is empty":"هذه الصفحة فارغة","Or tap a card in the list. You can move and resize it after.":"أو المس بطاقة في القائمة. يمكنك تحريكها وتغيير حجمها بعدها.","Make a copy of it":"انسخها","Copy":"نسخ","Fill":"ملء","Delete":"حذف","Make a copy":"إنشاء نسخة","What it shows and how it looks":"ما تعرضه وكيف تبدو","More for this card":"المزيد لهذه البطاقة","Take it off the wide screen only":"أزلها من الشاشة العريضة فقط","Take it off the tall screen only":"أزلها من الشاشة الطويلة فقط","Kinds of cards":"أنواع البطاقات","All":"الكل","Edit":"تعديل","Rename":"إعادة تسمية","Save as a file":"حفظ كملف","Save the name":"حفظ الاسم","Could not rename it.":"تعذرت إعادة التسمية.","Could not copy it.":"تعذر النسخ.","Which one":"أيها","Drag your cards onto it":"اسحب بطاقاتك إليها","Pick rooms, their cards are made for you":"اختر الغرف وتُصنع بطاقاتها لك","A screen someone shared with you":"شاشة شاركها أحد معك","One you already have in Home Assistant":"لوحة لديك في Home Assistant","Weather, clock, switches and people":"الطقس والساعة والمفاتيح والأشخاص","Timers, lists and the weather":"المؤقتات والقوائم والطقس","Doorbell, locks and who is home":"الجرس والأقفال ومن في البيت","Clock, sleep, light and AC":"الساعة والنوم والإضاءة والتكييف","A map with cards beside it, like a car's screen":"خريطة وبجانبها بطاقات، كشاشة السيارة","One big dial with your cards round it":"قرص كبير وبطاقاتك حوله","Your day as a line, each card at its hour":"يومك كخط، وكل بطاقة في ساعتها","Your rooms as a pile of sheets":"غرفك كأوراق مكدسة","Your rooms as stars":"غرفك كنجوم","Prayer times, music, light and AC":"مواقيت الصلاة والموسيقى والإضاءة والتكييف","Hide Home Assistant's bars (full screen)":"إخفاء أشرطة Home Assistant (ملء الشاشة)","Bring back Home Assistant's bars":"إظهار أشرطة Home Assistant","the cards float there":"تطفو البطاقات هناك","Movement":"الحركة","Lively":"حيوية","Calm":"هادئة","Glass style":"نمط الزجاج","Plain":"عادي","Smoked":"مدخّن","Milky":"حليبي","Liquid":"سائل","Crystal":"كريستال","Tinted":"ملوّن","Feel of the movement":"إحساس الحركة","Bouncy":"مرتد","Jelly":"هلامي","Smooth":"سلس","How it arrives":"طريقة الظهور","Up":"للأعلى","Grow":"يكبر","Soft":"ناعم","Evening glow":"وهج المساء","Sunset haze":"ضباب الغروب","Dawn":"الفجر","Ocean mist":"رذاذ المحيط","Aurora":"الشفق","Forest light":"ضوء الغابة","Rose":"وردي","City lights":"أضواء المدينة","Storm":"عاصفة","Midnight":"منتصف الليل","Peach (light)":"خوخي (فاتح)","Sky (light)":"سماوي (فاتح)","All cards look like":"كل البطاقات تظهر كـ","As each is set":"كما ضُبطت كل بطاقة","Window glass":"زجاج النافذة","Frosted glass":"زجاج مصنفر","Clear":"شفاف","Glass looks best over a picture: choose one in Background.":"الزجاج أجمل فوق صورة: اختر واحدة من الخلفية.","On a round screen the corners of a card are cut off: give it more space if something is missing.":"على الشاشة الدائرية تُقصّ زوايا البطاقة: زد المسافة إن اختفى شيء.","Fill the whole screen, in the middle":"املأ الشاشة كلها، في الوسط","Space around it":"المسافة حولها","Best for one card on a small or round screen: a dial, a clock, a gauge. It is made as big as the screen allows.":"الأفضل لبطاقة واحدة على شاشة صغيرة أو دائرية: قرص، ساعة، مقياس. تُكبَّر بقدر ما تسمح به الشاشة.","Home Assistant menu":"قائمة Home Assistant","Back":"رجوع","Save your changes?":"هل تحفظ تغييراتك؟","You changed this screen and did not save it yet.":"غيّرت هذه الشاشة ولم تحفظها بعد.","Save and leave":"احفظ واخرج","Leave without saving":"اخرج دون حفظ","Stay here":"ابقَ هنا","Lanbon L8 wall switch":"مفتاح الحائط Lanbon L8","NSPanel-style wall panel, 2.8 inch":"لوحة حائط مثل NSPanel، ‏2.8 إنش","Roost card":"بطاقة Roost","Which card":"أي بطاقة","Choose a card":"اختر بطاقة","This card has no settings here.":"لا توجد إعدادات لهذه البطاقة هنا.","Pop-up":"النافذة المنبثقة","Make the window that opens when the card is held: text, icons, buttons that do anything, switches, sliders and other Roost cards.":"اصنع النافذة التي تفتح عند الضغط المطوّل على البطاقة: نصوص، وأيقونات، وأزرار تفعل أي شيء، ومفاتيح ومنزلقات وبطاقات Roost أخرى.","Design its pop-up":"صمّم نافذتها المنبثقة","Change its pop-up":"غيّر نافذتها المنبثقة","Design the pop-up":"تصميم النافذة المنبثقة","Try it":"جرّبها","Done":"تم","Close":"إغلاق","Roost Cards needs an update":"تحتاج Roost Cards إلى تحديث","Update Roost Cards to make your own pop-ups.":"حدّث Roost Cards لتصنع نوافذك المنبثقة.","Blocks":"الكتل","Drag one onto the pop-up, or tap it to add it at the end.":"اسحب واحدة إلى النافذة، أو اضغطها لإضافتها في الآخر.","Title":"عنوان","Text":"نص","Button":"زر","Switch":"مفتاح","Slider":"منزلق","Value":"قيمة","Picture":"صورة","Space":"مسافة","Where it opens":"أين تفتح","Side":"الجانب","How wide":"العرض","Small":"صغيرة","Medium":"متوسطة","Large":"كبيرة","Show the card's name and icon at the top":"أظهر اسم البطاقة وأيقونتها في الأعلى","Colours, font and roundness of the pop-up are in Card settings, under Pop-up.":"ألوان النافذة وخطها واستدارتها في إعدادات البطاقة، تحت النافذة المنبثقة.","Tap a block to change it. Drag it to move it.":"اضغط كتلة لتغييرها. اسحبها لتحريكها.","Tap a block to change it":"اضغط كتلة لتغييرها","Its words, icon, device, what it does, and how wide it is.":"كلماتها، وأيقونتها، وجهازها، وما تفعله، وعرضها.","Full":"كامل","Full width":"كامل العرض","Move earlier":"تحريك للأمام","Move later":"تحريك للخلف","Delete this block":"حذف هذه الكتلة","Words":"الكلمات","Normal":"عادي","Big":"كبير","Line up":"المحاذاة","Start":"البداية","End":"النهاية","Words on it":"الكلمات عليه","Its device (for Switch on or off)":"جهازه (للتشغيل والإيقاف)","What it does when tapped":"ماذا يفعل عند الضغط","Close the pop-up after":"أغلق النافذة بعدها","Name (empty: the device's name)":"الاسم (فارغ: اسم الجهاز)","Device (light, curtain, fan, speaker, AC or a number)":"الجهاز (ضوء، ستارة، مروحة، سماعة، مكيف أو رقم)","Picture address, like /local/photo.jpg":"عنوان الصورة، مثل ‎/local/photo.jpg","What it shows (for screen readers)":"ما تُظهره (لقارئ الشاشة)","Put this screen on a small ESP32 touch panel. It then works on its own, over Wi-Fi.":"ضع هذه الشاشة على لوحة لمس ESP32 صغيرة. ستعمل بعدها وحدها عبر Wi-Fi.","Which panel?":"أي لوحة؟","Round panel":"لوحة دائرية","Your panel's settings (esp32, display, touchscreen)":"إعدادات لوحتك (esp32 والشاشة واللمس)","Copy them from your panel's page on devices.esphome.io.":"انسخها من صفحة لوحتك في devices.esphome.io.","Then move the cards so they fit.":"ثم حرّك البطاقات لتناسبها.","Small letters, numbers and dashes, like kitchen-panel.":"أحرف إنجليزية صغيرة وأرقام وشرطات، مثل ⁨kitchen-panel⁩.","Put it on my panel":"ضعها على لوحتي","Update my panel":"حدّث لوحتي","Download the file instead":"نزّل الملف بدلاً من ذلك","On the panel each card becomes a simple button or value. Photos and cameras stay on big screens. Arabic names show in English.":"على اللوحة تصبح كل بطاقة زراً أو قيمة بسيطة. الصور والكاميرات تبقى للشاشات الكبيرة. الأسماء العربية تظهر بالإنجليزية.","Getting ready…":"جارٍ التجهيز…","ESPHome is needed":"يلزم ESPHome","This Home Assistant cannot add apps. Download the file and put it on the panel with ESPHome on your computer.":"لا يمكن إضافة تطبيقات إلى Home Assistant هذا. نزّل الملف وضعه على اللوحة باستخدام ESPHome على حاسوبك.","Start the ESPHome app":"شغّل تطبيق ESPHome","First, add the ESPHome app":"أولاً، أضف تطبيق ESPHome","It makes the panel's software. Open it and press Start.":"هو من يصنع برنامج اللوحة. افتحه واضغط Start.","It makes the panel's software. Open the app store, install ESPHome and press Start.":"هو من يصنع برنامج اللوحة. افتح متجر التطبيقات، وثبّت ESPHome واضغط Start.","Open ESPHome":"افتح ESPHome","Get ESPHome":"احصل على ESPHome","Done, go on":"تم، تابع","Your Wi-Fi":"شبكة Wi-Fi لديك","The panel uses it to talk to Home Assistant.":"تستخدمها اللوحة للتواصل مع Home Assistant.","Wi-Fi name":"اسم شبكة Wi-Fi","Wi-Fi password":"كلمة مرور Wi-Fi","Next":"التالي","Type your Wi-Fi name.":"اكتب اسم شبكة Wi-Fi.","A Wi-Fi password has at least 8 letters.":"كلمة مرور Wi-Fi من 8 أحرف على الأقل.","Sending it to the panel over Wi-Fi…":"جارٍ إرسالها إلى اللوحة عبر Wi-Fi…","Getting the tools ready (only the first time)…":"جارٍ تجهيز الأدوات (في المرة الأولى فقط)…","Making the panel's software…":"جارٍ صنع برنامج اللوحة…","Plug the panel into this computer":"صِل اللوحة بهذا الحاسوب","Use a USB cable. Then press Connect and pick the panel in the list.":"استخدم كابل USB. ثم اضغط اتصال واختر اللوحة من القائمة.","Connect":"اتصال","Use a computer for this step":"استخدم حاسوباً لهذه الخطوة","The first time, the panel needs a USB cable to a computer. Open Home Assistant there in Chrome or Edge, using its https address (like your Home Assistant Cloud link), and press Put it on my panel again.":"في المرة الأولى تحتاج اللوحة إلى كابل USB موصول بحاسوب. افتح Home Assistant هناك في Chrome أو Edge بعنوانه الذي يبدأ بـ https (مثل رابط Home Assistant Cloud)، واضغط «ضعها على لوحتي» مرة أخرى.","Download the software":"نزّل البرنامج","Putting the software on the panel…":"جارٍ وضع البرنامج على اللوحة…","Keep the cable in.":"أبقِ الكابل موصولاً.","The panel is starting…":"اللوحة تبدأ التشغيل…","It joins your Wi-Fi and Home Assistant. This takes about a minute.":"تتصل بشبكة Wi-Fi وبـ Home Assistant. يستغرق هذا نحو دقيقة.","Your panel is up to date":"لوحتك محدّثة","Your panel is ready":"لوحتك جاهزة","It restarts with the new screen.":"تعيد التشغيل بالشاشة الجديدة.","It is in Home Assistant, and its buttons work. You can unplug it from the computer and plug it into any USB charger.":"أصبحت في Home Assistant وأزرارها تعمل. يمكنك فصلها عن الحاسوب ووصلها بأي شاحن USB.","That did not work":"لم ينجح ذلك","Change the Wi-Fi":"غيّر شبكة Wi-Fi","Try again":"حاول مرة أخرى","Your panel's settings are missing":"إعدادات لوحتك ناقصة","Paste them in the box above first. They need at least the display.":"الصقها في المربع أعلاه أولاً. تحتاج على الأقل إلى الشاشة.","Home Assistant needs a restart first":"يحتاج Home Assistant إلى إعادة تشغيل أولاً","Restart it (Settings › System › Restart), then try again.":"أعد تشغيله (الإعدادات › النظام › إعادة التشغيل)، ثم حاول مرة أخرى.","The panel could not be reached":"تعذر الوصول إلى اللوحة","ESPHome stopped":"توقف ESPHome","The panel's software could not be made":"تعذر صنع برنامج اللوحة","Check that it is switched on and on your Wi-Fi.":"تأكد أنها مشغّلة ومتصلة بشبكة Wi-Fi.","Start the ESPHome app again, then try again.":"شغّل تطبيق ESPHome مرة أخرى، ثم حاول مجدداً.","Could not talk to the panel. Unplug it, hold its BOOT button while you plug it back in, then press Connect again.":"تعذر التواصل مع اللوحة. افصلها، واضغط زر BOOT فيها مع إعادة وصلها، ثم اضغط اتصال مرة أخرى.","The panel did not show up":"لم تظهر اللوحة","Check the Wi-Fi name and password, and that the panel is near the router.":"تأكد من اسم شبكة Wi-Fi وكلمة مرورها، ومن أن اللوحة قريبة من الراوتر.","The first time takes 5 to 20 minutes. You can close this page: it keeps going.":"المرة الأولى تستغرق من 5 إلى 20 دقيقة. يمكنك إغلاق هذه الصفحة: سيستمر العمل.","This takes a few minutes. You can close this page: it keeps going.":"يستغرق هذا بضع دقائق. يمكنك إغلاق هذه الصفحة: سيستمر العمل.","ESP32 panel":"لوحة ESP32","Run this screen on its own on an ESP32 touch panel. Roost Builder makes the panel's ESPHome file, and the ESPHome add-on puts it on the panel.":"شغّل هذه الشاشة وحدها على لوحة لمس ESP32. يصنع Roost Builder ملف ESPHome للوحة، وتضعه إضافة ESPHome عليها.","The panel":"اللوحة","Guition 4 inch, square":"Guition ‏4 إنش، مربعة","Sunton 5 inch, wide":"Sunton ‏5 إنش، عريضة","Round 1.28 inch":"دائرية 1.28 إنش","Any ESP32 panel ESPHome knows":"أي لوحة ESP32 يعرفها ESPHome","My own board":"لوحتي الخاصة","The panel is round":"اللوحة دائرية","Your board's part: esp32, display and touchscreen":"جزء لوحتك: esp32 والشاشة واللمس","Copy it from your board's page on devices.esphome.io. Leave out its wifi, api and lvgl parts: Roost Builder adds those.":"انسخه من صفحة لوحتك في devices.esphome.io. اترك أجزاء wifi و api و lvgl: يضيفها Roost Builder.","The cards are placed the same way on the panel, so it looks best when the screen above is the panel's size.":"توضع البطاقات بالطريقة نفسها على اللوحة، لذا تبدو أفضل عندما تكون الشاشة في الأعلى بمقاس اللوحة.","Panel name":"اسم اللوحة","Small letters, numbers and dashes. ESPHome shows the panel with this name.":"أحرف إنجليزية صغيرة وأرقام وشرطات. يعرض ESPHome اللوحة بهذا الاسم.","Save to ESPHome":"حفظ في ESPHome","Download the file":"تنزيل الملف","Keep the old one":"إبقاء القديم","Replace it":"استبداله","Putting it on the panel":"وضعها على اللوحة","1. Open the ESPHome add-on. Your panel is in its list.":"1. افتح إضافة ESPHome. لوحتك في قائمتها.","2. The first time, plug the panel into your computer with a USB cable, press Install and choose \"Plug into this computer\". After that, changes go over Wi-Fi.":"2. في المرة الأولى، صِل اللوحة بحاسوبك بكابل USB، واضغط Install واختر ⁨\"Plug into this computer\"⁩. بعدها تصل التغييرات عبر Wi-Fi.","3. When Home Assistant finds the panel, add it. Then in its settings turn on \"Allow the device to perform Home Assistant actions\", so its buttons work.":"3. عندما يجد Home Assistant اللوحة، أضفها. ثم في إعداداتها شغّل ⁨\"Allow the device to perform Home Assistant actions\"⁩ لتعمل أزرارها.","On the panel each card becomes a simple tile for its device: tap to switch, + and − for the AC, buttons for curtains and music. Photos, cameras and maps stay on bigger screens. Names in Arabic show in English, from the device's own name.":"على اللوحة تصبح كل بطاقة مربعاً بسيطاً لجهازها: اضغط للتشغيل، و+ و− للمكيف، وأزرار للستائر والموسيقى. الصور والكاميرات والخرائط تبقى للشاشات الأكبر. الأسماء العربية تظهر بالإنجليزية، من اسم الجهاز نفسه.","Paste your board's part first: it needs at least its display.":"الصق جزء لوحتك أولاً: يحتاج على الأقل إلى شاشتها.","Home Assistant needs a restart first, then try again. Or download the file.":"يحتاج Home Assistant إلى إعادة تشغيل أولاً، ثم حاول مرة أخرى. أو نزّل الملف.","Round screen: keep everything inside the circle":"شاشة دائرية: أبقِ كل شيء داخل الدائرة","This screen is round.":"هذه الشاشة دائرية.","Pick a round screen at the top, or turn this on.":"اختر شاشة دائرية في الأعلى، أو شغّل هذا.","Round ESP32 screen 240 × 240":"شاشة ESP32 دائرية 240 × 240","Round screen 360 × 360":"شاشة دائرية 360 × 360","Round screen 466 × 466":"شاشة دائرية 466 × 466","Round ESP32 screen 480 × 480":"شاشة ESP32 دائرية 480 × 480","If a card is too tall":"إذا كانت البطاقة طويلة","Automatic":"تلقائي","Shrink it":"تصغر","Scroll inside":"تتمرر","Tall cards shrink to fit.":"البطاقات الطويلة تصغر لتناسب مكانها.","A tall card scrolls inside its box.":"البطاقة الطويلة تتمرر داخل مكانها.","When the cards scroll":"عند تمرير البطاقات","Fixed, cards stop above it":"ثابت، والبطاقات تنتهي فوقه","Floats over the cards":"عائم فوق البطاقات","Cards slide under the bar, like a phone app.":"تنزلق البطاقات تحت الشريط، مثل تطبيق الهاتف.","The bar never covers a card.":"الشريط لا يغطي أي بطاقة.","Make the panel bigger or smaller":"تكبير اللوحة أو تصغيرها","Screen saver":"شاشة التوقف","Shows a big clock when nobody touches the screen. A touch brings the cards back.":"تظهر ساعة كبيرة عندما لا يلمس أحد الشاشة. لمسة تعيد البطاقات.","2 min":"دقيقتان","5 min":"5 دقائق","10 min":"10 دقائق","30 min":"30 دقيقة","Look":"الشكل","Clock":"ساعة","Clock on photos":"ساعة على صور","Photos (one address per line)":"الصور (عنوان في كل سطر)","They change every 30 seconds.":"تتغير كل 30 ثانية.","When it shows":"متى تظهر","Always":"دائماً","At some hours":"في ساعات معيّنة","For some people":"لأشخاص معيّنين","When a device is…":"عندما يكون جهاز…","Across midnight works too.":"تعمل عبر منتصف الليل أيضاً.","No people with a sign-in yet.":"لا يوجد أشخاص لهم حساب دخول بعد.","It shows when one of them is signed in.":"تظهر عندما يكون أحدهم مسجلاً الدخول.","Device":"الجهاز","Is":"يكون","Is not":"لا يكون","Here in the builder it always shows, with a clock badge.":"هنا في المصمم تظهر دائماً، مع شارة ساعة.","Ready-made":"جاهزة","Made for you":"مصممة لك","From my rooms":"من غرفي","From a file":"من ملف","Copy a dashboard":"نسخ لوحة","Home overview":"نظرة على المنزل","Kitchen":"المطبخ","Entrance":"المدخل","Bedroom":"غرفة النوم","Majlis":"المجلس","Its cards use your own devices, from the room with that name when you have one. You can change anything in the builder.":"تستخدم بطاقاتها أجهزتك، من الغرفة التي تحمل هذا الاسم إن وجدت. يمكنك تغيير أي شيء في المصمم.","Pick the rooms. Each gets half the screen: the room, its switches, and its AC, curtain or TV. Two rooms a page.":"اختر الغرف. لكل غرفة نصف الشاشة: الغرفة، ومفاتيحها، ومكيفها أو ستارتها أو تلفازها. غرفتان في كل صفحة.","No rooms (areas) in Home Assistant yet.":"لا توجد غرف (مناطق) في Home Assistant بعد.","The file":"الملف","Making your screen…":"جارٍ إنشاء شاشتك…","Save it as a file, to keep or share":"احفظها كملف، للاحتفاظ بها أو مشاركتها","Pick at least one room.":"اختر غرفة واحدة على الأقل.","Choose a Roost Builder screen file.":"اختر ملف شاشة Roost Builder.","This is not a Roost Builder screen file.":"هذا ليس ملف شاشة Roost Builder.","Move or copy":"نقل أو نسخ","Move it to":"انقلها إلى","Choose a page":"اختر صفحة","A new page":"صفحة جديدة","Copy it to another screen":"انسخها إلى شاشة أخرى","Choose a screen":"اختر شاشة","No other screens yet":"لا توجد شاشات أخرى بعد","Finding your screens…":"جارٍ البحث عن شاشاتك…","Make it from portrait":"اصنعها من الوضع العمودي","Make it from landscape":"اصنعها من الوضع الأفقي","This tall screen is empty":"هذه الشاشة الطويلة فارغة","This wide screen is empty":"هذه الشاشة العريضة فارغة","Your cards are laid out for you. You can change anything after.":"تُرتّب بطاقاتك لك. يمكنك تغيير أي شيء بعدها.","Go back":"رجوع","Save anyway":"حفظ على أي حال","On the wall they would ask you to choose one. Tap a card to fix it, or save anyway.":"على الحائط ستطلب منك اختيار جهاز. اضغط على بطاقة لإصلاحها، أو احفظ على أي حال.","1 card still needs a device":"بطاقة واحدة ما زالت تحتاج جهازاً","Lock it in place":"قفلها في مكانها","Arrange the cards":"ترتيب البطاقات","Colour of the chosen button": "لون الزر المختار", "Selected purple": "بنفسجي للمختار", "My own colours": "ألواني الخاصة", "Light or dark": "فاتح أو داكن", "The light's own colour": "لون الضوء نفسه", "Amber": "كهرماني", "Blue": "أزرق", "Coral": "مرجاني", "Green": "أخضر", "Pink": "وردي", "Purple": "بنفسجي", "Slate": "رمادي", "Teal": "فيروزي", "Real copy": "نسخة حقيقية", "Tablet copy": "نسخة الجهاز اللوحي","Roost Builder": "Roost Builder", "Undo": "تراجع", "Redo": "إعادة", "Cancel": "إلغاء", "Save": "حفظ", "Cancel: leave without saving": "إلغاء: الخروج دون حفظ", "Landscape": "أفقي", "Portrait": "عمودي", "Landscape: the screen is wide": "أفقي: الشاشة عريضة", "Portrait: the screen is tall": "عمودي: الشاشة طويلة", "Rotate: make the other direction from this one": "تدوير: اصنع الاتجاه الآخر من هذا", "Screen direction": "اتجاه الشاشة", "Arrange": "ترتيب", "Arrange…": "ترتيب…", "Half + half": "نصف + نصف", "Add a page": "إضافة صفحة", "Delete this page": "حذف هذه الصفحة", "Tap again to delete this page": "اضغط مرة أخرى لحذف هذه الصفحة", "Pages": "الصفحات", "Tap a card to change it, or drag one in from the list.": "اضغط على بطاقة لتغييرها، أو اسحب واحدة من القائمة.", "Drag to move it · pull the yellow corner to resize it.": "اسحب لتحريكها · اسحب الزاوية الصفراء لتغيير حجمها.", "Drag the bar to a corner, a side or the middle.": "اسحب الشريط إلى زاوية أو جانب أو الوسط.", "Ctrl or Shift and tap to choose more cards.": "Ctrl أو Shift مع الضغط لاختيار بطاقات أكثر.", "add": "إضافة", "remove": "إزالة", "let go": "إلغاء التحديد", "choose several": "اختيار عدة بطاقات", "Select card": "اختيار البطاقة", "Resize": "تغيير الحجم", "Cards": "البطاقات", "Background": "الخلفية", "Screen": "الشاشة", "Search cards": "ابحث عن بطاقة", "No card with that name.": "لا توجد بطاقة بهذا الاسم.", "Finding your cards…": "جارٍ البحث عن بطاقاتك…", "Drag a card onto the screen, or tap it to add it.": "اسحب بطاقة إلى الشاشة، أو اضغطها لإضافتها.", "Drag a card from the list onto the screen, or tap it.": "اسحب بطاقة من القائمة إلى الشاشة، أو اضغط عليها.", "This card shows only when it is needed": "تظهر هذه البطاقة فقط عند الحاجة", "This card could not be shown": "تعذر عرض هذه البطاقة", "Back to all cards": "العودة إلى كل البطاقات", "Show it on": "أظهرها في", "Wide screen (landscape)": "الشاشة العريضة (أفقي)", "Tall screen (portrait)": "الشاشة الطويلة (عمودي)", "Shown": "ظاهرة", "Hidden": "مخفية", "On": "تشغيل", "Off": "إيقاف", "Keep its own height (don't stretch)": "تحتفظ بارتفاعها (لا تتمدد)", "Size": "الحجم", "Smaller": "أصغر", "Bigger": "أكبر", "Grow into the empty space": "تمدد في المساحة الفارغة", "Card settings": "إعدادات البطاقة", "Duplicate": "نسخ", "Remove from landscape only": "إزالة من الوضع الأفقي فقط", "Remove from portrait only": "إزالة من الوضع العمودي فقط", "Delete the card": "حذف البطاقة", "No settings": "لا توجد إعدادات", "This card has no settings form. You can still change it later from Home Assistant's own editor.": "ليس لهذه البطاقة نموذج إعدادات. يمكنك تغييرها لاحقاً من محرر Home Assistant.", "Float over the cards": "عائم فوق البطاقات", "It sits on top of the cards. Drag it, or pick a spot.": "يبقى فوق البطاقات. اسحبه أو اختر مكاناً.", "It takes a place like a card.": "يأخذ مكاناً مثل البطاقة.", "Where it floats": "مكانه", "Show it on every page": "أظهره في كل الصفحات", "Top left": "أعلى اليسار", "Top": "أعلى", "Top right": "أعلى اليمين", "Left": "يسار", "Middle": "الوسط", "Right": "يمين", "Bottom left": "أسفل اليسار", "Bottom": "أسفل", "Bottom right": "أسفل اليمين", "Left: a rail down the side.": "يسار: شريط على طول الجانب.", "Right: a rail down the side.": "يمين: شريط على طول الجانب.", "Move up": "تحريك للأعلى", "Move down": "تحريك للأسفل", "Take it out": "إخراجها", "Take it out of the group": "إخراجها من المجموعة", "Split into separate cards": "فصلها إلى بطاقات منفصلة", "Stretch the cards to fill the group": "مدّ البطاقات لتملأ المجموعة", "Cards share the space equally.": "البطاقات تتقاسم المساحة بالتساوي.", "Each card keeps its own height.": "كل بطاقة تحتفظ بارتفاعها.", "Move its cards out of it": "أخرج بطاقاتها منها", "Join them: they move and resize together.": "اجمعها: تتحرك ويتغير حجمها معاً.", "To pick more cards, hold Ctrl or Shift and tap them.": "لاختيار بطاقات أكثر، اضغط Ctrl أو Shift واضغط عليها.", "Keep in one row": "اجمعها في صف واحد", "Keep in one column": "اجمعها في عمود واحد", "Keep in a grid": "اجمعها في شبكة", "Keep in one swipe card": "اجمعها في بطاقة سحب واحدة", "Grid: rows and columns. Swipe card: one at a time, swipe for the next.": "الشبكة: صفوف وأعمدة. بطاقة السحب: واحدة في كل مرة، اسحب للتالية.", "Unselect": "إلغاء التحديد", "Delete this card": "حذف هذه البطاقة", "What is behind the cards.": "ما يظهر خلف البطاقات.", "Home Assistant's": "خلفية Home Assistant", "One colour": "لون واحد", "A picture": "صورة", "Night sky": "سماء الليل", "Dusk": "الغروب", "Evening drive": "قيادة المساء", "Car-style kiosk": "شاشة بطراز لوحة السيارة", "Wide car-style kiosk": "شاشة عريضة بطراز لوحة السيارة", "Car-style kiosk": "شاشة بطراز لوحة السيارة", "Ocean": "المحيط", "Forest": "الغابة", "Sand": "الرمل", "Cloud": "الغيم", "Darker": "أغمق", "How dark": "درجة التعتيم", "Blur": "ضبابية", "Colour": "اللون", "Picture address": "عنوان الصورة", "/local/wall.jpg or https://…": "‎/local/wall.jpg أو https://…", "Grid": "الشبكة", "Simple · 12 × 8": "بسيطة · 12 × 8", "Fine · 24 × 16": "دقيقة · 24 × 16", "Fine is for small strips and rows of buttons. Cards stay where they are.": "الدقيقة للأشرطة الصغيرة وصفوف الأزرار. البطاقات تبقى في أماكنها.", "Page marker": "مؤشر الصفحات", "Dots": "نقاط", "Lines": "خطوط", "Numbers": "أرقام", "None": "بدون", "Fit to the screen: nothing scrolls, a card too tall for its space gets smaller": "ملاءمة الشاشة: لا شيء يتمرر، والبطاقة الأطول من مكانها تصغر", "Every card is shown whole in its space.": "كل بطاقة تظهر كاملة في مكانها.", "A card taller than its space scrolls inside it.": "البطاقة الأطول من مكانها تتمرر داخله.", "Space between cards": "المسافة بين البطاقات", "Wall screen: hide Home Assistant's bars": "شاشة حائط: إخفاء أشرطة Home Assistant", "They come back when you edit.": "يعودان عند التعديل.", "To bring them back, tap the full screen button.": "لإعادتهما، اضغط زر ملء الشاشة.", "A small button brings them back. Where should it go?": "زر صغير يعيدهما. أين يكون؟", "Exit button": "زر الخروج", "Dim the screen at night": "تعتيم الشاشة ليلاً", "From": "من", "Until": "حتى", "Touch it to light it up for 30 seconds.": "المسها لتضيء 30 ثانية.", "Even grid": "شبكة متساوية", "Tablet": "جهاز لوحي", "Phone": "هاتف", "My own size": "مقاس خاص", "Width": "العرض", "Height": "الارتفاع", "Make a wall screen by dragging cards onto it. Each screen is its own dashboard in the sidebar: open it on the tablet, Echo Show or wall panel it is for.": "اصنع شاشة حائط بسحب البطاقات إليها. كل شاشة لوحة مستقلة في الشريط الجانبي: افتحها على الجهاز اللوحي أو Echo Show أو لوحة الحائط المخصصة لها.", "New dashboard": "لوحة جديدة", "Edit in Roost Builder": "تعديل في Roost Builder", "Open the dashboard": "فتح اللوحة", "Delete the dashboard": "حذف اللوحة", "Tap again to delete": "اضغط مرة أخرى للحذف", "Loading your dashboards…": "جارٍ تحميل لوحاتك…", "No Roost dashboards yet.": "لا توجد لوحات Roost بعد.", "Could not delete it.": "تعذر الحذف.", "Could not read your dashboards. Roost Builder needs an admin user.": "تعذرت قراءة لوحاتك. يحتاج Roost Builder إلى مستخدم مسؤول.", "Name": "الاسم", "Icon": "الأيقونة", "Start from": "البدء من", "An empty screen": "شاشة فارغة", "Show it in the sidebar": "إظهارها في الشريط الجانبي", "Create and open the builder": "إنشاء وفتح المصمم", "Give it a name, like Kitchen screen.": "أعطها اسماً، مثل شاشة المطبخ.", "Kitchen screen": "شاشة المطبخ", "Menu": "القائمة", "This screen is empty.": "هذه الشاشة فارغة.", "Open Roost Builder": "فتح Roost Builder", "Ask the person who looks after Home Assistant to set it up.": "اطلب من المسؤول عن Home Assistant إعدادها.", "Could not save here. Open this card's settings with the pencil at the top and press “Open the builder”.": "تعذر الحفظ هنا. افتح إعدادات هذه البطاقة بالقلم في الأعلى واضغط «فتح المصمم».", "Open the builder": "فتح المصمم", "Roost Builder screen": "شاشة Roost Builder","Copy it for another screen":"انسخها لشاشة أخرى","Paste the copied card":"الصق البطاقة المنسوخة","Forget the copied card":"انسَ البطاقة المنسوخة","To change this screen, edit the dashboard with the pencil at the top, open this card's settings and press “Open the builder”.":"لتغيير هذه الشاشة، عدّل اللوحة بالقلم في الأعلى، وافتح إعدادات هذه البطاقة واضغط «افتح المصمم».","That name is taken in ESPHome":"هذا الاسم مستخدم في ESPHome","It is in Home Assistant. One more step so its buttons work: Settings › Devices & services › ESPHome › your panel › Configure, then turn on “Allow the device to perform Home Assistant actions”. You can unplug it from the computer and plug it into any USB charger.":"أصبحت في Home Assistant. خطوة أخيرة لتعمل أزرارها: الإعدادات › الأجهزة والخدمات › ESPHome › لوحتك › تهيئة، ثم شغّل ⁨“Allow the device to perform Home Assistant actions”⁩. يمكنك فصلها عن الحاسوب ووصلها بأي شاحن USB.","Add":"أضف","Let go":"إلغاء التحديد","Tap a block to add it. On a computer you can also drag it onto the pop-up.":"اضغط كتلة لإضافتها. على الحاسوب يمكنك أيضاً سحبها إلى النافذة.","A big line of words":"سطر كبير من الكلمات","Words, on as many lines as you like":"كلمات، على أي عدد من الأسطر","Does something when tapped":"يفعل شيئاً عند الضغط","Turns a device on or off":"يشغّل جهازاً أو يطفئه","Brightness, position, speed, volume or temperature":"السطوع أو الموضع أو السرعة أو الصوت أو الحرارة","Shows how a device is now":"يعرض حالة الجهاز الآن","A coloured icon":"أيقونة ملوّنة","A photo or drawing":"صورة أو رسم","An empty gap":"فراغ","A whole Roost card inside the pop-up":"بطاقة Roost كاملة داخل النافذة","Fill it for me":"املأها لي","Pick its device":"اختر جهازها","Pick a card":"اختر بطاقة","Add a picture address":"أضف عنوان صورة","Colours, font and roundness of the pop-up are in Card settings, under Pop-up. Press Try it to see it move.":"ألوان النافذة وخطها واستدارتها في إعدادات البطاقة، تحت النافذة المنبثقة. اضغط «جرّبها» لترى حركتها."};
const AR_RX = [[/^Adds the usual controls for (.+)\. You can change them after\.$/, "يضيف عناصر التحكم المعتادة لـ ⁨$1⁩. يمكنك تغييرها بعدها."],[/^ESPHome already has a file called (\S+) that Roost Builder did not make\. Roost Builder leaves it alone: give your panel another name above\.$/, "في ESPHome ملف اسمه ⁨$1⁩ لم يصنعه Roost Builder. يتركه Roost Builder كما هو: أعطِ لوحتك اسماً آخر في الأعلى."],[/^Its own pop-up, with (\d+) blocks?\. It opens when the card is held\.$/, "نافذة خاصة بها من $1 كتل. تفتح عند الضغط المطوّل على البطاقة."],[/^(\d) of 4$/, "$1 من 4"],[/^Use the panel's size, (\d+ × \d+)$/, "استخدم مقاس اللوحة، $1"],[/^(\d+) min so far\. (.+)$/, (m, a, b) => `مضى ${a} دقيقة. ${trS(b) || b}`],[/^ESPHome said: (.+)$/, "قال ESPHome: ⁨$1⁩"],[/^Could not save the panel's file: (.+)$/, "تعذر حفظ ملف اللوحة: ⁨$1⁩"],[/^Design at the panel's size, (\d+ × \d+)$/, "صمّم بمقاس اللوحة، $1"],[/^ESPHome already has a panel file called (.+)\.$/, "لدى ESPHome ملف لوحة باسم ⁨$1⁩ من قبل."],[/^Saved as (.+)\. Open the ESPHome add-on to put it on the panel\.$/, "حُفظت باسم ⁨$1⁩. افتح إضافة ESPHome لوضعها على اللوحة."],[/^Saved as (.+)\. In the ESPHome add-on, open Secrets \(top right\) and add wifi_ssid and wifi_password, the name and password of your Wi-Fi\.$/, "حُفظت باسم ⁨$1⁩. في إضافة ESPHome افتح Secrets (أعلى اليمين) وأضف wifi_ssid و wifi_password، اسم شبكة Wi-Fi وكلمة مرورها."],[/^Could not save it: (.+)$/, "تعذر الحفظ: ⁨$1⁩"],[/^Now: (.+)$/, "الآن: $1"],[/^(\d+) cards still need a device$/, "$1 بطاقات ما زالت تحتاج أجهزة"],[/^(\d+) cards? chosen$/, "تم اختيار $1 بطاقة"],[/^Delete these (\d+) cards$/, "حذف هذه البطاقات ($1)"],[/^A column of (\d+) cards$/, "عمود من $1 بطاقات"],[/^A row of (\d+) cards$/, "صف من $1 بطاقات"],[/^A grid of (\d+) cards$/, "شبكة من $1 بطاقات"],[/^(.+) inside this one\.$/, "$1 داخل هذه المجموعة."],[/^Page (\d+)$/, "الصفحة $1"],[/^(\d+) wide · (\d+) tall, of (\d+) × (\d+)\.$/, "العرض $1 · الارتفاع $2، من $3 × $4."],[/^Landscape shows (\d+) · portrait shows (\d+)\.$/, "الأفقي يعرض $1 · العمودي يعرض $2."],[/^A copy of (.+)$/, "نسخة من $1"],[/^This screen \(found by itself\)$/, "هذه الشاشة (تم التعرف عليها تلقائياً)"],[/^This screen \(found by itself\) · (\d+) cards?$/, "هذه الشاشة (تم التعرف عليها تلقائياً) · $1 بطاقة"],[/^Tablet · (\d+) cards?$/, "جهاز لوحي · $1 بطاقة"],[/^Phone · (\d+) cards?$/, "هاتف · $1 بطاقة"],[/^(.+) · (\d+) cards?$/, "$1 · $2 بطاقة"],[/^Tablet · (\d+ × \d+)$/, "جهاز لوحي · $1"],[/^Phone · (\d+ × \d+)$/, "هاتف · $1"],[/^My own size · (\d+ × \d+)$/, "مقاس خاص · $1"],[/^(\d+) px$/, "$1 بكسل"],[/^Could not create it: (.+)$/, "تعذر الإنشاء: $1"]];
const AR_DESC = {"roost-ha-backup": "هل البيت منسوخ احتياطياً؟ متى كانت آخر نسخة ومتى التالية، مع زر للنسخ الآن.", "roost-photos": "إطار صور: صورك واحدة تلو الأخرى، تتحرك ببطء وتذوب في التي بعدها.", "roost-moods": "أجواء إضاءة للغرفة: كل مربع يُظهر ألوان أضوائه، والجو المستخدم يحيط به إطار.", "roost-tile": "مربع كبير فيه مفتاح ولون وأيقونة ومدة تشغيله.", "roost-chips": "شارات الحالة في صف واحد: الأبواب، الإنذار، الأضواء (مع العدد)، المكيف وصور الأشخاص.", "roost-thermostat": "مكيف بقرص تسحبه، وزر تشغيل، و− و+، وأزرار الأوضاع.", "roost-scene": "زر ملون يشغّل مشهداً أو سكربتاً أو إجراءً.", "roost-top-bar": "شريط مثبت أعلى الشاشة بزجاج الشريط السفلي: أزرار الرجوع والتقدم، اسم الصفحة، الوقت وأزرارك الخاصة.", "roost-scenes": "صف من أزرار المشاهد الدائرية، موزعة بالتساوي أو متراصة كالرصيف (الزر الملموس يرتفع ويظهر اسمه).", "roost-hero": "ترحيب مع الوقت والتاريخ والطقس.", "roost-nav": "تنقل بالأيقونات: شريط في الهواتف وشريط جانبي في الأجهزة اللوحية.", "roost-row": "صف طويل بحلقة (حرارة المكيف أو أي رقم)، واسم، وسطر للحالة، وسهم.", "roost-room-list": "غرفك في قائمة: اضغط على غرفة لتظهر أجهزتها بجانب القائمة، أو لتفتح صفحتها.", "roost-swipe": "ضع فيها أي بطاقات واسحب بينها، مع نقاط تحتها. يمكنها التنقل وحدها.", "roost-rooms": "مبدّل الغرف: اضغط على اسم الغرفة لتظهر بطاقاتها. التبديل فوري.", "roost-curtain": "نافذة بستائر تنفتح وتنغلق فعلاً، وخلفها السماء.", "roost-gauge": "حلقة كبيرة لقراءة واحدة، مثل الحرارة أو استهلاك مقبس. تصبح برتقالية عند الارتفاع.", "roost-automations": "قائمة الأتمتة مع مفتاح لكل واحدة ومتى عملت آخر مرة.", "roost-clock": "ساعة بأشكال كثيرة: رقمية، بعقارب، قلّابة، حلقة، كلمات، نيون وشاشة LCD، بأي منطقة زمنية وساعات العالم.", "roost-prayer": "مواقيت صلاة اليوم مع الصلاة القادمة، وعدّ تنازلي، والتاريخ الهجري، بأي طريقة حساب، من حساساتك أو من الإنترنت.", "roost-title": "عنوان قسم مع سطر اختياري تحته ورابط «عرض الكل».", "roost-theme": "زر شمس / قمر يبدّل هذه الشاشة بين الفاتح والداكن.", "roost-media": "التلفاز والصوت: التشغيل، ما يُعرض، مستوى الصوت، الكتم والمداخل.", "roost-room": "الغرفة في لمحة: شريط الحرارة، الرطوبة وما يعمل. اضغط لفتح الغرفة.", "roost-alarm": "الإنذار بأزرار التفعيل والإلغاء، ولوحة أرقام عند الحاجة، والأبواب.", "roost-light": "ضوء بسطوع تسحبه، وأزرار دافئ/بارد ونقاط ألوان.", "roost-graph": "خط ناعم لقراءة خلال الساعات الماضية، مع الأدنى والأعلى.", "roost-people": "من في المنزل، مع صورة وكم مضى على وجوده في المنزل أو خارجه.", "roost-alerts": "تظهر فقط عندما يحتاجك شيء: بطارية ضعيفة، جهاز غير متصل، باب مفتوح.", "roost-remote": "لوحة تحكم عن بُعد لريموت Athom Hub أو ريموت أو تلفاز: التشغيل، الأسهم، موافق، الصوت والقنوات.", "roost-presence": "الغرفة من الأعلى كما يراها رادار الحضور: الأشخاص كنقاط متحركة، ومناطقها.", "roost-weather": "الطقس الآن بسماء متحركة، والأيام أو الساعات القادمة.", "roost-energy": "الطاقة المستخدمة الآن، واليوم مقارنة بالأمس، والأجهزة الأكثر استهلاكاً.", "roost-timer": "حلقة عدّ تنازلي لمؤقت، مع بدء وإيقاف مؤقت وإلغاء وأوقات سريعة.", "roost-fan": "مروحة تدور بالسرعة المضبوطة، مع أزرار السرعة والتأرجح والأوضاع.", "roost-air": "منقّي هواء أو هواء الغرفة: حلقة لونها حسب نقاء الهواء، وهواء يُسحب أثناء العمل، والوضع والسرعة والفلتر.", "roost-water-heater": "خزان ماء يُظهر حرارته، وفقاعات أثناء التسخين، والحرارة المضبوطة و«تسخين لمدة 30 دقيقة».", "roost-doorbell": "كاميرا الباب، وتنبيه عندما يرن أحد، وآخر الرنات وقفل الباب.", "roost-laundry": "غسالة أو مجفف أو غسالة صحون: الحوض يدور، مراحل الدورة، الوقت المتبقي و«جاهز للتفريغ».", "roost-garage": "باب مرآب يلتف للأعلى (أو بوابة تنزلق أو تنفتح)، وكم بقي مفتوحاً، وتحذير إذا بقي مفتوحاً.", "roost-flow": "الشمس والمنزل والبطارية والشبكة مع تدفق الطاقة بينها.", "roost-irrigation": "مناطق الحديقة: اضغط للري، وشاهد ما يُروى الآن، وتخطَّ الري عند قدوم المطر.", "roost-ev": "سيارة كهربائية أو بنزين: البطارية أو الوقود، المدى، الشحن، المحرك والقفل، بأضواء تتوهج وتشحن وترحب بك.", "roost-plant": "نبتة في أصيص تذبل عندما تعطش وتقول ما تحتاجه: ماء، ضوء، دفء أو سماد.", "roost-printer": "مستويات الحبر أو التونر كقوارير صغيرة، أو طباعة ثلاثية الأبعاد تنمو طبقة بعد طبقة.", "roost-moments": "يومك في لحظات (الصباح، المساء، النوم) مع المشهد المناسب الآن.", "roost-tank": "خزان ماء أو أسطوانة غاز: كم هو ممتلئ، المستخدم اليوم، الأيام المتبقية، وتحذير التسرب.", "roost-pool": "المسبح من الأعلى: حرارة الماء، الكلور والحموضة مع المنطقة المناسبة، المضخة، السخان والإضاءة.", "roost-pet": "مُطعم ونافورة ماء للحيوان الأليف: الطعام والماء المتبقيان، ومتى أكل آخر مرة، و«أطعم الآن».", "roost-nursery": "غرفة الطفل: الكاميرا، الدفء، تنبيه عندما يبكي الطفل، ضوء الليل والتهويدة.", "roost-network": "الإنترنت (السرعة، الأجهزة المتصلة) أو خادم (المعالج، الذاكرة، القرص، الحرارة)، مع إعادة تشغيل آمنة.", "roost-wifi": "رمز QR يصوّره الضيوف للاتصال بشبكة الواي فاي، مع إظهار كلمة المرور ومشاركتها.", "roost-announce": "اكتب رسالة أو قلها فتُذاع في السماعات التي تختارها، مثل الإنتركوم.", "roost-kitchen": "الفرن، القلاية الهوائية، غسالة الصحون وآلة القهوة: ماذا يفعل كل منها، الوقت المتبقي ومتى يجهز.", "roost-kids": "إيقاف الإنترنت أو استئنافه على جهاز كل طفل، ومفتاح لوقت النوم.", "roost-notes": "ملاحظات قصيرة تراها العائلة كلها، محفوظة في قائمة مهام.", "roost-deliveries": "الطرود في الطريق، مع شريط المراحل ويوم الوصول.", "roost-sun": "اليوم من الشروق إلى الغروب: الشمس تتحرك في مسارها، وطول النهار وضوء النهار المتبقي.", "roost-fridge": "الثلاجة والفريزر: برودة كل منهما، − و+ لضبطهما، تحذير عند ترك باب مفتوحاً، وأوضاعها.", "roost-activity": "كل غرفة مع آخر ما حدث فيها (حركة، باب، ضوء)، الأحدث أولاً.", "roost-backup": "مزود الطاقة الاحتياطية: البطارية، وكم يعمل المنزل عند انقطاع الكهرباء، وما يبقيه يعمل.", "roost-batteries": "كل بطاريات المنزل، الأضعف أولاً، مع «كل شيء جيد» عندما لا توجد بطارية ضعيفة.", "roost-timeline": "ما حدث في المنزل، الأحدث أولاً: الأبواب، الأقفال، دخول الأشخاص وخروجهم، الإنذارات والتسربات.", "roost-device": "جهاز واحد مع كل ما يستطيع فعله، يُكتشف وحده: الحرارة، الأوضاع، المفاتيح والقراءات. الشكل الصغير يعرض قيمته الرئيسية مع سهمين للأعلى والأسفل.", "roost-values": "إعداداتك الخاصة في بطاقة واحدة: أرقام تسحبها، خيارات تضغطها، مفاتيح ونصوص قصيرة.", "roost-bins": "أي حاوية تخرج تالياً، مرسومة كحاويات ملونة؛ حاوية الليلة تقفز.", "roost-popup": "نافذة منبثقة لجرس الباب وكاميرته، والإنذارات، والتسربات، وباب مفتوح، وانتهاء الغسيل، أو أي بطاقات. تفتح وحدها أو من رابط أو من أتمتة.", "roost-grocy": "المطبخ من Grocy: الطعام الذي سينتهي قريباً، قائمة التسوق، الأعمال المنزلية، المهام وخطة الوجبات.", "roost-medicine": "جرعات اليوم لتأشيرها، والجرعة القادمة، وتحذير عند فوات جرعة.", "roost-modes": "أوضاع المنزل (في المنزل، خارجه، إجازة، ضيوف): يتحقق من الأبواب والنوافذ، ويعرض رمز واي فاي للضيوف.", "roost-sleep": "الليل من وقت النوم إلى المنبه، وزر تصبح على خير، وكيف كانت الليلة الماضية.", "roost-vacuum": "مكنسة روبوت على أرضيتها الصغيرة: تنظف في مسارات، وتمسح، وتدور، وتعود وتشحن. الغرف، قوة الشفط، إعدادات المسح، العناية بالفرش وخريطتها.", "roost-lock": "قفل أو باب مرآب: اسحب للفتح، واضغط للقفل.", "roost-agenda": "مواعيد التقويم لليوم والأيام القادمة. يوم الحاويات بارز.", "roost-todo": "قائمة مهام أو تسوق: أشّر، وأضف، وامسح.", "roost-camera": "صورة كاميرا أو بث مباشر، مع تنبيه عندما يرن أحد جرس الباب.", "roost-sensors": "قراءات صغيرة كثيرة في مربعات مرتبة، برتقالية عند الخروج عن الحد.", "roost-buttons": "عدة أزرار صغيرة في شريط مستدير واحد.", "roost-page": "صفحة هاتف مرتبة مثل اللوحة الأصلية: مسافات متساوية، خلفية سماء الليل، ومكان للشريط السفلي.", "roost-panel": "لوحة مستديرة بعنوان تحمل بطاقات أخرى، مثل قائمة الغرف.", "roost-now": "ما يهم الآن، الأهم أولاً: الإنذار، تسرب، جرس الباب، الصلاة القادمة أو الإفطار، باب مفتوح في الحر، أضواء متروكة. سطر هادئ واحد عندما يكون كل شيء بخير.", "roost-tour": "منزلك بصور واقعية من Roost Atelier: الطابق كله وكل غرفة بزاوية 360°. اضغط على غرفة لتدخلها؛ واضغط على ضوء أو مكيف أو ستارة أو تلفاز لتراه ثلاثي الأبعاد بجانب الصورة مع كل أدواته.", "roost-3d-home": "منزلك من Roost Atelier: ما يحدث الآن، والعرض الحي ثلاثي الأبعاد، وصور واقعية لكل غرفة.", "roost-fullscreen": "ملء الشاشة دون الشريط العلوي والجانبي لـ Home Assistant: وحدها، أو كزر للتكبير والتصغير.","roost-map": "أين الجميع بأربع طرق: خريطة حقيقية تتبع شخصاً أو السيارة، رسم بسيط حول المنزل، مخطط البيت، أو صورة من عندك. مع قائمة بالأشخاص وأزرار للتكبير ومربع للرحلة.", "roost-river": "اليوم كخط واحد: كل بطاقة في وقتها من اليوم، وعلامة تبيّن أين الآن، واسحب على الخط لترى ما قبل وما بعد. بلا شريط وبلا صفحات.", "roost-deck": "البيت كرزمة أوراق مثل الملفات: الورقة الأمامية تعرض بطاقاتها والباقي يطلّ من الحافة. اضغط واحدة فتنزلق إلى الأمام. بلا شريط وبلا صفحات.", "roost-orbit": "قرص كبير في الوسط والبيت من حوله: كل مجموعة بطاقات (التكييف، الإضاءة، الأمان) نقطة على الحلقة. أدر الحلقة أو اضغط نقطة فتظهر بطاقاتها حول القرص. بلا شريط وبلا صفحات.", "roost-switcher": "مكان واحد على الشاشة يعرض بطاقة واحدة في كل مرة: زر في Roost Nav يختار أيّها (الموسيقى، شبكة بطاقات، بطاقات عائمة). اضغط الزر المضيء مرة أخرى لإخفائها.", "roost-float": "بطاقات تطفو فوق الشاشة، كلٌّ منها حين تحتاجها فقط (رنّ الجرس، انتهى الغسيل). اسحب بينها، واقلب إحداها، أو صغّرها إلى فقاعة، أو أخفِ واحدة لساعة."};
// French, Spanish, Russian and Chinese: each English word has the four, in this order, split by a broken bar.
const LANG4 = { fr: 0, es: 1, ru: 2, zh: 3 };
const L4 = {"Grow and sit in the middle of its place":"S'agrandit et se centre à sa place¦Crece y se centra en su sitio¦Увеличивать и ставить по центру места¦放大并在位置中居中","A card a little too tall shrinks to fit. A much taller one scrolls, except on small screens.":"Une carte un peu trop haute rétrécit. Une carte bien plus haute défile, sauf sur les petits écrans.¦Una tarjeta algo alta se encoge. Una mucho más alta se desplaza, salvo en pantallas pequeñas.¦Чуть слишком высокая карточка уменьшается. Намного более высокая прокручивается, кроме маленьких экранов.¦稍高的卡片会缩小以适应。高出很多的卡片可滚动，小屏幕除外。","One very big card":"Une très grande carte¦Una tarjeta muy grande¦Одна очень большая¦一张特大卡片","One big card":"Une grande carte¦Una tarjeta grande¦Одна большая¦一张大卡片","Two halves":"Deux moitiés¦Dos mitades¦Две половины¦左右各半","All the same size":"Toutes de la même taille¦Todas del mismo tamaño¦Все одного размера¦全部一样大","Bars":"Barres¦Barras¦Панели¦栏","Energy":"Énergie¦Energía¦Энергия¦能源","Machines":"Appareils¦Aparatos¦Техника¦家电","Family":"Famille¦Familia¦Семья¦家人","Rooms":"Pièces¦Habitaciones¦Комнаты¦房间","Media":"Médias¦Medios¦Медиа¦媒体","Safety":"Sécurité¦Seguridad¦Безопасность¦安全","Heating":"Climat¦Clima¦Климат¦冷暖","Lights":"Lumières¦Luces¦Свет¦灯光","Wide":"Large¦Horizontal¦Широкий¦横屏","Tall":"Haut¦Vertical¦Высокий¦竖屏","Tidy all cards in one tap":"Ranger toutes les cartes d'un geste¦Ordenar todas las tarjetas con un toque¦Разложить все карточки одним нажатием¦一键整理所有卡片","How it looks on a wide screen":"Aperçu sur un écran large¦Cómo se ve en una pantalla ancha¦Как выглядит на широком экране¦在横屏上的样子","How it looks on a tall screen, like a phone":"Aperçu sur un écran haut, comme un téléphone¦Cómo se ve en una pantalla alta, como un móvil¦Как выглядит на высоком экране, например на телефоне¦在竖屏（如手机）上的样子","Not saved yet":"Pas encore enregistré¦Sin guardar¦Не сохранено¦尚未保存","All saved":"Tout est enregistré¦Todo guardado¦Всё сохранено¦已全部保存","How it works":"Comment ça marche¦Cómo funciona¦Как это работает¦使用方法","Got it":"Compris¦Entendido¦Понятно¦知道了","Saved":"Enregistré¦Guardado¦Сохранено¦已保存","See it":"Voir¦Verla¦Посмотреть¦查看","It could not be saved.":"Impossible d'enregistrer.¦No se pudo guardar.¦Не удалось сохранить.¦无法保存。","It could not be made.":"Impossible de le créer.¦No se pudo crear.¦Не удалось создать.¦无法创建。","Add a card":"Ajouter une carte¦Añadir una tarjeta¦Добавить карточку¦添加卡片","Drag it from the list, or tap it. Groups above the list help you find it.":"Glissez-la depuis la liste, ou touchez-la. Les groupes au-dessus aident à la trouver.¦Arrástrala desde la lista o tócala. Los grupos de arriba ayudan a encontrarla.¦Перетащите её из списка или нажмите. Группы над списком помогут найти.¦从列表拖动或点按，上方的分组可帮你找到。","Move it":"La déplacer¦Moverla¦Переместить¦移动","Drag the card. The dashed places show where it can go.":"Faites glisser la carte. Les cases en pointillés montrent où elle peut aller.¦Arrastra la tarjeta. Los huecos punteados muestran dónde puede ir.¦Перетащите карточку. Пунктиром показаны места для неё.¦拖动卡片，虚线格是可以放的位置。","Resize it":"Changer sa taille¦Cambiar su tamaño¦Изменить размер¦调整大小","Pull the yellow corner, or pick Small, Medium or Large.":"Tirez le coin jaune, ou choisissez Petit, Moyen ou Grand.¦Tira de la esquina amarilla o elige Pequeño, Mediano o Grande.¦Потяните жёлтый угол или выберите размер.¦拉黄色的角，或选小、中、大。","Change it":"La modifier¦Cambiarla¦Настроить¦修改","Tap a card: its device, colours and settings open at the side.":"Touchez une carte : son appareil, ses couleurs et ses réglages s'ouvrent sur le côté.¦Toca una tarjeta: su dispositivo, colores y ajustes se abren al lado.¦Нажмите на карточку: сбоку откроются устройство, цвета и настройки.¦点一张卡片，旁边会打开设备、颜色和设置。","More pages":"Plus de pages¦Más páginas¦Больше страниц¦更多页面","Press + above the screen. On the wall you swipe between pages.":"Appuyez sur + au-dessus de l'écran. Au mur, on passe d'une page à l'autre en balayant.¦Pulsa + encima de la pantalla. En la pared se pasa de página deslizando.¦Нажмите + над экраном. На стене страницы листаются.¦按屏幕上方的 +，在墙上滑动翻页。","Wide and tall":"Large et haut¦Horizontal y vertical¦Широкий и высокий¦横屏和竖屏","A tablet can be turned. Each way keeps its own places; one tap makes one from the other.":"Une tablette peut être tournée. Chaque sens garde ses places ; un geste crée l'un à partir de l'autre.¦Una tableta se puede girar. Cada orientación guarda sus lugares; un toque crea una a partir de la otra.¦Планшет можно повернуть. У каждого положения свои места; одно нажатие делает одно из другого.¦平板可以旋转，两个方向各有布局，一键可由一个生成另一个。","Made a mistake?":"Une erreur ?¦¿Un error?¦Ошиблись?¦弄错了？","Undo brings back every step. Nothing changes on the wall until you press Save.":"Annuler revient sur chaque étape. Rien ne change au mur avant d'enregistrer.¦Deshacer recupera cada paso. Nada cambia en la pared hasta que guardes.¦Отмена вернёт каждый шаг. На стене ничего не меняется, пока не нажмёте «Сохранить».¦撤销可逐步恢复。按下保存前，墙上的屏幕不会改变。","Start from a ready screen":"Partir d'un écran prêt¦Empezar con una pantalla lista¦Начать с готового экрана¦从现成屏幕开始","Its cards use your own devices. You can change anything after.":"Ses cartes utilisent vos appareils. Vous pourrez tout changer ensuite.¦Sus tarjetas usan tus dispositivos. Luego puedes cambiarlo todo.¦Карточки используют ваши устройства. Потом всё можно изменить.¦卡片会使用你的设备，之后都可以改。","Drag your first card here":"Glissez votre première carte ici¦Arrastra aquí tu primera tarjeta¦Перетащите сюда первую карточку¦把第一张卡片拖到这里","This page is empty":"Cette page est vide¦Esta página está vacía¦Эта страница пуста¦此页为空","Or tap a card in the list. You can move and resize it after.":"Ou touchez une carte dans la liste. Vous pourrez la déplacer et changer sa taille.¦O toca una tarjeta de la lista. Luego puedes moverla y cambiar su tamaño.¦Или нажмите на карточку в списке. Потом её можно двигать и менять размер.¦或点按列表中的卡片，之后可移动和调整大小。","Make a copy of it":"En faire une copie¦Hacer una copia¦Сделать копию¦复制一份","Copy":"Copier¦Copiar¦Копия¦复制","Fill":"Remplir¦Rellenar¦Заполнить¦填满","Delete":"Supprimer¦Eliminar¦Удалить¦删除","Make a copy":"Faire une copie¦Hacer una copia¦Сделать копию¦复制一份","What it shows and how it looks":"Ce qu'elle montre et son style¦Qué muestra y cómo se ve¦Что показывает и как выглядит¦显示内容和外观","More for this card":"Plus pour cette carte¦Más para esta tarjeta¦Ещё для этой карточки¦此卡片的更多选项","Take it off the wide screen only":"La retirer de l'écran large seulement¦Quitarla solo de la pantalla horizontal¦Убрать только с широкого экрана¦仅从横屏移除","Take it off the tall screen only":"La retirer de l'écran haut seulement¦Quitarla solo de la pantalla vertical¦Убрать только с высокого экрана¦仅从竖屏移除","Kinds of cards":"Types de cartes¦Tipos de tarjetas¦Виды карточек¦卡片种类","All":"Toutes¦Todas¦Все¦全部","Edit":"Modifier¦Editar¦Изменить¦编辑","Rename":"Renommer¦Cambiar nombre¦Переименовать¦重命名","Save as a file":"Enregistrer en fichier¦Guardar como archivo¦Сохранить в файл¦存为文件","Save the name":"Enregistrer le nom¦Guardar el nombre¦Сохранить имя¦保存名称","Could not rename it.":"Impossible de le renommer.¦No se pudo cambiar el nombre.¦Не удалось переименовать.¦无法重命名。","Which one":"Lequel¦Cuál¦Какой¦哪一个","Drag your cards onto it":"Glissez-y vos cartes¦Arrastra tus tarjetas¦Перетащите свои карточки¦把卡片拖上去","Pick rooms, their cards are made for you":"Choisissez des pièces, leurs cartes sont créées¦Elige habitaciones y se crean sus tarjetas¦Выберите комнаты, карточки сделаются сами¦选择房间，自动生成卡片","A screen someone shared with you":"Un écran partagé avec vous¦Una pantalla que te compartieron¦Экран, которым с вами поделились¦别人分享给你的屏幕","One you already have in Home Assistant":"Un que vous avez déjà dans Home Assistant¦Uno que ya tienes en Home Assistant¦Уже есть у вас в Home Assistant¦你在 Home Assistant 中已有的","Weather, clock, switches and people":"Météo, horloge, interrupteurs et personnes¦Clima, reloj, interruptores y personas¦Погода, часы, выключатели и люди¦天气、时钟、开关和家人","Timers, lists and the weather":"Minuteurs, listes et météo¦Temporizadores, listas y clima¦Таймеры, списки и погода¦计时器、清单和天气","Doorbell, locks and who is home":"Sonnette, serrures et qui est là¦Timbre, cerraduras y quién está¦Звонок, замки и кто дома¦门铃、门锁和谁在家","Clock, sleep, light and AC":"Horloge, sommeil, lumière et clim¦Reloj, sueño, luz y aire¦Часы, сон, свет и кондиционер¦时钟、睡眠、灯和空调","A map with cards beside it, like a car's screen":"Une carte avec des vignettes à côté, comme en voiture¦Un mapa con tarjetas al lado, como en un coche¦Карта и карточки рядом, как в машине¦地图配卡片，像车载屏","One big dial with your cards round it":"Un grand cadran et vos cartes autour¦Un gran dial con tus tarjetas alrededor¦Большой круг и карточки вокруг¦大表盘，卡片环绕","Your day as a line, each card at its hour":"Votre journée en ligne, chaque carte à son heure¦Tu día en una línea, cada tarjeta a su hora¦Ваш день линией, карточка в свой час¦一天一条线，卡片按时间排列","Your rooms as a pile of sheets":"Vos pièces en pile de feuilles¦Tus habitaciones como hojas apiladas¦Комнаты стопкой листов¦房间像一叠纸","Your rooms as stars":"Vos pièces en étoiles¦Tus habitaciones como estrellas¦Комнаты как звёзды¦房间化作星星","Prayer times, music, light and AC":"Heures de prière, musique, lumière et clim¦Horarios de oración, música, luz y aire¦Время молитв, музыка, свет и кондиционер¦礼拜时间、音乐、灯和空调","Open":"Ouvrir¦Abrir¦Открыть¦打开","More":"Plus¦Más¦Ещё¦更多","Hide Home Assistant's bars (full screen)":"Masquer les barres de Home Assistant (plein écran)¦Ocultar las barras de Home Assistant (pantalla completa)¦Скрыть панели Home Assistant (полный экран)¦隐藏 Home Assistant 的栏（全屏）","Bring back Home Assistant's bars":"Réafficher les barres de Home Assistant¦Volver a mostrar las barras de Home Assistant¦Вернуть панели Home Assistant¦恢复 Home Assistant 的栏","the cards float there":"les cartes y flottent¦las tarjetas flotan ahí¦карточки там парят¦卡片在那里悬浮","Movement":"Mouvement¦Movimiento¦Движение¦活动","Lively":"Vif¦Vivo¦Живо¦活泼","Calm":"Calme¦Tranquilo¦Спокойно¦平静","Glass style":"Style de verre¦Estilo de cristal¦Стиль стекла¦玻璃样式","Plain":"Simple¦Sencillo¦Простой¦简洁","Smoked":"Fumé¦Ahumado¦Дымчатый¦烟熏","Milky":"Laiteux¦Lechoso¦Молочный¦乳白","Liquid":"Liquide¦Líquido¦Жидкий¦液态","Crystal":"Cristal¦Cristal puro¦Хрусталь¦水晶","Tinted":"Teinté¦Con color¦С оттенком¦着色","Feel of the movement":"Caractère du mouvement¦Sensación del movimiento¦Характер движения¦动效手感","Bouncy":"Rebondissant¦Con rebote¦Пружинисто¦弹跳","Jelly":"Gelée¦Gelatina¦Желе¦果冻","Smooth":"Doux¦Suave¦Плавно¦平滑","How it arrives":"Manière d'apparaître¦Cómo aparece¦Как появляется¦出现方式","Up":"Monter¦Subir¦Вверх¦上","Grow":"Grandir¦Crecer¦Рост¦放大","Soft":"Doux¦Suave¦Мягкий¦柔和","Evening glow":"Lueur du soir¦Resplandor de la tarde¦Вечернее сияние¦黄昏微光","Sunset haze":"Brume du couchant¦Bruma del ocaso¦Закатная дымка¦日落薄雾","Dawn":"Aube¦Amanecer¦Рассвет¦黎明","Ocean mist":"Brume océane¦Bruma marina¦Океанский туман¦海雾","Aurora":"Aurore¦Aurora¦Северное сияние¦极光","Forest light":"Lumière de forêt¦Luz del bosque¦Лесной свет¦林间光","Rose":"Rose¦Rosa¦Роза¦玫瑰","City lights":"Lumières de la ville¦Luces de la ciudad¦Огни города¦城市灯火","Storm":"Orage¦Tormenta¦Шторм¦暴风雨","Midnight":"Minuit¦Medianoche¦Полночь¦午夜","Peach (light)":"Pêche (clair)¦Melocotón (claro)¦Персик (светлый)¦蜜桃（浅色）","Sky (light)":"Ciel (clair)¦Cielo (claro)¦Небо (светлый)¦天空（浅色）","All cards look like":"Toutes les cartes ressemblent à¦Todas las tarjetas se ven como¦Все карточки выглядят как¦所有卡片外观","As each is set":"Selon chacune¦Como esté cada una¦Как у каждой¦按各自设置","Window glass":"Vitre¦Cristal de ventana¦Оконное стекло¦窗玻璃","Frosted glass":"Verre givré¦Cristal esmerilado¦Матовое стекло¦磨砂玻璃","Clear":"Rien à signaler¦Sin novedad¦Всё спокойно¦无异常","Glass looks best over a picture: choose one in Background.":"Le verre est plus beau sur une image : choisissez-en une dans Arrière-plan.¦El cristal luce mejor sobre una imagen: elige una en Fondo.¦Стекло лучше смотрится поверх картинки: выберите её в «Фоне».¦玻璃在图片上效果最佳：请在“背景”中选择一张。","On a round screen the corners of a card are cut off: give it more space if something is missing.":"Sur un écran rond, les coins d'une carte sont coupés : donnez-lui plus de place s'il manque quelque chose.¦En una pantalla redonda se cortan las esquinas: dale más espacio si falta algo.¦На круглом экране углы карточки обрезаются: добавьте отступ, если чего-то не видно.¦圆形屏幕会裁掉卡片的角：如有缺失请留更多空间。","Fill the whole screen, in the middle":"Remplir tout l'écran, au milieu¦Llenar toda la pantalla, en el centro¦На весь экран, по центру¦填满整个屏幕，居中","Space around it":"Espace autour¦Espacio alrededor¦Отступ вокруг¦四周间距","Best for one card on a small or round screen: a dial, a clock, a gauge. It is made as big as the screen allows.":"Idéal pour une seule carte sur un petit écran ou un écran rond : un cadran, une horloge, une jauge. Elle prend toute la place possible.¦Ideal para una tarjeta en una pantalla pequeña o redonda: un dial, un reloj, un medidor. Se hace tan grande como quepa.¦Лучше всего для одной карточки на маленьком или круглом экране: шкала, часы, датчик. Займёт максимум места.¦适合小屏或圆屏上的单张卡片：表盘、时钟、仪表。会尽可能放大。","Home Assistant menu":"Menu de Home Assistant¦Menú de Home Assistant¦Меню Home Assistant¦Home Assistant 菜单","Back":"Retour¦Atrás¦Назад¦返回","Save your changes?":"Enregistrer vos modifications ?¦¿Guardar los cambios?¦Сохранить изменения?¦要保存更改吗？","You changed this screen and did not save it yet.":"Vous avez modifié cet écran sans l'enregistrer.¦Has cambiado esta pantalla y aún no la has guardado.¦Вы изменили экран, но ещё не сохранили.¦您已更改此屏幕但尚未保存。","Save and leave":"Enregistrer et quitter¦Guardar y salir¦Сохранить и выйти¦保存并离开","Leave without saving":"Quitter sans enregistrer¦Salir sin guardar¦Выйти без сохранения¦不保存离开","Stay here":"Rester ici¦Quedarme aquí¦Остаться¦留在此处","Lanbon L8 wall switch":"Interrupteur mural Lanbon L8¦Interruptor de pared Lanbon L8¦Настенный выключатель Lanbon L8¦Lanbon L8 墙壁开关","NSPanel-style wall panel, 2.8 inch":"Panneau mural type NSPanel, 2,8 pouces¦Panel de pared tipo NSPanel, 2,8 pulgadas¦Настенная панель типа NSPanel, 2,8 дюйма¦NSPanel 风格墙面屏，2.8 英寸","Roost card":"Carte Roost¦Tarjeta Roost¦Карточка Roost¦Roost 卡片","Which card":"Quelle carte¦Qué tarjeta¦Какая карточка¦哪张卡片","Choose a card":"Choisir une carte¦Elegir una tarjeta¦Выбрать карточку¦选择卡片","This card has no settings here.":"Cette carte n'a pas de réglages ici.¦Esta tarjeta no tiene ajustes aquí.¦У этой карточки здесь нет настроек.¦此卡片在这里没有设置。","Pop-up":"Fenêtre¦Ventana emergente¦Всплывающее окно¦弹窗","Make the window that opens when the card is held: text, icons, buttons that do anything, switches, sliders and other Roost cards.":"Créez la fenêtre qui s'ouvre quand on maintient la carte : texte, icônes, boutons à tout faire, interrupteurs, curseurs et autres cartes Roost.¦Crea la ventana que se abre al mantener la tarjeta: texto, iconos, botones que hacen de todo, interruptores, controles y otras tarjetas Roost.¦Создайте окно, которое открывается при удержании карточки: текст, значки, любые кнопки, переключатели, ползунки и другие карточки Roost.¦制作长按卡片时打开的窗口：文字、图标、万能按钮、开关、滑杆和其他 Roost 卡片。","Design its pop-up":"Créer sa fenêtre¦Diseñar su ventana¦Создать её окно¦设计其弹窗","Change its pop-up":"Modifier sa fenêtre¦Cambiar su ventana¦Изменить её окно¦更改其弹窗","Design the pop-up":"Créer la fenêtre¦Diseñar la ventana¦Создать окно¦设计弹窗","Try it":"Essayer¦Probar¦Попробовать¦试用","Done":"Terminé¦Hecho¦Готово¦完成","Close":"Fermer¦Cerrar¦Закрыть¦关闭","Roost Cards needs an update":"Roost Cards doit être mis à jour¦Roost Cards necesita actualizarse¦Нужно обновить Roost Cards¦Roost Cards 需要更新","Update Roost Cards to make your own pop-ups.":"Mettez Roost Cards à jour pour créer vos fenêtres.¦Actualiza Roost Cards para crear tus ventanas.¦Обновите Roost Cards, чтобы создавать свои окна.¦更新 Roost Cards 即可制作自己的弹窗。","Blocks":"Blocs¦Bloques¦Блоки¦模块","Drag one onto the pop-up, or tap it to add it at the end.":"Glissez-en un sur la fenêtre, ou touchez-le pour l'ajouter à la fin.¦Arrastra uno a la ventana o tócalo para añadirlo al final.¦Перетащите в окно или нажмите, чтобы добавить в конец.¦拖到弹窗上，或点按添加到末尾。","Title":"Titre¦Título¦Заголовок¦标题","Text":"Texte¦Texto¦Текст¦文字","Button":"Bouton¦Botón¦Кнопка¦按钮","Switch":"Interrupteur¦Interruptor¦Переключатель¦开关","Slider":"Curseur¦Deslizador¦Ползунок¦滑块","Value":"Valeur¦Valor¦Значение¦数值","Picture":"Image¦Imagen¦Картинка¦图片","Space":"Espace¦Espacio¦Отступ¦间隔","Where it opens":"Où elle s'ouvre¦Dónde se abre¦Где открывается¦打开位置","Side":"Côté¦Lateral¦Сбоку¦侧面","How wide":"Largeur¦Qué ancho¦Ширина¦宽度","Small":"Petit¦Pequeño¦Маленький¦小","Medium":"Moyen¦Medio¦Средний¦中","Large":"Grand¦Grande¦Большой¦大","Show the card's name and icon at the top":"Afficher le nom et l'icône de la carte en haut¦Mostrar arriba el nombre y el icono de la tarjeta¦Показывать имя и значок карточки сверху¦顶部显示卡片名称和图标","Colours, font and roundness of the pop-up are in Card settings, under Pop-up.":"Les couleurs, la police et l'arrondi de la fenêtre sont dans Réglages de la carte, sous Fenêtre.¦Los colores, la fuente y la redondez de la ventana están en Ajustes de la tarjeta, en Ventana emergente.¦Цвета, шрифт и скругление окна — в «Настройках карточки», раздел «Всплывающее окно».¦弹窗的颜色、字体和圆角在“卡片设置”的“弹窗”下。","Tap a block to change it. Drag it to move it.":"Touchez un bloc pour le modifier. Glissez-le pour le déplacer.¦Toca un bloque para cambiarlo. Arrástralo para moverlo.¦Нажмите на блок, чтобы изменить. Перетащите, чтобы переместить.¦点按模块更改，拖动移动。","Tap a block to change it":"Touchez un bloc pour le modifier¦Toca un bloque para cambiarlo¦Нажмите на блок, чтобы изменить¦点按模块更改","Its words, icon, device, what it does, and how wide it is.":"Ses mots, son icône, son appareil, ce qu'il fait et sa largeur.¦Sus palabras, icono, dispositivo, lo que hace y su ancho.¦Слова, значок, устройство, действие и ширина.¦文字、图标、设备、作用和宽度。","Full":"Entière¦Completa¦Полная¦整","Full width":"Toute la largeur¦Ancho completo¦Во всю ширину¦整行宽度","Move earlier":"Déplacer avant¦Mover antes¦Переместить раньше¦前移","Move later":"Déplacer après¦Mover después¦Переместить позже¦后移","Delete this block":"Supprimer ce bloc¦Eliminar este bloque¦Удалить этот блок¦删除此模块","Words":"Mots¦Palabras¦Слова¦词语","Normal":"Normal¦Normal¦Обычно¦标准","Big":"Grand¦Grande¦Большой¦大","Line up":"Aligner¦Alinear¦Выровнять¦对齐","Start":"Démarrer¦Iniciar¦Запустить¦开始","End":"Fin¦Final¦Конец¦末尾","Words on it":"Mots dessus¦Palabras que lleva¦Слова на нём¦上面的文字","Its device (for Switch on or off)":"Son appareil (pour Allumer ou éteindre)¦Su dispositivo (para Encender o apagar)¦Его устройство (для «Включить или выключить»)¦其设备（用于开启或关闭）","What it does when tapped":"Ce qu'il fait au toucher¦Qué hace al tocarlo¦Что делает при нажатии¦点按时的作用","Close the pop-up after":"Fermer la fenêtre après¦Cerrar la ventana después¦Закрыть окно после¦之后关闭弹窗","Name (empty: the device's name)":"Nom (vide : celui de l'appareil)¦Nombre (vacío: el del dispositivo)¦Имя (пусто: имя устройства)¦名称（留空：设备名称）","Device (light, curtain, fan, speaker, AC or a number)":"Appareil (lumière, rideau, ventilateur, enceinte, clim ou un nombre)¦Dispositivo (luz, cortina, ventilador, altavoz, aire o un número)¦Устройство (свет, штора, вентилятор, колонка, кондиционер или число)¦设备（灯、窗帘、风扇、音箱、空调或数值）","Picture address, like /local/photo.jpg":"Adresse de l'image, comme /local/photo.jpg¦Dirección de la imagen, como /local/photo.jpg¦Адрес изображения, например /local/photo.jpg¦图片地址，例如 /local/photo.jpg","What it shows (for screen readers)":"Ce qu'elle montre (pour les lecteurs d'écran)¦Qué muestra (para lectores de pantalla)¦Что на ней (для программ чтения с экрана)¦内容说明（供屏幕阅读器）","Put this screen on a small ESP32 touch panel. It then works on its own, over Wi-Fi.":"Mettez cet écran sur un petit panneau tactile ESP32. Il fonctionne ensuite seul, en Wi-Fi.¦Pon esta pantalla en un pequeño panel táctil ESP32. Después funciona solo, por Wi-Fi.¦Поместите этот экран на маленькую сенсорную панель ESP32. Дальше она работает сама по Wi-Fi.¦将此屏幕放到小型 ESP32 触摸面板上。之后它通过 Wi-Fi 独立运行。","Which panel?":"Quel panneau ?¦¿Qué panel?¦Какая панель?¦哪种面板？","Round panel":"Panneau rond¦Panel redondo¦Круглая панель¦圆形面板","Your panel's settings (esp32, display, touchscreen)":"Réglages de votre panneau (esp32, display, touchscreen)¦Ajustes de tu panel (esp32, display, touchscreen)¦Настройки панели (esp32, display, touchscreen)¦面板设置（esp32、display、touchscreen）","Copy them from your panel's page on devices.esphome.io.":"Copiez-les depuis la page de votre panneau sur devices.esphome.io.¦Cópialos de la página de tu panel en devices.esphome.io.¦Скопируйте со страницы панели на devices.esphome.io.¦从 devices.esphome.io 上您面板的页面复制。","Then move the cards so they fit.":"Puis déplacez les cartes pour qu'elles tiennent.¦Luego mueve las tarjetas para que quepan.¦Затем переместите карточки, чтобы всё поместилось.¦然后移动卡片使其合适。","Small letters, numbers and dashes, like kitchen-panel.":"Petites lettres, chiffres et tirets, comme kitchen-panel.¦Letras minúsculas, números y guiones, como kitchen-panel.¦Строчные буквы, цифры и дефисы, например kitchen-panel.¦小写字母、数字和连字符，例如 kitchen-panel。","Put it on my panel":"Le mettre sur mon panneau¦Ponerlo en mi panel¦Поместить на мою панель¦放到我的面板上","Update my panel":"Mettre à jour mon panneau¦Actualizar mi panel¦Обновить мою панель¦更新我的面板","Download the file instead":"Télécharger plutôt le fichier¦Descargar el archivo¦Скачать файл¦改为下载文件","On the panel each card becomes a simple button or value. Photos and cameras stay on big screens. Arabic names show in English.":"Sur le panneau, chaque carte devient un simple bouton ou une valeur. Les photos et caméras restent sur les grands écrans. Les noms arabes s'affichent en anglais.¦En el panel cada tarjeta pasa a ser un botón o valor sencillo. Fotos y cámaras quedan en pantallas grandes. Los nombres árabes se muestran en inglés.¦На панели каждая карточка станет простой кнопкой или значением. Фото и камеры остаются на больших экранах. Арабские имена показываются на английском.¦在面板上，每张卡片变成简单的按钮或数值。照片和摄像头保留在大屏上。阿拉伯语名称以英文显示。","Getting ready…":"Préparation…¦Preparando…¦Подготовка…¦正在准备…","ESPHome is needed":"ESPHome est nécessaire¦Se necesita ESPHome¦Нужен ESPHome¦需要 ESPHome","This Home Assistant cannot add apps. Download the file and put it on the panel with ESPHome on your computer.":"Ce Home Assistant ne peut pas ajouter d'applications. Téléchargez le fichier et installez-le sur le panneau avec ESPHome sur votre ordinateur.¦Este Home Assistant no puede añadir apps. Descarga el archivo y ponlo en el panel con ESPHome en tu ordenador.¦Этот Home Assistant не может добавлять приложения. Скачайте файл и загрузите его на панель через ESPHome на компьютере.¦此 Home Assistant 无法添加应用。请下载文件，并在电脑上用 ESPHome 写入面板。","Start the ESPHome app":"Démarrez l'application ESPHome¦Inicia la app ESPHome¦Запустите приложение ESPHome¦启动 ESPHome 应用","First, add the ESPHome app":"Ajoutez d'abord l'application ESPHome¦Primero añade la app ESPHome¦Сначала добавьте приложение ESPHome¦请先添加 ESPHome 应用","It makes the panel's software. Open it and press Start.":"Elle fabrique le logiciel du panneau. Ouvrez-la et appuyez sur Démarrer.¦Crea el software del panel. Ábrela y pulsa Iniciar.¦Оно делает программу панели. Откройте его и нажмите «Запустить».¦它用于制作面板软件。打开并点按“启动”。","It makes the panel's software. Open the app store, install ESPHome and press Start.":"Elle fabrique le logiciel du panneau. Ouvrez la boutique d'applications, installez ESPHome et appuyez sur Démarrer.¦Crea el software del panel. Abre la tienda de apps, instala ESPHome y pulsa Iniciar.¦Оно делает программу панели. Откройте магазин приложений, установите ESPHome и нажмите «Запустить».¦它用于制作面板软件。打开应用商店，安装 ESPHome 并点按“启动”。","Open ESPHome":"Ouvrir ESPHome¦Abrir ESPHome¦Открыть ESPHome¦打开 ESPHome","Get ESPHome":"Obtenir ESPHome¦Obtener ESPHome¦Получить ESPHome¦获取 ESPHome","Done, go on":"C'est fait, continuer¦Hecho, seguir¦Готово, дальше¦完成，继续","Your Wi-Fi":"Votre Wi-Fi¦Tu Wi-Fi¦Ваш Wi-Fi¦您的 Wi-Fi","The panel uses it to talk to Home Assistant.":"Le panneau l'utilise pour parler à Home Assistant.¦El panel lo usa para hablar con Home Assistant.¦Панель использует его для связи с Home Assistant.¦面板用它与 Home Assistant 通信。","Wi-Fi name":"Nom du Wi-Fi¦Nombre del Wi-Fi¦Имя Wi-Fi¦Wi-Fi 名称","Wi-Fi password":"Mot de passe du Wi-Fi¦Contraseña del Wi-Fi¦Пароль Wi-Fi¦Wi-Fi 密码","Next":"Suivant¦Siguiente¦Далее¦下一个","Type your Wi-Fi name.":"Saisissez le nom de votre Wi-Fi.¦Escribe el nombre de tu Wi-Fi.¦Введите имя Wi-Fi.¦请输入 Wi-Fi 名称。","A Wi-Fi password has at least 8 letters.":"Un mot de passe Wi-Fi a au moins 8 caractères.¦Una contraseña de Wi-Fi tiene al menos 8 caracteres.¦В пароле Wi-Fi минимум 8 символов.¦Wi-Fi 密码至少 8 个字符。","Sending it to the panel over Wi-Fi…":"Envoi au panneau par Wi-Fi…¦Enviando al panel por Wi-Fi…¦Отправка на панель по Wi-Fi…¦正在通过 Wi-Fi 发送到面板…","Getting the tools ready (only the first time)…":"Préparation des outils (la première fois seulement)…¦Preparando las herramientas (solo la primera vez)…¦Подготовка инструментов (только в первый раз)…¦正在准备工具（仅首次）…","Making the panel's software…":"Fabrication du logiciel du panneau…¦Creando el software del panel…¦Создание программы панели…¦正在制作面板软件…","Plug the panel into this computer":"Branchez le panneau à cet ordinateur¦Conecta el panel a este ordenador¦Подключите панель к этому компьютеру¦将面板连接到此电脑","Use a USB cable. Then press Connect and pick the panel in the list.":"Utilisez un câble USB. Appuyez ensuite sur Connecter et choisissez le panneau dans la liste.¦Usa un cable USB. Luego pulsa Conectar y elige el panel en la lista.¦Используйте USB-кабель. Затем нажмите «Подключить» и выберите панель в списке.¦使用 USB 线。然后点按“连接”并在列表中选择面板。","Connect":"Connecter¦Conectar¦Подключить¦连接","Use a computer for this step":"Utilisez un ordinateur pour cette étape¦Usa un ordenador para este paso¦Для этого шага нужен компьютер¦此步骤请使用电脑","The first time, the panel needs a USB cable to a computer. Open Home Assistant there in Chrome or Edge, using its https address (like your Home Assistant Cloud link), and press Put it on my panel again.":"La première fois, le panneau a besoin d'un câble USB vers un ordinateur. Ouvrez-y Home Assistant dans Chrome ou Edge, avec son adresse https (comme votre lien Home Assistant Cloud), et appuyez à nouveau sur Le mettre sur mon panneau.¦La primera vez, el panel necesita un cable USB a un ordenador. Abre allí Home Assistant en Chrome o Edge, con su dirección https (como tu enlace de Home Assistant Cloud), y pulsa otra vez Ponerlo en mi panel.¦В первый раз панели нужен USB-кабель к компьютеру. Откройте там Home Assistant в Chrome или Edge по адресу https (например, ссылка Home Assistant Cloud) и снова нажмите «Поместить на мою панель».¦首次使用时，面板需要通过 USB 线连接电脑。在电脑上用 Chrome 或 Edge 以 https 地址（如 Home Assistant Cloud 链接）打开 Home Assistant，然后再次点按“放到我的面板上”。","Download the software":"Télécharger le logiciel¦Descargar el software¦Скачать программу¦下载软件","Putting the software on the panel…":"Installation du logiciel sur le panneau…¦Poniendo el software en el panel…¦Загрузка программы на панель…¦正在将软件写入面板…","Keep the cable in.":"Laissez le câble branché.¦Deja el cable conectado.¦Не отключайте кабель.¦请保持连接线插好。","The panel is starting…":"Le panneau démarre…¦El panel se está iniciando…¦Панель запускается…¦面板正在启动…","It joins your Wi-Fi and Home Assistant. This takes about a minute.":"Il rejoint votre Wi-Fi et Home Assistant. Cela prend environ une minute.¦Se une a tu Wi-Fi y a Home Assistant. Tarda un minuto más o menos.¦Она подключается к Wi-Fi и Home Assistant. Это займёт около минуты.¦它正在加入您的 Wi-Fi 和 Home Assistant，大约需要一分钟。","Your panel is up to date":"Votre panneau est à jour¦Tu panel está al día¦Панель обновлена¦面板已是最新","Your panel is ready":"Votre panneau est prêt¦Tu panel está listo¦Панель готова¦面板已就绪","It restarts with the new screen.":"Il redémarre avec le nouvel écran.¦Se reinicia con la nueva pantalla.¦Она перезапускается с новым экраном.¦它会以新屏幕重启。","It is in Home Assistant, and its buttons work. You can unplug it from the computer and plug it into any USB charger.":"Il est dans Home Assistant et ses boutons fonctionnent. Vous pouvez le débrancher et le mettre sur n'importe quel chargeur USB.¦Está en Home Assistant y sus botones funcionan. Puedes desconectarlo y enchufarlo a cualquier cargador USB.¦Она в Home Assistant, кнопки работают. Можно отключить её от компьютера и подключить к любой USB-зарядке.¦它已在 Home Assistant 中，按钮可用。您可以从电脑拔下，接到任意 USB 充电器。","That did not work":"Cela n'a pas marché¦No ha funcionado¦Не получилось¦未成功","Change the Wi-Fi":"Changer le Wi-Fi¦Cambiar el Wi-Fi¦Сменить Wi-Fi¦更改 Wi-Fi","Try again":"Réessayer¦Reintentar¦Ещё раз¦重试","Your panel's settings are missing":"Il manque les réglages de votre panneau¦Faltan los ajustes de tu panel¦Нет настроек панели¦缺少面板设置","Paste them in the box above first. They need at least the display.":"Collez-les d'abord dans la case ci-dessus. Il faut au moins l'écran (display).¦Pégalos primero en el cuadro de arriba. Necesitan al menos la pantalla (display).¦Сначала вставьте их в поле выше. Нужен хотя бы display.¦请先粘贴到上面的框中。至少需要 display。","Home Assistant needs a restart first":"Home Assistant doit d'abord redémarrer¦Home Assistant necesita reiniciarse antes¦Сначала нужно перезапустить Home Assistant¦需要先重启 Home Assistant","Restart it (Settings › System › Restart), then try again.":"Redémarrez-le (Paramètres › Système › Redémarrer), puis réessayez.¦Reinícialo (Ajustes › Sistema › Reiniciar) y vuelve a intentarlo.¦Перезапустите (Настройки › Система › Перезапуск) и попробуйте снова.¦重启（设置 › 系统 › 重启），然后重试。","The panel could not be reached":"Le panneau est injoignable¦No se pudo contactar con el panel¦Панель недоступна¦无法连接面板","ESPHome stopped":"ESPHome s'est arrêté¦ESPHome se detuvo¦ESPHome остановился¦ESPHome 已停止","The panel's software could not be made":"Impossible de fabriquer le logiciel du panneau¦No se pudo crear el software del panel¦Не удалось создать программу панели¦无法制作面板软件","Check that it is switched on and on your Wi-Fi.":"Vérifiez qu'il est allumé et sur votre Wi-Fi.¦Comprueba que está encendido y en tu Wi-Fi.¦Проверьте, что она включена и в вашем Wi-Fi.¦请检查它已开机并连接到您的 Wi-Fi。","Start the ESPHome app again, then try again.":"Redémarrez l'application ESPHome, puis réessayez.¦Vuelve a iniciar la app ESPHome e inténtalo de nuevo.¦Снова запустите приложение ESPHome и попробуйте ещё раз.¦重新启动 ESPHome 应用，然后重试。","Could not talk to the panel. Unplug it, hold its BOOT button while you plug it back in, then press Connect again.":"Impossible de parler au panneau. Débranchez-le, maintenez son bouton BOOT en le rebranchant, puis appuyez à nouveau sur Connecter.¦No se pudo hablar con el panel. Desconéctalo, mantén su botón BOOT mientras lo conectas y pulsa Conectar otra vez.¦Нет связи с панелью. Отключите её, удерживая кнопку BOOT, подключите снова и нажмите «Подключить».¦无法与面板通信。拔下它，按住 BOOT 按钮再插回，然后再次点按“连接”。","The panel did not show up":"Le panneau n'est pas apparu¦El panel no apareció¦Панель не появилась¦面板未出现","Check the Wi-Fi name and password, and that the panel is near the router.":"Vérifiez le nom et le mot de passe du Wi-Fi, et que le panneau est près du routeur.¦Revisa el nombre y la contraseña del Wi-Fi y que el panel esté cerca del router.¦Проверьте имя и пароль Wi-Fi и что панель рядом с роутером.¦请检查 Wi-Fi 名称和密码，并确保面板靠近路由器。","The first time takes 5 to 20 minutes. You can close this page: it keeps going.":"La première fois prend 5 à 20 minutes. Vous pouvez fermer cette page : cela continue.¦La primera vez tarda de 5 a 20 minutos. Puedes cerrar esta página: sigue solo.¦Первый раз занимает от 5 до 20 минут. Страницу можно закрыть: всё продолжится.¦首次需要 5 到 20 分钟。您可以关闭此页面，进程会继续。","This takes a few minutes. You can close this page: it keeps going.":"Cela prend quelques minutes. Vous pouvez fermer cette page : cela continue.¦Tarda unos minutos. Puedes cerrar esta página: sigue solo.¦Это займёт несколько минут. Страницу можно закрыть: всё продолжится.¦需要几分钟。您可以关闭此页面，进程会继续。","ESP32 panel":"Panneau ESP32¦Panel ESP32¦Панель ESP32¦ESP32 面板","Run this screen on its own on an ESP32 touch panel. Roost Builder makes the panel's ESPHome file, and the ESPHome add-on puts it on the panel.":"Faites fonctionner cet écran seul sur un panneau tactile ESP32. Roost Builder crée le fichier ESPHome du panneau, et le module ESPHome l'installe.¦Ejecuta esta pantalla sola en un panel táctil ESP32. Roost Builder crea el archivo ESPHome y el complemento ESPHome lo pone en el panel.¦Запустите этот экран отдельно на сенсорной панели ESP32. Roost Builder создаст файл ESPHome, а дополнение ESPHome загрузит его.¦在 ESP32 触摸面板上独立运行此屏幕。Roost Builder 生成面板的 ESPHome 文件，由 ESPHome 加载项写入面板。","The panel":"Le panneau¦El panel¦Панель¦面板","Guition 4 inch, square":"Guition 4 pouces, carré¦Guition 4 pulgadas, cuadrado¦Guition 4 дюйма, квадратная¦Guition 4 英寸，方形","Sunton 5 inch, wide":"Sunton 5 pouces, large¦Sunton 5 pulgadas, ancho¦Sunton 5 дюймов, широкая¦Sunton 5 英寸，宽屏","Round 1.28 inch":"Rond 1,28 pouce¦Redondo 1,28 pulgadas¦Круглая 1,28 дюйма¦圆形 1.28 英寸","Any ESP32 panel ESPHome knows":"Tout panneau ESP32 connu d'ESPHome¦Cualquier panel ESP32 que ESPHome conozca¦Любая панель ESP32, известная ESPHome¦ESPHome 支持的任意 ESP32 面板","My own board":"Ma propre carte électronique¦Mi propia placa¦Моя плата¦我自己的开发板","The panel is round":"Le panneau est rond¦El panel es redondo¦Панель круглая¦面板是圆形","Your board's part: esp32, display and touchscreen":"La partie de votre carte : esp32, display et touchscreen¦La parte de tu placa: esp32, display y touchscreen¦Часть вашей платы: esp32, display и touchscreen¦开发板部分：esp32、display 和 touchscreen","Copy it from your board's page on devices.esphome.io. Leave out its wifi, api and lvgl parts: Roost Builder adds those.":"Copiez-la depuis la page de votre carte sur devices.esphome.io. Omettez ses parties wifi, api et lvgl : Roost Builder les ajoute.¦Cópiala de la página de tu placa en devices.esphome.io. Omite wifi, api y lvgl: Roost Builder las añade.¦Скопируйте со страницы платы на devices.esphome.io. Без частей wifi, api и lvgl: их добавит Roost Builder.¦从 devices.esphome.io 上开发板的页面复制。去掉 wifi、api 和 lvgl 部分：Roost Builder 会添加。","The cards are placed the same way on the panel, so it looks best when the screen above is the panel's size.":"Les cartes sont placées de la même façon sur le panneau : le résultat est meilleur si l'écran ci-dessus a sa taille.¦Las tarjetas se colocan igual en el panel, así que queda mejor si la pantalla de arriba tiene su tamaño.¦Карточки на панели расположены так же, поэтому лучше, чтобы экран выше был её размера.¦卡片在面板上的位置相同，因此上方屏幕与面板尺寸一致时效果最佳。","Panel name":"Nom du panneau¦Nombre del panel¦Имя панели¦面板名称","Small letters, numbers and dashes. ESPHome shows the panel with this name.":"Petites lettres, chiffres et tirets. ESPHome affiche le panneau sous ce nom.¦Letras minúsculas, números y guiones. ESPHome muestra el panel con este nombre.¦Строчные буквы, цифры и дефисы. ESPHome покажет панель под этим именем.¦小写字母、数字和连字符。ESPHome 会以此名称显示面板。","Save to ESPHome":"Enregistrer dans ESPHome¦Guardar en ESPHome¦Сохранить в ESPHome¦保存到 ESPHome","Download the file":"Télécharger le fichier¦Descargar el archivo¦Скачать файл¦下载文件","Keep the old one":"Garder l'ancien¦Conservar el anterior¦Оставить старый¦保留旧的","Replace it":"Le remplacer¦Reemplazarlo¦Заменить¦替换","Putting it on the panel":"L'installer sur le panneau¦Ponerlo en el panel¦Загрузка на панель¦写入面板","1. Open the ESPHome add-on. Your panel is in its list.":"1. Ouvrez le module ESPHome. Votre panneau est dans sa liste.¦1. Abre el complemento ESPHome. Tu panel está en su lista.¦1. Откройте дополнение ESPHome. Ваша панель в списке.¦1. 打开 ESPHome 加载项。您的面板在列表中。","2. The first time, plug the panel into your computer with a USB cable, press Install and choose \"Plug into this computer\". After that, changes go over Wi-Fi.":"2. La première fois, branchez le panneau à votre ordinateur en USB, appuyez sur Install et choisissez « Plug into this computer ». Ensuite, les changements passent par le Wi-Fi.¦2. La primera vez, conecta el panel al ordenador por USB, pulsa Install y elige “Plug into this computer”. Después, los cambios van por Wi-Fi.¦2. В первый раз подключите панель к компьютеру по USB, нажмите Install и выберите «Plug into this computer». Дальше изменения идут по Wi-Fi.¦2. 首次使用时用 USB 线将面板连接电脑，点按 Install 并选择“Plug into this computer”。之后的更改通过 Wi-Fi 进行。","3. When Home Assistant finds the panel, add it. Then in its settings turn on \"Allow the device to perform Home Assistant actions\", so its buttons work.":"3. Quand Home Assistant trouve le panneau, ajoutez-le. Puis, dans ses réglages, activez « Autoriser l'appareil à effectuer des actions Home Assistant » pour que ses boutons marchent.¦3. Cuando Home Assistant encuentre el panel, añádelo. Luego, en sus ajustes, activa “Permitir que el dispositivo realice acciones de Home Assistant” para que funcionen sus botones.¦3. Когда Home Assistant найдёт панель, добавьте её. Затем в её настройках включите «Разрешить устройству выполнять действия Home Assistant», чтобы кнопки работали.¦3. Home Assistant 发现面板后将其添加。然后在其设置中开启“允许设备执行 Home Assistant 动作”，按钮才能工作。","On the panel each card becomes a simple tile for its device: tap to switch, + and − for the AC, buttons for curtains and music. Photos, cameras and maps stay on bigger screens. Names in Arabic show in English, from the device's own name.":"Sur le panneau, chaque carte devient une simple tuile : toucher pour basculer, + et − pour la clim, des boutons pour les rideaux et la musique. Photos, caméras et plans restent sur les grands écrans. Les noms arabes s'affichent en anglais, d'après le nom de l'appareil.¦En el panel cada tarjeta pasa a ser un mosaico sencillo: toca para cambiar, + y − para el aire, botones para cortinas y música. Fotos, cámaras y mapas quedan en pantallas grandes. Los nombres árabes se muestran en inglés, según el nombre del dispositivo.¦На панели каждая карточка станет простой плиткой: нажмите — переключить, + и − для кондиционера, кнопки для штор и музыки. Фото, камеры и карты остаются на больших экранах. Арабские имена показываются на английском, по имени устройства.¦在面板上，每张卡片变成简单磁贴：点按切换，空调用 + 和 −，窗帘和音乐有按钮。照片、摄像头和地图保留在大屏上。阿拉伯语名称按设备名称以英文显示。","Paste your board's part first: it needs at least its display.":"Collez d'abord la partie de votre carte : il faut au moins son écran.¦Pega primero la parte de tu placa: necesita al menos su pantalla.¦Сначала вставьте часть вашей платы: нужен хотя бы display.¦请先粘贴开发板部分：至少需要 display。","Home Assistant needs a restart first, then try again. Or download the file.":"Home Assistant doit d'abord redémarrer, puis réessayez. Ou téléchargez le fichier.¦Home Assistant necesita reiniciarse antes; luego inténtalo de nuevo. O descarga el archivo.¦Сначала перезапустите Home Assistant и попробуйте снова. Или скачайте файл.¦需要先重启 Home Assistant 再重试，或下载文件。","Round screen: keep everything inside the circle":"Écran rond : garder tout dans le cercle¦Pantalla redonda: mantener todo dentro del círculo¦Круглый экран: держать всё внутри круга¦圆形屏幕：所有内容保持在圆内","This screen is round.":"Cet écran est rond.¦Esta pantalla es redonda.¦Этот экран круглый.¦此屏幕为圆形。","Pick a round screen at the top, or turn this on.":"Choisissez un écran rond en haut, ou activez ceci.¦Elige arriba una pantalla redonda o activa esto.¦Выберите круглый экран сверху или включите это.¦在顶部选择圆形屏幕，或开启此项。","Round ESP32 screen 240 × 240":"Écran rond ESP32 240 × 240¦Pantalla redonda ESP32 240 × 240¦Круглый экран ESP32 240 × 240¦圆形 ESP32 屏幕 240 × 240","Round screen 360 × 360":"Écran rond 360 × 360¦Pantalla redonda 360 × 360¦Круглый экран 360 × 360¦圆形屏幕 360 × 360","Round screen 466 × 466":"Écran rond 466 × 466¦Pantalla redonda 466 × 466¦Круглый экран 466 × 466¦圆形屏幕 466 × 466","Round ESP32 screen 480 × 480":"Écran rond ESP32 480 × 480¦Pantalla redonda ESP32 480 × 480¦Круглый экран ESP32 480 × 480¦圆形 ESP32 屏幕 480 × 480","If a card is too tall":"Si une carte est trop haute¦Si una tarjeta es demasiado alta¦Если карточка слишком высокая¦如果卡片太高","Automatic":"Automatique¦Automático¦Автоматически¦自动","Shrink it":"La réduire¦Encogerla¦Уменьшить¦缩小","Scroll inside":"Défiler à l'intérieur¦Desplazar dentro¦Прокручивать внутри¦在内部滚动","Tall cards shrink to fit.":"Les cartes hautes rétrécissent pour tenir.¦Las tarjetas altas se encogen para caber.¦Высокие карточки уменьшаются.¦高卡片会缩小以适应。","A tall card scrolls inside its box.":"Une carte haute défile dans sa case.¦Una tarjeta alta se desplaza dentro de su caja.¦Высокая карточка прокручивается в своей рамке.¦高卡片在框内滚动。","When the cards scroll":"Quand les cartes défilent¦Cuando las tarjetas se desplazan¦Когда карточки прокручиваются¦卡片滚动时","Fixed, cards stop above it":"Fixe, les cartes s'arrêtent au-dessus¦Fija, las tarjetas paran encima¦Закреплена, карточки останавливаются над ней¦固定，卡片停在其上方","Floats over the cards":"Flotte sur les cartes¦Flota sobre las tarjetas¦Парит над карточками¦悬浮在卡片上方","Cards slide under the bar, like a phone app.":"Les cartes glissent sous la barre, comme dans une appli de téléphone.¦Las tarjetas pasan bajo la barra, como en una app del móvil.¦Карточки уходят под панель, как в приложении.¦卡片在栏下滑过，如手机应用。","The bar never covers a card.":"La barre ne couvre jamais une carte.¦La barra nunca tapa una tarjeta.¦Панель никогда не закрывает карточку.¦栏绝不会遮挡卡片。","Make the panel bigger or smaller":"Agrandir ou réduire le panneau¦Agrandar o reducir el panel¦Увеличить или уменьшить панель¦放大或缩小面板","Screen saver":"Écran de veille¦Salvapantallas¦Заставка¦屏保","Shows a big clock when nobody touches the screen. A touch brings the cards back.":"Affiche une grande horloge quand personne ne touche l'écran. Un toucher ramène les cartes.¦Muestra un reloj grande cuando nadie toca la pantalla. Un toque devuelve las tarjetas.¦Показывает большие часы, когда экран не трогают. Нажатие возвращает карточки.¦无人触碰时显示大时钟。触碰即可恢复卡片。","2 min":"2 min¦2 min¦2 мин¦2 分钟","5 min":"5 min¦5 min¦5 мин¦5 分钟","10 min":"10 min¦10 min¦10 мин¦10 分钟","30 min":"30 min¦30 min¦30 мин¦30 分钟","Look":"Aspect¦Aspecto¦Вид¦外观","Clock":"Horloge¦Reloj¦Часы¦时钟","Clock on photos":"Horloge sur photos¦Reloj sobre fotos¦Часы на фото¦照片上的时钟","Photos (one address per line)":"Photos (une adresse par ligne)¦Fotos (una dirección por línea)¦Фото (по адресу в строке)¦照片（每行一个地址）","They change every 30 seconds.":"Elles changent toutes les 30 secondes.¦Cambian cada 30 segundos.¦Меняются каждые 30 секунд.¦每 30 秒切换。","When it shows":"Quand l'afficher¦Cuándo se muestra¦Когда показывать¦何时显示","Always":"Toujours¦Siempre¦Всегда¦始终","At some hours":"À certaines heures¦A ciertas horas¦В определённые часы¦在某些时段","For some people":"Pour certaines personnes¦Para algunas personas¦Для некоторых людей¦对某些人","When a device is…":"Quand un appareil est…¦Cuando un dispositivo está…¦Когда устройство…¦当设备…","Across midnight works too.":"Passer minuit fonctionne aussi.¦También funciona pasando la medianoche.¦Через полночь тоже работает.¦跨越午夜也可以。","No people with a sign-in yet.":"Aucune personne avec un compte pour l'instant.¦Aún no hay personas con cuenta.¦Пока нет людей со входом.¦还没有可登录的人员。","It shows when one of them is signed in.":"S'affiche quand l'une d'elles est connectée.¦Se muestra cuando una de ellas ha iniciado sesión.¦Видна, когда вошёл один из них.¦其中一人登录时显示。","Device":"Appareil¦Dispositivo¦Устройство¦设备","Is":"Est¦Es¦Равно¦是","Is not":"N'est pas¦No es¦Не равно¦不是","Here in the builder it always shows, with a clock badge.":"Ici, dans l'éditeur, elle s'affiche toujours, avec une petite horloge.¦Aquí en el editor siempre se muestra, con un reloj pequeño.¦Здесь, в редакторе, она видна всегда, со значком часов.¦在构建器中始终显示，并带有时钟徽标。","Ready-made":"Tout prêt¦Ya hechas¦Готовые¦现成","Made for you":"Faits pour vous¦Hechas para ti¦Для вас¦为您制作","From my rooms":"À partir de mes pièces¦Desde mis habitaciones¦Из моих комнат¦来自我的房间","From a file":"À partir d'un fichier¦Desde un archivo¦Из файла¦来自文件","Copy a dashboard":"Copier un tableau de bord¦Copiar un panel¦Скопировать панель¦复制仪表板","Home overview":"Vue de la maison¦Resumen de la casa¦Обзор дома¦家庭概览","Kitchen":"Cuisine¦Cocina¦Кухня¦厨房","Entrance":"Entrée¦Entrada¦Прихожая¦玄关","Bedroom":"Chambre¦Dormitorio¦Спальня¦卧室","Majlis":"Majlis¦Majlis¦Маджлис¦马吉利斯客厅","Its cards use your own devices, from the room with that name when you have one. You can change anything in the builder.":"Ses cartes utilisent vos appareils, ceux de la pièce du même nom si vous en avez une. Vous pouvez tout modifier dans l'éditeur.¦Sus tarjetas usan tus dispositivos, los de la habitación con ese nombre si la tienes. Puedes cambiarlo todo en el editor.¦Карточки используют ваши устройства из комнаты с этим именем, если она есть. В редакторе можно изменить всё.¦卡片使用您自己的设备，若有同名房间则取自该房间。您可以在构建器中更改任何内容。","Pick the rooms. Each gets half the screen: the room, its switches, and its AC, curtain or TV. Two rooms a page.":"Choisissez les pièces. Chacune prend la moitié de l'écran : la pièce, ses interrupteurs et sa clim, son rideau ou sa télé. Deux pièces par page.¦Elige las habitaciones. Cada una ocupa media pantalla: la habitación, sus interruptores y su aire, cortina o TV. Dos por página.¦Выберите комнаты. Каждая займёт полэкрана: комната, выключатели и кондиционер, штора или ТВ. По две на странице.¦选择房间。每个占半屏：房间、开关以及空调、窗帘或电视。每页两个房间。","No rooms (areas) in Home Assistant yet.":"Pas encore de pièces (zones) dans Home Assistant.¦Aún no hay habitaciones (áreas) en Home Assistant.¦В Home Assistant пока нет комнат (зон).¦Home Assistant 中还没有房间（区域）。","The file":"Le fichier¦El archivo¦Файл¦文件","Making your screen…":"Création de votre écran…¦Creando tu pantalla…¦Создание экрана…¦正在制作屏幕…","Save it as a file, to keep or share":"L'enregistrer dans un fichier, à garder ou à partager¦Guardarla como archivo, para conservar o compartir¦Сохранить в файл, чтобы хранить или делиться¦保存为文件，以便保留或分享","Pick at least one room.":"Choisissez au moins une pièce.¦Elige al menos una habitación.¦Выберите хотя бы одну комнату.¦请至少选择一个房间。","Choose a Roost Builder screen file.":"Choisissez un fichier d'écran Roost Builder.¦Elige un archivo de pantalla de Roost Builder.¦Выберите файл экрана Roost Builder.¦请选择 Roost Builder 屏幕文件。","This is not a Roost Builder screen file.":"Ce n'est pas un fichier d'écran Roost Builder.¦Este no es un archivo de pantalla de Roost Builder.¦Это не файл экрана Roost Builder.¦这不是 Roost Builder 屏幕文件。","Move or copy":"Déplacer ou copier¦Mover o copiar¦Переместить или скопировать¦移动或复制","Move it to":"Déplacer vers¦Mover a¦Переместить на¦移动到","Choose a page":"Choisir une page¦Elegir una página¦Выбрать страницу¦选择页面","A new page":"Une nouvelle page¦Una página nueva¦Новая страница¦新页面","Copy it to another screen":"Copier vers un autre écran¦Copiar a otra pantalla¦Скопировать на другой экран¦复制到其他屏幕","Choose a screen":"Choisir un écran¦Elegir una pantalla¦Выбрать экран¦选择屏幕","No other screens yet":"Pas encore d'autres écrans¦Aún no hay otras pantallas¦Других экранов пока нет¦还没有其他屏幕","Finding your screens…":"Recherche de vos écrans…¦Buscando tus pantallas…¦Поиск ваших экранов…¦正在查找您的屏幕…","Make it from portrait":"Le faire à partir du portrait¦Hacerla a partir de la vertical¦Сделать из вертикального¦由竖屏生成","Make it from landscape":"Le faire à partir du paysage¦Hacerla a partir de la horizontal¦Сделать из горизонтального¦由横屏生成","This tall screen is empty":"Cet écran haut est vide¦Esta pantalla vertical está vacía¦Этот вертикальный экран пуст¦此竖屏为空","This wide screen is empty":"Cet écran large est vide¦Esta pantalla ancha está vacía¦Этот широкий экран пуст¦此宽屏为空","Your cards are laid out for you. You can change anything after.":"Vos cartes sont disposées pour vous. Vous pouvez tout modifier ensuite.¦Tus tarjetas se colocan solas. Después puedes cambiarlo todo.¦Карточки расставлены за вас. Потом всё можно изменить.¦卡片已为您排好，之后可随意更改。","Go back":"Revenir¦Volver¦Назад¦返回","Save anyway":"Enregistrer quand même¦Guardar de todos modos¦Всё равно сохранить¦仍然保存","On the wall they would ask you to choose one. Tap a card to fix it, or save anyway.":"Au mur, elles vous demanderaient d'en choisir un. Touchez une carte pour corriger, ou enregistrez quand même.¦En la pared te pedirían elegir uno. Toca una tarjeta para arreglarla o guarda igualmente.¦На стене они попросят выбрать устройство. Нажмите на карточку, чтобы исправить, или сохраните так.¦挂墙后它们会要求您选择。点按卡片修复，或直接保存。","1 card still needs a device":"1 carte a encore besoin d'un appareil¦1 tarjeta aún necesita un dispositivo¦1 карточке ещё нужно устройство¦还有 1 张卡片需要设备","Lock it in place":"La verrouiller en place¦Bloquearla en su sitio¦Закрепить на месте¦锁定位置","Arrange the cards":"Ranger les cartes¦Ordenar las tarjetas¦Расставить карточки¦排列卡片","Colour of the chosen button":"Couleur du bouton choisi¦Color del botón elegido¦Цвет выбранной кнопки¦所选按钮的颜色","Selected purple":"Violet du choix¦Morado de selección¦Фиолетовый выбранного¦选中紫色","My own colours":"Mes propres couleurs¦Mis propios colores¦Мои цвета¦我的颜色","Light or dark":"Clair ou sombre¦Claro u oscuro¦Светлый или тёмный¦浅色或深色","The light's own colour":"La couleur de la lumière¦El color propio de la luz¦Цвет самой лампы¦灯自身的颜色","Amber":"Ambre¦Ámbar¦Янтарный¦琥珀色","Blue":"Bleu¦Azul¦Синий¦蓝色","Coral":"Corail¦Coral¦Коралловый¦珊瑚色","Green":"Vert¦Verde¦Зелёный¦绿色","Pink":"Rose¦Rosa¦Розовый¦粉色","Purple":"Violet¦Morado¦Фиолетовый¦紫色","Slate":"Ardoise¦Pizarra¦Сланцевый¦石板灰","Teal":"Bleu canard¦Verde azulado¦Бирюзовый¦蓝绿色","Real copy":"Copie fidèle¦Copia real¦Точная копия¦真实副本","Tablet copy":"Copie pour tablette¦Copia para tableta¦Копия для планшета¦平板副本","Roost Builder":"Roost Builder¦Roost Builder¦Roost Builder¦Roost Builder","Undo":"Annuler¦Deshacer¦Отменить¦撤销","Redo":"Rétablir¦Rehacer¦Повторить¦重做","Cancel":"Annuler¦Cancelar¦Отмена¦取消","Save":"Enregistrer¦Guardar¦Сохранить¦保存","Cancel: leave without saving":"Annuler : quitter sans enregistrer¦Cancelar: salir sin guardar¦Отмена: выйти без сохранения¦取消：不保存离开","Landscape":"Paysage¦Horizontal¦Горизонтально¦横屏","Portrait":"Portrait¦Vertical¦Вертикально¦竖屏","Landscape: the screen is wide":"Paysage : l'écran est large¦Horizontal: la pantalla es ancha¦Горизонтально: экран широкий¦横屏：屏幕较宽","Portrait: the screen is tall":"Portrait : l'écran est haut¦Vertical: la pantalla es alta¦Вертикально: экран высокий¦竖屏：屏幕较高","Rotate: make the other direction from this one":"Pivoter : créer l'autre sens à partir de celui-ci¦Girar: crear la otra orientación desde esta¦Повернуть: сделать другую ориентацию из этой¦旋转：由此方向生成另一方向","Screen direction":"Sens de l'écran¦Orientación de la pantalla¦Ориентация экрана¦屏幕方向","Arrange":"Ranger¦Ordenar¦Расставить¦排列","Arrange…":"Ranger…¦Ordenar…¦Расставить…¦排列…","Half + half":"Moitié + moitié¦Mitad + mitad¦Пополам¦一半 + 一半","Add a page":"Ajouter une page¦Añadir una página¦Добавить страницу¦添加页面","Delete this page":"Supprimer cette page¦Eliminar esta página¦Удалить страницу¦删除此页面","Tap again to delete this page":"Touchez encore pour supprimer cette page¦Toca otra vez para eliminar esta página¦Нажмите ещё раз, чтобы удалить страницу¦再点一次删除此页面","Pages":"Pages¦Páginas¦Страницы¦页面","Tap a card to change it, or drag one in from the list.":"Touchez une carte pour la modifier, ou glissez-en une depuis la liste.¦Toca una tarjeta para cambiarla o arrastra una de la lista.¦Нажмите на карточку, чтобы изменить, или перетащите из списка.¦点按卡片更改，或从列表拖入。","Drag to move it · pull the yellow corner to resize it.":"Glissez pour déplacer · tirez le coin jaune pour redimensionner.¦Arrastra para mover · tira de la esquina amarilla para cambiar el tamaño.¦Тяните, чтобы переместить · жёлтый угол — размер.¦拖动移动 · 拉黄色角调整大小。","Drag the bar to a corner, a side or the middle.":"Glissez la barre dans un coin, sur un côté ou au milieu.¦Arrastra la barra a una esquina, un lado o el centro.¦Перетащите панель в угол, к стороне или в середину.¦将栏拖到角落、侧边或中间。","Ctrl or Shift and tap to choose more cards.":"Ctrl ou Maj et toucher pour choisir plusieurs cartes.¦Ctrl o Mayús y toca para elegir más tarjetas.¦Ctrl или Shift и нажатие — выбрать ещё карточки.¦按住 Ctrl 或 Shift 点按可选择更多卡片。","add":"ajouter¦añadir¦добавить¦添加","remove":"retirer¦quitar¦убрать¦移除","let go":"désélectionner¦soltar¦отпустить¦取消选择","choose several":"en choisir plusieurs¦elegir varias¦выбрать несколько¦选择多个","Select card":"Sélectionner la carte¦Seleccionar tarjeta¦Выбрать карточку¦选择卡片","Resize":"Redimensionner¦Cambiar tamaño¦Изменить размер¦调整大小","Cards":"Cartes¦Tarjetas¦Карточки¦卡片","Background":"Arrière-plan¦Fondo¦Фон¦背景","Screen":"Écran¦Pantalla¦Экран¦屏幕","Search cards":"Rechercher des cartes¦Buscar tarjetas¦Поиск карточек¦搜索卡片","No card with that name.":"Aucune carte de ce nom.¦Ninguna tarjeta con ese nombre.¦Нет карточки с таким именем.¦没有该名称的卡片。","Finding your cards…":"Recherche de vos cartes…¦Buscando sus tarjetas…¦Поиск ваших карточек…¦正在查找您的卡片…","Drag a card onto the screen, or tap it to add it.":"Glissez une carte sur l'écran, ou touchez-la pour l'ajouter.¦Arrastra una tarjeta a la pantalla o tócala para añadirla.¦Перетащите карточку на экран или нажмите, чтобы добавить.¦将卡片拖到屏幕上，或点按添加。","Drag a card from the list onto the screen, or tap it.":"Glissez une carte de la liste sur l'écran, ou touchez-la.¦Arrastra una tarjeta de la lista a la pantalla o tócala.¦Перетащите карточку из списка на экран или нажмите.¦从列表将卡片拖到屏幕，或点按它。","This card shows only when it is needed":"Cette carte ne s'affiche que quand il le faut¦Esta tarjeta solo se muestra cuando hace falta¦Эта карточка видна только при необходимости¦此卡片仅在需要时显示","This card could not be shown":"Cette carte n'a pas pu s'afficher¦No se pudo mostrar esta tarjeta¦Не удалось показать карточку¦无法显示此卡片","Back to all cards":"Retour à toutes les cartes¦Volver a todas las tarjetas¦Назад ко всем карточкам¦返回所有卡片","Show it on":"L'afficher sur¦Mostrarla en¦Показывать на¦显示在","Wide screen (landscape)":"Écran large (paysage)¦Pantalla ancha (horizontal)¦Широкий экран (горизонтально)¦宽屏（横向）","Tall screen (portrait)":"Écran haut (portrait)¦Pantalla alta (vertical)¦Высокий экран (вертикально)¦竖屏（纵向）","Shown":"Affichée¦Visible¦Показана¦已显示","Hidden":"Masqué¦Oculto¦Скрыто¦隐藏","On":"Allumé¦Encendido¦Включено¦开","Off":"Éteint¦Apagado¦Выключено¦关","Keep its own height (don't stretch)":"Garder sa propre hauteur (ne pas étirer)¦Mantener su altura (sin estirar)¦Сохранять свою высоту (не растягивать)¦保持自身高度（不拉伸）","Size":"Taille¦Tamaño¦Размер¦大小","Smaller":"Plus petit¦Más pequeño¦Меньше¦更小","Bigger":"Plus grand¦Más grande¦Больше¦更大","Grow into the empty space":"S'étendre dans l'espace vide¦Crecer en el espacio vacío¦Занять пустое место¦扩展到空白处","Card settings":"Réglages de la carte¦Ajustes de la tarjeta¦Настройки карточки¦卡片设置","Duplicate":"Dupliquer¦Duplicar¦Дублировать¦复制","Remove from landscape only":"Retirer du paysage seulement¦Quitar solo de la horizontal¦Убрать только из горизонтального¦仅从横屏移除","Remove from portrait only":"Retirer du portrait seulement¦Quitar solo de la vertical¦Убрать только из вертикального¦仅从竖屏移除","Delete the card":"Supprimer la carte¦Eliminar la tarjeta¦Удалить карточку¦删除卡片","No settings":"Aucun réglage¦Sin ajustes¦Нет настроек¦没有设置","This card has no settings form. You can still change it later from Home Assistant's own editor.":"Cette carte n'a pas de formulaire de réglages. Vous pourrez la modifier plus tard dans l'éditeur de Home Assistant.¦Esta tarjeta no tiene formulario de ajustes. Puedes cambiarla después en el editor de Home Assistant.¦У карточки нет формы настроек. Её можно изменить позже в редакторе Home Assistant.¦此卡片没有设置表单。您稍后仍可在 Home Assistant 自带编辑器中更改。","Float over the cards":"Flotter sur les cartes¦Flotar sobre las tarjetas¦Парить над карточками¦悬浮在卡片上方","It sits on top of the cards. Drag it, or pick a spot.":"Elle est posée sur les cartes. Glissez-la ou choisissez un endroit.¦Está encima de las tarjetas. Arrástrala o elige un sitio.¦Она поверх карточек. Перетащите или выберите место.¦它位于卡片之上。拖动或选择一个位置。","It takes a place like a card.":"Elle prend une place comme une carte.¦Ocupa un sitio como una tarjeta.¦Занимает место, как карточка.¦它像卡片一样占位。","Where it floats":"Où elle flotte¦Dónde flota¦Где парит¦悬浮位置","Show it on every page":"L'afficher sur toutes les pages¦Mostrarla en todas las páginas¦Показывать на всех страницах¦在每页显示","Top left":"En haut à gauche¦Arriba a la izquierda¦Вверху слева¦左上","Top":"En haut¦Arriba¦Сверху¦顶部","Top right":"En haut à droite¦Arriba a la derecha¦Вверху справа¦右上","Left":"Gauche¦Izquierda¦Слева¦左侧","Middle":"Milieu¦Centro¦Середина¦中间","Right":"Droite¦Derecha¦Справа¦右侧","Bottom left":"En bas à gauche¦Abajo a la izquierda¦Внизу слева¦左下","Bottom":"Bas¦Abajo¦Низ¦底部","Bottom right":"En bas à droite¦Abajo a la derecha¦Внизу справа¦右下","Left: a rail down the side.":"Gauche : une barre sur le côté.¦Izquierda: una barra al lado.¦Слева: панель сбоку.¦左侧：侧边栏。","Right: a rail down the side.":"Droite : une barre sur le côté.¦Derecha: una barra al lado.¦Справа: панель сбоку.¦右侧：侧边栏。","Move up":"Monter¦Subir¦Вверх¦上移","Move down":"Descendre¦Bajar¦Вниз¦下移","Take it out":"La sortir¦Sacarla¦Вынуть¦取出","Take it out of the group":"La sortir du groupe¦Sacarla del grupo¦Вынуть из группы¦从组中取出","Split into separate cards":"Séparer en cartes¦Separar en tarjetas¦Разделить на карточки¦拆分为单独卡片","Stretch the cards to fill the group":"Étirer les cartes pour remplir le groupe¦Estirar las tarjetas para llenar el grupo¦Растянуть карточки на всю группу¦拉伸卡片填满组","Cards share the space equally.":"Les cartes se partagent l'espace à égalité.¦Las tarjetas comparten el espacio por igual.¦Карточки делят место поровну.¦卡片平分空间。","Each card keeps its own height.":"Chaque carte garde sa hauteur.¦Cada tarjeta mantiene su altura.¦Каждая карточка сохраняет свою высоту.¦每张卡片保持自身高度。","Move its cards out of it":"En sortir ses cartes¦Sacar sus tarjetas¦Вынуть её карточки¦移出其中的卡片","Join them: they move and resize together.":"Les réunir : elles se déplacent et se redimensionnent ensemble.¦Unirlas: se mueven y cambian de tamaño juntas.¦Объединить: двигаются и меняют размер вместе.¦组合：一起移动和调整大小。","To pick more cards, hold Ctrl or Shift and tap them.":"Pour choisir plus de cartes, maintenez Ctrl ou Maj et touchez-les.¦Para elegir más tarjetas, mantén Ctrl o Mayús y tócalas.¦Чтобы выбрать ещё карточки, удерживайте Ctrl или Shift и нажимайте.¦要选择更多卡片，请按住 Ctrl 或 Shift 点按。","Keep in one row":"Garder sur une rangée¦Mantener en una fila¦В один ряд¦排成一行","Keep in one column":"Garder dans une colonne¦Mantener en una columna¦В одну колонку¦排成一列","Keep in a grid":"Garder dans une grille¦Mantener en cuadrícula¦Сеткой¦排成网格","Keep in one swipe card":"Garder dans une carte à glisser¦Mantener en una tarjeta deslizante¦В одной листаемой карточке¦放入一张滑动卡片","Grid: rows and columns. Swipe card: one at a time, swipe for the next.":"Grille : rangées et colonnes. Carte à glisser : une à la fois, glissez pour la suivante.¦Cuadrícula: filas y columnas. Tarjeta deslizante: una cada vez, desliza para la siguiente.¦Сетка: ряды и колонки. Листаемая: по одной, смахните к следующей.¦网格：行和列。滑动卡片：一次一张，滑动到下一张。","Unselect":"Désélectionner¦Quitar selección¦Снять выделение¦取消选择","Delete this card":"Supprimer cette carte¦Eliminar esta tarjeta¦Удалить эту карточку¦删除此卡片","What is behind the cards.":"Ce qu'il y a derrière les cartes.¦Lo que hay detrás de las tarjetas.¦Что позади карточек.¦卡片背后的内容。","Home Assistant's":"Celui de Home Assistant¦El de Home Assistant¦Как в Home Assistant¦Home Assistant 的","One colour":"Une couleur¦Un color¦Один цвет¦单色","A picture":"Une image¦Una imagen¦Изображение¦图片","Night sky":"Ciel de nuit¦Cielo nocturno¦Ночное небо¦夜空","Dusk":"Crépuscule¦Anochecer¦Сумерки¦黄昏","Evening drive":"Route du soir¦Paseo al atardecer¦Вечерняя дорога¦夜幕驾驶","Car-style kiosk":"Borne façon voiture¦Quiosco estilo coche¦Экран в стиле авто¦车机风格屏","Wide car-style kiosk":"Borne façon voiture large¦Quiosco estilo coche ancho¦Широкий экран в стиле авто¦宽屏车机风格","Ocean":"Océan¦Océano¦Океан¦海洋","Forest":"Forêt¦Bosque¦Лес¦森林","Sand":"Sable¦Arena¦Песочный¦沙色","Cloud":"Nuage¦Nube¦Облако¦云","Darker":"Plus sombre¦Más oscuro¦Темнее¦更暗","How dark":"Niveau d'obscurité¦Cuánto oscurecer¦Насколько темно¦暗度","Blur":"Flou¦Desenfoque¦Размытие¦模糊","Colour":"Couleur¦Color¦Цвет¦颜色","Picture address":"Adresse de l'image¦Dirección de la imagen¦Адрес изображения¦图片地址","/local/wall.jpg or https://…":"/local/wall.jpg ou https://…¦/local/wall.jpg o https://…¦/local/wall.jpg или https://…¦/local/wall.jpg 或 https://…","Grid":"Grille¦Cuadrícula¦Сетка¦网格","Simple · 12 × 8":"Simple · 12 × 8¦Sencilla · 12 × 8¦Простая · 12 × 8¦简单 · 12 × 8","Fine · 24 × 16":"Fine · 24 × 16¦Fina · 24 × 16¦Мелкая · 24 × 16¦精细 · 24 × 16","Fine is for small strips and rows of buttons. Cards stay where they are.":"Fine sert aux petites bandes et aux rangées de boutons. Les cartes restent en place.¦Fina es para tiras pequeñas y filas de botones. Las tarjetas se quedan donde están.¦Мелкая — для узких полос и рядов кнопок. Карточки остаются на месте.¦精细适合小条和按钮行。卡片位置不变。","Page marker":"Repère de page¦Marcador de página¦Указатель страницы¦页面标记","Dots":"Points¦Puntos¦Точки¦圆点","Lines":"Traits¦Líneas¦Линии¦线条","Numbers":"Chiffres¦Números¦Числа¦数字","None":"Aucun¦Ninguno¦Нет¦无","Fit to the screen: nothing scrolls, a card too tall for its space gets smaller":"Adapter à l'écran : rien ne défile, une carte trop haute rétrécit¦Ajustar a la pantalla: nada se desplaza, una tarjeta demasiado alta se encoge¦По экрану: без прокрутки, слишком высокая карточка уменьшается¦适应屏幕：不滚动，过高的卡片会缩小","Every card is shown whole in its space.":"Chaque carte s'affiche entière dans son espace.¦Cada tarjeta se muestra entera en su espacio.¦Каждая карточка видна целиком.¦每张卡片完整显示在其空间内。","A card taller than its space scrolls inside it.":"Une carte plus haute que son espace défile à l'intérieur.¦Una tarjeta más alta que su espacio se desplaza dentro.¦Карточка выше своего места прокручивается внутри.¦高于其空间的卡片在内部滚动。","Space between cards":"Espace entre les cartes¦Espacio entre tarjetas¦Расстояние между карточками¦卡片间距","Wall screen: hide Home Assistant's bars":"Écran mural : masquer les barres de Home Assistant¦Pantalla de pared: ocultar las barras de Home Assistant¦Настенный экран: скрыть панели Home Assistant¦墙面屏：隐藏 Home Assistant 的栏","They come back when you edit.":"Elles reviennent pendant la modification.¦Vuelven al editar.¦Они возвращаются при редактировании.¦编辑时会恢复。","To bring them back, tap the full screen button.":"Pour les réafficher, touchez le bouton plein écran.¦Para recuperarlas, toca el botón de pantalla completa.¦Чтобы вернуть, нажмите кнопку полного экрана.¦点按全屏按钮即可恢复。","A small button brings them back. Where should it go?":"Un petit bouton les ramène. Où le mettre ?¦Un botón pequeño las devuelve. ¿Dónde va?¦Их вернёт маленькая кнопка. Где её поставить?¦小按钮可恢复它们。放在哪里？","Exit button":"Bouton de sortie¦Botón de salida¦Кнопка выхода¦退出按钮","Dim the screen at night":"Assombrir l'écran la nuit¦Atenuar la pantalla de noche¦Затемнять экран ночью¦夜间调暗屏幕","From":"De¦Desde¦С¦从","Until":"À¦Hasta¦До¦到","Touch it to light it up for 30 seconds.":"Touchez-le pour l'éclairer 30 secondes.¦Tócala para iluminarla 30 segundos.¦Нажмите, чтобы осветить на 30 секунд.¦触碰可点亮 30 秒。","Even grid":"Grille régulière¦Cuadrícula uniforme¦Ровная сетка¦均匀网格","Tablet":"Tablette¦Tableta¦Планшет¦平板","Phone":"Téléphone¦Teléfono¦Телефон¦手机","My own size":"Ma propre taille¦Mi propio tamaño¦Свой размер¦自定义尺寸","Width":"Largeur¦Ancho¦Ширина¦宽度","Height":"Hauteur¦Alto¦Высота¦高度","Make a wall screen by dragging cards onto it. Each screen is its own dashboard in the sidebar: open it on the tablet, Echo Show or wall panel it is for.":"Créez un écran mural en y glissant des cartes. Chaque écran est un tableau de bord dans la barre latérale : ouvrez-le sur la tablette, l'Echo Show ou le panneau prévu.¦Crea una pantalla de pared arrastrando tarjetas. Cada pantalla es un panel en la barra lateral: ábrelo en la tableta, Echo Show o panel de pared.¦Создайте настенный экран, перетаскивая карточки. Каждый экран — отдельная панель сбоку: откройте её на планшете, Echo Show или настенной панели.¦将卡片拖上去即可制作墙面屏。每个屏幕都是侧边栏中的独立仪表板：在对应的平板、Echo Show 或墙面屏上打开。","New dashboard":"Nouveau tableau de bord¦Nuevo panel¦Новая панель¦新建仪表板","Edit in Roost Builder":"Modifier dans Roost Builder¦Editar en Roost Builder¦Изменить в Roost Builder¦在 Roost Builder 中编辑","Open the dashboard":"Ouvrir le tableau de bord¦Abrir el panel¦Открыть панель¦打开仪表板","Delete the dashboard":"Supprimer le tableau de bord¦Eliminar el panel¦Удалить панель¦删除仪表板","Tap again to delete":"Touchez encore pour supprimer¦Toca otra vez para eliminar¦Нажмите ещё раз, чтобы удалить¦再点一次删除","Loading your dashboards…":"Chargement de vos tableaux de bord…¦Cargando tus paneles…¦Загрузка панелей…¦正在加载仪表板…","No Roost dashboards yet.":"Pas encore de tableaux de bord Roost.¦Aún no hay paneles Roost.¦Панелей Roost пока нет.¦还没有 Roost 仪表板。","Could not delete it.":"Impossible de le supprimer.¦No se pudo eliminar.¦Не удалось удалить.¦无法删除。","Could not read your dashboards. Roost Builder needs an admin user.":"Impossible de lire vos tableaux de bord. Roost Builder a besoin d'un administrateur.¦No se pudieron leer tus paneles. Roost Builder necesita un usuario administrador.¦Не удалось прочитать панели. Roost Builder нужен администратор.¦无法读取仪表板。Roost Builder 需要管理员用户。","Name":"Nom¦Nombre¦Название¦名称","Icon":"Icône¦Icono¦Значок¦图标","Start from":"Partir de¦Empezar desde¦Начать с¦起始方式","An empty screen":"Un écran vide¦Una pantalla vacía¦Пустой экран¦空白屏幕","Show it in the sidebar":"L'afficher dans la barre latérale¦Mostrarlo en la barra lateral¦Показывать в боковой панели¦在侧边栏显示","Create and open the builder":"Créer et ouvrir l'éditeur¦Crear y abrir el editor¦Создать и открыть редактор¦创建并打开构建器","Give it a name, like Kitchen screen.":"Donnez-lui un nom, comme Écran de la cuisine.¦Ponle un nombre, como Pantalla de la cocina.¦Дайте имя, например «Кухонный экран».¦起个名字，例如“厨房屏幕”。","Kitchen screen":"Écran de la cuisine¦Pantalla de la cocina¦Кухонный экран¦厨房屏幕","Menu":"Menu¦Menú¦Меню¦菜单","This screen is empty.":"Cet écran est vide.¦Esta pantalla está vacía.¦Этот экран пуст.¦此屏幕为空。","Open Roost Builder":"Ouvrir Roost Builder¦Abrir Roost Builder¦Открыть Roost Builder¦打开 Roost Builder","Ask the person who looks after Home Assistant to set it up.":"Demandez à la personne qui gère Home Assistant de le configurer.¦Pide a quien se ocupa de Home Assistant que la configure.¦Попросите того, кто следит за Home Assistant, настроить его.¦请让管理 Home Assistant 的人进行设置。","Could not save here. Open this card's settings with the pencil at the top and press “Open the builder”.":"Impossible d'enregistrer ici. Ouvrez les réglages de cette carte avec le crayon en haut et appuyez sur « Ouvrir l'éditeur ».¦No se pudo guardar aquí. Abre los ajustes de esta tarjeta con el lápiz de arriba y pulsa “Abrir el editor”.¦Здесь сохранить нельзя. Откройте настройки карточки карандашом сверху и нажмите «Открыть редактор».¦无法在此保存。用顶部铅笔打开此卡片的设置，然后点按“打开构建器”。","Open the builder":"Ouvrir l'éditeur¦Abrir el editor¦Открыть редактор¦打开构建器","Roost Builder screen":"Écran Roost Builder¦Pantalla Roost Builder¦Экран Roost Builder¦Roost Builder 屏幕","Copy it for another screen":"La copier pour un autre écran¦Copiarla para otra pantalla¦Скопировать для другого экрана¦复制到另一屏幕","Paste the copied card":"Coller la carte copiée¦Pegar la tarjeta copiada¦Вставить скопированную карточку¦粘贴已复制的卡片","Forget the copied card":"Oublier la carte copiée¦Olvidar la tarjeta copiada¦Забыть скопированную карточку¦清除已复制的卡片","To change this screen, edit the dashboard with the pencil at the top, open this card's settings and press “Open the builder”.":"Pour modifier cet écran, modifiez le tableau de bord avec le crayon en haut, ouvrez les réglages de cette carte et appuyez sur « Ouvrir l'éditeur ».¦Para cambiar esta pantalla, edita el panel con el lápiz de arriba, abre los ajustes de esta tarjeta y pulsa “Abrir el editor”.¦Чтобы изменить экран, откройте редактирование карандашом сверху, затем настройки этой карточки и нажмите «Открыть редактор».¦要更改此屏幕，请用顶部铅笔编辑仪表板，打开此卡片的设置并点按“打开构建器”。","That name is taken in ESPHome":"Ce nom est déjà pris dans ESPHome¦Ese nombre ya existe en ESPHome¦Такое имя уже есть в ESPHome¦该名称在 ESPHome 中已被使用","It is in Home Assistant. One more step so its buttons work: Settings › Devices & services › ESPHome › your panel › Configure, then turn on “Allow the device to perform Home Assistant actions”. You can unplug it from the computer and plug it into any USB charger.":"Il est dans Home Assistant. Encore une étape pour que ses boutons marchent : Paramètres › Appareils et services › ESPHome › votre panneau › Configurer, puis activez « Autoriser l'appareil à effectuer des actions Home Assistant ». Vous pouvez le débrancher et le mettre sur n'importe quel chargeur USB.¦Está en Home Assistant. Un paso más para que funcionen sus botones: Ajustes › Dispositivos y servicios › ESPHome › tu panel › Configurar, y activa “Permitir que el dispositivo realice acciones de Home Assistant”. Puedes desconectarlo y enchufarlo a cualquier cargador USB.¦Она в Home Assistant. Ещё один шаг, чтобы кнопки работали: Настройки › Устройства и службы › ESPHome › ваша панель › Настроить, затем включите «Разрешить устройству выполнять действия Home Assistant». Можно отключить её от компьютера и подключить к любой USB-зарядке.¦它已在 Home Assistant 中。还差一步让按钮工作：设置 › 设备与服务 › ESPHome › 您的面板 › 配置，然后开启“允许设备执行 Home Assistant 动作”。您可以从电脑拔下，接到任意 USB 充电器。","Add":"Ajouter¦Añadir¦Добавить¦添加","Let go":"Désélectionner¦Soltar¦Отпустить¦取消选择","Tap a block to add it. On a computer you can also drag it onto the pop-up.":"Touchez un bloc pour l'ajouter. Sur un ordinateur, vous pouvez aussi le glisser sur la fenêtre.¦Toca un bloque para añadirlo. En un ordenador también puedes arrastrarlo a la ventana.¦Нажмите на блок, чтобы добавить. На компьютере можно и перетащить.¦点按模块添加。在电脑上也可拖到弹窗上。","A big line of words":"Une grande ligne de mots¦Una línea grande de palabras¦Крупная строка слов¦一行大字","Words, on as many lines as you like":"Des mots, sur autant de lignes que vous voulez¦Palabras, en las líneas que quieras¦Слова в любое число строк¦文字，行数不限","Does something when tapped":"Fait quelque chose au toucher¦Hace algo al tocarlo¦Делает что-то при нажатии¦点按时执行操作","Turns a device on or off":"Allume ou éteint un appareil¦Enciende o apaga un dispositivo¦Включает или выключает устройство¦开启或关闭设备","Brightness, position, speed, volume or temperature":"Luminosité, position, vitesse, volume ou température¦Brillo, posición, velocidad, volumen o temperatura¦Яркость, положение, скорость, громкость или температура¦亮度、位置、速度、音量或温度","Shows how a device is now":"Montre l'état actuel d'un appareil¦Muestra cómo está un dispositivo ahora¦Показывает текущее состояние устройства¦显示设备当前状态","A coloured icon":"Une icône colorée¦Un icono de color¦Цветной значок¦彩色图标","A photo or drawing":"Une photo ou un dessin¦Una foto o un dibujo¦Фото или рисунок¦照片或图画","An empty gap":"Un espace vide¦Un hueco vacío¦Пустой промежуток¦空白间隔","A whole Roost card inside the pop-up":"Une carte Roost entière dans la fenêtre¦Una tarjeta Roost entera dentro de la ventana¦Целая карточка Roost внутри окна¦弹窗中的完整 Roost 卡片","Fill it for me":"La remplir pour moi¦Rellénala por mí¦Заполнить за меня¦帮我填充","Pick its device":"Choisir son appareil¦Elige su dispositivo¦Выбрать устройство¦选择其设备","Pick a card":"Choisir une carte¦Elige una tarjeta¦Выбрать карточку¦选择卡片","Add a picture address":"Ajouter une adresse d'image¦Añade una dirección de imagen¦Добавить адрес изображения¦添加图片地址","Colours, font and roundness of the pop-up are in Card settings, under Pop-up. Press Try it to see it move.":"Les couleurs, la police et l'arrondi de la fenêtre sont dans Réglages de la carte, sous Fenêtre. Appuyez sur Essayer pour la voir bouger.¦Los colores, la fuente y la redondez de la ventana están en Ajustes de la tarjeta, en Ventana emergente. Pulsa Probar para verla moverse.¦Цвета, шрифт и скругление окна — в «Настройках карточки», раздел «Всплывающее окно». Нажмите «Попробовать», чтобы увидеть движение.¦弹窗的颜色、字体和圆角在“卡片设置”的“弹窗”下。点按“试一试”查看动效。","You have changes that were not saved":"Vous avez des modifications non enregistrées¦Tiene cambios sin guardar¦Есть несохранённые изменения¦您有未保存的更改","No, throw them away":"Non, les abandonner¦No, descartarlos¦Нет, отбросить¦不，放弃","Bring them back":"Les reprendre¦Recuperarlos¦Вернуть¦恢复","Copied. Open the other screen in Roost Builder and tap “Paste the copied card” in Cards.":"Copié. Ouvrez l'autre écran dans Roost Builder et touchez « Coller la carte copiée » dans Cartes.¦Copiado. Abra la otra pantalla en Roost Builder y toque “Pegar la tarjeta copiada” en Tarjetas.¦Скопировано. Откройте другой экран в Roost Builder и нажмите «Вставить скопированную карточку» в разделе карточек.¦已复制。在 Roost Builder 中打开另一个屏幕，并在卡片中轻点“粘贴已复制的卡片”。","Could not copy it.":"Impossible de copier.¦No se pudo copiar.¦Не удалось скопировать.¦无法复制。","Needs Roost Atelier":"Nécessite Roost Atelier¦Necesita Roost Atelier¦Нужен Roost Atelier¦需要 Roost Atelier","Roost Builder uses":"Roost Builder utilise¦Roost Builder usa¦Roost Builder использует¦Roost Builder 使用",", and they are not installed. In HACS search for Roost Cards, download it, then open the builder again.":", qui n'est pas installé. Dans HACS, cherchez Roost Cards, téléchargez-le, puis rouvrez Roost Builder.¦, que no está instalado. En HACS busque Roost Cards, descárguelo y vuelva a abrir Roost Builder.¦, но они не установлены. Найдите Roost Cards в HACS, скачайте и откройте Roost Builder снова.¦，但尚未安装。请在 HACS 中搜索并下载 Roost Cards，然后重新打开 Roost Builder。","Put a picture in Home Assistant's":"Mettez une image dans le dossier¦Ponga una imagen en la carpeta¦Положите картинку в папку¦将图片放入 Home Assistant 的","folder and write":"de Home Assistant et écrivez¦de Home Assistant y escriba¦Home Assistant и напишите¦文件夹，并输入","and its name, for example /local/wall.jpg.":"suivi de son nom, par exemple /local/wall.jpg.¦y su nombre, por ejemplo /local/wall.jpg.¦и её имя, например /local/wall.jpg.¦加文件名，例如 /local/wall.jpg。","With two or more pages you swipe between them. The marker at the bottom shows which page is in view.":"Avec deux pages ou plus, vous glissez de l'une à l'autre. Le repère en bas montre la page affichée.¦Con dos páginas o más se desliza entre ellas. La marca de abajo indica la página visible.¦Если страниц две или больше, их листают. Метка внизу показывает текущую.¦有两页或更多时可左右滑动，底部标记显示当前页。","With two or more pages you swipe between them. The marker at the bottom shows which page is in view (add a page with the + button above the screen).":"Avec deux pages ou plus, vous glissez de l'une à l'autre. Le repère en bas montre la page affichée (ajoutez une page avec le bouton + au-dessus de l'écran).¦Con dos páginas o más se desliza entre ellas. La marca de abajo indica la página visible (añada una página con el botón + sobre la pantalla).¦Если страниц две или больше, их листают. Метка внизу показывает текущую (новая страница: кнопка + над экраном).¦有两页或更多时可左右滑动，底部标记显示当前页（用屏幕上方的 + 按钮添加页面）。","A button of the navigation bar can open a page too: give it the address":"Un bouton de la barre de navigation peut aussi ouvrir une page : donnez-lui l'adresse¦Un botón de la barra de navegación también puede abrir una página: póngale la dirección¦Кнопка панели навигации тоже может открыть страницу: дайте ей адрес¦导航栏按钮也可以打开页面：将其地址设为","Drag the block to move it, or use the buttons under the pop-up.":"Glissez le bloc pour le déplacer, ou utilisez les boutons sous la fenêtre.¦Arrastre el bloque para moverlo, o use los botones bajo la ventana.¦Перетащите блок или используйте кнопки под окном.¦拖动区块移动，或使用弹窗下方的按钮。","Tap a block to change it.":"Touchez un bloc pour le modifier.¦Toque un bloque para cambiarlo.¦Нажмите блок, чтобы изменить его.¦轻点区块进行更改。","This pop-up is empty":"Cette fenêtre est vide¦Esta ventana está vacía¦Это окно пустое¦此弹窗为空","Add blocks: tap one in the list, or drag it here.":"Ajoutez des blocs : touchez-en un dans la liste, ou glissez-le ici.¦Añada bloques: toque uno en la lista o arrástrelo aquí.¦Добавьте блоки: нажмите в списке или перетащите сюда.¦添加区块：在列表中轻点，或拖到这里。","Tap again to throw away changes":"Touchez encore pour abandonner¦Toque otra vez para descartar¦Нажмите ещё раз, чтобы отбросить¦再次轻点以放弃更改","Write something here":"Écrivez ici¦Escriba aquí¦Напишите здесь¦在此输入","wide":"large¦ancha¦широкий¦横屏","tall":"haut¦alta¦высокий¦竖屏"};
const L4_DESC = {"roost-tile":"Une grande tuile avec interrupteur, couleur, icône et durée d'allumage.¦Una tarjeta grande con interruptor, color, icono y cuánto lleva encendido.¦Большая плитка: выключатель, цвет, значок и сколько уже включено.¦大磁贴：开关、颜色、图标和已开启时长。","roost-chips":"Des pastilles d'état sur une ligne : portes, alarme, lumières, clim et personnes.¦Chips de estado en una fila: puertas, alarma, luces, aire y personas.¦Статусы в один ряд: двери, сигнализация, свет, кондиционер и люди.¦一行状态标签：门、警报、灯光、空调和家人。","roost-thermostat":"Climatiseur avec un cadran à tourner, marche, − et +, et les modes.¦Aire acondicionado con un dial que se arrastra, encendido, − y +, y modos.¦Кондиционер: круглый регулятор, питание, − и +, кнопки режимов.¦空调：可拖动的旋钮、电源、− 和 +，以及模式按钮。","roost-scene":"Un bouton coloré qui lance une scène, un script ou une action.¦Un botón de color que ejecuta una escena, un script o una acción.¦Цветная кнопка: запускает сцену, скрипт или действие.¦彩色按钮，运行场景、脚本或动作。","roost-top-bar":"Une barre fixée en haut : retour, avance, nom de la page, heure et vos boutons.¦Una barra fija arriba: atrás, adelante, nombre de la página, hora y sus botones.¦Панель вверху экрана: назад, вперёд, название страницы, время и ваши кнопки.¦固定在顶部的栏：后退、前进、页面名称、时间和您的按钮。","roost-moods":"Ambiances d'une pièce : chaque tuile montre les couleurs de ses lumières.¦Ambientes de luz: cada tarjeta muestra los colores de sus luces.¦Настроения света: каждая плитка показывает цвета своих ламп.¦房间的灯光氛围：每个磁贴显示其灯光颜色。","roost-scenes":"Une rangée de boutons de scènes ronds, alignés ou empilés comme un dock.¦Una fila de botones redondos de escenas, repartidos o apilados.¦Ряд круглых кнопок сцен, ровно или стопкой, как в доке.¦一排圆形场景按钮，均匀分布或像程序坞一样叠放。","roost-hero":"Un message d'accueil avec l'heure, la date et la météo.¦Un saludo con la hora, la fecha y el tiempo.¦Приветствие со временем, датой и погодой.¦带时间、日期和天气的问候。","roost-nav":"Navigation par icônes : une barre sur téléphone, un rail sur tablette.¦Navegación con iconos: una barra en el móvil y un lateral en la tableta.¦Навигация значками: панель на телефоне, рейка на планшете.¦图标导航：手机上是底栏，平板上是侧栏。","roost-row":"Une longue ligne avec un anneau (température ou nombre), un nom et une flèche.¦Una fila larga con un anillo (temperatura o número), un nombre y una flecha.¦Длинная строка: кольцо с числом, название, состояние и стрелка.¦长条：带数值的圆环、名称、状态和箭头。","roost-room-list":"Vos pièces en liste : touchez-en une pour voir ses appareils à côté.¦Sus habitaciones en lista: toque una para ver sus dispositivos al lado.¦Комнаты списком: нажмите, чтобы увидеть устройства рядом.¦房间列表：轻点即可在旁边查看设备。","roost-river":"La journée en une ligne : chaque carte est à l'heure où elle compte.¦El día en una línea: cada tarjeta está en la hora en que importa.¦День одной линией: каждая карточка стоит на своём часе.¦把一天画成一条线：每张卡片位于它重要的时刻。","roost-deck":"La maison en feuilles empilées : touchez-en une et elle passe devant.¦La casa como hojas apiladas: toque una y pasa al frente.¦Дом стопкой листов: нажмите на лист, и он выйдет вперёд.¦像叠放的纸页一样的家：轻点一页即移到最前。","roost-sky":"Toute la maison sous un ciel réaliste. Chaque pièce est une étoile : touchez-la pour y entrer.¦Toda la casa bajo un cielo realista. Cada habitación es una estrella: tóquela para entrar.¦Весь дом под живым небом. Каждая комната — звезда: нажмите, чтобы войти.¦逼真天空下的整个家。每个房间是一颗星：轻点即可进入。","roost-orbit":"Un grand cadran et la maison autour : touchez un point, ses cartes arrivent.¦Un gran dial y la casa alrededor: toque un punto y llegan sus tarjetas.¦Большой циферблат, а дом вокруг: нажмите точку, и появятся карточки.¦中央大圆盘，家环绕四周：轻点圆点，卡片随之飞入。","roost-switcher":"Un endroit qui montre une carte à la fois, choisie par un bouton de la barre.¦Un lugar que muestra una tarjeta cada vez, elegida con un botón de la barra.¦Место, где видна одна карточка; её выбирает кнопка панели.¦一处位置每次显示一张卡片，由导航按钮选择。","roost-float":"Des cartes qui flottent, seulement quand il le faut (sonnette, lessive finie).¦Tarjetas flotantes, solo cuando hacen falta (timbre, lavadora terminada).¦Плавающие карточки, только когда нужны (звонок, стирка окончена).¦悬浮卡片，只在需要时出现（门铃响、衣服洗好）。","roost-map":"Où est chacun : vraie carte, dessin simple, plan de la maison ou votre image.¦Dónde está cada uno: mapa real, dibujo, plano de la casa o su imagen.¦Где все: настоящая карта, простой рисунок, план дома или своя картинка.¦大家在哪里：真实地图、简图、户型图或您的图片。","roost-swipe":"Mettez-y des cartes et glissez de l'une à l'autre, avec des points dessous.¦Ponga tarjetas dentro y deslice entre ellas, con puntos debajo.¦Положите карточки и листайте их; внизу точки.¦放入任意卡片并左右滑动切换，下方有圆点。","roost-rooms":"Un sélecteur de pièces : touchez une pièce pour voir ses cartes.¦Un selector de habitaciones: toque una para ver sus tarjetas.¦Выбор комнаты: нажмите, чтобы увидеть её карточки.¦房间切换：轻点房间即显示其卡片。","roost-curtain":"Une fenêtre dont les rideaux s'ouvrent et se ferment vraiment, avec le ciel derrière.¦Una ventana con cortinas que se abren y cierran de verdad, con cielo detrás.¦Окно с настоящими шторами, за ними небо.¦窗帘会真正拉开和合上的窗户，后面是天空。","roost-gauge":"Un grand anneau pour une mesure. Il passe à l'orange si c'est trop haut.¦Un gran anillo para una lectura. Se pone naranja si es demasiado alta.¦Большое кольцо для одного показания. Оранжевое, если слишком много.¦显示一个读数的大圆环，过高时变橙色。","roost-automations":"La liste des automatisations, avec interrupteur et dernière exécution.¦Una lista de automatizaciones con interruptor y última ejecución.¦Список автоматизаций: выключатель и последний запуск.¦自动化列表，带开关和上次运行时间。","roost-clock":"Une horloge aux nombreux cadrans, tous fuseaux et horloges du monde.¦Un reloj con muchas esferas, cualquier zona y relojes del mundo.¦Часы с разными циферблатами, любым поясом и мировым временем.¦多种表盘的时钟，支持任意时区和世界时钟。","roost-prayer":"Les heures de prière du jour, la prochaine, un compte à rebours et la date hégirienne.¦Los horarios de oración, el siguiente, cuenta atrás y la fecha Hijri.¦Времена намаза: следующий, обратный отсчёт и дата хиджры.¦今日礼拜时间：下一次、倒计时和伊历日期。","roost-title":"Un titre de section, avec une ligne en option et un lien « Tout voir ».¦Un título de sección con una línea opcional y un enlace “Ver todo”.¦Заголовок раздела с подписью и ссылкой «Все».¦分区标题，可带说明行和“查看全部”链接。","roost-media":"Télé et son : marche, lecture en cours, volume, muet et entrées.¦Tele y sonido: encendido, lo que suena, volumen, silencio y entradas.¦ТВ и звук: питание, что играет, громкость и входы.¦电视与音响：电源、正在播放、音量、静音和输入源。","roost-room":"Une pièce d'un coup d'œil : température, humidité et ce qui est allumé.¦Una habitación de un vistazo: temperatura, humedad y lo que está encendido.¦Комната с одного взгляда: температура, влажность и что включено.¦一眼看清房间：温度、湿度和已开启的设备。","roost-alarm":"L'alarme : armer, désarmer, clavier si besoin, et les portes.¦La alarma: armar, desarmar, teclado si hace falta, y las puertas.¦Сигнализация: включить, снять, клавиатура и двери.¦警报：布防、撤防、需要时的键盘和门的状态。","roost-light":"Une lumière : luminosité à glisser, chaud ou froid et pastilles de couleur.¦Una luz: brillo que se arrastra, cálido o frío y puntos de color.¦Свет: яркость, тёплый или холодный, точки цвета.¦灯光：可拖动的亮度、冷暖按钮和颜色圆点。","roost-graph":"La courbe d'une mesure sur les dernières heures, avec minimum et maximum.¦La curva de una lectura en las últimas horas, con mínimo y máximo.¦График показания за последние часы, с минимумом и максимумом.¦某读数最近几小时的平滑曲线，含最低和最高。","roost-people":"Qui est à la maison, avec photo et depuis combien de temps.¦Quién está en casa, con foto y desde cuándo.¦Кто дома, с фото и сколько уже дома или нет.¦谁在家，带头像和在家或外出时长。","roost-alerts":"Ne s'affiche que s'il faut agir : pile faible, appareil hors ligne, porte ouverte.¦Solo aparece si algo le necesita: pila baja, sin conexión, puerta abierta.¦Видна, только когда нужно внимание: батарея, связь, открытая дверь.¦只在需要您时出现：电量低、设备离线、门未关。","roost-remote":"Une télécommande : marche, flèches, OK, volume et chaînes.¦Un mando a distancia: encendido, flechas, OK, volumen y canales.¦Пульт: питание, стрелки, OK, громкость и каналы.¦遥控器：电源、方向键、OK、音量和频道。","roost-presence":"La pièce vue d'en haut par un radar de présence : les gens et ses zones.¦La habitación desde arriba según el radar: personas y zonas.¦Комната сверху глазами радара: люди и зоны.¦存在雷达看到的房间俯视图：人是移动的圆点，并显示区域。","roost-weather":"La météo du moment avec un ciel animé, et les jours ou heures à venir.¦El tiempo con un cielo animado, y los próximos días u horas.¦Погода с живым небом и прогноз по дням или часам.¦动态天空的当前天气，以及未来几天或几小时。","roost-energy":"La consommation du moment, aujourd'hui et hier, et les plus gourmands.¦El consumo ahora, hoy frente a ayer, y lo que más gasta.¦Расход сейчас, сегодня против вчера и самые прожорливые.¦当前用电、今日对比昨日，以及耗电最多的设备。","roost-timer":"Un anneau de compte à rebours : démarrer, pause, annuler et durées rapides.¦Un anillo de cuenta atrás: iniciar, pausa, cancelar y tiempos rápidos.¦Кольцо таймера: старт, пауза, отмена и быстрые времена.¦计时圆环：开始、暂停、取消和快捷时长。","roost-fan":"Un ventilateur qui tourne à la vitesse réglée, avec oscillation et modes.¦Un ventilador que gira a la velocidad elegida, con oscilación y modos.¦Вентилятор вращается с заданной скоростью; поворот и режимы.¦风扇按设定速度旋转，带速度、摆头和模式。","roost-air":"Purificateur ou air d'une pièce : un anneau coloré selon la qualité, mode et filtre.¦Purificador o aire de la habitación: anillo según la calidad, modo y filtro.¦Очиститель или воздух комнаты: кольцо качества, режим и фильтр.¦空气净化器或室内空气：按洁净度变色的圆环、模式和滤网。","roost-water-heater":"Un chauffe-eau qui montre sa chaleur, avec « chauffer 30 min ».¦Un calentador que muestra lo caliente que está, con “calentar 30 min”.¦Бойлер показывает, насколько горячая вода; «греть 30 мин».¦热水器：显示水温、加热气泡和“加热 30 分钟”。","roost-doorbell":"La caméra de la porte, une bannière quand on sonne et la serrure.¦La cámara de la puerta, un aviso al llamar y la cerradura.¦Камера у двери, баннер при звонке и замок.¦门口摄像头、有人按铃时的横幅、最近来访和门锁。","roost-laundry":"Lave-linge, sèche-linge ou lave-vaisselle : étapes, temps restant et « prêt ».¦Lavadora, secadora o lavavajillas: pasos, tiempo restante y “listo”.¦Стиральная, сушильная или посудомоечная: этапы, остаток и «готово».¦洗衣机、烘干机或洗碗机：滚筒转动、步骤、剩余时间和完成提示。","roost-garage":"Une porte de garage ou un portail, depuis quand c'est ouvert, et une alerte.¦Una puerta de garaje o portón, cuánto lleva abierta y un aviso.¦Гаражные ворота: сколько открыты и предупреждение.¦车库门或大门：开启时长，久开会提醒。","roost-flow":"Soleil, maison, batterie et réseau, avec l'énergie qui circule entre eux.¦Sol, casa, batería y red, con la energía que fluye entre ellos.¦Солнце, дом, батарея и сеть, между ними течёт энергия.¦太阳能、房屋、电池和电网之间的电力流动。","roost-irrigation":"Zones du jardin : toucher pour arroser, et passer s'il va pleuvoir.¦Zonas del jardín: tocar para regar y saltar si va a llover.¦Зоны сада: нажмите для полива, пропуск при дожде.¦花园分区：轻点浇水，要下雨时跳过。","roost-ev":"Voiture électrique ou à essence : batterie ou carburant, autonomie, charge et verrou.¦Coche eléctrico o de gasolina: batería o combustible, autonomía, carga y cierre.¦Электро или бензиновый автомобиль: заряд или топливо, запас хода и замок.¦电动或燃油车：电量或油量、续航、充电、发动机和车锁。","roost-plant":"Une plante qui se penche quand elle a soif et dit ce qu'il lui faut.¦Una planta que se dobla cuando tiene sed y dice lo que necesita.¦Растение никнет, когда хочет пить, и говорит, что ему нужно.¦盆栽缺水时会垂下，并告诉您它需要什么。","roost-printer":"Les niveaux d'encre en petites bouteilles, ou une impression 3D couche par couche.¦Los niveles de tinta como botellitas, o una impresión 3D capa a capa.¦Чернила маленькими бутылочками или 3D-печать слой за слоем.¦墨水或碳粉以小瓶显示，或逐层增长的 3D 打印。","roost-moments":"Votre journée en moments, avec la scène qui convient maintenant.¦Su día en momentos, con la escena adecuada ahora.¦День по моментам и сцена, которая подходит сейчас.¦把一天分成时刻，并给出此刻合适的场景。","roost-tank":"Réservoir d'eau ou bouteille de gaz : niveau, usage du jour et jours restants.¦Depósito de agua o bombona de gas: nivel, uso de hoy y días restantes.¦Бак воды или газовый баллон: уровень, расход и сколько дней хватит.¦水箱或煤气罐：余量、今日用量、剩余天数和漏水提醒。","roost-pool":"La piscine vue d'en haut : température, chlore, pH, pompe et chauffage.¦La piscina desde arriba: temperatura, cloro, pH, bomba y calentador.¦Бассейн сверху: температура, хлор, pH, насос и подогрев.¦泳池俯视图：水温、氯、pH、水泵、加热和灯光。","roost-pet":"Gamelle et fontaine : ce qu'il reste, dernier repas et « nourrir ».¦Comedero y fuente: lo que queda, última comida y “dar de comer”.¦Кормушка и поилка: остаток, последнее кормление и «покормить».¦宠物喂食器和饮水机：余量、上次进食和“立即喂食”。","roost-nursery":"La chambre de bébé : caméra, chaleur, alerte aux pleurs, veilleuse et berceuse.¦El cuarto del bebé: cámara, calor, aviso si llora, luz y nana.¦Детская: камера, тепло, сигнал при плаче, ночник и колыбельная.¦婴儿房：摄像头、温度、哭声提醒、夜灯和摇篮曲。","roost-network":"Internet (débit, appareils) ou un serveur, avec un redémarrage sûr.¦Internet (velocidad, dispositivos) o un servidor, con reinicio seguro.¦Интернет (скорость, устройства) или сервер, с безопасным перезапуском.¦网络（速度、在线设备）或服务器状态，可安全重启。","roost-wifi":"Un QR code pour que vos invités rejoignent votre Wi-Fi.¦Un código QR para que sus invitados entren en su Wi-Fi.¦QR-код, чтобы гости подключились к Wi-Fi.¦访客扫描二维码即可加入您的 Wi-Fi。","roost-announce":"Écrivez ou dites un message : il passe sur les enceintes choisies.¦Escriba o diga un mensaje y suena en los altavoces elegidos.¦Напишите или скажите сообщение: оно прозвучит на колонках.¦输入或说出消息，在所选音箱上播放，像对讲机一样。","roost-kitchen":"Four, friteuse à air, lave-vaisselle et café : ce qu'ils font et le temps restant.¦Horno, freidora de aire, lavavajillas y café: qué hacen y cuánto falta.¦Духовка, аэрогриль, посудомойка и кофе: что делают и сколько осталось.¦烤箱、空气炸锅、洗碗机和咖啡机：状态和剩余时间。","roost-kids":"Couper ou rendre internet à chaque enfant, avec un bouton coucher.¦Pausar o devolver internet a cada niño, con un botón de dormir.¦Пауза интернета для каждого ребёнка и кнопка отбоя.¦暂停或恢复每个孩子的网络，并有就寝开关。","roost-notes":"De petites notes que toute la famille voit, gardées dans une liste.¦Notas cortas que ve toda la familia, guardadas en una lista.¦Короткие заметки для всей семьи, хранятся в списке дел.¦全家可见的便签，保存在待办列表中。","roost-deliveries":"Les colis en route, avec les étapes et le jour d'arrivée.¦Paquetes en camino, con los pasos y el día de llegada.¦Посылки в пути: этапы и день прибытия.¦在途包裹，带进度条和到达日期。","roost-sun":"La journée du lever au coucher : le soleil sur son chemin et le jour restant.¦El día del amanecer al ocaso: el sol en su camino y la luz que queda.¦День от рассвета до заката: путь солнца и остаток света.¦从日出到日落：太阳的轨迹、白昼长度和剩余日光。","roost-fridge":"Frigo et congélateur : leur froid, − et +, une alerte si la porte reste ouverte.¦Nevera y congelador: su frío, − y +, y aviso si queda abierta.¦Холодильник и морозилка: температура, − и +, сигнал об открытой двери.¦冰箱和冷冻室：温度、− 和 +、门未关提醒和模式。","roost-activity":"Chaque pièce avec son dernier événement, le plus récent d'abord.¦Cada habitación con lo último que pasó, lo más reciente primero.¦Каждая комната и что там было последним, новые сверху.¦每个房间最近发生的事（移动、门、灯），最新在前。","roost-ha-backup":"La maison est-elle sauvegardée ? Dernière et prochaine copie, et un bouton.¦¿Está respaldada la casa? Última y próxima copia, y un botón.¦Есть ли копия дома? Последняя, следующая и кнопка.¦家庭系统备份了吗？上次和下次备份时间，以及立即备份按钮。","roost-photos":"Un cadre photo : vos photos fondent doucement l'une dans l'autre.¦Un marco de fotos: sus fotos se funden una en otra.¦Фоторамка: снимки плавно переходят один в другой.¦相框：您的照片缓缓移动并相互融合。","roost-backup":"L'onduleur : batterie, durée en cas de coupure et ce qu'il alimente.¦El SAI: batería, cuánto aguanta un corte y qué mantiene encendido.¦ИБП: заряд, сколько продержит дом и что питает.¦不间断电源：电量、停电时可支撑多久以及供电设备。","roost-batteries":"Toutes les piles de la maison, la plus faible d'abord.¦Todas las pilas de la casa, la más baja primero.¦Все батареи дома, самые слабые сверху.¦家中所有电池，电量最低的在前。","roost-timeline":"Ce qui s'est passé à la maison : portes, serrures, personnes, alarmes et fuites.¦Lo que pasó en casa: puertas, cerraduras, personas, alarmas y fugas.¦Что было дома: двери, замки, люди, тревоги и протечки.¦家中发生的事，最新在前：门、锁、人员进出、警报和漏水。","roost-device":"Un appareil avec tout ce qu'il sait faire, trouvé tout seul.¦Un dispositivo con todo lo que sabe hacer, detectado solo.¦Одно устройство со всеми возможностями, найденными автоматически.¦一台设备的全部功能，自动识别：温度、模式、开关和读数。","roost-values":"Vos propres réglages : nombres, choix, interrupteurs et textes courts.¦Sus propios ajustes: números, opciones, interruptores y textos cortos.¦Ваши настройки: числа, варианты, выключатели и тексты.¦您自己的设置：滑动数字、点选选项、开关和短文本。","roost-bins":"Quelle poubelle sortir ensuite, dessinée en couleur ; celle de ce soir saute.¦Qué cubo sacar, dibujado en color; el de esta noche salta.¦Какой бак выносить следующим; сегодняшний подпрыгивает.¦下次该倒哪个垃圾桶，以彩色显示；今晚的会跳动。","roost-popup":"Une fenêtre pour la sonnette, une alarme, une fuite ou vos cartes. Elle s'ouvre seule.¦Una ventana para el timbre, alarmas, fugas o sus tarjetas. Se abre sola.¦Окно для звонка, тревоги, протечки или ваших карточек. Открывается само.¦用于门铃、警报、漏水或任意卡片的弹窗，会自动打开。","roost-grocy":"La cuisine depuis Grocy : aliments à finir, courses, tâches et menus.¦La cocina desde Grocy: comida por caducar, compras, tareas y menús.¦Кухня из Grocy: что скоро испортится, покупки, дела и меню.¦来自 Grocy 的厨房：临期食品、购物清单、家务和菜单。","roost-medicine":"Les doses du jour à cocher, la prochaine, et une alerte en cas d'oubli.¦Las dosis de hoy para marcar, la siguiente y un aviso si falta una.¦Дозы на сегодня, следующая и предупреждение о пропуске.¦今日用药打勾、下一次用药，漏服会提醒。","roost-modes":"Modes de la maison : vérifie portes et fenêtres, et montre le Wi-Fi invité.¦Modos de la casa: revisa puertas y ventanas y muestra el Wi-Fi de invitados.¦Режимы дома: проверяет двери и окна, показывает гостевой Wi-Fi.¦家庭模式：检查门窗，并显示访客 Wi-Fi 二维码。","roost-sleep":"La nuit du coucher au réveil, un bouton bonne nuit et la nuit passée.¦La noche hasta la alarma, un botón de buenas noches y cómo fue la última.¦Ночь от отбоя до будильника, кнопка «спокойной ночи» и итог прошлой.¦从就寝到闹钟的夜晚、晚安按钮和昨晚情况。","roost-vacuum":"Un robot aspirateur sur son petit sol : pièces, puissance, serpillière et carte.¦Un robot aspirador en su pequeño suelo: habitaciones, potencia, fregado y mapa.¦Робот-пылесос: комнаты, мощность, швабра, уход и карта.¦扫地机器人：房间、吸力、拖地设置、保养和地图。","roost-lock":"Une serrure ou porte de garage : glisser pour ouvrir, toucher pour fermer.¦Una cerradura o puerta de garaje: deslizar para abrir, tocar para cerrar.¦Замок или гараж: сдвиньте, чтобы открыть, нажмите, чтобы запереть.¦门锁或车库门：滑动开启，轻点上锁。","roost-agenda":"Les événements du jour et des jours suivants. Le jour des poubelles ressort.¦Los eventos de hoy y los próximos días. El día de la basura destaca.¦События на сегодня и ближайшие дни. День мусора заметен.¦今天和未来几天的日程，倒垃圾日会突出显示。","roost-todo":"Une liste de tâches ou de courses : cocher, ajouter et effacer.¦Una lista de tareas o compras: marcar, añadir y borrar.¦Список дел или покупок: отметить, добавить, убрать.¦待办或购物清单：勾选、添加和清除。","roost-camera":"Une image ou vidéo de caméra, avec une bannière quand on sonne.¦Imagen o vídeo de una cámara, con un aviso al llamar al timbre.¦Камера: снимок или видео, баннер при звонке.¦摄像头画面或实时视频，有人按门铃时显示横幅。","roost-sensors":"Plusieurs mesures en petits carrés, orange hors limites.¦Muchas lecturas en cuadrados, naranja si se salen del rango.¦Много показаний в квадратиках, оранжевые вне нормы.¦多个读数排成整齐方格，超出范围变橙色。","roost-buttons":"Plusieurs petites actions dans une barre arrondie.¦Varias acciones pequeñas en una barra redondeada.¦Несколько действий в одной скруглённой панели.¦圆角栏中的多个小操作。","roost-page":"Une page de téléphone bien espacée, avec le ciel de nuit en fond.¦Una página de móvil bien espaciada, con el cielo nocturno de fondo.¦Страница телефона с ровными отступами и ночным небом.¦手机页面：间距均匀、夜空背景，并为底栏留出空间。","roost-panel":"Un panneau arrondi avec un titre, qui contient d'autres cartes.¦Un panel redondeado con título que contiene otras tarjetas.¦Скруглённая панель с заголовком для других карточек.¦带标题的圆角面板，可容纳其他卡片。","roost-now":"Ce qui compte maintenant, le plus urgent d'abord. Une ligne calme si tout va bien.¦Lo que importa ahora, lo más urgente primero. Una línea tranquila si todo va bien.¦Что важно сейчас, срочное сверху. Спокойная строка, если всё хорошо.¦此刻最重要的事，最紧急的在前；一切正常时只有一行。","roost-tour":"Votre maison en images réalistes de Roost Atelier, chaque pièce à 360°.¦Su casa en imágenes realistas de Roost Atelier, cada habitación en 360°.¦Дом в реалистичных картинках Roost Atelier, комнаты в 360°.¦来自 Roost Atelier 的逼真图片，每个房间 360° 查看。","roost-atelier-rooms":"Chaque pièce en petite maquette de Roost Atelier : touchez pour allumer.¦Cada habitación como una maqueta de Roost Atelier: toque para encender.¦Каждая комната макетом из Roost Atelier: нажмите, чтобы включить.¦来自 Roost Atelier 的房间小模型：轻点即可开关。","roost-atelier-rooms-plus":"Les maquettes avec plus : température, boutons rapides, appareils et autres pièces.¦Las maquetas con más: temperatura, botones rápidos, dispositivos y otras habitaciones.¦Макеты и больше: температура, быстрые кнопки, устройства, другие комнаты.¦房间模型加强版：温度、快捷按钮、设备列表和其他房间。","roost-3d-home":"Votre maison de Roost Atelier : la vue 3D en direct et des photos réalistes.¦Su casa de Roost Atelier: la vista 3D en vivo y fotos realistas.¦Ваш дом из Roost Atelier: живой 3D-вид и реалистичные фото.¦来自 Roost Atelier 的家：实时 3D 视图和逼真照片。","roost-fullscreen":"Plein écran sans la barre du haut ni le menu de Home Assistant.¦Pantalla completa sin la barra superior ni el menú de Home Assistant.¦Полный экран без верхней и боковой панелей Home Assistant.¦全屏显示，隐藏 Home Assistant 的顶栏和侧栏。"};
// Phrases with a name or a number inside: $1 stays as it is, {1} is translated too, [1|one|many] follows the number.
const L4_RX = [
  [/^(.+) · (\d+ × \d+) · (wide|tall) screen: (\d+) cards?\. Each direction keeps its own cards, sizes and places\.$/, "{1} · $2 · écran {3} : $4 [4|carte|cartes]. Chaque sens garde ses cartes, tailles et places.¦{1} · $2 · pantalla {3}: $4 [4|tarjeta|tarjetas]. Cada orientación guarda sus tarjetas, tamaños y lugares.¦{1} · $2 · {3} экран, карточек: $4. У каждого положения свои карточки, размеры и места.¦{1} · $2 · {3}：$4 张卡片。每个方向都有各自的卡片、大小和位置。"],
  [/^(.+) · (\d+ × \d+) · (wide|tall) screen: (\d+) cards? \((\d+) when turned\)\. Each direction keeps its own cards, sizes and places\.$/, "{1} · $2 · écran {3} : $4 [4|carte|cartes] ($5 une fois tourné). Chaque sens garde ses cartes, tailles et places.¦{1} · $2 · pantalla {3}: $4 [4|tarjeta|tarjetas] ($5 al girar). Cada orientación guarda sus tarjetas, tamaños y lugares.¦{1} · $2 · {3} экран, карточек: $4 ($5 после поворота). У каждого положения свои карточки, размеры и места.¦{1} · $2 · {3}：$4 张卡片（旋转后 $5 张）。每个方向都有各自的卡片、大小和位置。"],
  [/^Adds the usual controls for (.+)\. You can change them after\.$/, "Ajoute les commandes habituelles pour $1. Vous pourrez les changer ensuite.¦Añade los controles habituales de $1. Luego puede cambiarlos.¦Добавит обычные элементы управления для $1. Потом их можно изменить.¦为 $1 添加常用控件，之后可以更改。"],
  [/^ESPHome already has a file called (\S+) that Roost Builder did not make\. Roost Builder leaves it alone: give your panel another name above\.$/, "ESPHome a déjà un fichier $1 que Roost Builder n'a pas créé. Il n'y touche pas : donnez un autre nom à votre panneau ci-dessus.¦ESPHome ya tiene un archivo $1 que Roost Builder no creó. No lo toca: dé otro nombre a su panel arriba.¦В ESPHome уже есть файл $1, созданный не Roost Builder. Он останется как есть: дайте панели другое имя выше.¦ESPHome 中已有文件 $1，不是 Roost Builder 创建的。Roost Builder 不会改动它：请在上方为面板另取名称。"],
  [/^Its own pop-up, with (\d+) blocks?\. It opens when the card is held\.$/, "Sa propre fenêtre, avec $1 [1|bloc|blocs]. Elle s'ouvre en maintenant la carte.¦Su propia ventana, con $1 [1|bloque|bloques]. Se abre al mantener pulsada la tarjeta.¦Своё окно, блоков: $1. Открывается при удержании карточки.¦专属弹窗，含 $1 个区块。长按卡片即可打开。"],
  [/^(\d) of 4$/, "$1 sur 4¦$1 de 4¦$1 из 4¦$1 / 4"],
  [/^Use the panel's size, (\d+ × \d+)$/, "Utiliser la taille du panneau, $1¦Usar el tamaño del panel, $1¦Взять размер панели, $1¦使用面板尺寸 $1"],
  [/^(\d+) min so far\. (.+)$/, "Déjà $1 min. {2}¦Ya van $1 min. {2}¦Уже $1 мин. {2}¦已用 $1 分钟。{2}"],
  [/^ESPHome said: (.+)$/, "ESPHome a répondu : $1¦ESPHome dijo: $1¦Ответ ESPHome: $1¦ESPHome 返回：$1"],
  [/^Could not save the panel's file: (.+)$/, "Impossible d'enregistrer le fichier du panneau : $1¦No se pudo guardar el archivo del panel: $1¦Не удалось сохранить файл панели: $1¦无法保存面板文件：$1"],
  [/^Design at the panel's size, (\d+ × \d+)$/, "Concevoir à la taille du panneau, $1¦Diseñar al tamaño del panel, $1¦Рисовать в размере панели, $1¦按面板尺寸 $1 设计"],
  [/^ESPHome already has a panel file called (.+)\.$/, "ESPHome a déjà un fichier de panneau nommé $1.¦ESPHome ya tiene un archivo de panel llamado $1.¦В ESPHome уже есть файл панели $1.¦ESPHome 中已有名为 $1 的面板文件。"],
  [/^Saved as (.+)\. Open the ESPHome add-on to put it on the panel\.$/, "Enregistré sous $1. Ouvrez l'app ESPHome pour l'installer sur le panneau.¦Guardado como $1. Abra la app ESPHome para ponerlo en el panel.¦Сохранено как $1. Откройте ESPHome, чтобы записать его на панель.¦已保存为 $1。打开 ESPHome 将其安装到面板。"],
  [/^Saved as (.+)\. In the ESPHome add-on, open Secrets \(top right\) and add wifi_ssid and wifi_password, the name and password of your Wi-Fi\.$/, "Enregistré sous $1. Dans l'app ESPHome, ouvrez Secrets (en haut à droite) et ajoutez wifi_ssid et wifi_password, le nom et le mot de passe de votre Wi-Fi.¦Guardado como $1. En la app ESPHome, abra Secrets (arriba a la derecha) y añada wifi_ssid y wifi_password, el nombre y la contraseña de su Wi-Fi.¦Сохранено как $1. В ESPHome откройте Secrets (справа вверху) и добавьте wifi_ssid и wifi_password: имя и пароль вашей Wi-Fi.¦已保存为 $1。在 ESPHome 中打开右上角的 Secrets，添加 wifi_ssid 和 wifi_password，即您的 Wi-Fi 名称和密码。"],
  [/^Could not save it: (.+)$/, "Impossible de l'enregistrer : $1¦No se pudo guardar: $1¦Не удалось сохранить: $1¦无法保存：$1"],
  [/^Now: (.+)$/, "Maintenant : {1}¦Ahora: {1}¦Сейчас: {1}¦当前：{1}"],
  [/^(\d+) cards still need a device$/, "$1 cartes attendent encore un appareil¦$1 tarjetas aún necesitan un dispositivo¦Карточек без устройства: $1¦还有 $1 张卡片需要设备"],
  [/^(\d+) cards? chosen$/, "[1|1 carte choisie|$1 cartes choisies]¦[1|1 tarjeta elegida|$1 tarjetas elegidas]¦Выбрано карточек: $1¦已选 $1 张卡片"],
  [/^Delete these (\d+) cards$/, "Supprimer ces $1 cartes¦Eliminar estas $1 tarjetas¦Удалить карточки: $1¦删除这 $1 张卡片"],
  [/^A column of (\d+) cards$/, "Une colonne de $1 cartes¦Una columna de $1 tarjetas¦Столбец карточек: $1¦$1 张卡片的一列"],
  [/^A row of (\d+) cards$/, "Une rangée de $1 cartes¦Una fila de $1 tarjetas¦Ряд карточек: $1¦$1 张卡片的一行"],
  [/^A grid of (\d+) cards$/, "Une grille de $1 cartes¦Una cuadrícula de $1 tarjetas¦Сетка карточек: $1¦$1 张卡片的网格"],
  [/^(.+) inside this one\.$/, "{1} à l'intérieur.¦{1} dentro de esta.¦{1} внутри этой.¦此卡片内：{1}。"],
  [/^Page (\d+)$/, "Page $1¦Página $1¦Страница $1¦第 $1 页"],
  [/^(\d+) wide · (\d+) tall, of (\d+) × (\d+)\.$/, "$1 de large · $2 de haut, sur $3 × $4.¦$1 de ancho · $2 de alto, de $3 × $4.¦ширина $1 · высота $2, из $3 × $4.¦宽 $1 · 高 $2，共 $3 × $4。"],
  [/^Landscape shows (\d+) · portrait shows (\d+)\.$/, "En largeur : $1 · en hauteur : $2.¦En horizontal: $1 · en vertical: $2.¦Горизонтально: $1 · вертикально: $2.¦横屏显示 $1 · 竖屏显示 $2。"],
  [/^A copy of (.+)$/, "Une copie de {1}¦Una copia de {1}¦Копия: {1}¦{1} 的副本"],
  [/^This screen \(found by itself\)$/, "Cet écran (détecté tout seul)¦Esta pantalla (detectada sola)¦Этот экран (найден сам)¦此屏幕（自动识别）"],
  [/^This screen \(found by itself\) · (\d+) cards?$/, "Cet écran (détecté tout seul) · $1 [1|carte|cartes]¦Esta pantalla (detectada sola) · $1 [1|tarjeta|tarjetas]¦Этот экран (найден сам) · карточек: $1¦此屏幕（自动识别）· $1 张卡片"],
  [/^Tablet · (\d+) cards?$/, "Tablette · $1 [1|carte|cartes]¦Tableta · $1 [1|tarjeta|tarjetas]¦Планшет · карточек: $1¦平板 · $1 张卡片"],
  [/^Phone · (\d+) cards?$/, "Téléphone · $1 [1|carte|cartes]¦Móvil · $1 [1|tarjeta|tarjetas]¦Телефон · карточек: $1¦手机 · $1 张卡片"],
  [/^(.+) · (\d+) cards?$/, "{1} · $2 [2|carte|cartes]¦{1} · $2 [2|tarjeta|tarjetas]¦{1} · карточек: $2¦{1} · $2 张卡片"],
  [/^Tablet · (\d+ × \d+)$/, "Tablette · $1¦Tableta · $1¦Планшет · $1¦平板 · $1"],
  [/^Phone · (\d+ × \d+)$/, "Téléphone · $1¦Móvil · $1¦Телефон · $1¦手机 · $1"],
  [/^My own size · (\d+ × \d+)$/, "Ma propre taille · $1¦Mi propio tamaño · $1¦Свой размер · $1¦自定义尺寸 · $1"],
  [/^(\d+) px$/, "$1 px¦$1 px¦$1 px¦$1 像素"],
  [/^Could not create it: (.+)$/, "Impossible de le créer : $1¦No se pudo crear: $1¦Не удалось создать: $1¦无法创建：$1"],
  [/^From (.+)\. Bring them back\?$/, "De $1. Les reprendre ?¦De $1. ¿Recuperarlos?¦От $1. Вернуть их?¦来自 $1。要恢复吗？"],
];
const langOf = (hass) => { try { if (window.RoostLang) return window.RoostLang.pick(hass);
  let v = null; try { v = localStorage.getItem("roost-language"); } catch (e) { v = null; } if (!v || v === "auto") v = hass?.locale?.language || hass?.language || "";
  return /^(ar|fa|ur|he)/i.test(v) ? "ar" : (/^(fr|es|ru|zh)/i.exec(v) || ["en"])[0].toLowerCase(); } catch (e) { return "en"; } };
const isAr = (hass) => langOf(hass) === "ar";
// the language on screen now; every Roost Builder page of one browser shows the same one
let TR = "en";
const l4 = (line) => line.split("¦")[LANG4[TR]];
const tr4 = (t) => {
  if (Object.hasOwn(L4, t)) return l4(L4[t]);
  for (const [re, to] of L4_RX) { const m = re.exec(t); if (!m) continue;
    return l4(to).replace(/\[(\d)\|([^|\]]+)\|([^\]]+)\]/g, (q, n, a, b) => (Number(m[n]) === 1 || (TR === "fr" && Number(m[n]) < 2) ? a : b)).replace(/\{(\d)\}/g, (q, n) => tr4(m[n]) || m[n]).replace(/\$(\d)/g, (q, n) => m[n]); }
  return null; };
const trS = (s) => { if (!s || TR === "en" || !/[A-Za-z]/.test(s)) return null; const t = s.trim();
  if (TR !== "ar") { const v = tr4(t); return v == null || v === t ? null : s.replace(t, () => v); }
  if (AR[t] && AR[t] !== t) return s.replace(t, AR[t]);
  for (const [re, to] of AR_RX) if (re.test(t)) return s.replace(t, t.replace(re, to)); return null; };
const cardDesc = (x) => { const k = String(x.config.type).replace(/^custom:/, ""); return (TR === "ar" ? AR_DESC[k] : LANG4[TR] !== undefined && L4_DESC[k] ? l4(L4_DESC[k]) : "") || x.desc; };
// a text is translated from its English, never from its own translation (a French word can be another English one)
const trNow = (keep, now) => { const en = keep && keep.out === now ? keep.en : now, out = trS(en); return [en, out == null ? en : out]; };
const TR_ATTRS = ["aria-label", "data-tip", "placeholder", "title", "label"];
const trRun = (root) => {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT); let n;
  while ((n = tw.nextNode())) {
    if (n.nodeType === 3) { if (/^(STYLE|SCRIPT|KBD)$/.test(n.parentNode?.nodeName || "") || n.parentNode?.closest?.("[data-own]")) continue; const [en, v] = trNow(n.__tr, n.nodeValue); if (v !== en) n.__tr = { en, out: v }; if (v !== n.nodeValue) n.nodeValue = v; }
    else for (const a of TR_ATTRS) { const x = n.getAttribute(a); if (x) { const k = (n.__trA ||= {}), [en, v] = trNow(k[a], x); if (v !== en) k[a] = { en, out: v }; if (v !== x) n.setAttribute(a, v); } }
  }
};
// keeps translating as the builder draws new panels
const localize = (root, on) => {
  root.__trOn = on; if (!on) return; trRun(root);
  if (root.__trObs) return;
  root.__trObs = new MutationObserver(() => { if (root.__trQ) return; root.__trQ = true; queueMicrotask(() => { root.__trQ = false; if (root.__trOn) trRun(root); }); });
  root.__trObs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: TR_ATTRS });
};

// ------------------------------------------------------------------ the pretend home for the card pictures
// The little pictures in the card list show each card fully working: a pretend home with lights, an AC, curtains,
// a TV, people, scenes, sensors with history and a weather forecast, whatever this Home Assistant has.
// Nothing here can change a real device: taps and services go nowhere.
const SAMPLE_CARDS = /^(custom:)?roost-(fan|lock|camera|timer|air|water-heater|doorbell|laundry|garage|flow|irrigation|ev|plant|printer|tank|pool|pet|nursery|network|grocy|family|vacuum|remote|wifi|announce|kitchen|kids|deliveries|fridge|activity|backup|values|batteries|logbook|notes)$/;
let demoStates = null;
const demoMake = () => {
  const t = (m) => new Date(Date.now() - m * 60e3).toISOString(), at = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); return d.toISOString(); };
  const st = (entity_id, state, attributes = {}, ago = 40) => ({ entity_id, state: String(state), attributes, last_changed: t(ago), last_updated: t(ago), context: { id: "demo" } });
  const L = { supported_color_modes: ["hs", "color_temp"], min_color_temp_kelvin: 2700, max_color_temp_kelvin: 6500 };
  const list = [
    st("light.demo_living", "on", { ...L, friendly_name: "Living room", color_mode: "hs", brightness: 204, hs_color: [36, 62], rgb_color: [255, 196, 120], icon: "mdi:sofa" }, 25),
    st("light.demo_kitchen", "on", { ...L, friendly_name: "Kitchen", color_mode: "color_temp", brightness: 230, color_temp_kelvin: 4000 }),
    st("light.demo_bedroom", "off", { ...L, friendly_name: "Bedroom" }, 180),
    st("light.demo_majlis", "on", { ...L, friendly_name: "Majlis", color_mode: "hs", brightness: 150, hs_color: [270, 55], rgb_color: [178, 120, 255] }),
    st("switch.demo_tv_plug", "on", { friendly_name: "TV plug", icon: "mdi:television" }),
    st("switch.demo_coffee", "off", { friendly_name: "Coffee machine", icon: "mdi:coffee-maker" }, 300),
    st("switch.demo_router", "on", { friendly_name: "Wi-Fi router", icon: "mdi:router-wireless" }, 900),
    st("fan.demo_ceiling", "on", { friendly_name: "Ceiling fan", percentage: 66, percentage_step: 33.33, preset_modes: ["Breeze", "Sleep"], preset_mode: "Breeze", oscillating: false, supported_features: 63 }),
    st("climate.demo_living_ac", "cool", { friendly_name: "Living room AC", hvac_modes: ["off", "cool", "dry", "fan_only", "auto"], hvac_action: "cooling", temperature: 22, current_temperature: 25, current_humidity: 46, min_temp: 16, max_temp: 30, target_temp_step: 1, fan_modes: ["auto", "low", "medium", "high"], fan_mode: "auto", supported_features: 393 }),
    st("climate.demo_bedroom_ac", "off", { friendly_name: "Bedroom AC", hvac_modes: ["off", "cool", "dry", "fan_only"], temperature: 24, current_temperature: 26, min_temp: 16, max_temp: 30, supported_features: 393 }),
    st("cover.demo_curtain", "open", { friendly_name: "Living room curtain", current_position: 70, device_class: "curtain", supported_features: 15 }),
    st("cover.demo_blinds", "closed", { friendly_name: "Bedroom blinds", current_position: 0, device_class: "blind", supported_features: 15 }),
    st("media_player.demo_tv", "playing", { friendly_name: "Living room TV", media_title: "Evening news", app_name: "TV", volume_level: 0.35, is_volume_muted: false, source: "TV", source_list: ["TV", "Netflix", "YouTube", "HDMI 1"], supported_features: 152463, device_class: "tv" }),
    st("scene.demo_good_night", "unknown", { friendly_name: "Good night", icon: "mdi:weather-night" }),
    st("scene.demo_movie", "unknown", { friendly_name: "Movie time", icon: "mdi:movie-open" }),
    st("script.demo_leave_home", "off", { friendly_name: "Leave home", icon: "mdi:exit-run" }),
    st("scene.demo_morning", "unknown", { friendly_name: "Good morning", icon: "mdi:weather-sunny" }),
    st("alarm_control_panel.demo_home", "disarmed", { friendly_name: "Home alarm", code_format: null, supported_features: 31 }),
    st("person.demo_saeed", "home", { friendly_name: "Saeed" }), st("person.demo_layla", "Work", { friendly_name: "Layla" }, 120), st("person.demo_daniel", "not_home", { friendly_name: "Daniel" }, 60),
    st("weather.demo_home", "partlycloudy", { friendly_name: "Home", temperature: 26, temperature_unit: "°C", humidity: 58, wind_speed: 14, wind_speed_unit: "km/h", pressure: 1012, pressure_unit: "hPa", wind_bearing: 320, uv_index: 6, supported_features: 3 }),
    st("sun.sun", "above_horizon", { friendly_name: "Sun", next_rising: at(5, 58), next_setting: at(17, 2), elevation: 42, azimuth: 160 }),
    st("sensor.demo_living_temperature", "24.6", { friendly_name: "Living room temperature", unit_of_measurement: "°C", device_class: "temperature", state_class: "measurement" }),
    st("sensor.demo_living_humidity", "48", { friendly_name: "Living room humidity", unit_of_measurement: "%", device_class: "humidity", state_class: "measurement" }),
    st("sensor.demo_bedroom_temperature", "26.2", { friendly_name: "Bedroom temperature", unit_of_measurement: "°C", device_class: "temperature", state_class: "measurement" }),
    st("sensor.demo_tv_power", "85", { friendly_name: "TV power", unit_of_measurement: "W", device_class: "power", state_class: "measurement" }),
    st("sensor.demo_ac_power", "1240", { friendly_name: "AC power", unit_of_measurement: "W", device_class: "power", state_class: "measurement" }),
    st("sensor.demo_fridge_power", "140", { friendly_name: "Fridge power", unit_of_measurement: "W", device_class: "power", state_class: "measurement" }),
    st("sensor.demo_washer_power", "380", { friendly_name: "Washer power", unit_of_measurement: "W", device_class: "power", state_class: "measurement" }),
    st("sensor.demo_voltage", "234", { friendly_name: "Voltage", unit_of_measurement: "V", device_class: "voltage", state_class: "measurement" }),
    st("sensor.demo_energy", "342.5", { friendly_name: "Home energy", unit_of_measurement: "kWh", device_class: "energy", state_class: "total_increasing" }),
    st("sensor.demo_phone_battery", "76", { friendly_name: "Phone battery", unit_of_measurement: "%", device_class: "battery" }),
    ...[["fajr", 4, 32], ["dhuhr", 11, 32], ["asr", 14, 41], ["maghrib", 17, 4], ["isha", 18, 34]].map(([n, h, m]) => st(`sensor.demo_${n}_prayer`, at(h, m), { friendly_name: n[0].toUpperCase() + n.slice(1), device_class: "timestamp" })),
    st("binary_sensor.demo_front_door", "off", { friendly_name: "Front door", device_class: "door" }, 90),
    st("binary_sensor.demo_living_motion", "on", { friendly_name: "Living room motion", device_class: "motion" }, 2),
    st("lock.demo_front_door", "locked", { friendly_name: "Front door lock" }),
    st("vacuum.demo_robot", "docked", { friendly_name: "Robot vacuum", battery_level: 86, status: "Charging", fan_speed: "Balanced", fan_speed_list: ["Quiet", "Balanced", "Turbo"], supported_features: 32764 }),
    ...[["Lights at sunset", "on"], ["AC when home", "on"], ["Night mode", "on"], ["Holiday", "off"]].map(([n, v], i) => st(`automation.demo_${i}`, v, { friendly_name: n, last_triggered: t(30 + i * 90) })),
    st("input_boolean.demo_guests", "off", { friendly_name: "Guest mode", icon: "mdi:account-heart" }),
    st("todo.demo_shopping", "3", { friendly_name: "Shopping", supported_features: 15 }),
    st("calendar.demo_family", "off", { friendly_name: "Family", message: "School pickup", start_time: at(13, 30) }),
  ];
  return Object.fromEntries(list.map((x) => [x.entity_id, x]));
};
// numbers for the little graphs: a gentle day-long wave around the value now
const demoSeries = (id, from, to, n = 48) => { const v = Number(demoStates[id]?.state); const base = Number.isFinite(v) ? v : 1;
  return Array.from({ length: n }, (_, i) => { const tt = from + ((to - from) * i) / (n - 1); return { t: tt, v: +(base * (1 + 0.18 * Math.sin(i / 5 + id.length) + 0.06 * Math.sin(i * 1.7))).toFixed(2) }; }); };
const demoWS = (real, m) => {
  const now = Date.now(), from = m.start_time ? Date.parse(m.start_time) : now - 864e5, to = m.end_time ? Date.parse(m.end_time) : now;
  if (m.type === "history/history_during_period") return Object.fromEntries((m.entity_ids || []).filter((i) => demoStates[i]).map((i) => [i, Number.isFinite(Number(demoStates[i].state)) ? demoSeries(i, from, to).map((p) => ({ s: String(p.v), lu: p.t / 1000 })) : [{ s: demoStates[i].state, lu: from / 1000 }]]));
  if (m.type === "recorder/statistics_during_period") return Object.fromEntries((m.statistic_ids || []).map((i) => [i, demoSeries(i, from, to, 24).map((p) => ({ start: p.t, end: p.t + 36e5, mean: p.v, min: p.v * 0.9, max: p.v * 1.1, change: +(p.v / 40).toFixed(2) }))]));
  if (m.type === "recorder/statistic_during_period") return { change: 12.4, mean: 1.2, max: 3.1, min: 0.2 };
  if (m.type === "logbook/get_events") return [["binary_sensor.demo_front_door", "on", 12], ["light.demo_living", "on", 25], ["person.demo_layla", "Work", 120], ["climate.demo_living_ac", "cool", 160]].map(([entity_id, state, ago]) => ({ entity_id, state, when: (now - ago * 60e3) / 1000, name: demoStates[entity_id]?.attributes.friendly_name }));
  if (/^frontend\/get_(icons|translations|themes)|^get_config$|^manifest\//.test(m.type || "")) return real.callWS(m);
  return [];
};
const DEMO_HASS = new WeakMap();
const demoHass = (real) => {
  if (!real) return real;
  real = real.__raw || real;
  if (DEMO_HASS.has(real)) return DEMO_HASS.get(real);
  demoStates ||= demoMake();
  const h = Object.assign(Object.create(real), real); h.__raw = undefined; DEMO_HASS.set(real, h);
  const ids = Object.keys(demoStates), area = (id) => (/living|tv|curtain|majlis/.test(id) ? "demo_living" : /bedroom|blinds/.test(id) ? "demo_bedroom" : /kitchen|coffee|fridge/.test(id) ? "demo_kitchen" : null);
  h.states = demoStates;
  h.entities = Object.fromEntries(ids.map((id) => [id, { entity_id: id, area_id: area(id), device_id: null, platform: "demo", hidden: false, entity_category: null }]));
  h.areas = { demo_living: { area_id: "demo_living", name: "Living room", icon: "mdi:sofa" }, demo_bedroom: { area_id: "demo_bedroom", name: "Bedroom", icon: "mdi:bed-king" }, demo_kitchen: { area_id: "demo_kitchen", name: "Kitchen", icon: "mdi:stove" } };
  h.devices = {};
  h.user = { ...(real.user || {}), is_admin: false };
  h.callService = () => Promise.resolve();
  h.callWS = (m) => Promise.resolve(demoWS(real, m));
  h.callApi = (method, path) => {
    if (/^calendars\//.test(path)) { const d = (hh, mm) => { const x = new Date(); x.setHours(hh, mm, 0, 0); return x.toISOString(); };
      return Promise.resolve([{ summary: "School pickup", start: { dateTime: d(13, 30) }, end: { dateTime: d(14, 0) } }, { summary: "Dinner with family", start: { dateTime: d(19, 0) }, end: { dateTime: d(21, 0) } }]); }
    if (/^history\/period/.test(path)) { const id = decodeURIComponent((path.match(/filter_entity_id=([^&]+)/) || [])[1] || ""); return Promise.resolve([demoSeries(id, Date.now() - 864e5, Date.now()).map((p) => ({ entity_id: id, state: String(p.v), last_changed: new Date(p.t).toISOString() }))]); }
    return Promise.resolve([]);
  };
  const rc = real.connection;
  h.connection = { haVersion: rc?.haVersion, connected: true, options: rc?.options, addEventListener() {}, removeEventListener() {},
    sendMessagePromise: (m) => Promise.resolve(demoWS(real, m)),
    subscribeEvents: () => Promise.resolve(() => {}),
    subscribeMessage: (cb, m) => {
      setTimeout(() => {
        if (m?.type === "weather/subscribe_forecast") cb({ forecast: Array.from({ length: m.forecast_type === "hourly" ? 12 : 7 }, (_, i) => ({ datetime: new Date(Date.now() + (m.forecast_type === "hourly" ? i * 36e5 : i * 864e5)).toISOString(), condition: ["sunny", "partlycloudy", "cloudy", "sunny", "rainy", "partlycloudy", "sunny"][i % 7], temperature: 27 + (i % 3), templow: 19 + (i % 2), precipitation_probability: [0, 10, 20, 0, 60, 10, 0][i % 7] })) });
        else if (m?.type === "todo/item/subscribe") cb({ items: [["Milk", "needs_action"], ["Bread", "needs_action"], ["Dates", "needs_action"], ["Coffee", "completed"]].map(([summary, status], i) => ({ uid: `d${i}`, summary, status })) });
      }, 0);
      return Promise.resolve(() => {});
    } };
  return h;
};
// how big a card is drawn before it is shrunk into its picture: as wide as it would be on a dashboard
const naturalSize = (el) => { let g = {}; try { g = el.getGridOptions?.() || {}; } catch (e) { g = {}; }
  const cols = g.columns === "full" ? 24 : Number(g.columns) || 12, rows = Number(g.rows);
  return { w: Math.max(150, Math.min(760, Math.round((cols / 12) * 480))), h: Number.isFinite(rows) && rows > 0 ? rows * 56 + (rows - 1) * 8 : 0 }; };
const NO_POP = ["roost-switcher", "roost-orbit", "roost-deck", "roost-river", "roost-float", "roost-nav", "roost-top-bar", "roost-page", "roost-fullscreen", "roost-title", "roost-theme", "roost-popup", "roost-swipe"];
const isRoostCard = (type) => /^(custom:)?roost-/.test(type || "") && !/^(custom:)?roost-(dashboard|builder|atelier)/.test(type || "");
class RoostDashboardBuilder extends HTMLElement {
  constructor() { super(); swapIcons(this.attachShadow({ mode: "open" })); this._dir = "land"; this._sel = null; this._tab = "cards"; this._undo = []; this._redo = []; this._live = new Map(); this._q = ""; }
  set config(c) { this._cfg = clone({ gap: 12, screen: { preset: "auto" }, cards: [], ...c }); useGrid(this._cfg); this._cfg.type = c.type || "custom:roost-builder-screen";
    // all pages while editing; "cards" is always the page in view
    this._cfg.__pages = pagesOf(this._cfg).map((cards) => ({ cards })); delete this._cfg.pages; this._pg = 0; this._cfg.cards = this._cfg.__pages[0].cards;
    // a bar shown on every page is on each page while editing (the same bar: a change on one page shows on all)
    const every = this._cfg.cards.filter((x) => x.all_pages); this._allIds = new Set(every.map((x) => x.id));
    this._cfg.__pages.slice(1).forEach((p) => { p.cards = p.cards.filter((x) => !this._allIds.has(x.id)).concat(every.map((x) => clone(x))); });
    this._cfg.__pages.forEach((p) => p.cards.forEach((x) => { x.id ||= uid(); floatNav(x); })); }
  _sync() {
    const P = this._cfg.__pages; if (!P?.[this._pg]) return; P[this._pg].cards = this._cfg.cards;
    // bars shown on every page: the page in view decides, the others follow (and lose one taken off every page)
    const here = this._cfg.cards.filter((x) => x.all_pages), ids = new Set(here.map((x) => x.id)), was = this._allIds || new Set();
    if (here.length || was.size) P.forEach((p, i) => { if (i !== this._pg) p.cards = p.cards.filter((x) => !ids.has(x.id) && !was.has(x.id)).concat(here.map((x) => clone(x))); });
    this._allIds = ids;
  }
  _goPg(i) { this._sync(); this._pg = Math.max(0, Math.min(this._cfg.__pages.length - 1, i)); this._cfg.cards = this._cfg.__pages[this._pg].cards; this._sel = null; this._bar(); this._stage(); this._panel(); }
  _out() { this._sync(); const o = clone(this._cfg), all = o.__pages; delete o.__pages; o.cards = all[0].cards;
    // saved once, on the first page; the screen draws it over every page
    if (all.length > 1) o.pages = all.slice(1).map((p) => ({ cards: p.cards.filter((x) => !x.all_pages) })); else delete o.pages; return o; }
  set hass(h) { this._hass = h; if (Date.now() - (this._ht || 0) > 3000) { this._ht = Date.now(); this._live.forEach((v) => { try { v.el.hass = h; } catch (e) { /* skip */ } }); try { if (this._ed?.isConnected) this._ed.hass = h; } catch (e) { /* skip */ } } }
  connectedCallback() {
    this.dataset.roostScreen = "";
    // "This screen" starts in the direction the screen is held: tall phone, portrait
    if ((this._cfg?.screen?.preset || "auto") === "auto" && window.innerHeight > window.innerWidth) this._dir = "port";
    this._frame(); this._dlg.showModal?.(); ensureLovelace(this._hass).then(() => this._catalog()).then(() => this._panel()); this._stage(); this._panel();
    window.addEventListener("resize", this._rs = () => this._stage());
    window.addEventListener("keydown", this._keys, true);
    // the screen is drawn again when its space changes size (the window settles, a phone turns, the menu grows)
    const st = this.$(".stage"); let last = "";
    this._ro = new ResizeObserver(() => { const key = `${st.clientWidth}x${st.clientHeight}`; if (key === last) return; last = key; clearTimeout(this._roT); this._roT = setTimeout(() => this._stage(), 60); });
    if (st) this._ro.observe(st);
  }
  disconnectedCallback() { window.RoostSchemes?.set(""); window.removeEventListener("resize", this._rs); window.removeEventListener("keydown", this._keys, true); this._ro?.disconnect(); this._espStop?.(); }
  $(q) { return this.shadowRoot.querySelector(q); }
  _push() { this._sync(); this._undo.push(JSON.stringify(this._cfg)); if (this._undo.length > 60) this._undo.shift(); this._redo = []; }
  _step(from, to) { if (!from.length) return; this._sync(); to.push(JSON.stringify(this._cfg)); this._cfg = JSON.parse(from.pop()); useGrid(this._cfg); this._allIds = null; this._pg = Math.min(this._pg, this._cfg.__pages.length - 1); this._cfg.cards = this._cfg.__pages[this._pg].cards; this._allIds = new Set(this._cfg.cards.filter((x) => x.all_pages).map((x) => x.id)); if (!this._cfg.cards.some((c) => c.id === this._sel)) this._sel = null; this._bar(); this._stage(); this._panel(); }

  _frame() {
    this.shadowRoot.innerHTML = `<style>
      :host{--primary-text-color:#1A1F3D;--secondary-text-color:#4A5178;--card-background-color:#FFFFFF;--ha-card-background:#FFFFFF;--primary-background-color:#F3F4FB;--secondary-background-color:#F8F9FE;--divider-color:#D5D9EC;--input-fill-color:#F1F2FA;--input-ink-color:#1A1F3D;--input-label-ink-color:#4A5178;--input-idle-line-color:#D5D9EC;--input-dropdown-icon-color:#4A5178;--mdc-text-field-fill-color:#F1F2FA;--mdc-text-field-ink-color:#1A1F3D;--mdc-text-field-label-ink-color:#4A5178;--mdc-text-field-idle-line-color:#D5D9EC;--mdc-select-fill-color:#F1F2FA;--mdc-select-ink-color:#1A1F3D;--mdc-select-label-ink-color:#4A5178;--mdc-select-idle-line-color:#D5D9EC;--mdc-theme-surface:#FFFFFF;--mdc-theme-on-surface:#1A1F3D;--mdc-theme-text-primary-on-background:#1A1F3D;--mdc-theme-text-secondary-on-background:#4A5178;--state-icon-color:#4A5178;--mdc-switch-unchecked-track-color:#C9CEE5;--tip-bg:var(--text);--tip-fg:var(--panel);--bg:#F3F4FB;--panel:#FFFFFF;--line:#E1E4F2;--line2:#D5D9EC;--text:#1A1F3D;--muted:#4A5178;--soft:#F8F9FE;--chip:#E8EAF7;--okbg:#E6F6EE;--ok:#0B6B43;--okline:#9FDDBF;--tipbg:#FFF6DF;--tip:#5C4300;--badbg:#FFF1F3;--bad:#A3122F;--badline:#F3C2CC;--accent:#5B3FE0}
      @media (prefers-color-scheme: dark){:host{--primary-text-color:#EEF0FF;--secondary-text-color:#A9B1E3;--card-background-color:#141831;--ha-card-background:#141831;--primary-background-color:#0B0D17;--secondary-background-color:#0F1228;--divider-color:#2E3560;--input-fill-color:#1D2244;--input-ink-color:#EEF0FF;--input-label-ink-color:#A9B1E3;--input-idle-line-color:#2E3560;--input-dropdown-icon-color:#A9B1E3;--mdc-text-field-fill-color:#1D2244;--mdc-text-field-ink-color:#EEF0FF;--mdc-text-field-label-ink-color:#A9B1E3;--mdc-text-field-idle-line-color:#2E3560;--mdc-select-fill-color:#1D2244;--mdc-select-ink-color:#EEF0FF;--mdc-select-label-ink-color:#A9B1E3;--mdc-select-idle-line-color:#2E3560;--mdc-theme-surface:#141831;--mdc-theme-on-surface:#EEF0FF;--mdc-theme-text-primary-on-background:#EEF0FF;--mdc-theme-text-secondary-on-background:#A9B1E3;--state-icon-color:#A9B1E3;--mdc-switch-unchecked-track-color:#4A5178;--bg:#0B0D17;--panel:#141831;--line:#242A4D;--line2:#2E3560;--text:#EEF0FF;--muted:#A9B1E3;--soft:#0F1228;--chip:#232A5C;--okbg:#123527;--ok:#7FE0B0;--okline:#1F6B4A;--tipbg:#3A2E0A;--tip:#FFD98A;--badbg:#2A1420;--bad:#FF8FA8;--badline:#5A2238}}
      dialog{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:var(--bg);color:var(--text);font:14px/1.35 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;flex-direction:column}
      dialog:not([open]){display:flex}
      button,select,input{font:inherit;color:inherit}
      button{cursor:pointer}
      .bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 16px;background:var(--panel);border-bottom:1px solid var(--line)}
      .bar b.t{font-size:17px;margin-inline-end:6px}
      .btn,select,input{min-height:44px;padding:0 14px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);box-sizing:border-box}
      .btn:disabled{opacity:.4;cursor:default}
      .arw{position:relative;display:inline-flex}.amenu{position:absolute;top:calc(100% + 6px);inset-inline-start:0;z-index:30;display:flex;flex-direction:column;gap:2px;min-width:200px;padding:6px;border-radius:14px;background:var(--panel);border:1px solid var(--line2);box-shadow:0 16px 40px -12px rgba(0,0,0,.45)}
      .amenu[hidden]{display:none}.amenu button{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border:0;border-radius:10px;background:transparent;color:var(--text);font:inherit;text-align:start;cursor:pointer}
      .amenu button:hover,.amenu button:focus-visible{background:var(--soft)}.amenu ha-icon{--mdc-icon-size:20px;color:var(--muted)}.amenu svg{width:40px;height:25px;flex:none;color:var(--accent)}
      .btn.ib{width:44px;flex:0 0 44px;padding:0;display:inline-flex;align-items:center;justify-content:center;--mdc-icon-size:22px}:host(:dir(rtl)) .btn.ib.flip ha-icon{transform:scaleX(-1)}dialog[dir=rtl] .btn.ib.flip ha-icon{transform:scaleX(-1)}
      .seg button ha-icon{--mdc-icon-size:22px}.icr{display:flex;flex-wrap:wrap;gap:8px}.hd{display:flex;align-items:center;gap:10px}.hd h2{margin:0}
      .sb ha-icon{--mdc-icon-size:18px}.pgbar button ha-icon{--mdc-icon-size:18px;vertical-align:middle}
      .btn.go{border:0;background:var(--accent);color:#fff;font-weight:600}
      .btn.wt{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:600;--mdc-icon-size:20px}
      .ttl{display:flex;flex-direction:column;min-width:0;margin-inline-end:6px}.ttl b{font-size:16px;line-height:1.25;overflow-wrap:anywhere}.ttl small{font-size:12px;color:var(--muted)}.ttl small.no{color:var(--warn,#B45309);font-weight:600}@media (prefers-color-scheme: dark){.ttl small.no{color:#F5B94A}}
      .bar .seg button{display:inline-flex;align-items:center;gap:8px}
      .tb{position:absolute;z-index:8;display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--panel);border:1px solid var(--line2);box-shadow:0 14px 34px -12px rgba(0,0,0,.6)}
      .tb button{min-width:40px;height:40px;padding:0 10px;border:0;border-radius:10px;background:transparent;color:var(--text);display:inline-flex;align-items:center;justify-content:center;gap:6px;font-weight:600;font-size:13px;--mdc-icon-size:20px}.tb button:hover{background:var(--soft)}.tb .bad{background:var(--badbg);border-color:transparent}
      .start{position:absolute;inset:0;z-index:4;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;text-align:center;color:var(--muted);pointer-events:none;box-sizing:border-box}
      .start b{font-size:19px;color:var(--text)}.start>ha-icon{--mdc-icon-size:44px;color:var(--accent)}.start .btn{pointer-events:auto}.start .r3{flex-wrap:wrap;justify-content:center}.start .r3 .btn{flex:0 1 auto;padding:0 16px}
      .gd{position:absolute;border-radius:10px;border:1px dashed var(--muted);opacity:.4;pointer-events:none;box-sizing:border-box;z-index:0}
      .grs{display:flex;flex-wrap:wrap;gap:6px}.grs button{min-height:36px;padding:0 12px;border-radius:999px;border:1px solid var(--line2);background:var(--panel);font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:6px;--mdc-icon-size:17px}.grs button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#fff}
      .tps{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.tps button{display:flex;flex-direction:column;gap:4px;padding:8px 8px 10px;border-radius:16px;border:2px solid var(--line2);background:var(--panel);text-align:start}.tps button:hover{border-color:var(--accent)}.tps .sk{display:block;padding:10px;border-radius:10px;background:var(--bg);color:var(--accent)}.tps svg{display:block;width:100%;height:auto}.tps b,.tps small{padding:0 4px}.tps small{font-size:12px;color:var(--muted)}
      .warn .wb.wide{width:min(760px,100%)}.help{display:grid;grid-template-columns:auto 1fr;gap:12px 14px;align-items:start}.help ha-icon{--mdc-icon-size:22px;color:var(--accent);margin-top:2px}.help b{display:block}
      .toast{position:absolute;z-index:41;bottom:24px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:10px 12px 10px 18px;border-radius:16px;background:#15803D;color:#fff;font-weight:600;box-shadow:0 18px 40px -14px rgba(0,0,0,.6);max-width:calc(100% - 32px);box-sizing:border-box}.toast.bad{background:#B4233C}.toast .btn{min-height:38px;background:rgba(255,255,255,.2);border:0;color:#fff;font-weight:600}
      .side details.box>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-weight:700;min-height:28px;--mdc-icon-size:20px}.side details.box>summary::-webkit-details-marker{display:none}.side details[open]>summary ha-icon{transform:rotate(180deg)}
      .qk{display:flex;gap:8px;flex-wrap:wrap}.qk .btn{flex:1 1 auto;padding:0 10px}
      @media (max-width:760px){.bar .wt span,.bar .seg button span{display:none}.bar .wt{padding:0 12px}.bar .btn.go.wt span{display:inline}.tb button span{display:none}
        /* a phone: name, undo and Save on the first row, the screen on the second, and as much room as possible for the drawing */
        .bar [data-a=menu],.bar>span[style]{display:none}.bar [data-a=back]{order:1}.ttl{order:2;flex:1 1 40px;min-width:0;margin:0}.bar [data-a=undo]{order:3}.bar [data-a=redo]{order:4}.bar [data-a=help]{order:5}.bar .btn.go{order:6;padding:0 10px}.bar select{order:7;flex:1 1 calc(100% - 170px);max-width:none!important;min-width:0;font-size:13px;padding:0 8px}.bar input{order:8}.bar .seg{order:9}.bar .arw{order:10}.amenu{inset-inline-start:auto;inset-inline-end:0}
        .tip{display:none}.stage{gap:8px}}
      .seg{display:inline-flex;flex-wrap:wrap;max-width:100%;box-sizing:border-box;padding:4px;gap:4px;border-radius:14px;background:var(--chip)}
      .seg button{min-height:36px;padding:0 14px;border-radius:10px;border:0;background:transparent;color:var(--muted);font-weight:600}
      .seg button[aria-pressed=true]{background:var(--panel);color:var(--text);box-shadow:0 1px 3px rgba(26,31,61,.2)}
      .main{flex:1;min-height:0;display:flex}
      .stage{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px;overflow:auto}
      .hint{color:var(--muted);text-align:center}.pmk{position:absolute;left:0;right:0;display:flex;align-items:center;justify-content:center;gap:6px;pointer-events:none;color:var(--muted)}.pmk span{width:8px;height:8px;border-radius:4px;background:currentColor;opacity:.45}.pmk.lines span{width:16px;height:4px;border-radius:2px}.pmk span.on{opacity:1;color:var(--accent);width:18px}.pmk.lines span.on{width:28px}.pmk.numbers span{width:auto;height:22px;min-width:26px;border-radius:11px;background:none;opacity:1;font:600 12px sans-serif;display:flex;align-items:center;justify-content:center}.pmk.numbers span.on{background:var(--accent);color:#fff}
      .pgbar{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}.pgbar button{min-height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--line2);background:var(--panel);font-weight:600}.pgbar button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#fff}.pgbar .bad{border-color:var(--badline);background:var(--badbg);color:var(--bad)}
      .tip{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 14px;padding:6px 14px;border-radius:999px;background:var(--panel);border:1px solid var(--line);color:var(--muted);font-size:12px;max-width:min(720px,100%);box-sizing:border-box}.tip>span:not(.keys){display:inline-flex;align-items:center}.tip .ti{width:16px;height:16px;border-radius:50%;background:var(--accent);color:#fff;font:700 11px/16px serif;justify-content:center;flex:none}.tip .keys{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;opacity:.85}.tip kbd{display:inline-block;min-width:16px;padding:1px 5px;margin-inline-start:4px;border-radius:5px;background:var(--chip);color:var(--text);font:600 11px/1.4 inherit;text-align:center}@media (hover:none){.tip .keys{display:none}}
      .dev.round{border-radius:50%;border-width:14px}.dev.round .in{clip-path:circle(50% at 50% 50%)}
      .dev{direction:ltr;flex:none;border-radius:22px;border:10px solid #14172B;background:var(--ha-bg,#0E1226);box-shadow:0 24px 50px -22px rgba(26,31,61,.55);overflow:hidden;position:relative}
      .dev{background:var(--primary-background-color,#111)}
      .bgl,.shl{position:absolute;inset:0;pointer-events:none}.shl{background:#000}
      .in{position:absolute;left:0;top:0;transform-origin:0 0}
      .tabs{display:flex;align-self:stretch}.tabs button{flex:1}
      .tp{display:flex;flex-direction:column;gap:12px}
      .mu{color:var(--muted);font-size:13px}
      .sws{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
      .sw2{display:flex;flex-direction:column;gap:6px;padding:6px;border-radius:14px;border:2px solid var(--line);background:var(--soft);font-size:12px;font-weight:600;text-align:center}
      .sw2[aria-pressed=true]{border-color:var(--accent)}
      .sw2 .pv2{height:54px;border-radius:10px;border:1px solid var(--line)}
      .fl{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--muted);flex:1}
      .fl input{color:var(--text)}input[type=range]{padding:0;min-height:32px;border:0;background:transparent;accent-color:var(--accent)}input[type=color]{padding:4px;height:48px}
      .w{position:absolute;border-radius:14px;touch-action:none}
      .w .cd{position:absolute;inset:0;overflow:hidden;border-radius:14px;isolation:isolate;display:flex}.w .cd>*{flex:1;min-width:0}
      .w .ov{position:absolute;inset:0;border-radius:14px;cursor:grab;border:0;background:transparent;padding:0}
      .w.sel .ov{box-shadow:0 0 0 4px #F5B94A}
      .w.clash .ov{box-shadow:0 0 0 4px #F43F6B}
      .w .rz{position:absolute;right:-14px;bottom:-14px;width:36px;height:36px;border-radius:10px;background:#F5B94A;border:4px solid #fff;cursor:nwse-resize;display:none;box-sizing:border-box;touch-action:none}
      .w.drag{z-index:6;will-change:transform;opacity:.92;filter:drop-shadow(0 18px 30px rgba(0,0,0,.45))}.w.drag .ov{cursor:grabbing}
      .gh{position:absolute;border-radius:14px;border:3px dashed #F5B94A;background:rgba(245,185,74,.14);pointer-events:none;box-sizing:border-box;z-index:5}
      .box label{display:flex;flex-direction:column;gap:6px}.box label select{min-height:44px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);color:var(--text);font:inherit;padding:0 10px}.mu.ok{color:var(--ok)}
      .offer{position:absolute;inset:0;z-index:7;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:rgba(10,12,24,.55);color:#fff;--mdc-icon-size:42px}
      .offer b{font-size:20px}.offer .mu{color:rgba(255,255,255,.8)}
      .warn{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:rgba(10,12,24,.45);padding:16px}
      .warn .wb{width:min(440px,100%);max-height:80vh;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:20px;background:var(--panel);color:var(--text);box-shadow:0 30px 80px -20px rgba(0,0,0,.6)}
      .warn .wb>b{font-size:18px}.warn .wl{display:flex;flex-direction:column;gap:6px}.warn .r3 .btn{flex:1}
      .w.wh::before{content:"";position:absolute;top:6px;inset-inline-start:6px;width:22px;height:22px;border-radius:7px;z-index:2;pointer-events:none;
        background:rgba(20,23,43,.75) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23fff' d='M12 20a8 8 0 0 0 8-8 8 8 0 0 0-8-8 8 8 0 0 0-8 8 8 8 0 0 0 8 8m0-18a10 10 0 0 1 10 10 10 10 0 0 1-10 10C6.47 22 2 17.5 2 12A10 10 0 0 1 12 2m.5 5v5.25l4.5 2.67-.75 1.23L11 13V7z'/%3E%3C/svg%3E") center/14px no-repeat}
      .seg.seg4{display:grid;grid-template-columns:1fr 1fr;gap:4px}.seg.seg4 button{min-height:40px}
      .ck{display:flex;align-items:center;gap:10px;min-height:40px}.ck input{width:20px;height:20px}.box input[type=time],.box input[list]{min-height:44px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);color:var(--text);font:inherit;padding:0 10px}.esp input[type=text],.esp input[type=number]{min-height:44px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);color:var(--text);font:inherit;padding:0 10px;min-width:0}.esp textarea{border-radius:12px;border:1px solid var(--line2);background:var(--panel);color:var(--text);font:12px/1.4 ui-monospace,Menlo,monospace;padding:8px 10px;resize:vertical}.row.ic{justify-content:flex-start;width:100%;box-sizing:border-box}.row.ic span{flex:1;display:flex;flex-direction:column;gap:2px}.row.ic small{font-size:12px;opacity:.8}.row.ic ha-icon{--mdc-icon-size:22px;flex:0 0 auto}.esp .btn{display:inline-flex;align-items:center;justify-content:center;gap:6px}.esp .btn ha-icon{--mdc-icon-size:20px;flex:0 0 auto}.esp .btn.big{min-height:52px;font-size:15px}.ped{position:absolute;inset:0;z-index:50;background:var(--bg);display:flex;flex-direction:column}.pbar{display:flex;align-items:center;gap:10px;padding:10px 16px;background:var(--panel);border-bottom:1px solid var(--line);flex-wrap:wrap}.pbar .pgap{flex:1}.pbar .btn{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 14px}.pbar ha-icon{--mdc-icon-size:22px}
.pcols{flex:1;min-height:0;display:grid;grid-template-columns:290px minmax(0,1fr) 360px}.ppal,.pout{overflow:auto;overflow-x:hidden;padding:16px;display:flex;flex-direction:column;gap:10px;background:var(--panel);min-width:0}.ppal{border-inline-end:1px solid var(--line)}.pout{border-inline-start:1px solid var(--line)}
.ptl{display:flex;flex-direction:column;min-width:0}.ptl .mu{font-size:12px}.pbar .btn.ib{width:44px;padding:0;justify-content:center}.pbar .btn:disabled{opacity:.4;cursor:default}.pbar .btn.bad{color:var(--bad);border-color:var(--badline);background:var(--badbg)}
.pside,.ptabs{display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--chip)}.pside button,.ptabs button{all:unset;cursor:pointer;flex:1;text-align:center;min-height:40px;line-height:40px;border-radius:10px;font-weight:600;color:var(--muted)}.pside button[aria-selected=true],.ptabs button[aria-selected=true]{background:var(--panel);color:var(--text);box-shadow:0 1px 3px rgba(0,0,0,.15)}.pside button:focus-visible,.ptabs button:focus-visible{outline:2px solid var(--accent)}
.ptabs{display:none;margin:8px 12px 0}
.padd,.plook{display:flex;flex-direction:column;gap:10px}.ped[data-left=add] .plook,.ped[data-left=look] .padd{display:none}
.pbl{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}.pblk{display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 12px;border-radius:14px;border:1px solid var(--line2);background:var(--panel);text-align:start;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none}.pblk:hover{border-color:var(--accent)}.pblk:focus-visible{outline:2px solid var(--accent)}.pblk ha-icon{flex:none;width:36px;height:36px;border-radius:10px;background:var(--chip);display:flex;align-items:center;justify-content:center;--mdc-icon-size:20px;color:var(--accent)}.pblk span{min-width:0}.pblk b{display:block;font-weight:600}.pblk small{display:block;font-size:12px;color:var(--muted);overflow-wrap:anywhere}
.btn.pfill{justify-content:center;min-height:48px;gap:8px}.btn.pfill ha-icon{margin-inline-end:8px}
.pseg{display:flex;flex-wrap:wrap;gap:4px}.pseg button{flex:1 1 auto;min-height:40px}
.pprev{overflow:auto;padding:56px 16px 24px;display:flex;flex-direction:column;align-items:stretch;gap:12px;background:repeating-linear-gradient(45deg,var(--soft) 0 12px,var(--bg) 12px 24px);min-width:0}.pprev>.mu{text-align:center}.pin{display:none}
.pprop .hd{display:flex;align-items:flex-start;gap:10px}.pprop .hd>ha-icon{flex:none;margin-top:2px}.pprop .hd>div{flex:1;min-width:0}.pprop .hd h2{margin:0;font-size:20px}.pprop .hd .mu{font-size:13px}
.pf{min-width:0;display:flex;flex-direction:column;gap:8px}.pf ha-form{display:block;min-width:0}
.pghost{position:fixed;z-index:100;pointer-events:none;transform:translate(-50%,-130%);padding:8px 14px;border-radius:12px;background:var(--accent);color:#fff;display:flex;gap:8px;align-items:center;font-weight:600;box-shadow:0 10px 24px -8px rgba(0,0,0,.5);--mdc-icon-size:18px}
.pempty{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:8px;padding:40px 12px;color:var(--muted)}.pempty ha-icon{--mdc-icon-size:40px;color:var(--accent)}
@media (max-width:900px){.ptabs{display:flex}.pside,.pout{display:none!important}.pcols{display:flex;flex-direction:column;overflow:auto;overflow-x:hidden}.pcols>*{min-width:0;max-width:100%;box-sizing:border-box}
.ppal{border:0;overflow:visible;flex:none}.pprev{overflow:visible;flex:none;min-height:60vh;padding-top:56px}
.ped[data-tab=pop] .ppal,.ped[data-tab=add] .pprev,.ped[data-tab=look] .pprev{display:none}
.ped[data-tab=add] .padd{display:flex}.ped[data-tab=add] .plook,.ped[data-tab=look] .padd{display:none}.ped[data-tab=look] .plook{display:flex}
.pin{display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:20px;background:var(--panel);border:1px solid var(--line)}.pin:empty{display:none}
.pbl{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}.pbar{padding:8px 12px;gap:6px}}
@media (max-width:560px){.pbar>ha-icon,.pbar [data-pc=try] span,.pbar [data-pc=cancel]:not(.bad) span,.ptl{display:none}.pbar .btn{padding:0 12px}.pbar .btn.ib{width:40px}.ptl b{font-size:15px}}
.esp .lnk{all:unset;cursor:pointer;color:var(--accent);font-size:13px;text-decoration:underline;align-self:flex-start;padding:6px 0}.esp .lnk:focus-visible{outline:2px solid var(--accent)}.espf{display:flex;flex-direction:column;gap:8px}.espf:empty{display:none}.ef{display:flex;gap:10px;align-items:flex-start;padding:12px;border-radius:12px;background:var(--soft);border:1px solid var(--line2)}.ef ha-icon{--mdc-icon-size:24px;color:var(--accent);flex:0 0 auto}.ef>div{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1}.pb{height:8px;border-radius:4px;background:var(--chip);overflow:hidden}.pb i{display:block;height:100%;background:var(--accent);transition:width .12s}
      .gl{position:absolute;background:#38BDF8;pointer-events:none;z-index:5;border-radius:1px;box-shadow:0 0 6px rgba(56,189,248,.8)}
      .w.lk .rz{display:none!important}.w.lk .ov{cursor:default}.w.lk::after{content:"";position:absolute;top:6px;inset-inline-end:6px;width:22px;height:22px;border-radius:7px;z-index:2;pointer-events:none;
        background:rgba(20,23,43,.75) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23fff' d='M12 17a2 2 0 0 0 2-2 2 2 0 0 0-2-2 2 2 0 0 0-2 2 2 2 0 0 0 2 2m6-9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2h1V6a5 5 0 0 1 5-5 5 5 0 0 1 5 5v2zm-6-5a3 3 0 0 0-3 3v2h6V6a3 3 0 0 0-3-3'/%3E%3C/svg%3E") center/14px no-repeat}
      .w.sel .rz{display:block}.w.pick .ov{box-shadow:0 0 0 4px #38BDF8}.w.oh .cd{align-items:flex-start}.w.full{z-index:1}.w.full .cd{align-items:center;justify-content:center;border-radius:0}.w.full .cd>*{flex:none}.w.full .rz{display:none!important}.w.fl{z-index:3}.w.fl .rz{display:none!important}.w.fl .ov{border-radius:999px}.w.fl.fc .ov{border-radius:18px}.w.fl.sel .ov{box-shadow:0 0 0 4px #F5B94A}
      .ph{position:absolute;border-radius:14px;border:3px dashed #F5B94A;background:rgba(245,185,74,.15);pointer-events:none}
      .side{flex:none;width:min(380px,42vw);background:var(--panel);border-inline-start:1px solid var(--line);padding:16px;overflow:auto;display:flex;flex-direction:column;gap:12px;box-sizing:border-box}
      .side h2{margin:0;font-size:20px}
      .tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
      .stk{display:flex;flex-direction:column;gap:6px}.si{display:flex;gap:6px;align-items:center}.si .sn{flex:1;min-width:0;text-align:start;min-height:44px;padding:6px 10px;border-radius:10px;border:1px solid var(--line2);background:var(--panel);overflow-wrap:anywhere}.si.op .sn{border-color:var(--accent)}.sb{width:40px;height:44px;border-radius:10px;border:1px solid var(--line2);background:var(--panel)}.sb:disabled{opacity:.35}.ed2{border-left:3px solid var(--accent);padding-left:8px}
      .spots{direction:ltr;display:grid;grid-template-columns:repeat(3,48px);gap:6px;justify-content:center}.sp{width:48px;height:48px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);font-size:18px}.sp[aria-pressed=true]{border-color:var(--accent);background:var(--accent);color:#fff}
      .tile{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:16px;border:1px solid var(--line);background:var(--soft);text-align:start;touch-action:none}
      .tile .pv{position:relative;height:120px;border-radius:12px;overflow:hidden;background:var(--primary-background-color,#1A1F3D);pointer-events:none}
      .tile .pv>.nat{position:absolute;left:0;top:0;transform-origin:0 0;display:flex;flex-direction:column}.tile .pv>.nat>*{flex:1 1 auto;min-height:0}.tile .pv>.nt,.w .cd>.nt{position:absolute;inset:0;width:auto;transform:none;display:flex;align-items:center;justify-content:center;padding:8px;text-align:center;font-size:12px;color:var(--muted)}
      .tile b{font-size:14px;padding:0 4px}.tile span.d{font-size:12px;color:var(--muted);padding:0 4px 4px}
      .box{padding:14px;border-radius:16px;background:var(--bg);display:flex;flex-direction:column;gap:10px}
      .row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px;padding:8px 12px;border-radius:12px;border:1px solid var(--line2);background:var(--panel);color:var(--muted);text-align:start}
      .row[aria-pressed=true]{border-color:var(--okline);background:var(--okbg);color:var(--ok)}
      .r3{display:flex;gap:8px}.r3 .btn{flex:1;padding:0 8px}
      .bad{border-color:var(--badline);background:var(--badbg);color:var(--bad)}
      .ghost{position:fixed;z-index:10;pointer-events:none;padding:8px 14px;border-radius:12px;background:var(--accent);color:#fff;font-weight:600;transform:translate(-50%,-120%)}
      .ed{border-radius:12px;background:var(--panel);padding:8px}
      .main,.stage,.side{min-width:0;max-width:100%}.side{overflow-x:hidden}dialog{overflow:hidden}dialog.aside{inset-inline-start:var(--aside,256px);width:calc(100vw - var(--aside,256px));z-index:100}
      .tiles>*{min-width:0;overflow:hidden}
      @media (max-width:760px){.main{flex-direction:column}.stage{flex:1 1 auto;min-height:30vh;padding:10px}
        .sidew{display:flex!important;flex-direction:column;flex:none;height:40vh;position:relative;border-top:1px solid var(--line);border-radius:20px 20px 0 0;background:var(--panel);box-shadow:0 -12px 30px -18px rgba(0,0,0,.4);padding-top:26px;transition:height .12s}
        .sidew.big{height:78vh}.sidew.small{height:26px;overflow:hidden}
        .side{width:auto;flex:1 1 auto;max-height:none;min-height:0;border-inline-start:0;border-top:0}
        .grab{display:block!important;position:absolute;top:0;left:0;right:0;height:26px;border:0;background:transparent;cursor:pointer}.grab::before{content:"";position:absolute;top:9px;left:50%;width:44px;height:5px;border-radius:3px;background:var(--line2);transform:translateX(-50%)}
        .bar{flex-wrap:wrap;padding:8px 10px;gap:6px}.bar .t{display:none}.bar select{max-width:52vw}.bar .btn.ib{width:40px;flex-basis:40px;min-height:40px}
        .hint{display:none}.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media (pointer:coarse){.w .rz{width:44px;height:44px;right:-18px;bottom:-18px;border-radius:14px}.tip .keys{display:none}}
      .grab{display:none}.sidew{display:contents}
    </style><dialog><div class="bar"></div><div class="main"><div class="stage"></div><div class="sidew"><button class="grab" aria-label="Make the panel bigger or smaller" data-tip="Make the panel bigger or smaller"></button><div class="side"></div></div></div></dialog>`;
    this._dlg = this.$("dialog"); tips(this.shadowRoot, this._dlg);
    // on a phone the panel is a sheet at the bottom: tap its handle to make it bigger, then smaller, then back
    this.$(".grab").addEventListener("click", () => { const w = this.$(".sidew"); if (w.classList.contains("big")) { w.classList.remove("big"); w.classList.add("small"); } else if (w.classList.contains("small")) w.classList.remove("small"); else w.classList.add("big"); });
    this._lang();
    if (!this._base) { this._base = JSON.stringify(this._out()); setTimeout(() => this._offerDraft(), 800); }
    // Esc never closes the builder (nothing is lost): it lets go of the card and shows the list of cards again
    this._dlg.addEventListener("cancel", (e) => { e.preventDefault(); this._home(); });
    // arrows nudge the selected card, Delete removes it, Ctrl+Z / Ctrl+Y undo and redo (not while typing)
    this._keys = (e) => { const lv = this._dlg?.querySelector(".warn.leave"); if (lv) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); lv.remove(); } return; } if (this._ped) { if (window.RoostSheet?.el) return; if (e.key === "Escape") { e.preventDefault(); this._ped.host.remove(); this._ped = null; } return; }
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.composedPath()[0]?.tagName || "") || e.composedPath()[0]?.isContentEditable;
      if (e.key === "Escape") { e.preventDefault(); if (typing) e.composedPath()[0].blur?.(); else { this._multi?.clear(); this._home(); this._stage(); } return; }
      if (!typing && this._multi?.size && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); this._push(); const gone = this._multi; this._cfg.cards = this._cfg.cards.filter((c) => !gone.has(c.id)); this._multi = new Set(); this._bar(); this._stage(); this._panel(); return; }
      if (typing) return;
      // + (or =, or the + on the number pad): the list of cards, ready to search
      if ((e.key === "+" || e.key === "=" || e.code === "NumpadAdd") && !e.ctrlKey && !e.metaKey) { e.preventDefault(); this._home(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); this._step(this._undo, this._redo); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); this._step(this._redo, this._undo); return; }
      const sel = this._cfg.cards.find((c) => c.id === this._sel), p = sel?.[this._dir]; if (!p) return;
      const g = GRID[this._dir], mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (mv && sel.float) { e.preventDefault(); const i = Math.max(0, SPOTS.findIndex((s) => s[0] === p.at)), col = Math.max(0, Math.min(2, (i % 3) + mv[0])), row = Math.max(0, Math.min(2, Math.floor(i / 3) + mv[1]));
        this._push(); sel[this._dir] = { at: SPOTS[row * 3 + col][0] }; this._bar(); this._stage(); this._panel(); }
      else if (mv && !sel.locked) { e.preventDefault(); const q = { ...p, x: Math.max(0, Math.min(g.cols - p.w, p.x + mv[0])), y: Math.max(0, Math.min(g.rows - p.h, p.y + mv[1])) };
        const free = !flat(this._cfg.cards, this._dir).some((o) => o !== sel && o[this._dir] && overlap(o[this._dir], q)); if (!free) return;
        this._push(); sel[this._dir] = q; this._bar(); this._stage(); }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); this._push(); this._cfg.cards = this._cfg.cards.filter((c) => c !== sel); this._sel = null; this._bar(); this._stage(); this._panel(); }
    };
    this._bar();
  }

  _bar() {
    this._keepDraft();
    const c = this._cfg, pre = c.screen?.preset || "auto";
    this.$(".bar").innerHTML = `${ib("mdi:menu", "Home Assistant menu", 'data-a="menu"')}${ib("mdi:arrow-left", "Back", 'data-a="back"', "flip")}<span class="ttl"><b data-own>${esc(this.dashName || this._w("Roost Builder"))}</b><small class="${this._dirty() ? "no" : ""}">${this._dirty() ? "Not saved yet" : "All saved"}</small></span>
      <select aria-label="Screen">${PRESETS.map((p) => `<option value="${p[0]}" ${p[0] === pre ? "selected" : ""}>${esc(p[1])}${p[2] ? ` · ${p[2]} × ${p[3]}` : ""}</option>`).join("")}</select>
      ${pre === "custom" ? `<input aria-label="Width" type="number" min="200" style="width:96px" value="${Number(c.screen.w) || 1024}" data-k="w"><input aria-label="Height" type="number" min="200" style="width:96px" value="${Number(c.screen.h) || 600}" data-k="h">` : ""}
      <span class="seg" role="group" aria-label="Screen direction"><button data-dir="land" aria-pressed="${this._dir === "land"}" aria-label="Landscape" data-tip="How it looks on a wide screen"><ha-icon icon="mdi:crop-landscape"></ha-icon><span>Wide</span></button><button data-dir="port" aria-pressed="${this._dir === "port"}" aria-label="Portrait" data-tip="How it looks on a tall screen, like a phone"><ha-icon icon="mdi:crop-portrait"></ha-icon><span>Tall</span></button></span>
      <span class="arw">${wb("mdi:view-dashboard-edit-outline", "Arrange", 'data-arr="1" aria-haspopup="menu" aria-expanded="false" data-tip="Tidy all cards in one tap"')}
        <span class="amenu" role="menu" hidden>${[["3-1", [[0, 0, 0.74, 1, 1], [0.75, 0, 0.25, 0.5], [0.75, 0.5, 0.25, 0.5]], "One very big card"], ["2-1", [[0, 0, 0.64, 1, 1], [0.65, 0, 0.35, 0.5], [0.65, 0.5, 0.35, 0.5]], "One big card"], ["1-1", [[0, 0, 0.5, 1, 1], [0.5, 0, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]], "Two halves"], ["grid", [0, 1, 2].flatMap((x) => [[x / 3, 0, 0.33, 0.5], [x / 3, 0.5, 0.33, 0.5]]), "All the same size"], ["other", [[0, 0, 0.62, 1], [0.7, 0.1, 0.28, 0.8, 1]], this._dir === "land" ? "Make it from portrait" : "Make it from landscape"]]
          .map(([v, bx, t]) => `<button role="menuitem" data-arv="${v}">${boxesSvg(bx)}<span>${t}</span></button>`).join("")}</span></span>
      <span style="flex:1"></span>
      ${ib("mdi:undo", "Undo", `data-a="undo" ${this._undo.length ? "" : "disabled"}`, "flip")}${ib("mdi:redo", "Redo", `data-a="redo" ${this._redo.length ? "" : "disabled"}`, "flip")}
      ${ib("mdi:help-circle-outline", "How it works", 'data-a="help"')}${wb("mdi:content-save", "Save", 'data-a="save"', "go")}`;
    const bar = this.$(".bar");
    bar.querySelector("select").addEventListener("change", (e) => { this._push(); c.screen = { ...c.screen, preset: e.target.value }; this._bar(); this._stage(); });
    bar.querySelectorAll("input[data-k]").forEach((i) => i.addEventListener("change", () => { this._push(); c.screen[i.dataset.k] = Number(i.value) || 600; this._stage(); }));
    bar.querySelectorAll("[data-dir]").forEach((b) => b.addEventListener("click", () => { this._dir = b.dataset.dir; this._bar(); this._stage(); this._panel(); }));
    // the Arrange menu: opens under its button, closes on a choice, a tap elsewhere or Esc
    const ab = bar.querySelector("[data-arr]"), am = bar.querySelector(".amenu");
    const shut = () => { am.hidden = true; ab.setAttribute("aria-expanded", "false"); };
    ab.addEventListener("click", (e) => { e.stopPropagation(); am.hidden = !am.hidden; ab.setAttribute("aria-expanded", String(!am.hidden)); if (!am.hidden) am.querySelector("button")?.focus(); });
    am.querySelectorAll("[data-arv]").forEach((b) => b.addEventListener("click", () => { shut(); if (b.dataset.arv === "other") this._fromOther(); else this._arrange(b.dataset.arv); }));
    am.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); shut(); ab.focus(); } });
    if (!this._dlg.__am) { this._dlg.__am = true; this._dlg.addEventListener("pointerdown", (e) => { const m = this.shadowRoot.querySelector(".amenu"), k = this.shadowRoot.querySelector("[data-arr]");
      if (m && !m.hidden && !e.composedPath().includes(m) && !e.composedPath().includes(k)) { m.hidden = true; k?.setAttribute("aria-expanded", "false"); } }, true); }
    bar.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => ({
      rotate: () => { this._dir = this._dir === "land" ? "port" : "land"; this._bar(); this._stage(); this._panel(); },
      undo: () => this._step(this._undo, this._redo), redo: () => this._step(this._redo, this._undo), close: () => { this._dropDraft(); this._close(); }, back: () => this._leave(false), menu: () => this._menu(), help: () => this._help(),
      save: () => this._save(),
    })[b.dataset.a]()));
  }

  _home(search) {
    const was = !!this._sel; this._sel = null; this._tab = "cards"; if (was) this._stage(); this._panel();
    if (search) setTimeout(() => this.$('.side input[aria-label="Search cards"]')?.focus(), 30);
  }

  // how many rows of the grid a card needs at the width it has now, measured at its own height (not stretched, not shrunk)
  _rowsOf(el) {
    const cd = el?.parentElement, G = this._G; if (!cd || !G || !cd.clientWidth) return 0;
    const keep = el.style.cssText; Object.assign(el.style, { zoom: "1", flex: "none", alignSelf: "flex-start", minHeight: "0", minWidth: "0", height: "auto", width: `${cd.clientWidth}px` });
    const h = el.offsetHeight; el.style.cssText = keep;
    return h ? Math.max(1, Math.ceil((h + G.gap - 2) / (G.ch + G.gap))) : 0;
  }
  _close() { if (this._menuOn) { this._menuOn = false; window.removeEventListener("location-changed", this._menuNav); window.removeEventListener("popstate", this._menuNav); } try { this._dlg.close(); } catch (e) { /* not open */ } this.remove(); }
  // Home Assistant's menu: the builder moves aside and the menu opens beside it. The work stays as it is; a tap back
  // on the builder closes the menu, and choosing a page in the menu leaves the builder (asking first when there are changes)
  _menu() {
    if (this._menuOn) return this._menuOff();
    const main = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main"); if (!main) return this._leave(true);
    const bar = () => main.shadowRoot?.querySelector("ha-sidebar")?.getBoundingClientRect(), edge = (r) => (r && r.width > 0 ? (getComputedStyle(this._dlg).direction === "rtl" ? innerWidth - r.left : r.right) : 0);
    this._menuOn = true; this._menuOpened = edge(bar()) <= 0;
    try { this._dlg.close(); } catch (e) { /* not open */ } this._dlg.show(); this._dlg.classList.add("aside");
    if (this._menuOpened) setTimeout(() => main.dispatchEvent(new CustomEvent("hass-toggle-menu", { detail: { open: true }, bubbles: true, composed: true })), 30);
    const fit = () => { const w = edge(bar()); if (this._menuOn && w > 0) this._dlg.style.setProperty("--aside", `${Math.round(w)}px`); };
    fit(); [200, 450].forEach((t) => setTimeout(fit, t));
    // the menu can also be closed from its own side (its close button, Esc): the builder then takes the whole screen again
    clearInterval(this._menuWatch); const t0 = Date.now(); this._menuWatch = setInterval(() => { if (!this._menuOn || !this.isConnected) return clearInterval(this._menuWatch); if (this._menuOpened && Date.now() - t0 > 900 && edge(bar()) <= 0) this._menuOff(true); }, 300);
    this._menuNav = () => { this._menuOff(true); this._leave(false); };
    window.addEventListener("location-changed", this._menuNav); window.addEventListener("popstate", this._menuNav);
    this._menuTap = (e) => { if (e.target.closest?.('[data-a="menu"]')) return; this._menuOff(); };
    this._dlg.addEventListener("pointerdown", this._menuTap, true);
  }
  _menuOff(keep) {
    if (!this._menuOn) return; this._menuOn = false; clearInterval(this._menuWatch);
    window.removeEventListener("location-changed", this._menuNav); window.removeEventListener("popstate", this._menuNav); this._dlg.removeEventListener("pointerdown", this._menuTap, true);
    this._dlg.classList.remove("aside"); this._dlg.style.removeProperty("--aside");
    try { this._dlg.close(); } catch (e) { /* not open */ } this._dlg.showModal?.();
    if (!keep && this._menuOpened) document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main")?.dispatchEvent(new CustomEvent("hass-toggle-menu", { detail: { open: false }, bubbles: true, composed: true }));
  }
  // Back: leave the builder, asking first when there are changes not saved yet
  _leave(menu) {
    const go = () => { if (menu) { const main = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main");
      setTimeout(() => main?.dispatchEvent(new CustomEvent("hass-toggle-menu", { detail: { open: true }, bubbles: true, composed: true })), 50); } };
    let changed = false; try { changed = JSON.stringify(this._out()) !== this._base; } catch (e) { changed = true; }
    if (!changed) { this._dropDraft(); this._close(); go(); return; }
    this._dlg.querySelector(".warn.leave")?.remove();
    const box = document.createElement("div"); box.className = "warn leave";
    box.innerHTML = `<div class="wb" role="alertdialog" aria-label="Save your changes?"><b>Save your changes?</b><span class="mu">You changed this screen and did not save it yet.</span>
      <div class="stk"><button class="btn go" data-l="save">Save and leave</button><button class="btn" data-l="drop">Leave without saving</button><button class="btn" data-l="stay">Stay here</button></div></div>`;
    localize(box, this._lng !== "en"); this._dlg.appendChild(box); box.querySelector('[data-l="save"]').focus();
    box.querySelector('[data-l="stay"]').addEventListener("click", () => box.remove());
    box.querySelector('[data-l="drop"]').addEventListener("click", () => { box.remove(); this._dropDraft(); this._close(); go(); });
    box.querySelector('[data-l="save"]').addEventListener("click", () => { box.remove(); this._after = go; this._save(); if (!this.stay && !this.isConnected) go(); });
  }

  // One tap: the cards of the other direction laid out for this one, in reading order. Wide cards take the whole width,
  // narrow ones go two side by side; each keeps its shape, and everything is shrunk evenly if it would not fit.
  _fromOther() {
    const d = this._dir, o = d === "land" ? "port" : "land";
    if (!flat(this._cfg.cards, o).some((c) => c[o])) return;
    this._push(); layoutOther(this._cfg.cards, o, d, GRID, screenSize(this._cfg)); this._bar(); this._stage(); this._panel();
  }

  // Save, but first say which cards still need a device chosen (they would show "pick one" on the wall)
  _save(anyway) {
    const need = anyway ? [] : this._needs();
    if (need.length) { this._warn(need); return; }
    const out = this._out(), leave = this._after; this._after = null;
    if (!this.stay) { this._dropDraft(); this.onsave?.(out); this._close(); return; }
    // saving keeps you here: a note says it worked, and the screen can be opened from it
    Promise.resolve(this.onsave?.(out)).then(() => { this._dropDraft(); this._base = JSON.stringify(out); if (leave) { this._close(); leave(); return; } this._bar(); this._toast("Saved", this.onopen && [this._w("See it"), () => { this._close(); this.onopen(); }]); },
      (e) => { this._after = null; this._toast(`${this._w("It could not be saved.")} ${e?.message || ""}`, null, true); });
  }
  _dirty() { try { return !!this._base && JSON.stringify(this._out()) !== this._base; } catch (e) { return true; } }
  _toast(text, act, bad) {
    this.$(".toast")?.remove(); const t = document.createElement("div"); t.className = `toast${bad ? " bad" : ""}`; t.setAttribute("role", "status"); t.innerHTML = `<span>${esc(this._w(text))}</span>${act ? `<button class="btn">${esc(act[0])}</button>` : ""}`;
    this._dlg.appendChild(t); t.querySelector("button")?.addEventListener("click", act?.[1]); clearTimeout(this._toT); this._toT = setTimeout(() => t.remove(), bad ? 8000 : 4500);
  }
  _help() {
    this.$(".warn")?.remove(); const box = document.createElement("div"); box.className = "warn"; box.setAttribute("role", "dialog");
    const L = [["mdi:gesture-tap", "Add a card", "Drag it from the list, or tap it. Groups above the list help you find it."], ["mdi:cursor-move", "Move it", "Drag the card. The dashed places show where it can go."], ["mdi:arrow-expand-all", "Resize it", "Pull the yellow corner, or pick Small, Medium or Large."],
      ["mdi:tune", "Change it", "Tap a card: its device, colours and settings open at the side."], ["mdi:file-multiple-outline", "More pages", "Press + above the screen. On the wall you swipe between pages."], ["mdi:phone-rotate-portrait", "Wide and tall", "A tablet can be turned. Each way keeps its own places; one tap makes one from the other."], ["mdi:undo", "Made a mistake?", "Undo brings back every step. Nothing changes on the wall until you press Save."]];
    box.innerHTML = `<div class="wb wide"><b>How it works</b><div class="help">${L.map(([i, a, b]) => `<ha-icon icon="${i}"></ha-icon><div><b>${a}</b><span class="mu">${b}</span></div>`).join("")}</div><div class="r3"><button class="btn go" data-x>Got it</button></div></div>`;
    localize(box, this._lng !== "en"); this._dlg.appendChild(box); const shut = () => box.remove(); box.querySelector("[data-x]").addEventListener("click", shut); box.addEventListener("click", (e) => { if (e.target === box) shut(); });
  }
  // a ready screen put in place of this one (Undo brings the old one back)
  _ready() {
    this.$(".warn")?.remove(); const box = document.createElement("div"); box.className = "warn"; box.setAttribute("role", "dialog");
    box.innerHTML = `<div class="wb wide"><b>Start from a ready screen</b><span class="mu">Its cards use your own devices. You can change anything after.</span><div class="tps">${Object.entries(TEMPLATES).map(([k, t]) => `<button data-t="${k}"><span class="sk">${sketchOf(k)}</span><b>${esc(t[0])}</b><small>${esc(SAYT[k] || "")}</small></button>`).join("")}</div><div class="r3"><button class="btn" data-x>Cancel</button></div></div>`;
    localize(box, this._lng !== "en"); this._dlg.appendChild(box); box.querySelector("[data-x]").addEventListener("click", () => box.remove()); box.addEventListener("click", (e) => { if (e.target === box) box.remove(); });
    box.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", async () => {
      box.querySelectorAll("button").forEach((x) => { x.disabled = true; }); const was = this._cfg.screen, k = b.dataset.t;
      try { const c = await makeTemplate(this._hass, k, k === "car" ? "car" : was?.preset || "auto"); this._push(); this.config = { ...c, type: this._cfg.type, screen: k === "car" ? c.screen || { preset: "car" } : was }; this._sel = null; box.remove(); this._bar(); this._stage(); this._panel(); }
      catch (e) { box.remove(); this._toast("It could not be made.", null, true); } }));
  }
  _needs() {
    const name = (t) => (this._cat || []).find((x) => x.config.type === t)?.name || String(t || "").replace(/^custom:/, ""), out = [];
    const all = (this._cfg.__pages || [{ cards: this._cfg.cards }]).flatMap((pg, i) => (pg.cards || []).map((c) => [c, i]));
    for (const [c, pi] of all) {
      const rec = this._live.get(c.id), bad = [];
      const look = (el) => { if (!el) return; if (el._setup) bad.push(name(`custom:${el.localName}`)); el.shadowRoot?.querySelectorAll("*").forEach((n) => { if (n._setup && n.localName?.startsWith("roost-")) bad.push(name(`custom:${n.localName}`)); }); };
      if (rec) look(rec.el);
      else if (c.card?.type && c.card.type !== STACK) { const cls = customElements.get(String(c.card.type).replace(/^custom:/, "")); if (cls?.prototype?.validate) { try { cls.prototype.validate.call({}, { ...cls.defaults, ...c.card }); } catch (e) { bad.push(name(c.card.type)); } } }
      bad.forEach((b) => out.push({ id: c.id, page: pi, name: b }));
    }
    return out;
  }
  _warn(need) {
    this.$(".warn")?.remove(); const box = document.createElement("div"); box.className = "warn"; box.setAttribute("role", "alertdialog");
    box.innerHTML = `<div class="wb"><b>${need.length === 1 ? "1 card still needs a device" : `${need.length} cards still need a device`}</b>
      <span class="mu">On the wall they would ask you to choose one. Tap a card to fix it, or save anyway.</span>
      <div class="wl">${need.map((n, i) => `<button class="row" data-fix="${i}"><span>${esc(n.name)}</span><b>${this._ar ? `الصفحة ${n.page + 1}` : `Page ${n.page + 1}`}</b></button>`).join("")}</div>
      <div class="r3"><button class="btn" data-w="back">Go back</button><button class="btn go" data-w="save">Save anyway</button></div></div>`;
    this._dlg.appendChild(box);
    box.querySelector('[data-w="back"]').addEventListener("click", () => box.remove());
    box.querySelector('[data-w="save"]').addEventListener("click", () => { box.remove(); this._save(true); });
    box.querySelectorAll("[data-fix]").forEach((b) => b.addEventListener("click", () => { const n = need[+b.dataset.fix]; box.remove(); if (n.page !== this._pg) this._goPg(n.page); this._sel = n.id; this._stage(); this._panel(); }));
  }

  // A draft of the work is kept in this browser as you go, so closing the tab by mistake loses nothing.
  _draftKey() { return this.draftKey ? `roost-builder-draft:${this.draftKey}` : null; }
  _keepDraft() { const k = this._draftKey(); if (!k || !this._base || !this._draftDone) return; clearTimeout(this._dt);
    this._dt = setTimeout(() => { try { const out = JSON.stringify(this._out()); if (out === this._base) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify({ at: Date.now(), base: this._base, cfg: out })); } catch (e) { /* no storage */ } }, 700); }
  _dropDraft() { clearTimeout(this._dt); const k = this._draftKey(); try { if (k) localStorage.removeItem(k); } catch (e) { /* no storage */ } }
  _offerDraft() {
    const k = this._draftKey(); if (!k) return; let d = null; try { d = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { d = null; }
    if (!d || d.base !== this._base || d.cfg === this._base) { this._draftDone = true; return; }
    const when = new Date(d.at), t = when.toLocaleString(this._hass?.locale?.language || undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
    const box = document.createElement("div"); box.className = "warn";
    box.innerHTML = `<div class="wb"><b>${this._ar ? "لديك تغييرات لم تُحفظ" : this._w("You have changes that were not saved")}</b><span class="mu">${this._ar ? `من ${t}. هل تريد استرجاعها؟` : `From ${t}. Bring them back?`}</span>
      <div class="r3"><button class="btn" data-w="no">${this._ar ? "لا، تجاهلها" : this._w("No, throw them away")}</button><button class="btn go" data-w="yes">${this._ar ? "استرجاعها" : this._w("Bring them back")}</button></div></div>`;
    this._dlg.appendChild(box);
    box.querySelector('[data-w="no"]').addEventListener("click", () => { box.remove(); this._dropDraft(); this._draftDone = true; });
    box.querySelector('[data-w="yes"]').addEventListener("click", () => { box.remove(); this._draftDone = true; this._push(); this.config = JSON.parse(d.cfg); this._bar(); this._stage(); this._panel(); });
  }

  // the big part first, the others stacked beside (or under) it; or an even grid
  _arrange(kind) {
    const d = this._dir, g = GRID[d], list = flat(this._cfg.cards, d); if (!list.length) return;
    this._push();
    if (kind === "grid") { const n = list.length, per = Math.ceil(Math.sqrt(n * (g.cols / g.rows))), rows = Math.ceil(n / per), w = Math.floor(g.cols / per), h = Math.floor(g.rows / rows); list.forEach((c, i) => { const row = Math.floor(i / per), k = row === rows - 1 ? n - row * per : per, a = Math.round(((i % per) * g.cols) / k), b = Math.round((((i % per) + 1) * g.cols) / k), hh = row === rows - 1 ? g.rows - row * h : h; c[d] = { x: a, y: row * h, w: b - a, h: hh }; }); } // the last row fills the screen too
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
    // the screen fits the space it has: never wider than the window, and on a phone at least a usable height
    const aw = Math.max(120, (st.clientWidth || this.clientWidth || window.innerWidth) - 56), ah = Math.max(160, (st.clientHeight || window.innerHeight * 0.4) - (window.innerWidth <= 760 ? 72 : 110));
    const mk = (this._cfg.__pages?.length || 1) > 1 && this._cfg.pager !== "none" ? 30 : 0, GH = H - mk; // the page marker takes the bottom
    const k = Math.min(aw / W, ah / H, 1.2), g = GRID[this._dir], gap = Number(this._cfg.gap) || 0, pad = roomFor(this._cfg.cards, this._dir, W, GH, gap, roundInset(this._cfg, W, GH));
    const mg = marginsOf(this._cfg), cg = colGapOf(this._cfg); Object.keys(pad).forEach((k) => { pad[k] += mg[k]; });
    const cw = (W - pad.l - pad.r - gap * 2 - cg * (g.cols - 1)) / g.cols, ch = (GH - pad.t - pad.b - gap * (g.rows + 1)) / g.rows;
    return { W, H, GH, mk, k: Math.max(0.05, k), g, gap, cg, cw, ch, pad, name: s.name, px: (p) => ({ l: pad.l + gap + p.x * (cw + cg), t: pad.t + gap + p.y * (ch + gap), w: p.w * cw + (p.w - 1) * cg, h: p.h * ch + (p.h - 1) * gap }) };
  }

  async _stage() {
    const sg = this._sg = (this._sg || 0) + 1; // a newer drawing of the screen replaces this one
    const st = this.$(".stage"), G = this._G = this._geo(), d = this._dir, c = this._cfg, shown = c.cards.filter((x) => x[d]);
    const other = c.cards.filter((x) => x[d === "land" ? "port" : "land"]).length;
    st.innerHTML = `<div class="hint">${other !== shown.length ? this._ar ? `${G.W} × ${G.H} · ${shown.length} بطاقة (${other} عند التدوير)` : `${esc(G.name)} · ${G.W} × ${G.H} · ${d === "land" ? "wide" : "tall"} screen: ${shown.length} card${shown.length === 1 ? "" : "s"} (${other} when turned). Each direction keeps its own cards, sizes and places.` : this._ar ? `${G.W} × ${G.H} · ${shown.length} بطاقة` : `${G.W} × ${G.H} · ${shown.length} card${shown.length === 1 ? "" : "s"}`}</div>
      <div class="pgbar" role="tablist" aria-label="Pages">${c.__pages.map((p, i) => `<button role="tab" data-pg="${i}" aria-pressed="${i === this._pg}">Page ${i + 1}</button>`).join("")}
        <button data-pg="new" aria-label="Add a page" data-tip="Add a page"><ha-icon icon="mdi:plus"></ha-icon></button>${c.__pages.length > 1 ? this._askPg ? `<button class="bad" data-pg="del">Tap again to delete this page</button>` : `<button class="bad" data-pg="del" aria-label="Delete this page" data-tip="Delete this page"><ha-icon icon="mdi:delete-outline"></ha-icon></button>` : ""}</div>
      <div class="dev${isRound(c) ? " round" : ""}" style="width:${G.W * G.k}px;height:${G.H * G.k}px"><div class="in" style="width:${G.W}px;height:${G.H}px;transform:scale(${G.k})"></div></div>
      <div class="tip"><span class="ti" aria-hidden="true">i</span><span>${this._multi?.size ? "Ctrl or Shift and tap to choose more cards." : this._sel && c.cards.find((x) => x.id === this._sel)?.float ? "Drag the bar to a corner, a side or the middle." : this._sel ? "Drag to move it · pull the yellow corner to resize it." : shown.length ? "Tap a card to change it, or drag one in from the list." : "Drag a card from the list onto the screen, or tap it."}</span>
        <span class="keys"><kbd>+</kbd> add <kbd>Del</kbd> remove <kbd>Esc</kbd> let go <kbd>Ctrl</kbd> choose several</span></div>`;
    st.onpointerdown = (e) => { if (!e.composedPath().some((n) => n.classList?.contains("w") || n.classList?.contains("tb") || n.classList?.contains("pgbar"))) { if (this._sel || this._multi?.size) { this._sel = null; this._multi?.clear(); this._stage(); this._panel(); } } };
    st.querySelectorAll("[data-pg]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); const v = b.dataset.pg;
      if (v === "new") { this._push(); // a new page gets the bars shown on every page (they come with _sync)
        this._cfg.__pages.push({ cards: [] }); this._goPg(this._cfg.__pages.length - 1); return; }
      if (v === "del") { if (!this._askPg) { this._askPg = true; clearTimeout(this._askPgT); this._askPgT = setTimeout(() => { this._askPg = false; this._stage(); }, 3000); this._stage(); return; }
        this._askPg = false; this._push(); this._cfg.__pages.splice(this._pg, 1); ["schemes", "page_hours"].forEach((k) => { if (Array.isArray(this._cfg[k])) this._cfg[k].splice(this._pg, 1); }); this._pg = Math.max(0, this._pg - 1); this._cfg.cards = this._cfg.__pages[this._pg].cards; this._sel = null; this._bar(); this._stage(); this._panel(); return; }
      this._goPg(Number(v)); }));
    const inn = st.querySelector(".in"); if (hasSchemes(this._cfg) || window.RoostSchemes?.get?.()) window.RoostSchemes?.set(schemeOf(this._cfg, this._pg)); this._paintBg();
    // nothing in this direction yet, but there is in the other: offer to lay it out in one tap
    if (!flat(c.cards, d).some((x) => x[d]) && flat(c.cards, d === "land" ? "port" : "land").some((x) => x[d === "land" ? "port" : "land"])) {
      const off = document.createElement("div"); off.className = "offer";
      off.innerHTML = `<ha-icon icon="mdi:phone-rotate-${d === "port" ? "portrait" : "landscape"}"></ha-icon><b>${d === "port" ? "This tall screen is empty" : "This wide screen is empty"}</b>
        <button class="btn go" data-from="1">${d === "port" ? "Make it from landscape" : "Make it from portrait"}</button><span class="mu">Your cards are laid out for you. You can change anything after.</span>`;
      st.querySelector(".dev").appendChild(off); off.querySelector("[data-from]").addEventListener("click", (e) => { e.stopPropagation(); this._fromOther(); });
    }
    else if (!shown.length) { // nothing here yet: what to do first
      const s0 = document.createElement("div"); s0.className = "start"; const first = !c.__pages.some((p) => p.cards.some((x) => !x.float));
      s0.innerHTML = `<ha-icon icon="mdi:gesture-tap"></ha-icon><b>${first ? "Drag your first card here" : "This page is empty"}</b><span>Or tap a card in the list. You can move and resize it after.</span>${first ? `<div class="r3">${wb("mdi:view-dashboard-outline", "Start from a ready screen", 'data-ready="1"', "go")}${wb("mdi:help-circle-outline", "How it works", 'data-h="1"')}</div>` : ""}`;
      st.querySelector(".dev").appendChild(s0); s0.querySelector("[data-ready]")?.addEventListener("click", () => this._ready()); s0.querySelector("[data-h]")?.addEventListener("click", () => this._help());
    }
    if (G.mk) { const m = document.createElement("div"), kind = MARKS[c.pager] ? c.pager : "dots"; m.className = `pmk ${kind}`; m.style.cssText = `top:${G.GH}px;height:${G.mk}px`;
      m.innerHTML = c.__pages.map((p, i) => `<span class="${i === this._pg ? "on" : ""}">${kind === "numbers" ? i + 1 : ""}</span>`).join(""); inn.appendChild(m); }
    for (const x of shown) {
      const r = x.float ? floatBox(x.card, x[d].at, G.W, G.GH, G.gap, roundInset(c, G.W, G.GH)) : x.full ? fullBox(x, G.W, G.GH) : G.px(x[d]), w = document.createElement("div");
      w.className = `w${x.when?.kind ? " wh" : ""}${x.locked ? " lk" : ""}${x.float ? (FLOAT_CARD.test(x.card?.type || "") ? " fl fc" : " fl") : ""}${x.own_height ? " oh" : ""}${x.full && !x.float ? " full" : ""}${this._multi?.has(x.id) ? " pick" : ""}${x.id === this._sel ? " sel" : ""}${!x.float && !x.full && shown.some((o) => o !== x && !o.float && !o.full && overlap(o[d], x[d])) ? " clash" : ""}`; w.dataset.id = x.id;
      w.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.w}px;height:${r.h}px`;
      w.innerHTML = `<div class="cd"${Number(x.pad) > 0 && !x.float ? ` style="padding:0 ${Number(x.pad)}px"` : ""}></div><button class="ov" aria-label="Select card"></button><span class="rz" role="img" aria-label="Resize"></span>`;
      const j = JSON.stringify(x.card); let rec = this._live.get(x.id);
      if (!rec || rec.j !== j) { rec = { j, el: await makeCard(lookOf(x.card, this._cfg.cards_surface, this._cfg.cards_glass), this._hass, true) }; this._live.set(x.id, rec); }
      if (sg !== this._sg) return;
      w.querySelector(".cd").appendChild(rec.el); inn.appendChild(w); noteIfEmpty(rec.el, w.querySelector(".cd"));
      this._drag(w, x, false); if (!x.float) this._drag(w, x, true);
    }
    this._tools();
    // the same as on the wall: on a small screen a card too tall for its place is shown smaller, whole
    this._place = () => inn.querySelectorAll(".w:not(.fl):not(.full)").forEach((w) => { const cd = w.querySelector(".cd"), el = cd?.firstElementChild, x = c.cards.find((q) => q.id === w.dataset.id); if (!el || !cd.clientHeight) return;
      fitPlace(cd, el, { grow: x?.grow !== false, shrink: c.fit !== false, small: fitOn(c, G.W, G.H) }); });
    [60, 300, 1200, 3500].forEach((t) => setTimeout(() => { if (sg === this._sg) this._place(); }, t));
    [300, 1200, 2400].forEach((t) => setTimeout(() => { if (sg !== this._sg) return; inn.querySelectorAll(".w.full .cd").forEach((cd) => fitFull(cd, cd.firstElementChild)); }, t));
  }

  // the chosen card's own little bar, right beside it: copy, smaller, bigger, fill, delete
  _tools() {
    this.shadowRoot.querySelector(".tb")?.remove(); const sel = this._cfg.cards.find((c) => c.id === this._sel), w = sel && [...this.shadowRoot.querySelectorAll(".w")].find((n) => n.dataset.id === sel.id), st = this.$(".stage"), dev = this.$(".dev"); if (!w || !dev) return;
    const t = document.createElement("div"), b = (k, icon, tip, word, cls = "") => `<button data-t="${k}" class="${cls}" aria-label="${tip}" data-tip="${tip}"><ha-icon icon="${icon}"></ha-icon>${word ? `<span>${word}</span>` : ""}</button>`, sized = !sel.float && !sel.full && !sel.locked; t.className = "tb"; t.setAttribute("role", "toolbar");
    t.innerHTML = `${b("dup", "mdi:content-copy", "Make a copy of it", "Copy")}${sized ? b("-1", "mdi:minus", "Smaller") + b("1", "mdi:plus", "Bigger") + b("fill", "mdi:arrow-expand-all", "Grow into the empty space", "Fill") : ""}${b("del", "mdi:delete-outline", "Delete the card", "Delete", "bad")}`;
    localize(t, this._lng !== "en"); st.appendChild(t);
    const S = st.getBoundingClientRect(), R = w.getBoundingClientRect(), D = dev.getBoundingClientRect(), tw = t.offsetWidth, th = t.offsetHeight, x = Math.max(6, Math.min(S.width - tw - 6, R.left - S.left + R.width / 2 - tw / 2)), top = R.top - S.top - th - 10, bot = R.bottom - S.top + 18;
    // above the card; under it when there is no room; inside its top edge when it fills the screen
    t.style.left = `${x + st.scrollLeft}px`; t.style.top = `${(R.top - D.top > 30 || top > D.top - S.top - th * 0.6 && top > 0 ? top : R.bottom + th + 24 < D.bottom ? bot : R.top - S.top + 10) + st.scrollTop}px`;
    t.querySelectorAll("[data-t]").forEach((n) => n.addEventListener("click", (e) => { e.stopPropagation(); const k = n.dataset.t; if (k === "dup") this._dup(sel); else if (k === "del") this._del(sel); else this._resize(sel, k); }));
  }
  _re() { this._bar(); this._stage(); this._panel(); }
  _dup(sel) { this._push(); const n = clone(sel); n.id = uid(); delete n.locked; ["land", "port"].forEach((k) => { if (n[k] && !n.float) n[k] = freeSpot(this._cfg.cards, k, n[k].w, n[k].h); }); this._cfg.cards.push(n); this._sel = n.id; this._re(); }
  _del(sel) { this._push(); this._cfg.cards = this._cfg.cards.filter((c) => c !== sel); this._sel = null; this._re(); }
  _resize(sel, v) {
    this._push(); const d = this._dir, g = GRID[d], p = sel[d];
    if (v === "fill") { // grow in every direction until it meets another card or the edge
      const others = flat(this._cfg.cards, d).filter((c) => c !== sel).map((c) => c[d]), ok = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= g.cols && r.y + r.h <= g.rows && !others.some((o) => overlap(o, r));
      let grew = true; while (grew) { grew = false; for (const t of [{ w: 1 }, { h: 1 }, { x: -1, w: 1 }, { y: -1, h: 1 }]) { const r = { x: p.x + (t.x || 0), y: p.y + (t.y || 0), w: p.w + (t.w || 0), h: p.h + (t.h || 0) }; if (ok(r)) { Object.assign(p, r); grew = true; } } }
    } else if (/^[sml]$/.test(v)) {
      const b = this._startSize(sel.card.type, d), need = this._rowsOf(this._live.get(sel.id)?.el) || b.h, k = v === "s" ? 0.67 : v === "l" ? 1.5 : 1, w = Math.max(1, Math.min(g.cols, Math.round((b.full ? g.cols / 2 : b.w) * k))), h = Math.max(1, Math.min(g.rows, Math.round((b.full ? g.rows / 2 : Math.min(b.h, Math.max(need, unit()))) * k)));
      sel[d] = placeNear(this._cfg.cards, d, { x: Math.max(0, Math.min(p.x, g.cols - w)), y: Math.max(0, Math.min(p.y, g.rows - h)), w, h }, sel.id, false);
    } else { p.w = Math.max(1, Math.min(g.cols - p.x, p.w + Number(v))); p.h = Math.max(1, Math.min(g.rows - p.y, p.h + Number(v))); }
    this._auto?.delete(`${sel.id}:${d}`); this._follow(sel, d); this._re();
  }
  // the places of the grid, shown while a card is being moved
  _dots(on) {
    const inn = this.$(".in"); inn?.querySelectorAll(".gd").forEach((n) => n.remove()); this.shadowRoot.querySelector(".start")?.style.setProperty("visibility", on ? "hidden" : ""); if (!on || !inn) return;
    const G = this._G, u = unit(), f = document.createDocumentFragment(); for (let y = 0; y < G.g.rows; y += u) for (let x = 0; x < G.g.cols; x += u) { const q = G.px({ x, y, w: u, h: u }), n = document.createElement("div"); n.className = "gd"; n.style.cssText = `left:${q.l}px;top:${q.t}px;width:${q.w}px;height:${q.h}px`; f.appendChild(n); }
    inn.prepend(f);
  }

  // after a card moved, only the red "overlapping" marks are brought up to date: the other cards are not drawn again
  _clash() {
    const d = this._dir, shown = this._cfg.cards.filter((c) => c[d] && !c.float && !c.full);
    this.shadowRoot.querySelectorAll(".w").forEach((n) => { const x = shown.find((c) => c.id === n.dataset.id); n.classList.toggle("clash", !!x && shown.some((o) => o !== x && overlap(o[d], x[d]))); });
  }

  // move (or resize by the corner): only the card being dragged is touched while the finger moves
  _drag(w, x, resize) {
    const h = w.querySelector(resize ? ".rz" : ".ov"), d = this._dir;
    h.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      // Ctrl or Shift (Cmd on a Mac): pick several cards, to keep them together in one column or one row
      if (!resize && !x.float && (e.ctrlKey || e.shiftKey || e.metaKey)) {
        this._multi ||= new Set(); if (this._sel && !this._multi.size) { const s0 = this._cfg.cards.find((c) => c.id === this._sel); if (s0 && !s0.float) this._multi.add(this._sel); }
        if (this._multi.has(x.id)) this._multi.delete(x.id); else this._multi.add(x.id);
        this._sel = null; this.shadowRoot.querySelectorAll(".w").forEach((n) => { n.classList.remove("sel"); n.classList.toggle("pick", this._multi.has(n.dataset.id)); });
        const tip = this.$(".tip .ti + span"); if (tip) tip.textContent = "Ctrl or Shift and tap to choose more cards."; this._panel(); return;
      }
      if (this._multi?.size) { this._multi.clear(); this.shadowRoot.querySelectorAll(".w.pick").forEach((n) => n.classList.remove("pick")); }
      // a locked card can be chosen and changed, but not dragged or resized by accident
      if (x.locked || x.full) { if (this._sel !== x.id) { this._sel = x.id; this.shadowRoot.querySelectorAll(".w").forEach((n) => n.classList.toggle("sel", n === w)); this._panel(); this._tools(); } return; }
      h.setPointerCapture(e.pointerId);
      const G = this._G, p0 = { ...x[d] }, sx = e.clientX, sy = e.clientY; let p = { ...p0 }, moved = false;
      if (x.float) { // a floating bar jumps between nine spots: corners, sides and the middle
        if (this._sel !== x.id) { this._sel = x.id; this.shadowRoot.querySelectorAll(".w").forEach((n) => n.classList.toggle("sel", n === w)); }
        const box = this.$(".in").getBoundingClientRect();
        const fm = (ev) => { const at = spotAt((ev.clientX - box.left) / G.k, (ev.clientY - box.top) / G.k, G.W, G.GH); if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
          moved = true; p = { at }; const r = floatBox(x.card, at, G.W, G.GH, G.gap, roundInset(this._cfg, G.W, G.GH)); w.style.left = `${r.l}px`; w.style.top = `${r.t}px`; w.style.width = `${r.w}px`; w.style.height = `${r.h}px`; };
        const fu = () => { h.removeEventListener("pointermove", fm); h.removeEventListener("pointerup", fu); h.removeEventListener("pointercancel", fu);
          if (moved && p.at !== p0.at) { this._push(); x[d] = p; this._bar(); } this._stage(); this._panel(); };
        h.addEventListener("pointermove", fm); h.addEventListener("pointerup", fu); h.addEventListener("pointercancel", fu); return;
      }
      // the side panel (with the card's own settings, slow to draw) waits until the card is let go, so the drag starts at once
      const newSel = this._sel !== x.id;
      if (newSel) { this._sel = x.id; this.shadowRoot.querySelectorAll(".w").forEach((n) => n.classList.toggle("sel", n === w)); }
      // The card follows the pointer smoothly (moved, not redrawn); an outline shows the grid place it will snap to.
      // While resizing only the outline changes size: the card is drawn at its new size once, when let go.
      let gh = null, raf = 0, last = null; const r0 = G.px(p0);
      const frame = () => { raf = 0; const ev = last; if (!ev) return;
        const fx = (ev.clientX - sx) / G.k, fy = (ev.clientY - sy) / G.k;
        const dx = Math.round(fx / (G.cw + G.cg)), dy = Math.round(fy / (G.ch + G.gap));
        p = resize ? { ...p0, w: Math.max(1, Math.min(G.g.cols - p0.x, p0.w + dx)), h: Math.max(1, Math.min(G.g.rows - p0.y, p0.h + dy)) }
          : { ...p0, x: Math.max(0, Math.min(G.g.cols - p0.w, p0.x + dx)), y: Math.max(0, Math.min(G.g.rows - p0.h, p0.y + dy)) };
        if (!moved && Math.hypot(fx, fy) * G.k < 4) return;
        if (!moved) { moved = true; this._dots(true); this.shadowRoot.querySelector(".tb")?.remove(); w.classList.add("drag"); gh = document.createElement("div"); gh.className = "gh"; w.parentNode.insertBefore(gh, w); }
        p = placeNear(this._cfg.cards, d, p, x.id, resize, p0);
        const r = G.px(p); gh.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.w}px;height:${r.h}px`;
        // guide lines where its edges line up with another card's
        w.parentNode.querySelectorAll(".gl").forEach((n) => n.remove());
        const lines = new Map();
        for (const o of flat(this._cfg.cards, d)) { if (o.id === x.id || !o[d]) continue; const q = o[d], R = G.px(q);
          for (const [a, b] of [[p.x, q.x], [p.x, q.x + q.w], [p.x + p.w, q.x], [p.x + p.w, q.x + q.w]]) if (a === b) { const X = a === p.x ? r.l : r.l + r.w; lines.set(`v${X}`, ["v", X, Math.min(r.t, R.t), Math.max(r.t + r.h, R.t + R.h)]); }
          for (const [a, b] of [[p.y, q.y], [p.y, q.y + q.h], [p.y + p.h, q.y], [p.y + p.h, q.y + q.h]]) if (a === b) { const Y = a === p.y ? r.t : r.t + r.h; lines.set(`h${Y}`, ["h", Y, Math.min(r.l, R.l), Math.max(r.l + r.w, R.l + R.w)]); } }
        for (const [k, at, from, to] of lines.values()) { const ln = document.createElement("div"); ln.className = "gl";
          ln.style.cssText = k === "v" ? `left:${at - 1}px;top:${from}px;width:2px;height:${to - from}px` : `top:${at - 1}px;left:${from}px;height:2px;width:${to - from}px`; w.parentNode.insertBefore(ln, w); }
        if (resize) w.style.transform = "";
        else w.style.transform = `translate(${Math.max(-r0.l, Math.min(G.W - r0.l - r0.w, fx))}px,${Math.max(-r0.t, Math.min(G.GH - r0.t - r0.h, fy))}px)`;
      };
      const mv = (ev) => { last = ev; if (!raf) raf = requestAnimationFrame(frame); };
      const up = () => { h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up);
        if (raf) { cancelAnimationFrame(raf); frame(); } gh?.remove(); w.parentNode?.querySelectorAll(".gl").forEach((n) => n.remove()); w.classList.remove("drag"); w.style.transform = ""; if (moved) this._dots(false);
        const changed = moved && (p.x !== p0.x || p.y !== p0.y || p.w !== p0.w || p.h !== p0.h);
        if (changed) { this._push(); x[d] = p; this._auto?.delete(`${x.id}:${d}`); this._follow(x, d); this._bar(); const r = G.px(p); w.style.left = `${r.l}px`; w.style.top = `${r.t}px`; w.style.width = `${r.w}px`; w.style.height = `${r.h}px`; this._clash(); if (fitOn(this._cfg, G.W, G.H)) setTimeout(() => { const cd = w.querySelector(".cd"); fitCell(cd, cd?.firstElementChild); }, 250); }
        if (changed || newSel) this._panel(); this._tools(); };
      h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
    });
  }

  // every card this Home Assistant has: custom ones say so themselves, plus a few of Home Assistant's own
  async _catalog() {
    const hass = this._hass, ids = Object.keys(hass?.states || {}), out = [], dh = demoHass(hass), dids = Object.keys(dh?.states || {});
    for (const cc of window.customCards || []) {
      if (!isRoostCard(cc?.type)) continue;
      let stub = {}, demo = {}; const cls = customElements.get(cc.type);
      try { if (cls?.getStubConfig) stub = (await cls.getStubConfig(hass, ids, ids)) || {}; } catch (e) { stub = {}; }
      // the picture uses the pretend home (or the card's own sample devices), so it always shows the whole card
      if (SAMPLE_CARDS.test(cc.type)) demo = { ...(cc.type === "roost-ev" ? stub : {}), sample: true };
      else { try { if (cls?.getStubConfig) demo = (await cls.getStubConfig(dh, dids, dids)) || {}; } catch (e) { demo = { ...stub }; } }
      // a panel is shown holding a few rooms, so its picture is not an empty box
      if (cc.type === "roost-panel") demo = { ...demo, cards: [{ type: "custom:roost-room", name: "Living room", icon: "mdi:sofa", temperature: "sensor.demo_living_temperature", humidity: "sensor.demo_living_humidity", entities: ["light.demo_living", "climate.demo_living_ac"] }, { type: "custom:roost-room", name: "Bedroom", icon: "mdi:bed-king", temperature: "sensor.demo_bedroom_temperature", entities: ["light.demo_bedroom", "cover.demo_blinds"] }] };
      out.push({ name: cc.name || cc.type, desc: cc.description || "", config: { ...stub, type: `custom:${cc.type}` }, demo: { ...demo, type: `custom:${cc.type}` }, ...(/^roost-(tour|3d-home)$/.test(cc.type) ? { needs: "atelier" } : {}) });
    }
    this._cat = out;
  }

  // How big a new card starts: the share of the screen the card itself asks for (a card that fills the screen, like
  // Roost Sky, Orbit, River or Deck, starts as the whole screen on an empty page), never the same small box for every card.
  _startSize(type, k) {
    const g = GRID[k], u = unit(); let want = null;
    try { const C = customElements.get(String(type).replace(/^custom:/, "")); want = C?.prototype?.getGridOptions?.call({ _config: {} }) || null; } catch (e) { want = null; }
    if (want?.columns === "full") return { full: true, w: g.cols, h: g.rows };
    const share = Number(want?.columns) > 0 ? Math.min(12, Number(want.columns)) / 12 : 1 / 3;
    // on a tall screen a card is as wide as the screen at most; on a wide one, half of a full-width Sections card is plenty
    const w = Math.max(2 * u, Math.min(g.cols, Math.round(g.cols * (k === "port" ? Math.min(1, share * 2) : share / 2) )));
    return { w, h: Math.max(2 * u, Math.min(g.rows, k === "port" ? Math.round(g.rows / 4) : 3 * u)) };
  }
  // the same card in the other direction takes the same share of that screen
  _mirror(p, from, to) { const a = GRID[from], b = GRID[to]; return { w: Math.max(1, Math.min(b.cols, Math.round((p.w * b.cols) / a.cols))), h: Math.max(1, Math.min(b.rows, Math.round((p.h * b.rows) / a.rows))) }; }
  // while a card has not been placed by hand in the other direction, it follows the size it is given here
  _follow(x, d) {
    const o = d === "land" ? "port" : "land"; if (!x || x.float || !x[d] || !this._auto?.has(`${x.id}:${o}`)) return;
    const g = GRID[o], m = this._mirror(x[d], d, o), all = x[d].w >= GRID[d].cols && x[d].h >= GRID[d].rows;
    x[o] = all ? { x: 0, y: 0, w: g.cols, h: g.rows } : freeSpot(this._cfg.cards.filter((c) => c !== x), o, m.w, m.h);
  }

  _add(item, at) {
    this._push(); const d = this._dir, o = d === "land" ? "port" : "land";
    const card = { id: uid(), card: clone(item.config), land: null, port: null };
    // the second card of a kind starts with the next device, not with the same one again
    const e0 = card.card.entity, H = this._hass?.states || {};
    if (typeof e0 === "string" && H[e0]) { this._sync(); const used = new Set(this._cfg.__pages.flatMap((pg) => pg.cards).filter((c) => c.card?.type === card.card.type).map((c) => c.card.entity)), dom = e0.split(".")[0], tile = card.card.type === "custom:roost-tile";
      if (used.has(e0) || tile) { const ids = Object.keys(H).filter((id) => H[id].state !== "unavailable" && !used.has(id) && !this._hass.entities?.[id]?.hidden && (tile ? SWITCHY.test(id) && !/^input_boolean/.test(id) : id.startsWith(`${dom}.`))); if (tile) ids.sort((a, b) => ["light", "switch", "fan"].indexOf(a.split(".")[0]) - ["light", "switch", "fan"].indexOf(b.split(".")[0])); if (ids[0]) card.card.entity = ids[0]; } }
    if (FLOATS.test(card.card.type || "")) { card.float = true; card.all_pages = true; card[d] = { at: at ? spotAt(at.x + at.w / 2, at.y + at.h / 2, GRID[d].cols, GRID[d].rows) : "bottom" }; card[o] = { at: "bottom" }; }
    else {
      const sz = this._startSize(card.card.type, d), empty = !flat(this._cfg.cards, d).some((c) => c[d] && !c.float);
      if (sz.full && empty) { card[d] = { x: 0, y: 0, w: GRID[d].cols, h: GRID[d].rows }; card[o] = { x: 0, y: 0, w: GRID[o].cols, h: GRID[o].rows }; }
      else {
        // no free room for it on this page: it goes on a new page, as pasting does, never on top of other cards
        const so = this._startSize(card.card.type, o), clash = (k, r) => flat(this._cfg.cards, k).some((c) => overlap(c[k], r));
        const fits = () => (at || !clash(d, freeSpot(this._cfg.cards, d, sz.w, sz.h))) && !clash(o, freeSpot(this._cfg.cards, o, so.w, so.h));
        if (!fits()) { this._sync(); const pages = this._cfg.__pages; pages.push({ cards: pages[0].cards.filter((x) => x.all_pages) }); this._goPg(pages.length - 1); at = null; }
        if (sz.full && !flat(this._cfg.cards, d).length) { card[d] = { x: 0, y: 0, w: GRID[d].cols, h: GRID[d].rows }; card[o] = { x: 0, y: 0, w: GRID[o].cols, h: GRID[o].rows }; }
        else { card[d] = at ? placeNear(this._cfg.cards, d, { ...at }, card.id, false) : freeSpot(this._cfg.cards, d, sz.w, sz.h); card[o] = freeSpot(this._cfg.cards, o, so.w, so.h); }
      }
      (this._auto ||= new Set()).add(`${card.id}:${o}`);
    }
    this._cfg.cards.push(card); this._sel = card.id; this._bar(); this._stage(); this._panel();
    // once it is drawn: a card taller than its start box (a thermostat, a media player) gets the height it needs, here and in the other direction
    if (!card.float && !card[d]?.full) setTimeout(() => {
      const need = this._rowsOf(this._live.get(card.id)?.el), p = card[d]; if (!need || !p || need === p.h || !this._cfg.cards.includes(card)) return;
      // a small card (a switch) starts at the height it needs, without empty space inside
      if (need < p.h) { const h = Math.max(unit(), need); if (h < p.h && this._auto?.has(`${card.id}:${o}`)) { card[d] = { ...p, h }; this._stage(); } return; }
      const grow = (k, rows) => { const q = card[k], r = { ...q, h: Math.min(GRID[k].rows - q.y, rows) }; if (r.h > q.h && !flat(this._cfg.cards, k).some((c) => c !== card && overlap(c[k], r))) card[k] = r; };
      grow(d, need); grow(o, Math.round((card[d].h * GRID[o].rows) / GRID[d].rows) + (o === "land" ? 1 : 0)); this._stage();
    }, 450);
  }

  // a card copied on another screen: the same share of the screen, in the first free place of this page
  _paste(cp) {
    if (!cp?.item) return; this._push(); const n = clone(cp.item); n.id = uid(); delete n.locked;
    const size = (k) => { const f = cp.from?.[k] || GRID[k];
      return [Math.max(1, Math.min(GRID[k].cols, Math.round((n[k].w * GRID[k].cols) / (f.cols || GRID[k].cols)))), Math.max(1, Math.min(GRID[k].rows, Math.round((n[k].h * GRID[k].rows) / (f.rows || GRID[k].rows))))]; };
    const dirs = ["land", "port"].filter((k) => n[k] && !n.float && typeof n[k].w === "number");
    const fits = (cards) => dirs.every((k) => { const [w, h] = size(k), r = freeSpot(cards, k, w, h); return !flat(cards, k).some((c) => overlap(c[k], r)); });
    // no room on this page: it goes on a new page, as moving a card to "A new page" does
    if (!fits(this._cfg.cards)) { this._sync(); const pages = this._cfg.__pages; pages.push({ cards: pages[0].cards.filter((x) => x.all_pages) }); this._goPg(pages.length - 1); }
    for (const k of dirs) { const [w, h] = size(k); n[k] = freeSpot(this._cfg.cards, k, w, h); }
    this._cfg.cards.push(n); this._sel = n.id; this._bar(); this._stage(); this._panel();
  }

  // Arabic or English, checked again as Roost Cards (which knows this screen's language) may load after the builder
  _w(en) { return trS(en) || en; }
  _lang() { const l = langOf(this._hass), ar = l === "ar"; if (l === this._lng && this._dlg?.dir) return; this._lng = TR = l; this._ar = ar;
    if (this._dlg) { this._dlg.dir = ar ? "rtl" : "ltr"; this._dlg.lang = l === "zh" ? "zh-Hans" : l; } localize(this.shadowRoot, l !== "en"); }

  _panel() {
    this._lang();
    const side = this.$(".side"), sel = this._cfg.cards.find((c) => c.id === this._sel);
    const picked = (this._multi ? [...this._multi] : []).map((id) => this._cfg.cards.find((c) => c.id === id)).filter((c) => c && !c.float);
    if (!sel && picked.length) { this._pickPanel(side, picked); return; }
    if (!sel) {
      if (side.dataset.pane !== this._tab || !side.querySelector(".tabs")) {
        side.dataset.pane = this._tab;
        side.innerHTML = `<div class="tabs seg" role="tablist">${[["cards", "Cards"], ["bg", "Background"], ["screen", "Screen"]].map(([k, t]) => `<button role="tab" data-tab="${k}" aria-pressed="${this._tab === k}">${t}</button>`).join("")}</div><div class="tp"></div>`;
        side.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { this._tab = b.dataset.tab; this._panel(); }));
      }
      const tp = side.querySelector(".tp");
      return this._tab === "bg" ? this._bgTab(tp) : this._tab === "screen" ? this._screenTab(tp) : this._gallery(tp);
    }
    side.dataset.pane = ""; if (this._openFor !== sel.id) { this._openFor = sel.id; this._opens = {}; }
    const d = this._dir, nm = sel.card.type === STACK ? stackName(sel.card) : (this._cat || []).find((x) => x.config.type === sel.card.type)?.name || String(sel.card.type).replace(/^custom:/, "");
    const cnt = (k) => this._cfg.cards.filter((c) => c[k]).length;
    side.innerHTML = `<div class="hd">${ib("mdi:arrow-left", "Back to all cards", 'data-a="back"', "flip")}<h2>${esc(nm)}</h2></div>
      ${FLOATS.test(sel.card.type || "") ? `<div class="box"><button class="row" data-float="1" aria-pressed="${!!sel.float}"><span>Float over the cards</span><b>${sel.float ? "On" : "Off"}</b></button>
        <span class="mu">${sel.float ? "It sits on top of the cards. Drag it, or pick a spot." : "It takes a place like a card."}</span>
        ${sel.float && FLOAT_CARD.test(sel.card.type || "") ? `<span class="mu" style="margin-top:6px">How big it is</span>
          <span class="seg" role="group" aria-label="How big it is">${[["small", "Small"], ["medium", "Medium"], ["large", "Large"]].map(([k, t]) => `<button data-fsize="${k}" aria-pressed="${(sel.card.float_size || "medium") === k}">${t}</button>`).join("")}</span>
          <span class="mu">Its cards show over the screen only when they are wanted; while you edit, all of them show.</span>` : ""}
        ${sel.float && sel[d]?.at === "bottom" && !FLOAT_CARD.test(sel.card.type || "") ? `<span class="mu" style="margin-top:6px">When the cards scroll</span>
          <span class="seg" role="group" aria-label="When the cards scroll"><button data-over="0" aria-pressed="${sel.card?.push_content !== false}">Fixed, cards stop above it</button><button data-over="1" aria-pressed="${sel.card?.push_content === false}">Floats over the cards</button></span>
          <span class="mu">${sel.card?.push_content === false ? "Cards slide under the bar, like a phone app." : "The bar never covers a card."}</span>` : ""}
        ${sel.float ? `<button class="row" data-every="1" aria-pressed="${!!sel.all_pages}"><span>Show it on every page</span><b>${sel.all_pages ? "On" : "Off"}</b></button>` : ""}</div>` : ""}
      ${sel.float && sel[d] ? `<div class="box"><b>Where it floats</b><div class="spots">${SPOTS.map(([k, a]) => `<button class="sp" data-spot="${k}" aria-pressed="${sel[d].at === k}" aria-label="${SPOT_NAMES[k]}" title="${SPOT_NAMES[k]}">${a}</button>`).join("")}</div>
        <span class="mu">${SPOT_NAMES[sel[d].at] || "Bottom"}: ${FLOAT_CARD.test(sel.card.type || "") ? "the cards float there" : sel[d].at === "left" || sel[d].at === "right" ? "a rail down the side" : "a bar across"}.</span></div>` : ""}
      <div class="box"><b>What it shows and how it looks</b><div class="ed"></div></div>
      ${sel[d] && !sel.float && !sel.full ? `<div class="box"><b>Size</b><div class="qk">${[["s", "Small"], ["m", "Medium"], ["l", "Large"]].map(([k, t]) => `<button class="btn wt" data-sz="${k}">${t}</button>`).join("")}</div>
        <div class="qk">${wb("mdi:minus", "Smaller", 'data-sz="-1"')}${wb("mdi:plus", "Bigger", 'data-sz="1"')}</div>${wb("mdi:arrow-expand-all", "Grow into the empty space", 'data-sz="fill"')}
        <span style="color:var(--muted);font-size:13px">${sel[d].w} wide · ${sel[d].h} tall, of ${GRID[d].cols} × ${GRID[d].rows}.</span></div>` : ""}
      ${!sel.float && isRoostCard(sel.card?.type) && !NO_POP.includes(String(sel.card?.type).replace(/^custom:/, "")) ? `<div class="box"><b>Pop-up</b>
        <span class="mu">${(sel.card.popup_items || []).length ? `Its own pop-up, with ${sel.card.popup_items.length} block${sel.card.popup_items.length === 1 ? "" : "s"}. It opens when the card is held.` : "Make the window that opens when the card is held: text, icons, buttons that do anything, switches, sliders and other Roost cards."}</span>
        <button class="btn go" data-popd="1"><ha-icon icon="mdi:card-bulleted-settings-outline"></ha-icon> ${(sel.card.popup_items || []).length ? "Change its pop-up" : "Design its pop-up"}</button></div>` : ""}
      <div class="box"><b>When it shows</b><span class="seg seg4" role="group" aria-label="When it shows">${[["", "Always"], ["hours", "At some hours"], ["people", "For some people"], ["state", "When a device is…"]].map(([k, t]) => `<button data-wk="${k}" aria-pressed="${(sel.when?.kind || "") === k}">${t}</button>`).join("")}</span>
        ${sel.when?.kind === "hours" ? `<div class="r3"><label class="mu">From<input type="time" data-wf="from" value="${esc(sel.when.from || "18:00")}"></label><label class="mu">Until<input type="time" data-wf="to" value="${esc(sel.when.to || "06:00")}"></label></div><span class="mu">Across midnight works too.</span>` : ""}
        ${sel.when?.kind === "people" ? `<div class="stk">${Object.values(this._hass?.states || {}).filter((st) => st.entity_id.startsWith("person.") && st.attributes.user_id).map((st) => `<label class="ck"><input type="checkbox" data-wu="${esc(st.attributes.user_id)}" ${(sel.when.users || []).includes(st.attributes.user_id) ? "checked" : ""}>${esc(st.attributes.friendly_name || st.entity_id)}</label>`).join("") || '<span class="mu">No people with a sign-in yet.</span>'}</div><span class="mu">It shows when one of them is signed in.</span>` : ""}
        ${sel.when?.kind === "state" ? `<label class="mu">Device<input list="rb-ents" data-wf="entity" value="${esc(sel.when.entity || "")}" placeholder="light.kitchen"></label><datalist id="rb-ents">${Object.keys(this._hass?.states || {}).sort().map((id) => `<option value="${esc(id)}">${esc(this._hass.states[id].attributes.friendly_name || "")}</option>`).join("")}</datalist>
          <div class="r3"><label class="mu"><span>${sel.when.not ? "Is not" : "Is"}</span><input data-wf="state" value="${esc(sel.when.state ?? "on")}" list="rb-sts"></label><button class="btn" data-wnot="1" style="align-self:flex-end">${sel.when.not ? "Is" : "Is not"}</button></div>
          <datalist id="rb-sts">${["on", "off", "home", "not_home", "open", "closed", "playing", "locked", "unlocked"].concat(this._hass?.states?.[sel.when.entity]?.state ? [this._hass.states[sel.when.entity].state] : []).map((v) => `<option value="${esc(v)}">`).join("")}</datalist>
          <span class="mu">Now: ${esc(this._hass?.states?.[sel.when.entity]?.state ?? "—")}</span>` : ""}
        ${sel.when?.kind ? '<span class="mu">Here in the builder it always shows, with a clock badge.</span>' : ""}</div>
      <details class="box" data-more ${this._moreOpen ? "open" : ""}><summary><span>More for this card</span><ha-icon icon="mdi:chevron-down"></ha-icon></summary>
      <div class="stk"><b>Show it on</b>
        <button class="row" data-show="land" aria-pressed="${!!sel.land}"><span>Wide screen (landscape)</span><b>${sel.land ? "Shown" : "Hidden"}</b></button>
        <button class="row" data-show="port" aria-pressed="${!!sel.port}"><span>Tall screen (portrait)</span><b>${sel.port ? "Shown" : "Hidden"}</b></button>
        <span style="color:var(--muted);font-size:13px">Landscape shows ${cnt("land")} · portrait shows ${cnt("port")}.</span></div>
      ${!sel.float ? `<div class="stk"><button class="row" data-oh="1" aria-pressed="${!!sel.own_height}"><span>Keep its own height (don't stretch)</span><b>${sel.own_height ? "On" : "Off"}</b></button>
        ${sel.own_height ? "" : `<button class="row" data-grow="1" aria-pressed="${sel.grow !== false}"><span>Grow and sit in the middle of its place</span><b>${sel.grow !== false ? "On" : "Off"}</b></button>`}
        <button class="row" data-lock="1" aria-pressed="${!!sel.locked}"><span>Lock it in place</span><b>${sel.locked ? "On" : "Off"}</b></button>
        <button class="row" data-full="1" aria-pressed="${!!sel.full}"><span>Fill the whole screen, in the middle</span><b>${sel.full ? "On" : "Off"}</b></button>
        ${sel.full ? `<label class="fl">Space around it <input type="range" min="0" max="${Math.max(40, Math.round(Math.min(this._G?.W || 480, this._G?.GH || 480) * 0.16))}" step="2" value="${fullMargin(sel, this._G?.W || 480, this._G?.GH || 480)}" data-fullm="1" aria-label="Space around it"></label><span class="mu">Best for one card on a small or round screen: a dial, a clock, a gauge. It is made as big as the screen allows.</span>${isRound(this._cfg) ? `<span class="mu">On a round screen the corners of a card are cut off: give it more space if something is missing.</span>` : ""}` : ""}</div>` : ""}
      ${!sel.float ? `<div class="stk"><b>Move or copy</b>
        <label class="mu">Move it to<select data-mvpg="1"><option value="">Choose a page</option>${this._cfg.__pages.map((_, i) => i === this._pg ? "" : `<option value="${i}">Page ${i + 1}</option>`).join("")}<option value="new">A new page</option></select></label>
        <button class="btn" data-cps="1"><ha-icon icon="mdi:content-copy"></ha-icon>Copy it for another screen</button>
        ${this._copied ? `<span class="mu ok">${esc(this._copied)}</span>` : ""}</div>` : ""}
        <div class="qk">${wb("mdi:eye-off-outline", d === "land" ? "Take it off the wide screen only" : "Take it off the tall screen only", 'data-a="hide"')}</div></details>
      <div class="qk">${wb("mdi:content-copy", "Make a copy", 'data-a="dup"')}${wb("mdi:delete-outline", "Delete", 'data-a="del"', "bad")}</div>`;
    const re = () => { this._bar(); this._stage(); this._panel(); };
    side.querySelector("[data-more]").addEventListener("toggle", (e) => { this._moreOpen = e.target.open; });
    side.querySelector('[data-a="back"]').addEventListener("click", () => { this._sel = null; this._stage(); this._panel(); });
    const spot = (k) => (sel.float ? { at: "bottom" } : freeSpot(this._cfg.cards, k, 4 * unit(), 3 * unit(), sel.id));
    side.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { this._push(); const k = b.dataset.show; sel[k] = sel[k] ? null : spot(k); if (!sel.land && !sel.port) sel[k] = spot(k); re(); }));
    side.querySelector("[data-float]")?.addEventListener("click", () => { this._push(); sel.float = !sel.float; if (!sel.float) delete sel.float;
      ["land", "port"].forEach((k) => { if (sel[k]) sel[k] = sel.float ? { at: "bottom" } : freeSpot(this._cfg.cards, k, GRID[k].cols, 1, sel.id); }); this._live.delete(sel.id); re(); });
    side.querySelector("[data-grow]")?.addEventListener("click", () => { this._push(); if (sel.grow === false) delete sel.grow; else sel.grow = false; re(); });
    side.querySelector("[data-oh]")?.addEventListener("click", () => { this._push(); if (sel.own_height) delete sel.own_height; else sel.own_height = true; re(); });
    side.querySelector("[data-full]")?.addEventListener("click", () => { this._push(); if (sel.full) { delete sel.full; delete sel.full_margin; } else { sel.full = true; if (/^custom:roost-(tile|hero)$/.test(sel.card?.type || "") && !sel.card.align) sel.card.align = "center"; } this._bar(); this._stage(); this._panel(); });
    side.querySelector("[data-fullm]")?.addEventListener("change", (e) => { this._push(); sel.full_margin = Number(e.target.value) || 0; this._bar(); this._stage(); });
    side.querySelector("[data-lock]")?.addEventListener("click", () => { this._push(); if (sel.locked) delete sel.locked; else sel.locked = true; this._bar(); this._stage(); this._panel(); });
    side.querySelectorAll("[data-fsize]").forEach((b) => b.addEventListener("click", () => { if ((sel.card.float_size || "medium") === b.dataset.fsize) return; this._push();
      sel.card = { ...sel.card, float_size: b.dataset.fsize }; if (sel.card.float_size === "medium") delete sel.card.float_size; this._live.delete(sel.id); this._bar(); this._stage(); this._panel(); }));
    side.querySelectorAll("[data-over]").forEach((b) => b.addEventListener("click", () => { const on = b.dataset.over === "1"; if ((sel.card?.push_content === false) === on) return;
      this._push(); const card = { ...sel.card }; if (on) card.push_content = false; else delete card.push_content; sel.card = card; this._live.delete(sel.id); this._bar(); this._stage(); this._panel(); }));
    side.querySelector("[data-every]")?.addEventListener("click", () => { this._push(); if (sel.all_pages) delete sel.all_pages; else sel.all_pages = true; this._sync(); re(); });
    side.querySelectorAll("[data-spot]").forEach((b) => b.addEventListener("click", () => { this._push(); sel[d] = { at: b.dataset.spot }; re(); }));
    side.querySelectorAll("[data-sz]").forEach((b) => b.addEventListener("click", () => this._resize(sel, b.dataset.sz)));
    // when it shows
    const setWhen = (w) => { this._push(); if (w) sel.when = w; else delete sel.when; this._bar(); this._stage(); this._panel(); };
    side.querySelectorAll("[data-wk]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.wk; if ((sel.when?.kind || "") === k) return;
      setWhen(k === "hours" ? { kind: "hours", from: "18:00", to: "06:00" } : k === "people" ? { kind: "people", users: [] } : k === "state" ? { kind: "state", entity: "", state: "on" } : null); }));
    side.querySelectorAll("[data-wf]").forEach((i) => i.addEventListener("change", () => { this._push(); sel.when = { ...sel.when, [i.dataset.wf]: i.value }; this._bar(); this._panel(); }));
    side.querySelectorAll("[data-wu]").forEach((i) => i.addEventListener("change", () => { this._push(); sel.when = { ...sel.when, users: [...side.querySelectorAll("[data-wu]:checked")].map((x) => x.dataset.wu) }; this._bar(); }));
    side.querySelector("[data-wnot]")?.addEventListener("click", () => { this._push(); sel.when = { ...sel.when, not: !sel.when.not }; this._bar(); this._panel(); });
    // move to a page of this screen
    side.querySelector("[data-mvpg]")?.addEventListener("change", (e) => { const v = e.target.value; if (!v) return; this._push(); this._sync();
      const pages = this._cfg.__pages; if (v === "new") pages.push({ cards: pages[0].cards.filter((x) => x.all_pages) }); const to = v === "new" ? pages.length - 1 : Number(v);
      this._cfg.__pages[this._pg].cards = this._cfg.__pages[this._pg].cards.filter((x) => x !== sel); this._cfg.cards = this._cfg.__pages[this._pg].cards;
      for (const k of ["land", "port"]) if (sel[k]) { const g = GRID[k]; sel[k] = freeIn(pages[to].cards, g, k, sel[k].w, sel[k].h); }
      pages[to].cards.push(sel); this._goPg(to); this._sel = sel.id; this._stage(); this._panel(); });
    // copy it for another screen: it is pasted there from Cards, so the other screen is saved only by its own builder
    side.querySelector("[data-cps]")?.addEventListener("click", () => {
      const it = clone(sel); delete it.id; delete it.locked;
      const ok = shelfPut({ item: it, from: { land: { ...GRID.land }, port: { ...GRID.port } }, name: sel.card?.type === STACK ? stackName(sel.card) : ((this._cat || []).find((x) => x.config.type === sel.card?.type)?.name || String(sel.card?.type || "").replace(/^custom:/, "")), t: Date.now() });
      this._copied = ok ? (this._ar ? "نُسخت. افتح الشاشة الأخرى في Roost Builder واضغط «الصق البطاقة المنسوخة» في البطاقات." : this._w("Copied. Open the other screen in Roost Builder and tap “Paste the copied card” in Cards.")) : (this._ar ? "تعذر النسخ." : this._w("Could not copy it."));
      clearTimeout(this._cpT); this._cpT = setTimeout(() => { this._copied = ""; if (this._sel) this._panel(); }, 6000); this._panel(); });
    side.querySelector("[data-popd]")?.addEventListener("click", () => this._popDesign(sel));
    side.querySelector('[data-a="dup"]').addEventListener("click", () => this._dup(sel));
    side.querySelector('[data-a="hide"]').addEventListener("click", () => { this._push(); sel[d] = null; if (!sel.land && !sel.port) this._cfg.cards = this._cfg.cards.filter((c) => c !== sel); this._sel = null; re(); });
    side.querySelector('[data-a="del"]').addEventListener("click", () => this._del(sel));
    this._cardEditor(side.querySelector(".ed"), sel);
  }

  // the card's own settings, exactly as it offers them in Home Assistant
  // a stack lists its cards: open one to change its settings, move it, take it out, or split the stack into separate cards
  // A group's list of cards. A group inside the group opens the same way, one level in, so every card can be reached.
  _stackEditor(box, sel) {
    this._opens ||= {}; const key = sel.id, open = this._opens[key] ?? null, nested = !!sel.commit;
    const items = sel.card.cards || [], name = (t, c) => (t === STACK ? stackName(c) : (this._cat || []).find((x) => x.config.type === t)?.name || String(t || "").replace(/^custom:/, ""));
    // write the changed group back: into its parent group, or (at the top) into the screen
    const commit = sel.commit || ((card, quiet) => { sel.card = card; this._bar();
      if (quiet) { const rec = this._live.get(sel.id); try { rec.el.setConfig(lookOf(card, this._cfg.cards_surface, this._cfg.cards_glass)); rec.j = JSON.stringify(card); } catch (e) { this._stage(); } }
      else { this._live.delete(sel.id); this._stage(); this._panel(); } });
    box.innerHTML = `<div class="stk">${items.map((it, i) => `<div class="si${open === i ? " op" : ""}"><button class="sn" data-i="${i}">${(it.card?.title || it.card?.name) ? `${esc(it.card.title || it.card.name)}<span class="mu"> · ${esc(name(it.card?.type, it.card))}</span>` : esc(name(it.card?.type, it.card))}</button>
        <button class="sb" data-up="${i}" aria-label="Move up" data-tip="Move up" ${i ? "" : "disabled"}><ha-icon icon="mdi:arrow-up"></ha-icon></button><button class="sb" data-dn="${i}" aria-label="Move down" data-tip="Move down" ${i < items.length - 1 ? "" : "disabled"}><ha-icon icon="mdi:arrow-down"></ha-icon></button><button class="sb bad" data-rm="${i}" aria-label="Take it out" data-tip="Take it out of the group"><ha-icon icon="mdi:close"></ha-icon></button></div>
        ${open === i ? '<div class="ed2"></div>' : ""}`).join("")}</div>
      <button class="row" data-fill="1" aria-pressed="${!!sel.card.fill}" style="margin-top:8px"><span>Stretch the cards to fill the group</span><b>${sel.card.fill ? "On" : "Off"}</b></button>
      <span class="mu" style="display:block">${sel.card.fill ? "Cards share the space equally." : "Each card keeps its own height."}</span>
      <div class="icr" style="margin-top:8px">${nested ? ib("mdi:arrow-collapse-up", "Move its cards out of it", 'data-flat="1"') : ib("mdi:call-split", "Split into separate cards", 'data-split="1"')}</div>`;
    const put = (fn) => { this._push(); const list = clone(items); fn(list); commit({ ...sel.card, cards: list }); };
    box.querySelectorAll(":scope > .stk > .si > [data-i]").forEach((b) => b.addEventListener("click", () => { this._opens[key] = open === +b.dataset.i ? null : +b.dataset.i; this._stackEditor(box, sel); }));
    box.querySelectorAll(":scope > .stk > .si > [data-up]").forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.up; put((l) => l.splice(i - 1, 0, l.splice(i, 1)[0])); }));
    box.querySelectorAll(":scope > .stk > .si > [data-dn]").forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.dn; put((l) => l.splice(i + 1, 0, l.splice(i, 1)[0])); }));
    box.querySelectorAll(":scope > .stk > .si > [data-rm]").forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.rm; this._opens[key] = null; put((l) => l.splice(i, 1)); }));
    box.querySelector(":scope > .icr > [data-split]")?.addEventListener("click", () => this._split(sel));
    box.querySelector(":scope > .icr > [data-flat]")?.addEventListener("click", () => sel.flatten());
    box.querySelector(":scope > [data-fill]").addEventListener("click", () => { this._push(); const c = { ...sel.card };
      if (c.fill) { delete c.fill; if (!nested) sel.own_height = true; } else { c.fill = true; if (!nested) delete sel.own_height; } commit(c); });
    const ed2 = box.querySelector(":scope > .stk > .ed2"), i = open;
    if (!ed2 || !items[i]) return;
    const sub = `${key}:${i}`, put1 = (card, quiet) => { const list = clone(sel.card.cards); list[i] = { ...list[i], card }; commit({ ...sel.card, cards: list }, quiet); };
    if (items[i].card?.type === STACK) {
      this._stackEditor(ed2, { id: sub, card: items[i].card, commit: put1,
        flatten: () => { this._opens[key] = null; put((l) => { l.splice(i, 1, ...(l[i].card.cards || []).map(clone)); }); } });
      return;
    }
    this._cardEditor(ed2, { id: sub, card: items[i].card }, (cfg) => { this._push(); put1(cfg, true); });
  }

  // several cards picked with Ctrl or Shift: keep them in one column or one row, sharing its space
  _pickPanel(side, picked) {
    side.dataset.pane = "";
    const d = this._dir, on = picked.filter((c) => c[d]), n = picked.length;
    // side by side when they share some height, otherwise one above the other
    const across = on.length > 1 && on.every((a) => on.every((b) => a === b || (a[d].y < b[d].y + b[d].h && b[d].y < a[d].y + a[d].h)));
    const KI = { col: "mdi:view-agenda-outline", row: "mdi:view-column-outline" }, btn = (k, t) => ib(KI[k], t, `data-keep="${k}"`, (k === "row") === across ? "go" : "");
    side.innerHTML = `<h2>${n} card${n === 1 ? "" : "s"} chosen</h2>
      <div class="box"><span class="mu">${n < 2 ? "To pick more cards, hold Ctrl or Shift and tap them." : "Join them: they move and resize together."}</span>
        ${n >= 2 ? `<div class="icr">${across ? btn("row", "Keep in one row") + btn("col", "Keep in one column") : btn("col", "Keep in one column") + btn("row", "Keep in one row")}${ib("mdi:view-grid-outline", "Keep in a grid", 'data-keep="grid"')}${ib("mdi:gesture-swipe-horizontal", "Keep in one swipe card", 'data-keep="swipe"')}</div>
        <span class="mu">Grid: rows and columns. Swipe card: one at a time, swipe for the next.</span>` : ""}</div>
      <div class="icr">${ib("mdi:selection-off", "Unselect", 'data-a="letgo"')}${ib("mdi:delete-outline", `Delete ${n === 1 ? "this card" : `these ${n} cards`}`, 'data-a="delall"', "bad")}</div>`;
    side.querySelectorAll("[data-keep]").forEach((b) => b.addEventListener("click", () => this._keep(picked, b.dataset.keep)));
    side.querySelector('[data-a="letgo"]').addEventListener("click", () => { this._multi.clear(); this._stage(); this._panel(); });
    side.querySelector('[data-a="delall"]').addEventListener("click", () => { this._push(); const gone = new Set(picked); this._cfg.cards = this._cfg.cards.filter((c) => !gone.has(c)); this._multi.clear(); this._bar(); this._stage(); this._panel(); });
  }

  _keep(picked, how) {
    this._push(); const row = how === "row";
    const d = this._dir, o = d === "land" ? "port" : "land", box = (k) => { const r = picked.map((c) => c[k]).filter(Boolean); if (r.length !== picked.length) return null;
      const x = Math.min(...r.map((p) => p.x)), y = Math.min(...r.map((p) => p.y)); return { x, y, w: Math.max(...r.map((p) => p.x + p.w)) - x, h: Math.max(...r.map((p) => p.y + p.h)) - y }; };
    const order = [...picked].sort((a, b) => { const p = a[d], q = b[d]; if (!p || !q) return 0; return row ? p.x - q.x || p.y - q.y : p.y - q.y || p.x - q.x; });
    // the group takes the space its cards had; if other cards sit between them, it takes the biggest part of that space that is free
    const others = this._cfg.cards.filter((c) => !order.includes(c)), fitBox = (k) => { const b = box(k); if (!b) return null; const first = order[0][k] || b; return placeNear(others, k, b, null, true, { ...first }) || { ...first }; };
    const n = order.length, at = fitBox(d) || freeSpot(this._cfg.cards, d, 4 * unit(), 3 * unit());
    // a grid: as many across as fit evenly (2 for 4 cards, 3 for 6 or 9), the cards read in order, row by row
    const across = Math.max(1, Math.ceil(Math.sqrt(n))), gap = Number(this._cfg.gap) || 0;
    // cards that kept their own height stay that tall in the group (as on the dashboard they came from); others share its space
    const own = order.every((c) => c.own_height || c.card?.type === STACK && !c.card.fill);
    const card = how === "swipe" ? { type: "custom:roost-swipe", cards: order.map((c) => clone(c.card)) }
      : how === "col" ? { type: STACK, ...(own ? {} : { fill: true }), gap, cards: order.flatMap(itemsOf) }
      : { type: STACK, ...(own && how !== "grid" ? {} : { fill: true }), gap, cards: order.map((c) => ({ card: clone(c.card), ...(row ? { part: 1 / n } : how === "grid" ? { part: 1 / across } : {}) })) };
    // cards split from a group with space at its sides give that space back to the new group
    const pads = new Set(order.map((c) => Number(c.pad) || 0)), pad = pads.size === 1 ? [...pads][0] : 0;
    if (pad > 0 && how !== "swipe") card.inset = pad;
    const g = { id: uid(), card, [d]: at, [o]: fitBox(o), ...(own && how !== "swipe" && how !== "grid" ? { own_height: true } : {}) };
    const gone = new Set(picked); this._cfg.cards = this._cfg.cards.filter((c) => !gone.has(c)).concat(g);
    if (!g[o]) g[o] = freeSpot(this._cfg.cards, o, 4 * unit(), 3 * unit(), g.id);
    this._multi?.clear(); this._sel = g.id; this._bar(); this._stage(); this._panel();
  }

  // a stack becomes separate cards, one under the other in the same space
  _split(sel) {
    this._push(); const d = this._dir, items = sel.card.cards || [], p = sel[d] || freeSpot(this._cfg.cards, d, 4 * unit(), 3 * unit());
    const rows = []; let row = [], used = 0;
    for (const it of items) { const part = Number(it.part) || 1; if (used + part > 1.001 && row.length) { rows.push(row); row = []; used = 0; } row.push(it); used += part; }
    if (row.length) rows.push(row);
    const each = Math.max(1, Math.floor(p.h / Math.max(1, rows.length))), made = [];
    rows.forEach((r, k) => { let x = p.x; r.forEach((it, j) => { const w = j === r.length - 1 ? p.x + p.w - x : Math.max(1, Math.round(p.w * (Number(it.part) || 1)));
      made.push({ id: uid(), card: clone(it.card), own_height: true, ...(Number(sel.card.inset) > 0 ? { pad: Number(sel.card.inset) } : {}), [d]: { x, y: p.y + k * each, w, h: k === rows.length - 1 ? p.h - k * each : each }, [d === "land" ? "port" : "land"]: null }); x += w; }); });
    this._cfg.cards = this._cfg.cards.filter((c) => c !== sel).concat(made); this._sel = null; this._bar(); this._stage(); this._panel();
  }

  async _cardEditor(box, sel, write) {
    if (sel.card?.type === STACK && !write) { this._stackEditor(box, sel); return; }
    // the card's own settings, whichever way it offers them: its own editor, or a form Home Assistant draws
    const type = String(sel.card.type || ""), tag = type.startsWith("custom:") ? type.slice(7) : `hui-${type}-card`;
    let cls = customElements.get(tag);
    if (!cls) { try { await Promise.race([customElements.whenDefined(tag), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* not known */ } cls = customElements.get(tag); }
    if (!cls) cls = this._live.get(sel.id)?.el?.constructor;
    let ed = null, form = null;
    try { if (cls?.getConfigElement) ed = await cls.getConfigElement(); } catch (e) { ed = null; }
    if (!ed) { try { form = cls?.getConfigForm ? await cls.getConfigForm() : null; } catch (e) { form = null; } }
    if (!box.isConnected) return;
    if (!ed && form?.schema) {
      ed = document.createElement("ha-form");
      ed.schema = form.schema; ed.data = sel.card;
      ed.computeLabel = form.computeLabel || ((x) => x.label || x.name);
      if (form.computeHelper) ed.computeHelper = form.computeHelper;
      ed.addEventListener("value-changed", (ev) => { ev.stopPropagation(); const v = ev.detail?.value; if (v) ed.dispatchEvent(new CustomEvent("config-changed", { detail: { config: { ...v, type } } })); });
    }
    if (!ed) { box.innerHTML = '<span style="color:var(--muted);font-size:13px">This card has no settings form. You can still change it later from Home Assistant\'s own editor.</span>'; return; }
    this._ed = ed;
    try { ed.hass = freshHass(this._hass); if (!form) { ed.lovelace = { views: [] }; ed.setConfig(sel.card); } } catch (e) { /* editor refuses */ }
    let t = 0;
    ed.addEventListener("config-changed", (ev) => { ev.stopPropagation(); const cfg = ev.detail?.config; if (!cfg) return; clearTimeout(t);
      t = setTimeout(() => { if (JSON.stringify(cfg) === JSON.stringify(sel.card)) return; if (write) { sel.card = cfg; if (form) ed.data = cfg; write(cfg); return; } this._push(); const d = this._dir, rec = this._live.get(sel.id), snug = sel[d] && !sel.float && !sel.full && !sel.own_height, was = snug ? this._rowsOf(rec?.el) : 0;
        sel.card = cfg; if (form) ed.data = cfg; this._bar();
        try { rec.el.setConfig(lookOf(cfg, this._cfg.cards_surface, this._cfg.cards_glass)); rec.j = JSON.stringify(cfg); } catch (e) { this._stage(); }
        // a setting that takes something out of the card (a button, a row, the picture) makes its box shorter by as much
        // (a whole new style that makes the card much shorter leaves the box alone: shrinking it would tear a hole in the screen,
        // and going back to the taller style would squeeze the card into the smaller box)
        if (was) setTimeout(() => { const now = this._rowsOf(this._live.get(sel.id)?.el); if (now && now < was && now >= was * 0.6 && sel[d] && sel[d].h >= was && this._sel === sel.id) { sel[d].h = Math.max(now, sel[d].h - (was - now)); this._stage(); } }, 500); }, 250); });
    box.innerHTML = ""; box.appendChild(ed);
  }

  _gallery(side) {
    const grp = this._q ? null : GROUPS.find((g) => g[0] === this._grp)?.[3], list = (this._cat || []).filter((x) => !this._grp || this._q || grp?.has(String(x.config.type).slice(13))).filter((x) => !this._q || `${x.name} ${x.desc} ${cardDesc(x)}`.toLowerCase().includes(this._q));
    if (!side.querySelector(".tiles")) {
      side.innerHTML = `<div class="shelf"></div><span style="color:var(--muted)">Drag a card onto the screen, or tap it to add it.</span>
        <input aria-label="Search cards" placeholder="Search cards" value="${esc(this._q)}"><div class="grs" role="group" aria-label="Kinds of cards"></div><div class="tiles"></div>`;
      side.querySelector("input").addEventListener("input", (e) => { this._q = e.target.value.trim().toLowerCase(); this._gallery(side); });
    }
    const gb = side.querySelector(".grs"); gb.innerHTML = GROUPS.map(([k, n, ic]) => `<button data-gr="${k}" aria-pressed="${!this._q && (this._grp || "") === k}"><ha-icon icon="${ic}"></ha-icon>${n}</button>`).join("");
    gb.querySelectorAll("[data-gr]").forEach((b) => b.addEventListener("click", () => { this._grp = b.dataset.gr; this._q = ""; side.querySelector("input").value = ""; this._gallery(side); }));
    const shelf = side.querySelector(".shelf"), cp = shelfGet();
    if (shelf) { shelf.innerHTML = cp ? `<div class="r3"><button class="btn go" data-paste="1"><ha-icon icon="mdi:content-paste"></ha-icon>Paste the copied card</button><button class="btn" data-unpaste="1" aria-label="Forget the copied card" title="Forget the copied card"><ha-icon icon="mdi:close"></ha-icon></button></div><span class="mu">${esc(cp.name || "")}</span>` : "";
      shelf.querySelector("[data-paste]")?.addEventListener("click", () => this._paste(cp));
      shelf.querySelector("[data-unpaste]")?.addEventListener("click", () => { shelfPut(null); this._gallery(side); });
      localize(shelf, this._lng !== "en"); }
    const tiles = side.querySelector(".tiles");
    tiles.innerHTML = this._cat ? list.map((x, i) => `<button class="tile" data-i="${i}"><span class="pv"></span><b>${esc(x.name)}</b><span class="d">${esc(cardDesc(x))}</span></button>`).join("") || (this._cat.length ? '<span style="color:var(--muted)">No card with that name.</span>' : (this._ar ? '<span style="color:var(--muted)">يستخدم Roost Builder بطاقات <b>Roost Cards</b>، وهي غير مثبتة. ابحث في HACS عن Roost Cards ونزّلها، ثم افتح المصمم مرة أخرى.</span>' : '<span style="color:var(--muted)">Roost Builder uses <b>Roost Cards</b>, and they are not installed. In HACS search for Roost Cards, download it, then open the builder again.</span>')) : '<span style="color:var(--muted)">Finding your cards…</span>';
    // the little pictures are the real cards, made only when they scroll into view
    const io = new IntersectionObserver((es) => es.forEach(async (en) => { if (!en.isIntersecting) return; io.unobserve(en.target); const it = list[Number(en.target.dataset.i)]; if (!it) return;
      const pv = en.target.querySelector(".pv"); if (!pv) return;
      // cards that show your home from Roost Atelier say so, unless Roost Atelier is installed
      if (it.needs === "atelier" && !customElements.get("roost-atelier-card") && !window.RoostAtelier) {
        pv.innerHTML = `<span class="nt"><ha-icon icon="mdi:floor-plan" style="--mdc-icon-size:28px"></ha-icon>${this._ar ? "يحتاج Roost Atelier" : this._w("Needs Roost Atelier")}</span>`; return; }
      const el = await makeCard(it.demo || it.config, demoHass(this._hass), true);
      // drawn at the size it has on a dashboard, then shrunk to fit its picture whole, in the middle
      const box = document.createElement("div"); box.className = "nat"; pv.appendChild(box); box.appendChild(el);
      const sz = naturalSize(el); box.style.width = `${sz.w}px`; if (sz.h) box.style.height = `${sz.h}px`;
      const fit = () => { const w = box.offsetWidth, h = box.offsetHeight, W = pv.clientWidth, H = pv.clientHeight; if (!w || !h || !W) return;
        // a long thin card (a row of chips) is drawn narrower once, so it wraps and reads at a size you can see
        if (!box.dataset.narrow && w > 320 && h / w < 0.2) { box.dataset.narrow = "1"; box.style.width = "320px"; return; }
        const k = Math.min(W / w, H / h, 1); box.style.transform = `translate(${(W - w * k) / 2}px,${(H - h * k) / 2}px) scale(${k})`; };
      new ResizeObserver(fit).observe(box); fit(); noteIfEmpty(el, pv); }), { root: this.$(".side"), rootMargin: "200px" });
    tiles.querySelectorAll(".tile").forEach((b) => { io.observe(b); this._tileDrag(b, list[Number(b.dataset.i)]); });
  }

  _bgTab(tp) {
    const bg = this._cfg.background || { kind: "none" }, set = (patch, quiet) => { if (!quiet) this._push(); this._cfg.background = { ...bg, ...patch }; this._bar(); this._paintBg(); this._bgTab(tp); };
    const sw = (on, style, label, attr) => `<button class="sw2" ${attr} aria-pressed="${on}"><span class="pv2" style="${style}"></span><span>${esc(label)}</span></button>`;
    tp.innerHTML = `<span class="mu">What is behind the cards.</span>
      <div class="sws">${sw(bg.kind === "none" || !bg.kind, "background:var(--primary-background-color,#111)", "Home Assistant's", 'data-k="none"')}
        ${Object.entries(BG_PRESETS).map(([k, v]) => sw(bg.kind === "preset" && bg.preset === k, `background:${v[1]}`, v[0], `data-p="${k}"`)).join("")}
        ${window.RoostSchemes ? sw(bg.kind === "scheme", `background:${window.RoostSchemes.wall() || "conic-gradient(from 210deg,#FFD9A8,#B9ECF0,#B8432F,#124A38,#FFD9A8)"}`, "Follows the colour scheme", 'data-k="scheme"') : ""}
        ${sw(bg.kind === "color", `background:${esc(bg.color || "#14172B")}`, "One colour", 'data-k="color"')}
        ${sw(bg.kind === "image", bg.url ? `background:#000 url(&quot;${esc(bg.url)}&quot;) center/cover` : "background:repeating-linear-gradient(45deg,var(--chip) 0 8px,var(--panel) 8px 16px)", "A picture", 'data-k="image"')}</div>
      ${bg.kind === "color" ? `<label class="fl">Colour <input type="color" value="${esc(bg.color || "#14172B")}" data-f="color"></label>` : ""}
      ${bg.kind === "image" ? `<label class="fl">Picture address<input type="url" placeholder="/local/wall.jpg or https://…" value="${esc(bg.url || "")}" data-f="url"></label>
        <span class="mu">${this._ar ? 'ضع صورة في مجلد <b>www</b> في Home Assistant واكتب <b>/local/</b> ثم اسمها، مثل ‎/local/wall.jpg.' : "Put a picture in Home Assistant's <b>www</b> folder and write <b>/local/</b> and its name, for example /local/wall.jpg."}</span>
        <label class="fl">Darker <input type="range" min="0" max="80" value="${Number(bg.dim) || 0}" data-f="dim"></label>
        <label class="fl">Blur <input type="range" min="0" max="20" value="${Number(bg.blur) || 0}" data-f="blur"></label>` : ""}`;
    tp.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => set({ kind: b.dataset.k })));
    tp.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => set({ kind: "preset", preset: b.dataset.p })));
    tp.querySelectorAll("[data-f]").forEach((i) => {
      i.addEventListener("input", () => { this._cfg.background = { ...this._cfg.background, [i.dataset.f]: i.type === "range" ? Number(i.value) : i.value }; this._paintBg(); });
      i.addEventListener("change", () => { this._push(); this._bar(); this._bgTab(tp); });
      i.addEventListener("focus", () => { this._bgBefore = JSON.stringify(this._cfg); });
    });
  }

  _screenTab(tp) {
    const c = this._cfg, n = c.night || { on: false, from: "22:00", to: "06:00", level: 60 }, put = (fn) => { this._push(); fn(); this._bar(); this._stage(); this._screenTab(tp); };
    const roundPreset = !!PRESETS.find((x) => x[0] === c.screen?.preset)?.[4];
    tp.innerHTML = `<div class="box"><button class="row" data-round="1" aria-pressed="${isRound(c)}" ${roundPreset ? "disabled" : ""}><span>Round screen: keep everything inside the circle</span><b>${isRound(c) ? "On" : "Off"}</b></button>
        <span class="mu">${roundPreset ? "This screen is round." : "Pick a round screen at the top, or turn this on."}</span></div>
      <div class="box"><b>Grid</b><span class="seg" role="group" aria-label="Grid"><button data-grid="simple" aria-pressed="${c.grid !== "fine"}">Simple · 12 × 8</button><button data-grid="fine" aria-pressed="${c.grid === "fine"}">Fine · 24 × 16</button></span>
        <span class="mu">Fine is for small strips and rows of buttons. Cards stay where they are.</span></div>
      <div class="box"><b>Pages</b><span class="mu">${this._ar ? `مع صفحتين أو أكثر تسحب بينها. المؤشر في الأسفل يبيّن الصفحة الظاهرة${c.__pages.length > 1 ? "" : " (أضف صفحة بزر + فوق الشاشة)"}.` : `With two or more pages you swipe between them. The marker at the bottom shows which page is in view${c.__pages.length > 1 ? "" : " (add a page with the + button above the screen)"}.`}</span>
        <span class="seg" role="group" aria-label="Page marker">${Object.entries(MARKS).map(([k, t]) => `<button data-mk="${k}" aria-pressed="${(MARKS[c.pager] ? c.pager : "dots") === k}">${t}</button>`).join("")}</span>
        <span class="mu">${this._ar ? "يمكن لزر في شريط التنقل فتح صفحة أيضاً: أعطه العنوان <b>#page-2</b>." : this._w("A button of the navigation bar can open a page too: give it the address <b>#page-2</b>.")}</span></div>
      ${window.RoostSchemes ? `<div class="box"><b>Colours of ${c.__pages.length > 1 ? `page ${this._pg + 1}` : "this screen"}</b><span class="mu">A colour scheme changes every card at once: the cards, the words and the colour of the chosen one.${c.__pages.length > 1 ? " Each page can wear its own." : ""}</span>
        <div class="sws">${[{ id: "", name: "The Roost look", wall: "linear-gradient(135deg,#141733,#6D4BFF)" }, ...window.RoostSchemes.list()].map((x) => `<button class="sw2" data-sch="${esc(x.id)}" aria-pressed="${schemeOf(c, this._pg) === x.id}"><span class="pv2" style="background:${x.wall}"></span><span>${esc(x.name)}</span></button>`).join("")}</div>
        ${c.__pages.length > 1 ? `<label class="fl">This page comes by itself at<input type="time" data-ph="1" value="${esc((c.page_hours || [])[this._pg] || "")}"></label><span class="mu">Give pages a time and the screen follows the day: each page shows from its time until the next page's time. Leave it empty for a page you only open yourself.</span>` : ""}
        <span class="mu">For the wallpaper to change with it, choose <b>Follows the colour scheme</b> in Background.</span></div>` : ""}
      <div class="box"><b>If a card is too tall</b><span class="seg" role="group" aria-label="If a card is too tall">${[["auto", "Automatic"], ["fit", "Shrink it"], ["scroll", "Scroll inside"]].map(([k, t]) => `<button data-fitm="${k}" aria-pressed="${(c.fit === true ? "fit" : c.fit === false ? "scroll" : "auto") === k}">${t}</button>`).join("")}</span>
        <span class="mu">${c.fit === true ? "Tall cards shrink to fit." : c.fit === false ? "A tall card scrolls inside its box." : "A card a little too tall shrinks to fit. A much taller one scrolls, except on small screens."}</span></div>
      <div class="box"><b>Space between cards</b><input type="range" min="0" max="28" value="${Number(c.gap) || 0}" data-g="1" aria-label="Space between cards"><span class="mu">${Number(c.gap) || 0} px</span></div>
      <div class="box"><b>All cards look like</b><div class="seg">${[["own", "As each is set"], ["glass", "Window glass"], ["frosted", "Frosted glass"], ["clear", "Clear"]].map(([v, l]) => `<button class="btn${(c.cards_surface || "own") === v ? " go" : ""}" data-cs="${v}">${l}</button>`).join("")}</div>
        <b>Movement</b><div class="seg">${[["lively", "Lively"], ["calm", "Calm"], ["off", "Off"]].map(([v, l]) => `<button class="btn${(c.motion || "lively") === v ? " go" : ""}" data-mv="${v}">${l}</button>`).join("")}</div>
        <b>Glass style</b><div class="seg" style="flex-wrap:wrap">${[["none", "Plain"], ["smoked", "Smoked"], ["milky", "Milky"], ["liquid", "Liquid"], ["crystal", "Crystal"], ["tinted", "Tinted"]].map(([v, l]) => `<button class="btn${(c.cards_glass || "none") === v ? " go" : ""}" data-cg="${v}">${l}</button>`).join("")}</div>
        <span class="mu">Glass looks best over a picture: choose one in Background.</span></div>
      <div class="box"><button class="row" data-w="1" aria-pressed="${!!c.wall}"><span>Wall screen: hide Home Assistant's bars</span><b>${c.wall ? "On" : "Off"}</b></button>
        <span class="mu">They come back when you edit.</span>
        ${c.wall ? hasFullButton(c) ? `<span class="mu">To bring them back, tap the full screen button.</span>` : `<span class="mu">A small button brings them back. Where should it go?</span>
        <span class="seg" role="group" aria-label="Exit button">${Object.entries(EXITS).map(([k, t]) => `<button data-ex="${k}" aria-pressed="${(EXITS[c.exit_button] ? c.exit_button : "bottom-right") === k}">${t}</button>`).join("")}</span>` : ""}</div>
      <div class="box"><button class="row" data-n="1" aria-pressed="${!!n.on}"><span>Dim the screen at night</span><b>${n.on ? "On" : "Off"}</b></button>
        ${n.on ? `<div class="r3"><label class="fl">From<input type="time" value="${esc(n.from)}" data-t="from"></label><label class="fl">Until<input type="time" value="${esc(n.to)}" data-t="to"></label></div>
        <label class="fl">How dark <input type="range" min="10" max="95" value="${Number(n.level) || 60}" data-t="level"></label><span class="mu">Touch it to light it up for 30 seconds.</span>` : ""}</div>
      <div class="box"><b>Screen saver</b><span class="mu">Shows a big clock when nobody touches the screen. A touch brings the cards back.</span>
        <span class="seg" role="group" aria-label="Screen saver">${[[0, "Off"], [2, "2 min"], [5, "5 min"], [10, "10 min"], [30, "30 min"]].map(([v, t]) => `<button data-sv="${v}" aria-pressed="${(Number(c.saver?.after) || 0) === v}">${t}</button>`).join("")}</span>
        ${c.saver?.after ? `<span class="seg" role="group" aria-label="Look">${[["clock", "Clock"], ["photos", "Clock on photos"]].map(([v, t]) => `<button data-sl="${v}" aria-pressed="${(c.saver.look || "clock") === v}">${t}</button>`).join("")}</span>
          ${c.saver.look === "photos" ? `<label class="fl">Photos (one address per line)<textarea data-sp="1" rows="3" placeholder="/local/photos/1.jpg">${esc(c.saver.photos || "")}</textarea></label><span class="mu">They change every 30 seconds.</span>` : ""}` : ""}</div>
      ${this._espBox(c)}`;
    tp.querySelectorAll("[data-grid]").forEach((b) => b.addEventListener("click", () => { const to = b.dataset.grid; if ((c.grid === "fine" ? "fine" : "simple") === to) return;
      put(() => { const f = to === "fine" ? 2 : 0.5; c.grid = to; if (to === "simple") delete c.grid;
        this._sync(); c.__pages.flatMap((pp) => pp.cards).forEach((x) => ["land", "port"].forEach((k) => { const p = x[k]; if (!p || x.float) return; const g = GRIDS[to][k];
          const nx = Math.min(g.cols - 1, Math.round(p.x * f)), ny = Math.min(g.rows - 1, Math.round(p.y * f));
          x[k] = { x: nx, y: ny, w: Math.max(1, Math.min(g.cols - nx, Math.round(p.w * f))), h: Math.max(1, Math.min(g.rows - ny, Math.round(p.h * f))) }; }));
        useGrid(c); }); }));
    tp.querySelectorAll("[data-sch]").forEach((b) => b.addEventListener("click", () => put(() => { const a = Array.isArray(c.schemes) ? [...c.schemes] : []; while (a.length < c.__pages.length) a.push(""); a[this._pg] = b.dataset.sch; if (a.some(Boolean)) c.schemes = a; else delete c.schemes; delete c.scheme;
      window.RoostSchemes?.set(schemeOf(c, this._pg)); this._live?.clear?.(); }))); // every card on the stage is made again, in the new colours
    tp.querySelector("[data-ph]")?.addEventListener("change", (e) => put(() => { const a = Array.isArray(c.page_hours) ? [...c.page_hours] : []; while (a.length < c.__pages.length) a.push(""); a[this._pg] = e.target.value || ""; if (a.some(Boolean)) c.page_hours = a; else delete c.page_hours; }));
    tp.querySelectorAll("[data-mk]").forEach((b) => b.addEventListener("click", () => put(() => { if (b.dataset.mk === "dots") delete c.pager; else c.pager = b.dataset.mk; })));
    tp.querySelector("[data-round]")?.addEventListener("click", () => put(() => { c.screen = { ...(c.screen || {}) }; if (c.screen.round) delete c.screen.round; else c.screen.round = true; }));
    tp.querySelectorAll("[data-fitm]").forEach((b) => b.addEventListener("click", () => put(() => { const k = b.dataset.fitm; if (k === "auto") delete c.fit; else c.fit = k === "fit"; })));
    const gi = tp.querySelector("[data-g]");
    gi.addEventListener("input", () => { c.gap = Number(gi.value); tp.querySelector(".box .mu").textContent = `${c.gap} px`; this._stage(); });
    gi.addEventListener("change", () => { this._undo.push(JSON.stringify({ ...c })); this._bar(); });
    tp.querySelector("[data-w]").addEventListener("click", () => put(() => { c.wall = !c.wall; }));
    tp.querySelectorAll("[data-mv]").forEach((b) => b.addEventListener("click", () => put(() => { if (b.dataset.mv === "lively") delete c.motion; else c.motion = b.dataset.mv; })));
    tp.querySelectorAll("[data-cg]").forEach((b) => b.addEventListener("click", () => put(() => { if (b.dataset.cg === "none") delete c.cards_glass; else c.cards_glass = b.dataset.cg; this._live.clear(); })));
    tp.querySelectorAll("[data-cs]").forEach((b) => b.addEventListener("click", () => put(() => { if (b.dataset.cs === "own") delete c.cards_surface; else c.cards_surface = b.dataset.cs; this._live.clear(); })));
    tp.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => put(() => { if (b.dataset.ex === "bottom-right") delete c.exit_button; else c.exit_button = b.dataset.ex; })));
    tp.querySelector("[data-n]").addEventListener("click", () => put(() => { c.night = { ...n, on: !n.on }; }));
    tp.querySelectorAll("[data-sv]").forEach((b) => b.addEventListener("click", () => put(() => { const v = Number(b.dataset.sv); if (!v) delete c.saver; else c.saver = { look: "clock", ...(c.saver || {}), after: v }; })));
    tp.querySelectorAll("[data-sl]").forEach((b) => b.addEventListener("click", () => put(() => { c.saver = { ...c.saver, look: b.dataset.sl }; })));
    tp.querySelector("[data-sp]")?.addEventListener("change", (e) => put(() => { c.saver = { ...c.saver, photos: e.target.value }; }));
    tp.querySelectorAll("[data-t]").forEach((i) => i.addEventListener("change", () => put(() => { c.night = { ...n, [i.dataset.t]: i.type === "range" ? Number(i.value) : i.value }; })));
    this._espWire(tp, put);
  }

  // ------------------------------------------------------------------ the pop-up designer
  // The window a card opens when it is held, made of blocks put on a live picture of it (drawn by Roost Cards).
  // Wide screens: blocks and look on the left, the pop-up in the middle, the chosen block on the right.
  // Phones and small tablets: three tabs (Add, Pop-up, Look); the chosen block's settings sit under the pop-up.
  _popDesign(sel) {
    const PB = window.RoostPopBlocks, dlg = this._dlg; if (!dlg) return;
    const st = { items: clone(sel.card.popup_items || []), i: -1, place: sel.card.popup_place || "bottom", size: sel.card.popup_size || "medium", motion: sel.card.popup_motion || "auto", feel: sel.card.popup_feel || "bouncy", header: sel.card.popup_header !== false, tab: "pop", left: "add" };
    const hist = [], fut = [], snap = () => JSON.stringify({ items: st.items, place: st.place, size: st.size, motion: st.motion, feel: st.feel, header: st.header });
    const first = snap(), keep = () => { hist.push(snap()); if (hist.length > 60) hist.shift(); fut.length = 0; };
    const host = document.createElement("div"); host.className = "ped"; host.setAttribute("role", "dialog"); host.setAttribute("aria-label", "Design the pop-up");
    dlg.appendChild(host); this._ped = { host, st, sel };
    const close = () => { host.remove(); this._ped = null; document.removeEventListener("keydown", onKey, true); };
    const nm = (this._cat || []).find((x) => x.config.type === sel.card.type)?.name || String(sel.card.type).replace(/^custom:roost-/, "");
    if (!PB) { host.innerHTML = `<div class="pbar"><b>Design the pop-up</b><span class="pgap"></span><button class="btn" data-pc="cancel">Close</button></div><div class="pempty"><b>Roost Cards needs an update</b><span class="mu">Update Roost Cards to make your own pop-ups.</span></div>`;
      host.querySelector("[data-pc]").addEventListener("click", () => host.remove()); localize(host, this._lng !== "en"); return; }
    const BL = [["title", "Title", "mdi:format-title", "A big line of words"], ["text", "Text", "mdi:text", "Words, on as many lines as you like"], ["button", "Button", "mdi:gesture-tap-button", "Does something when tapped"],
      ["switch", "Switch", "mdi:toggle-switch-outline", "Turns a device on or off"], ["slider", "Slider", "roost:dimmer", "Brightness, position, speed, volume or temperature"], ["value", "Value", "mdi:numeric", "Shows how a device is now"],
      ["icon", "Icon", "mdi:emoticon-outline", "A coloured icon"], ["picture", "Picture", "mdi:image-outline", "A photo or drawing"], ["space", "Space", "mdi:arrow-expand-vertical", "An empty gap"], ["card", "Roost card", "mdi:card-outline", "A whole Roost card inside the pop-up"]];
    const NEEDS = { switch: "Pick its device", slider: "Pick its device", value: "Pick its device", card: "Pick a card", picture: "Add a picture address" };
    const own = sel.card.entity, dom = String(own || "").split(".")[0];
    const seg = (k, label, opts) => `<b>${label}</b><span class="seg pseg" role="group" aria-label="${label}">${opts.map(([v, t]) => `<button data-${k}="${v}" aria-pressed="${st[{ pp: "place", ps: "size", pm: "motion", pf: "feel" }[k]] === v}">${t}</button>`).join("")}</span>`;
    host.innerHTML = `<div class="pbar"><ha-icon icon="mdi:card-bulleted-settings-outline"></ha-icon><div class="ptl"><b>Design the pop-up</b><span class="mu">${esc(nm)}</span></div><span class="pgap"></span>
        ${ib("mdi:undo", "Undo", 'data-pc="undo"')}${ib("mdi:redo", "Redo", 'data-pc="redo"')}
        <button class="btn" data-pc="try"><ha-icon icon="mdi:play-outline"></ha-icon><span>Try it</span></button><button class="btn" data-pc="cancel"><ha-icon icon="mdi:close"></ha-icon><span>Cancel</span></button><button class="btn go" data-pc="done"><ha-icon icon="mdi:check"></ha-icon><span>Done</span></button></div>
      <div class="ptabs" role="tablist"><button role="tab" data-tab="add">Add</button><button role="tab" data-tab="pop">Pop-up</button><button role="tab" data-tab="look">Look</button></div>
      <div class="pcols">
        <div class="ppal"><div class="pside" role="tablist"><button role="tab" data-left="add">Blocks</button><button role="tab" data-left="look">Look</button></div>
          <div class="padd"><span class="mu ptip">Tap a block to add it. On a computer you can also drag it onto the pop-up.</span>
            <div class="pbl">${BL.map(([k, t, ic, d]) => `<button class="pblk" data-blk="${k}"><ha-icon icon="${ic}"></ha-icon><span><b>${t}</b><small>${d}</small></span></button>`).join("")}</div>
            ${own ? `<button class="btn pfill" data-fill="1"><ha-icon icon="mdi:auto-fix"></ha-icon>Fill it for me</button><span class="mu">Adds the usual controls for ${esc(this._hass?.states?.[own]?.attributes?.friendly_name || own)}. You can change them after.</span>` : ""}</div>
          <div class="plook">
            ${seg("pp", "Where it opens", [["bottom", "Bottom"], ["center", "Middle"], ["side", "Side"]])}
            ${seg("ps", "How wide", [["small", "Small"], ["medium", "Medium"], ["large", "Large"]])}
            ${seg("pm", "How it arrives", [["auto", "Automatic"], ["up", "Up"], ["grow", "Grow"], ["side", "Side"], ["soft", "Soft"], ["none", "None"]])}
            ${seg("pf", "Feel of the movement", [["bouncy", "Bouncy"], ["jelly", "Jelly"], ["smooth", "Smooth"]])}
            <button class="row" data-ph="1" aria-pressed="${st.header}"><span>Show the card's name and icon at the top</span><b>${st.header ? "On" : "Off"}</b></button>
            <span class="mu">Colours, font and roundness of the pop-up are in Card settings, under Pop-up. Press Try it to see it move.</span></div></div>
        <div class="pprev"><div class="pph"></div><span class="mu phint"></span><div class="pprop pin"></div></div>
        <div class="pprop pout"></div></div>`;
    const prev = host.querySelector(".pph"), root = prev.attachShadow({ mode: "open" }), dark = !!this._hass?.themes?.darkMode;
    const name = sel.card.popup_title || sel.card.name || this._hass?.states?.[own]?.attributes?.friendly_name || "";
    const narrow = () => host.clientWidth <= 900, pane = () => host.querySelector(narrow() ? ".pin" : ".pout");
    const tabs = () => { host.dataset.tab = st.tab; host.dataset.left = st.left;
      host.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === st.tab)));
      host.querySelectorAll("[data-left]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.left === st.left))); };
    const bar = () => { host.querySelector('[data-pc="undo"]').disabled = !hist.length; host.querySelector('[data-pc="redo"]').disabled = !fut.length;
      host.querySelector(".phint").textContent = st.items.length ? (st.i >= 0 ? (this._ar ? "اسحب الكتلة لتحريكها، أو استخدم الأزرار تحت النافذة." : this._w("Drag the block to move it, or use the buttons under the pop-up.")) : (this._ar ? "اضغط كتلة لتغييرها." : this._w("Tap a block to change it."))) : ""; host.querySelector(".phint").style.marginTop = st.items.length && st.i >= 0 ? "60px" : ""; };
    let pd = null;
    const draw = () => {
      const kept = [...root.querySelectorAll(".pb-card>*")];
      root.innerHTML = `<style>:host{display:block;font-family:Inter,system-ui,sans-serif;color:${dark ? "#EEF0FF" : "#161936"}}
        .sh{box-sizing:border-box;width:${{ small: 380, medium: 520, large: 680 }[st.size] || 520}px;max-width:100%;margin:0 auto;border-radius:${st.place === "bottom" ? "28px 28px 0 0" : "28px"};background:${dark ? "#141831" : "#FFFFFF"};padding:16px 18px 22px;display:flex;flex-direction:column;gap:14px;box-shadow:0 20px 50px -20px rgba(0,0,0,.5)}
        .hdr{display:flex;align-items:center;gap:12px}.hdr .ic{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#6D4BFF,#B794FF);color:#fff}.hdr b{font-size:17px;flex:1;min-width:0;overflow-wrap:anywhere}
        .x{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${dark ? "#1D2244" : "#EEF0FA"};--mdc-icon-size:18px}
        ${PB.css(dark)}
        .pg{min-height:120px;border-radius:16px;outline:2px dashed transparent;outline-offset:6px}.pg.over{outline-color:#7C5CFF}
        .pb{cursor:pointer;touch-action:manipulation}.pb:focus-visible{outline:3px solid #7C5CFF;outline-offset:2px}.pb.sel{outline:3px solid #FFC83D;outline-offset:2px;cursor:grab;touch-action:none}.pb.ghosted{opacity:.35}
        .pb.need::after{content:attr(data-need);position:absolute;inset-inline-end:8px;top:-10px;font:600 11px/1 Inter,system-ui,sans-serif;padding:5px 8px;border-radius:999px;background:#FFC83D;color:#2A1F00;pointer-events:none}
        .mark{grid-column:1/-1;height:4px;border-radius:2px;background:#7C5CFF;margin:-8px 0}
        .tools{position:absolute;z-index:5;display:flex;gap:4px;padding:4px;border-radius:14px;background:${dark ? "#232A5C" : "#1A1F3D"};box-shadow:0 8px 20px -6px rgba(0,0,0,.5)}
        .tools button{all:unset;cursor:pointer;width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#fff;--mdc-icon-size:20px}.tools button:hover,.tools button:focus-visible{background:rgba(255,255,255,.16)}.tools button:disabled{opacity:.35;cursor:default}.tools .del{color:#FF8FA8}
        .none{grid-column:span 4;display:flex;flex-direction:column;gap:6px;align-items:center;justify-content:center;min-height:140px;border:2px dashed ${dark ? "#2E3560" : "#D5D9EC"};border-radius:16px;color:${dark ? "#A9B1E3" : "#4A5178"};font-size:15px;text-align:center;padding:16px}
        .none b{color:${dark ? "#EEF0FF" : "#161936"}}.wrap{position:relative}
        button{font:inherit}input{pointer-events:none}</style>
        <div class="sh">${st.header ? `<div class="hdr">${sel.card.icon || own ? `<div class="ic"><ha-icon icon="${esc(sel.card.icon || this._hass?.states?.[own]?.attributes?.icon || "mdi:card-bulleted-outline")}"></ha-icon></div>` : ""}<b>${esc(name)}</b><span class="x"><ha-icon icon="mdi:close"></ha-icon></span></div>` : ""}
        <div class="wrap">${st.items.length ? PB.html(st.items, this._hass, dark, true) : `<div class="pg"><div class="none"><b>${this._ar ? "النافذة فارغة" : this._w("This pop-up is empty")}</b><span>${this._ar ? "أضف كتلاً من «أضف»: اضغط واحدة، أو اسحبها إلى هنا." : this._w("Add blocks: tap one in the list, or drag it here.")}</span></div></div>`}</div></div>`;
      PB.cards?.(root, st.items, this._hass, true, kept);
      root.querySelectorAll(".pb").forEach((b) => { const i = +b.dataset.i, it = st.items[i]; b.tabIndex = 0; b.setAttribute("role", "button"); b.removeAttribute("draggable");
        b.setAttribute("aria-label", `${(BL.find((x) => x[0] === it.type) || [])[1] || it.type}${it.text ? `: ${it.text}` : ""}`);
        const need = (["switch", "slider", "value"].includes(it.type) && !it.entity) || (it.type === "card" && !it.card?.type) || (it.type === "picture" && !it.image);
        if (need) { b.classList.add("need"); b.dataset.need = this._w(NEEDS[it.type]); }
        if (i === st.i) b.classList.add("sel");
        b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(i); } });
        b.addEventListener("pointerdown", (e) => grab(e, { move: i }));
        b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (pd?.moved) return; pick(i); }); });
      root.querySelector(".sh").addEventListener("click", (e) => { if (!e.composedPath().some((x) => x.classList?.contains("pb") || x.classList?.contains("tools"))) { st.i = -1; draw(); props(); } });
      // the chosen block's own buttons, under the pop-up
      const sb = root.querySelector(".pb.sel");
      if (sb) { const t = document.createElement("div"); t.className = "tools"; t.setAttribute("role", "toolbar");
        const L = (en) => this._w(en);
        t.innerHTML = `<button data-t="-1" aria-label="${L("Move earlier")}" title="${L("Move earlier")}" ${st.i === 0 ? "disabled" : ""}><ha-icon icon="mdi:arrow-up"></ha-icon></button><button data-t="1" aria-label="${L("Move later")}" title="${L("Move later")}" ${st.i === st.items.length - 1 ? "disabled" : ""}><ha-icon icon="mdi:arrow-down"></ha-icon></button><button data-t="dup" aria-label="${L("Duplicate")}" title="${L("Duplicate")}"><ha-icon icon="mdi:content-copy"></ha-icon></button><button class="del" data-t="del" aria-label="${L("Delete this block")}" title="${L("Delete this block")}"><ha-icon icon="mdi:delete-outline"></ha-icon></button>`;
        const wrap = root.querySelector(".wrap"); wrap.appendChild(t);
        const r = sb.getBoundingClientRect(), w = wrap.getBoundingClientRect(), tw = 4 * 36 + 3 * 4 + 8;
        // under the whole pop-up, in the middle: it never covers a block or the hint
        const sh = root.querySelector(".sh").getBoundingClientRect(); t.style.top = `${sh.bottom - w.top + 10}px`; t.style.left = `${Math.max(0, (w.width - tw) / 2)}px`;
        t.querySelectorAll("button").forEach((x) => x.addEventListener("click", (e) => { e.stopPropagation(); act(x.dataset.t); })); }
      localize(root, this._lng !== "en"); bar();
    };
    const pick = (i) => { st.i = i; draw(); props(); if (narrow()) requestAnimationFrame(() => host.querySelector(".pin")?.scrollIntoView({ behavior: "smooth", block: "nearest" })); };
    const act = (k) => { const i = st.i; if (i < 0) return; keep();
      if (k === "del") { st.items.splice(i, 1); st.i = Math.min(i, st.items.length - 1); if (!st.items.length) st.i = -1; }
      else if (k === "dup") { st.items.splice(i + 1, 0, clone(st.items[i])); st.i = i + 1; }
      else { const j = i + Number(k); if (j < 0 || j >= st.items.length) { hist.pop(); return; } const [x] = st.items.splice(i, 1); st.items.splice(j, 0, x); st.i = j; }
      draw(); props(); };
    // where a dragged block would land: before or after the block under the pointer
    const target = (x, y) => { const g = root.querySelector(".pg"); if (!g) return 0; const el = root.elementFromPoint?.(x, y), b = el?.closest?.(".pb");
      if (!b) { const r = g.getBoundingClientRect(); return y < r.top + 20 ? 0 : st.items.length; }
      const r = b.getBoundingClientRect(), i = +b.dataset.i, side = r.width < g.clientWidth * 0.6 ? (this._ar ? x < r.left + r.width / 2 : x > r.left + r.width / 2) : y > r.top + r.height / 2; return i + (side ? 1 : 0); };
    const mark = (t) => { root.querySelector(".mark")?.remove(); root.querySelector(".pg")?.classList.toggle("over", t != null); if (t == null) return;
      const m = document.createElement("div"); m.className = "mark"; const pbs = root.querySelectorAll(".pb"), g = root.querySelector(".pg"); if (!g) return;
      if (t < pbs.length) g.insertBefore(m, pbs[t]); else g.appendChild(m); };
    const inPrev = (x, y) => { const r = host.querySelector(".pprev").getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; };
    // one way of dragging for mouse, pen and finger: a new block from the list, or a block already on the pop-up
    // (a finger holds still for a moment first, so the page still scrolls under it)
    const grab = (e, what) => {
      if (e.button > 0) return; const sx = e.clientX, sy = e.clientY, touch = e.pointerType === "touch", src = e.currentTarget, quick = !touch || (what.move != null && what.move === st.i); let on = false, ghost = null, tm = 0, t = null;
      pd = { moved: false };
      const start = (ev) => { on = true; pd.moved = true; try { src.setPointerCapture(e.pointerId); } catch (err) { /* gone */ }
        ghost = document.createElement("div"); ghost.className = "pghost"; const it = what.move != null ? st.items[what.move] : { type: what.add };
        ghost.innerHTML = `<ha-icon icon="${(BL.find((x) => x[0] === it.type) || [])[2] || "mdi:square"}"></ha-icon>${esc(this._w((BL.find((x) => x[0] === it.type) || [])[1] || ""))}`;
        host.appendChild(ghost); if (what.move != null) root.querySelector(`.pb[data-i="${what.move}"]`)?.classList.add("ghosted"); mv(ev); };
      const mv = (ev) => { if (!on) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) { if (!quick) return stop(); start(ev); } return; }
        ev.preventDefault(); ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`; t = inPrev(ev.clientX, ev.clientY) ? target(ev.clientX, ev.clientY) : null; mark(t); };
      const up = () => { const was = on, to = t; stop();
        if (!was) { if (what.add) add(what.add); return; }
        if (to == null) return draw();
        if (what.add) return add(what.add, to);
        const f = what.move; if (f === to || f + 1 === to) return draw(); keep(); const [it] = st.items.splice(f, 1); const j = f < to ? to - 1 : to; st.items.splice(j, 0, it); st.i = j; draw(); props(); };
      const stop = () => { clearTimeout(tm); window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", stop, true); ghost?.remove(); mark(null); setTimeout(() => { if (pd) pd.moved = false; }, 0); };
      if (!quick) tm = setTimeout(() => start(e), 380);
      window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", stop, true);
    };
    const ents = (d) => ({ entity: { ...(d ? { domain: d } : {}) } });
    const COLS = [["none", "Normal"], ["purple", "Purple"], ["blue", "Blue"], ["teal", "Teal"], ["green", "Green"], ["amber", "Amber"], ["coral", "Coral"], ["pink", "Pink"], ["slate", "Slate"]].map(([value, label]) => ({ value, label }));
    const SLIDE = ["light", "cover", "fan", "media_player", "climate", "input_number", "number"];
    const SCHEMA = {
      title: [{ name: "text", label: "Words", selector: { text: {} } }, { name: "size", label: "Size", selector: { select: { mode: "dropdown", options: [{ value: "s", label: "Small" }, { value: "normal", label: "Normal" }, { value: "l", label: "Big" }] } } }, { name: "align", label: "Line up", selector: { select: { mode: "dropdown", options: [{ value: "start", label: "Start" }, { value: "center", label: "Middle" }, { value: "end", label: "End" }] } } }],
      icon: [{ name: "icon", label: "Icon", selector: { icon: {} } }, { name: "color", label: "Colour", selector: { select: { mode: "dropdown", options: COLS } } }, { name: "size", label: "Size", selector: { select: { mode: "dropdown", options: [{ value: "normal", label: "Normal" }, { value: "big", label: "Big" }] } } }],
      button: [{ name: "text", label: "Words on it", selector: { text: {} } }, { name: "icon", label: "Icon", selector: { icon: {} } }, { name: "color", label: "Colour", selector: { select: { mode: "dropdown", options: COLS } } },
        { name: "entity", label: "Its device (for Switch on or off)", selector: ents() }, { name: "tap_action", label: "What it does when tapped", selector: { ui_action: {} } }, { name: "close", label: "Close the pop-up after", selector: { boolean: {} } }],
      switch: [{ name: "entity", label: "Device", selector: ents() }, { name: "text", label: "Name (empty: the device's name)", selector: { text: {} } }, { name: "icon", label: "Icon", selector: { icon: {} } }],
      slider: [{ name: "entity", label: "Device (light, curtain, fan, speaker, AC or a number)", selector: { entity: { domain: SLIDE } } }, { name: "text", label: "Name (empty: the device's name)", selector: { text: {} } }],
      value: [{ name: "entity", label: "Device", selector: ents() }, { name: "text", label: "Name (empty: the device's name)", selector: { text: {} } }],
      picture: [{ name: "image", label: "Picture address, like /local/photo.jpg", selector: { text: {} } }, { name: "text", label: "What it shows (for screen readers)", selector: { text: {} } }, { name: "height", label: "Height", selector: { number: { min: 60, max: 400, step: 10, mode: "slider", unit_of_measurement: "px" } } }],
      space: [{ name: "height", label: "Height", selector: { number: { min: 4, max: 80, step: 4, mode: "slider", unit_of_measurement: "px" } } }],
    };
    SCHEMA.text = [{ name: "text", label: "Words", selector: { text: { multiline: true } } }, SCHEMA.title[1], SCHEMA.title[2]];
    const props = () => {
      const box = pane(); host.querySelectorAll(".pprop").forEach((x) => { if (x !== box) x.innerHTML = ""; });
      const it = st.items[st.i];
      if (!it) { box.innerHTML = narrow() ? "" : `<div class="pempty"><ha-icon icon="mdi:gesture-tap"></ha-icon><b>Tap a block to change it</b><span class="mu">Its words, icon, device, what it does, and how wide it is.</span></div>`; localize(box, this._lng !== "en"); return; }
      const W = Math.max(1, Math.min(4, Number(it.w) || PB.BLOCKS[it.type]?.w || 4)), t = BL.find((x) => x[0] === it.type) || ["", it.type, "mdi:square", ""];
      box.innerHTML = `<div class="hd"><ha-icon icon="${t[2]}"></ha-icon><div><h2>${t[1]}</h2><span class="mu">${t[3]}</span></div>${narrow() ? ib("mdi:close", "Let go", 'data-bdone="1"') : ""}</div>
        <b>How wide</b><span class="seg pseg" role="group" aria-label="How wide">${[[1, "¼"], [2, "½"], [3, "¾"], [4, "Full"]].map(([k, l]) => `<button data-bw="${k}" aria-pressed="${W === k}" aria-label="${k === 4 ? "Full width" : `${k} of 4`}">${l}</button>`).join("")}</span>
        <div class="pf"></div>`;
      if (it.type === "card") this._popCardProps(box.querySelector(".pf"), it, () => { draw(); });
      else {
        const f = document.createElement("ha-form"); f.hass = freshHass(this._hass); f.data = { size: "normal", color: "none", align: "start", ...it };
        f.schema = this._lng !== "en" ? (SCHEMA[it.type] || []).map((x) => (x.selector?.select ? { ...x, selector: { select: { ...x.selector.select, options: x.selector.select.options.map((o) => ({ ...o, label: trS(o.label) || o.label })) } } } : x)) : SCHEMA[it.type] || [];
        f.computeLabel = (x) => this._w(x.label);
        let tk = 0; f.addEventListener("value-changed", (e) => { e.stopPropagation(); const v = e.detail?.value || {}; if (!tk) keep(); clearTimeout(tk); tk = setTimeout(() => { tk = 0; }, 800);
          const n = { ...v, type: it.type, w: it.w }; Object.keys(n).forEach((k) => { if (["", "none", "normal"].includes(n[k]) || n[k] == null) delete n[k]; }); st.items[st.i] = n; f.data = { size: "normal", color: "none", align: "start", ...n }; draw(); });
        box.querySelector(".pf").appendChild(f); }
      box.querySelectorAll("[data-bw]").forEach((b) => b.addEventListener("click", () => { keep(); st.items[st.i].w = +b.dataset.bw; draw(); props(); }));
      box.querySelector("[data-bdone]")?.addEventListener("click", () => { st.i = -1; draw(); props(); });
      localize(box, this._lng !== "en");
    };
    const add = (type, at = st.items.length) => {
      keep();
      const it = { type, w: PB.BLOCKS[type]?.w || 4, ...(type === "title" ? { text: name || "Title" } : type === "text" ? { text: this._ar ? "اكتب هنا" : this._w("Write something here") } : type === "button" ? { text: this._ar ? "زر" : this._w("Button"), icon: "mdi:gesture-tap", tap_action: own ? { action: "toggle" } : { action: "none" }, ...(own ? { entity: own } : {}) }
        : ["switch", "value"].includes(type) && own ? { entity: own } : type === "slider" && SLIDE.includes(dom) ? { entity: own } : type === "icon" ? { icon: sel.card.icon || "mdi:star-outline", color: "purple" } : type === "space" ? { height: 16 } : type === "card" ? { card: own ? { ...clone(sel.card), popup_items: undefined } : null } : {}) };
      st.items.splice(at, 0, it); st.i = at; if (narrow()) { st.tab = "pop"; tabs(); } draw(); props();
      requestAnimationFrame(() => root.querySelector(".pb.sel")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    };
    // the usual controls for the card's own device
    const fill = () => { if (!own) return; keep(); const s = this._hass?.states?.[own], k = [];
      k.push({ type: "title", text: name || own, w: 4 });
      if (SLIDE.includes(dom)) k.push({ type: "slider", entity: own, w: 4 });
      if (/^(light|switch|fan|input_boolean|humidifier|siren|automation)$/.test(dom)) k.push({ type: "switch", entity: own, w: 4 });
      if (dom === "cover") k.push({ type: "button", text: this._ar ? "فتح" : this._w("Open"), icon: "mdi:arrow-up", tap_action: { action: "perform-action", perform_action: "cover.open_cover", target: { entity_id: own } }, w: 2 }, { type: "button", text: this._ar ? "إغلاق" : this._w("Close"), icon: "mdi:arrow-down", tap_action: { action: "perform-action", perform_action: "cover.close_cover", target: { entity_id: own } }, w: 2 });
      if (dom === "media_player") k.push({ type: "button", icon: "mdi:skip-previous", tap_action: { action: "perform-action", perform_action: "media_player.media_previous_track", target: { entity_id: own } }, w: 1 }, { type: "button", icon: "mdi:play-pause", tap_action: { action: "perform-action", perform_action: "media_player.media_play_pause", target: { entity_id: own } }, w: 2 }, { type: "button", icon: "mdi:skip-next", tap_action: { action: "perform-action", perform_action: "media_player.media_next_track", target: { entity_id: own } }, w: 1 });
      if (k.length === 1) k.push({ type: "value", entity: own, w: 2 }, { type: "button", text: this._ar ? "المزيد" : this._w("More"), icon: "mdi:dots-horizontal", tap_action: { action: "more-info" }, entity: own, w: 2 });
      if (s?.attributes?.current_temperature != null || dom === "climate") k.push({ type: "value", entity: own, w: 2 });
      st.items = [...st.items, ...k]; st.i = st.items.length - k.length; if (narrow()) { st.tab = "pop"; tabs(); } draw(); props(); };
    const onKey = (e) => { if (!host.isConnected) return; const tag = (e.composedPath()[0]?.localName || ""); const typing = /^(input|textarea|select|ha-textfield|ha-code-editor)$/.test(tag) || e.composedPath().some((x) => x.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); e.stopPropagation(); return e.shiftKey ? redo() : undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !typing) { e.preventDefault(); e.stopPropagation(); return redo(); }
      if (typing) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (st.i >= 0) { st.i = -1; draw(); props(); } return; }
      if ((e.key === "Delete" || e.key === "Backspace") && st.i >= 0) { e.preventDefault(); e.stopPropagation(); act("del"); } };
    document.addEventListener("keydown", onKey, true);
    const load = (j) => { const o = JSON.parse(j); Object.assign(st, o); st.i = -1; look(); draw(); props(); };
    const undo = () => { if (!hist.length) return; fut.push(snap()); load(hist.pop()); };
    const redo = () => { if (!fut.length) return; hist.push(snap()); load(fut.pop()); };
    const look = () => {
      [["pp", "place"], ["ps", "size"], ["pm", "motion"], ["pf", "feel"]].forEach(([a, k]) => host.querySelectorAll(`[data-${a}]`).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset[a] === st[k]))));
      const b = host.querySelector("[data-ph]"); b.setAttribute("aria-pressed", String(st.header)); b.querySelector("b").textContent = st.header ? "On" : "Off"; localize(b, this._lng !== "en"); };
    host.querySelectorAll("[data-blk]").forEach((b) => b.addEventListener("pointerdown", (e) => grab(e, { add: b.dataset.blk })));
    // a click with no pointer before it (keyboard, screen reader) adds the block too
    host.querySelectorAll("[data-blk]").forEach((b) => b.addEventListener("click", (e) => { if (e.detail === 0) add(b.dataset.blk); }));
    host.querySelector("[data-fill]")?.addEventListener("click", fill);
    [["pp", "place"], ["ps", "size"], ["pm", "motion"], ["pf", "feel"]].forEach(([a, k]) => host.querySelectorAll(`[data-${a}]`).forEach((b) => b.addEventListener("click", () => { if (st[k] === b.dataset[a]) return; keep(); st[k] = b.dataset[a]; look(); draw(); })));
    host.querySelector("[data-ph]").addEventListener("click", () => { keep(); st.header = !st.header; look(); draw(); });
    host.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { st.tab = b.dataset.tab; tabs(); if (st.tab === "pop") { draw(); props(); } }));
    host.querySelectorAll("[data-left]").forEach((b) => b.addEventListener("click", () => { st.left = b.dataset.left; tabs(); }));
    host.querySelector('[data-pc="undo"]').addEventListener("click", undo);
    host.querySelector('[data-pc="redo"]').addEventListener("click", redo);
    const out = () => { const c = { ...sel.card, popup_place: st.place, popup_size: st.size, popup_motion: st.motion, popup_feel: st.feel }; if (st.motion === "auto") delete c.popup_motion; if (st.feel === "bouncy") delete c.popup_feel;
      if (st.items.length) { c.popup_items = clone(st.items); if (["off", "home-assistant"].includes(c.details)) c.details = "roost"; } else delete c.popup_items;
      if (st.header) delete c.popup_header; else c.popup_header = false; if (st.place === "bottom") delete c.popup_place; if (st.size === "medium") delete c.popup_size; return c; };
    host.querySelector('[data-pc="try"]').addEventListener("click", () => { const c = out(), el = this._live.get(sel.id)?.el;
      if (!c.popup_items) return;
      if (window.RoostSheet) { window.RoostSheet.open(c.entity || "", null, { name: c.popup_title || c.name, icon: c.icon, pop: { place: c.popup_place, size: c.popup_size, motion: c.popup_motion, feel: c.popup_feel, items: c.popup_items, header: c.popup_header !== false } }); if (window.RoostSheet.el) { if (el) window.RoostSheet.el.card = el; this._dlg.appendChild(window.RoostSheet.el.host); } } });
    // Cancel throws changes away only after a second tap
    let ask = 0; const cb = host.querySelector('[data-pc="cancel"]');
    cb.addEventListener("click", () => { if (snap() === first || ask) return close();
      ask = setTimeout(() => { ask = 0; cb.classList.remove("bad"); cb.querySelector("span").textContent = this._ar ? "إلغاء" : this._w("Cancel"); }, 3000);
      cb.classList.add("bad"); cb.querySelector("span").textContent = this._ar ? "اضغط مرة أخرى لترك التغييرات" : this._w("Tap again to throw away changes"); });
    host.querySelector('[data-pc="done"]').addEventListener("click", () => { this._push(); sel.card = out(); close(); this._bar(); this._stage(); this._panel(); });
    let wasNarrow = narrow(); new ResizeObserver(() => { if (narrow() !== wasNarrow) { wasNarrow = narrow(); props(); } }).observe(host);
    st.tab = st.items.length ? "pop" : "add"; tabs(); draw(); props(); localize(host, this._lng !== "en");
  }

  // a Roost card inside the pop-up: pick which one, then its own settings (the card's own editor)
  async _popCardProps(box, it, redraw) {
    const list = (this._cat || []).filter((x) => !/roost-(nav|top-bar|page|fullscreen|title|theme|popup|swipe|tour|3d-home)$/.test(x.config.type));
    const cur = it.card?.type || "";
    box.innerHTML = `<label class="fl">Which card<select data-bc="1"><option value="">Choose a card</option>${list.map((x) => `<option value="${esc(x.config.type)}"${x.config.type === cur ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label><div class="pce"></div>`;
    localize(box, this._lng !== "en");
    box.querySelector("[data-bc]").addEventListener("change", (e) => { const x = list.find((y) => y.config.type === e.target.value); it.card = x ? clone(x.config) : null; redraw(); this._popCardProps(box, it, redraw); });
    const ed0 = box.querySelector(".pce"); if (!it.card?.type) return;
    const tag = String(it.card.type).replace(/^custom:/, ""), cls = customElements.get(tag); let ed = null, form = null;
    try { if (cls?.getConfigElement) ed = await cls.getConfigElement(); } catch (e) { ed = null; }
    if (!ed) { try { form = cls?.getConfigForm ? await cls.getConfigForm() : null; } catch (e) { form = null; } }
    if (!ed0.isConnected) return;
    if (!ed && form?.schema) { ed = document.createElement("ha-form"); ed.schema = form.schema; ed.data = it.card; ed.computeLabel = form.computeLabel || ((x) => x.label || x.name); if (form.computeHelper) ed.computeHelper = form.computeHelper;
      ed.addEventListener("value-changed", (ev) => { ev.stopPropagation(); const v = ev.detail?.value; if (v) ed.dispatchEvent(new CustomEvent("config-changed", { detail: { config: { ...v, type: it.card.type } } })); }); }
    if (!ed) { ed0.innerHTML = '<span class="mu">This card has no settings here.</span>'; localize(ed0, this._lng !== "en"); return; }
    try { ed.hass = freshHass(this._hass); if (!form) { ed.lovelace = { views: [] }; ed.setConfig(it.card); } } catch (e) { /* editor refuses */ }
    let t = 0;
    ed.addEventListener("config-changed", (ev) => { ev.stopPropagation(); const cfg = ev.detail?.config; if (!cfg) return; clearTimeout(t);
      t = setTimeout(() => { it.card = { ...cfg, type: it.card.type }; delete it.card.popup_items; if (form) ed.data = it.card; redraw(); }, 300); });
    ed0.replaceChildren(ed);
  }

  // ESP32 panel: the screen made into an ESPHome file, saved where the ESPHome add-on finds it
  _espOpts(c) { const e = c.esp || {}, b = espBoard(e.board);
    return { board: b.id, name: e.name || espSlug(this.draftKey && this.draftKey !== "lovelace" ? this.draftKey : "") || "roost-panel", title: this.title || e.title || "", hw: e.hw || "", w: Number(e.w) || 480, h: Number(e.h) || 480, round: !!e.round }; }
  _espBox(c) {
    const o = this._espOpts(c), b = espBoard(o.board), own = b.id === "own", W = own ? o.w : b.w, H = own ? o.h : b.h, st = this._espSt;
    const sz = screenSize(c), off = Math.max(W, H) !== Math.max(sz.w, sz.h) || Math.min(W, H) !== Math.min(sz.w, sz.h) || !!(b.round || (own && o.round)) !== isRound(c);
    return `<div class="box esp"><b>ESP32 panel</b>
      <span class="mu">Put this screen on a small ESP32 touch panel. It then works on its own, over Wi-Fi.</span>
      <span class="mu" style="margin-top:4px">Which panel?</span>
      <div class="wl" role="group" aria-label="Which panel?">${ESP_BOARDS.map((x) => `<button class="row ic" data-eb="${x.id}" aria-pressed="${x.id === b.id}"><ha-icon icon="${x.icon}"></ha-icon><span>${esc(x.name)}<small>${esc(x.model)}</small></span>${x.w ? `<b>${x.w} × ${x.h}</b>` : ""}</button>`).join("")}</div>
      ${own ? `<div class="r3"><label class="fl">Width<input type="number" min="120" max="1280" value="${o.w}" data-ew="w"></label><label class="fl">Height<input type="number" min="120" max="1280" value="${o.h}" data-ew="h"></label></div>
        <button class="row" data-eround="1" aria-pressed="${o.round}"><span>Round panel</span><b>${o.round ? "On" : "Off"}</b></button>
        <label class="fl">Your panel's settings (esp32, display, touchscreen)<textarea data-ehw="1" rows="7" spellcheck="false" dir="ltr" placeholder="esp32:&#10;  board: …&#10;display:&#10;  - platform: …&#10;touchscreen:&#10;  - platform: …">${esc(o.hw)}</textarea></label>
        <span class="mu">Copy them from your panel's page on devices.esphome.io.</span>` : ""}
      ${off ? `<button class="btn" data-esize="1"><ha-icon icon="mdi:ruler-square"></ha-icon> Use the panel's size, ${W} × ${H}</button><span class="mu">Then move the cards so they fit.</span>` : ""}
      <label class="fl">Panel name<input type="text" dir="ltr" value="${esc(o.name)}" data-en="1" placeholder="kitchen-panel" autocomplete="off"></label>
      <span class="mu">Small letters, numbers and dashes, like kitchen-panel.</span>
      <button class="btn go big" data-ego="1"><ha-icon icon="${st?.added ? "mdi:update" : "mdi:cellphone-arrow-down"}"></ha-icon> ${st?.added ? "Update my panel" : "Put it on my panel"}</button>
      <div class="espf" aria-live="polite">${this._espFlowHtml()}</div>
      <button class="lnk" data-edown="1">Download the file instead</button>
      <span class="mu">On the panel each card becomes a simple button or value. Photos and cameras stay on big screens. Arabic names show in English.</span></div>`;
  }
  // the steps of putting the screen on the panel, one at a time, in plain words
  _espFlowHtml() {
    const f = this._ef; if (!f) return "";
    const card = (icon, head, body, btns = "") => `<div class="ef"><ha-icon icon="${icon}"></ha-icon><div><b>${head}</b>${body ? `<span class="mu">${body}</span>` : ""}${btns ? `<div class="r3">${btns}</div>` : ""}</div></div>`;
    const bar = (k) => `<div class="pb" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(k * 100)}"><i style="width:${Math.max(3, Math.round(k * 100))}%"></i></div>`;
    const min = (t) => Math.max(0, Math.floor(t / 60));
    switch (f.s) {
      case "check": return card("mdi:magnify", "Getting ready…", "");
      case "noapp": return f.addon === "none"
        ? card("mdi:puzzle-outline", "ESPHome is needed", "This Home Assistant cannot add apps. Download the file and put it on the panel with ESPHome on your computer.")
        : card("mdi:puzzle-outline", f.addon === "stopped" ? "Start the ESPHome app" : "First, add the ESPHome app", f.addon === "stopped" ? "It makes the panel's software. Open it and press Start." : "It makes the panel's software. Open the app store, install ESPHome and press Start.",
          `<button class="btn" data-eapp="1">${f.addon === "stopped" ? "Open ESPHome" : "Get ESPHome"}</button><button class="btn go" data-eagain="1">Done, go on</button>`);
      case "wifi": return card("mdi:wifi", "Your Wi-Fi", "The panel uses it to talk to Home Assistant.") + `<label class="fl">Wi-Fi name<input type="text" data-ws="1" autocomplete="off" dir="ltr"></label>
        <label class="fl">Wi-Fi password<input type="password" data-wp="1" autocomplete="off" dir="ltr"></label><div class="r3"><button class="btn go" data-wgo="1">Next</button></div>${f.err ? `<span class="err">${esc(f.err)}</span>` : ""}`;
      case "build": { const j = f.job || {}, t = ((j.now || Date.now() / 1000) - (j.started || Date.now() / 1000)), first = !this._espSt?.added;
        const what = j.phase === "send" ? "Sending it to the panel over Wi-Fi…" : j.phase === "tools" ? "Getting the tools ready (only the first time)…" : "Making the panel's software…";
        return card("mdi:cog-outline", what, `${min(t) ? `${min(t)} min so far. ` : ""}${first ? "The first time takes 5 to 20 minutes." : "This takes a few minutes."} You can close this page: it keeps going.`) + bar(Math.min(0.95, t / (first ? 900 : 240))); }
      case "plug": return this._canUsb()
        ? card("mdi:usb-port", "Plug the panel into this computer", "Use a USB cable. Then press Connect and pick the panel in the list.", `<button class="btn go" data-eusb="1">Connect</button>`) + (f.err ? `<span class="err">${esc(f.err)}</span>` : "")
        : card("mdi:usb-port", "Use a computer for this step", "The first time, the panel needs a USB cable to a computer. Open Home Assistant there in Chrome or Edge, using its https address (like your Home Assistant Cloud link), and press Put it on my panel again.", `<button class="btn" data-ebin="1">Download the software</button>`);
      case "flash": return card("mdi:memory", "Putting the software on the panel…", "Keep the cable in.") + bar(f.p || 0);
      case "join": return card("mdi:wifi-sync", "The panel is starting…", "It joins your Wi-Fi and Home Assistant. This takes about a minute.") + bar(Math.min(0.95, (Date.now() - f.t0) / 120000));
      case "done": return f.ota ? card("mdi:check-circle-outline", "Your panel is up to date", "It restarts with the new screen.")
        : f.actions === false ? card("mdi:check-circle-outline", "Your panel is ready", "It is in Home Assistant. One more step so its buttons work: Settings › Devices & services › ESPHome › your panel › Configure, then turn on “Allow the device to perform Home Assistant actions”. You can unplug it from the computer and plug it into any USB charger.")
        : card("mdi:check-circle-outline", "Your panel is ready", "It is in Home Assistant, and its buttons work. You can unplug it from the computer and plug it into any USB charger.");
      case "fail": return card("mdi:alert-circle-outline", f.head || "That did not work", f.text || "", `${f.wifi ? `<button class="btn" data-ewifi="1">Change the Wi-Fi</button>` : ""}<button class="btn go" data-eretry="1">Try again</button>`);
      default: return "";
    }
  }
  _canUsb() { return "serial" in navigator && window.isSecureContext; }
  _espPaint() { const el = this.shadowRoot.querySelector(".espf"); if (!el) return; el.innerHTML = this._espFlowHtml(); this._espFlowWire(el); localize(el, this._lng !== "en"); }
  _espStop() { clearTimeout(this._efT); this._efT = null; }
  async _espGo(retry) {
    const c = this._cfg, o = this._espOpts(c), h = this._hass; this._espStop();
    if (o.board === "own" && !/^display:/m.test(o.hw)) { this._ef = { s: "fail", head: "Your panel's settings are missing", text: "Paste them in the box above first. They need at least the display." }; return this._espPaint(); }
    this._ef = { s: "check" }; this._espPaint();
    let st; try { st = this._espSt = await h.callWS({ type: "roost_builder/esphome_status", name: o.name }); }
    catch (e) { this._ef = { s: "fail", head: "Home Assistant needs a restart first", text: "Restart it (Settings › System › Restart), then try again." }; return this._espPaint(); }
    if (!st.esphome) { this._ef = { s: "noapp", addon: st.addon }; return this._espPaint(); }
    if (st.foreign) { this._ef = { s: "fail", head: "That name is taken in ESPHome", text: `ESPHome already has a file called ${o.name}.yaml that Roost Builder did not make. Roost Builder leaves it alone: give your panel another name above.` }; return this._espPaint(); }
    if (!st.wifi && !retry?.wifi) { this._ef = { s: "wifi" }; return this._espPaint(); }
    // the Wi-Fi: from ESPHome's own secrets when they have it, otherwise from Roost Builder's own Wi-Fi file
    const wifiFrom = retry?.wifi ? "roost" : st.wifi === "roost" ? "roost" : "secrets";
    let res; try { res = await h.callWS({ type: "roost_builder/esphome_save", name: o.name, yaml: espYaml(this._out(), { ...o, wifiFrom }, h), ...(retry?.wifi || {}) }); }
    catch (e) { this._ef = { s: "fail", text: `Could not save the panel's file: ${e?.message || e}` }; return this._espPaint(); }
    if (!res?.saved) { this._ef = { s: "fail", head: "That name is taken in ESPHome", text: `ESPHome already has a file called ${res?.file || `${o.name}.yaml`} that Roost Builder did not make. Roost Builder leaves it alone: give your panel another name above.` }; return this._espPaint(); }
    const job = await h.callWS({ type: "roost_builder/esphome_build", name: o.name, ota: !!st.added });
    this._ef = { s: "build", job }; this._espPaint(); this._espPoll(o.name, !!st.added);
  }
  _espPoll(name, ota) {
    this._efT = setTimeout(async () => { if (!this.isConnected) return;
      let st; try { st = await this._hass.callWS({ type: "roost_builder/esphome_status", name }); } catch (e) { return this._espPoll(name, ota); }
      const j = st.job || {};
      if (j.state === "running") { this._ef = { s: "build", job: j }; this._espPaint(); return this._espPoll(name, ota); }
      if (j.state === "failed") { this._ef = { s: "fail", wifi: ota && j.error === "send_failed",
        head: j.error === "send_failed" ? "The panel could not be reached" : j.error === "no_esphome" ? "ESPHome stopped" : "The panel's software could not be made",
        text: j.error === "send_failed" ? "Check that it is switched on and on your Wi-Fi." : j.error === "no_esphome" ? "Start the ESPHome app again, then try again." : `ESPHome said: ${(j.lines || []).slice(-2).join(" · ") || "nothing"}` }; return this._espPaint(); }
      if (j.state === "done") { this._ef = ota ? { s: "done", ota: true } : { s: "plug" }; this._espPaint(); }
    }, 3000);
  }
  async _espUsb() {
    const name = this._espOpts(this._cfg).name; let port;
    try { port = await navigator.serial.requestPort(); } catch (e) { return; }
    this._ef = { s: "flash", p: 0 }; this._espPaint();
    try {
      const data = await this._espBin(name), { flash } = await import(`/roost_builder_files/roost-flash.js?v=${RD_VERSION}`);
      let last = 0; await flash(port, data, (k) => { if (k - last > 0.01 || k >= 1) { last = k; this._ef = { s: "flash", p: k }; this._espPaint(); } });
    } catch (e) { this._ef = { s: "plug", err: "Could not talk to the panel. Unplug it, hold its BOOT button while you plug it back in, then press Connect again." }; return this._espPaint(); }
    this._ef = { s: "join", t0: Date.now() }; this._espPaint(); this._espJoin(name);
  }
  _espJoin(name) {
    this._efT = setTimeout(async () => { if (!this.isConnected) return; let r = {};
      try { r = await this._hass.callWS({ type: "roost_builder/esphome_add", name }); } catch (e) { r = {}; }
      if (r.added) { this._espSt = { ...(this._espSt || {}), added: true }; this._ef = { s: "done", actions: r.actions !== false }; return this._espPaint(); }
      if (Date.now() - this._ef.t0 > 240000) { this._ef = { s: "fail", wifi: true, head: "The panel did not show up", text: "Check the Wi-Fi name and password, and that the panel is near the router." }; return this._espPaint(); }
      this._espPaint(); this._espJoin(name);
    }, 6000);
  }
  async _espBin(name) {
    const a = this._hass.auth; if (a?.expired) await a.refreshAccessToken?.();
    const r = await fetch(`/api/roost_builder/esphome_firmware/${name}`, { headers: { Authorization: `Bearer ${a?.data?.access_token || a?.accessToken || ""}` } });
    if (!r.ok) throw new Error(`firmware ${r.status}`); return new Uint8Array(await r.arrayBuffer());
  }
  _espFlowWire(el) {
    const q = (k, fn) => el.querySelector(k)?.addEventListener("click", fn);
    q("[data-eapp]", () => window.open("/hassio/addon/5c53de3b_esphome/info", "_blank"));
    q("[data-eagain]", () => this._espGo());
    q("[data-eretry]", () => this._espGo());
    q("[data-ewifi]", () => { this._espStop(); this._ef = { s: "wifi" }; this._espPaint(); });
    q("[data-eusb]", () => this._espUsb());
    q("[data-ebin]", async () => { try { const name = this._espOpts(this._cfg).name, d = await this._espBin(name), a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([d], { type: "application/octet-stream" })); a.download = `${name}.factory.bin`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } catch (e) { /* not built */ } });
    q("[data-wgo]", () => { const ss = el.querySelector("[data-ws]").value.trim(), pw = el.querySelector("[data-wp]").value;
      if (!ss) { this._ef = { s: "wifi", err: "Type your Wi-Fi name." }; return this._espPaint(); }
      if (pw && pw.length < 8) { this._ef = { s: "wifi", err: "A Wi-Fi password has at least 8 letters." }; return this._espPaint(); }
      this._espGo({ wifi: { wifi_ssid: ss, wifi_password: pw } }); });
  }
  _espWire(tp, put) {
    const c = this._cfg, set = (k, v, redraw = true) => { c.esp = { ...(c.esp || {}), [k]: v }; if (redraw) put(() => {}); };
    tp.querySelectorAll("[data-eb]").forEach((x) => x.addEventListener("click", () => { this._espStop(); this._ef = null; set("board", x.dataset.eb); }));
    tp.querySelectorAll("[data-ew]").forEach((i) => i.addEventListener("change", () => set(i.dataset.ew, Math.max(120, Math.min(1280, Number(i.value) || 480)))));
    tp.querySelector("[data-eround]")?.addEventListener("click", () => set("round", !this._espOpts(c).round));
    tp.querySelector("[data-ehw]")?.addEventListener("change", (e) => set("hw", e.target.value, false));
    tp.querySelector("[data-en]")?.addEventListener("change", (e) => { const v = espSlug(e.target.value) || "roost-panel"; e.target.value = v; this._espSt = null; set("name", v, false); });
    tp.querySelector("[data-esize]")?.addEventListener("click", () => put(() => { const o = this._espOpts(c), b = espBoard(o.board), W = b.id === "own" ? o.w : b.w, H = b.id === "own" ? o.h : b.h;
      const pre = { guition4848: "esp480", sunton8048: "esp800", round2424: "round240" }[b.id]; if (b.id === "lanbon8") this._dir = "port"; c.screen = pre ? { preset: pre } : { preset: "custom", w: Math.max(W, H), h: Math.min(W, H), ...(o.round ? { round: true } : {}) };
      this._dir = W < H ? "port" : "land"; }));
    tp.querySelector("[data-edown]")?.addEventListener("click", () => { const o = this._espOpts(c);
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([espYaml(this._out(), o, this._hass)], { type: "text/yaml" })); a.download = `${o.name}.yaml`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
    tp.querySelector("[data-ego]")?.addEventListener("click", () => this._espGo());
    const el = tp.querySelector(".espf"); if (el) this._espFlowWire(el);
    // the panel's state (is it in Home Assistant already?) for the button's words
    if (!this._espSt && !this._espAsk) { this._espAsk = true; this._hass?.callWS({ type: "roost_builder/esphome_status", name: this._espOpts(c).name }).then((s) => { this._espSt = s; this._espAsk = false;
      const b = tp.querySelector("[data-ego]"); if (b && s.added) { b.innerHTML = `<ha-icon icon="mdi:update"></ha-icon> Update my panel`; localize(b, this._lng !== "en"); }
      if (s.job?.state === "running" && !this._ef) { this._ef = { s: "build", job: s.job }; this._espPaint(); this._espPoll(this._espOpts(c).name, !!s.job.ota); } }).catch(() => { this._espAsk = false; }); }
  }

  // the background on the screen in the middle
  _paintBg() {
    const dev = this.$(".dev"); if (!dev) return;
    let bg = dev.querySelector(".bgl"), sh = dev.querySelector(".shl");
    if (!bg) { bg = document.createElement("div"); bg.className = "bgl"; sh = document.createElement("div"); sh.className = "shl"; dev.prepend(sh); dev.prepend(bg); }
    bg.style.cssText = bgLayer(this._cfg.background); sh.style.opacity = String(bgShade(this._cfg.background));
  }

  _tileDrag(b, item) {
    b.addEventListener("pointerdown", (e) => {
      const sx = e.clientX, sy = e.clientY; let ghost = null, ph = null, at = null; b.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
        if (!ghost) { ghost = document.createElement("div"); ghost.className = "ghost"; ghost.textContent = item.name; this._dlg.appendChild(ghost); this._dots(true); }
        ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`;
        const inn = this.$(".in"), r = inn.getBoundingClientRect(), G = this._G; at = null;
        if (ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom) {
          const w = Math.min(4 * unit(), G.g.cols), h = Math.min(3 * unit(), G.g.rows);
          at = { x: Math.max(0, Math.min(G.g.cols - w, Math.floor(((ev.clientX - r.left) / G.k - G.pad.l) / (G.cw + G.cg)) - 1)), y: Math.max(0, Math.min(G.g.rows - h, Math.floor(((ev.clientY - r.top) / G.k - G.pad.t) / (G.ch + G.gap)) - 1)), w, h };
          if (!ph) { ph = document.createElement("div"); ph.className = "ph"; inn.appendChild(ph); }
          const q = G.px(at); ph.style.cssText = `left:${q.l}px;top:${q.t}px;width:${q.w}px;height:${q.h}px`;
        } else if (ph) { ph.remove(); ph = null; }
      };
      const up = () => { b.removeEventListener("pointermove", mv); b.removeEventListener("pointerup", up); b.removeEventListener("pointercancel", up); ghost?.remove(); ph?.remove(); this._dots(false);
        if (!ghost) this._add(item, null); else if (at) this._add(item, at); };
      b.addEventListener("pointermove", mv); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
    });
  }
}
DEFS.push(["roost-builder-studio", RoostDashboardBuilder]);

defineAll();
{ let n = 0; const again = () => { defineAll(); if (++n < 30) setTimeout(again, 400); }; setTimeout(again, 200); }
window.customCards = window.customCards || [];
window.customCards.push({ type: "roost-builder-screen", name: "Roost Builder screen", description: "A whole screen you build by dragging cards onto it: one arrangement for a wide screen, another for a tall one.", preview: false });
console.info(`%c ROOST BUILDER %c ${RD_VERSION} `, "background:#5B3FE0;color:#fff;border-radius:4px 0 0 4px", "background:#1A1F3D;color:#fff;border-radius:0 4px 4px 0");

// ------------------------------------------------------------------ the Roost Builder page (sidebar)
// Lists the dashboards made here, makes new ones and opens the builder. Each screen is its own dashboard:
// one panel page holding the screen card.
const ICONS = ["mdi:monitor-dashboard", "mdi:tablet", "mdi:cellphone", "mdi:television", "mdi:sofa", "mdi:bed-king", "mdi:stove", "mdi:door", "mdi:desk", "mdi:home"];
const slug = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "screen";
const isRoost = (conf) => SCREEN_TYPES.includes(conf?.views?.[0]?.cards?.[0]?.type);

// ------------------------------------------------------------------ a screen copied from one of your dashboards
// Each column of the dashboard keeps its share of the width; its cards are drawn once at that width to see how tall
// they are, then placed on the fine grid. A navigation bar floats, and a full-screen card becomes the wall screen.

// ------------------------------------------------------------------ a card shown only sometimes
// at some hours (across midnight too), for some people, or while a device is in a state
const whenOk = (w, hass) => {
  if (!w || !w.kind) return true;
  if (w.kind === "hours") { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(), t = (x) => { const [h, mm] = String(x || "0:0").split(":").map(Number); return (h || 0) * 60 + (mm || 0); }, a = t(w.from), b = t(w.to);
    return a <= b ? m >= a && m < b : m >= a || m < b; }
  if (w.kind === "people") return !(w.users || []).length || (w.users || []).includes(hass?.user?.id);
  if (w.kind === "state") { if (!w.entity) return true; const v = hass?.states?.[w.entity]?.state; return w.not ? v !== String(w.state ?? "") : v === String(w.state ?? ""); }
  return true;
};

// ------------------------------------------------------------------ laying out cards for you
// The cards of one direction laid out for the other, in reading order. Wide cards take the whole width, narrow ones go
// two side by side; each keeps its shape, and everything is shrunk evenly if it would not fit.
const layoutOther = (cards, from, to, grids, ss) => {
  const Gt = grids[to], Gf = grids[from], scr = { land: { W: ss.w, H: ss.h }, port: { W: ss.h, H: ss.w } };
  const cw = (d) => scr[d].W / grids[d].cols, ch = (d) => scr[d].H / grids[d].rows;
  const src = cards.filter((c) => !c.float && c[from]).sort((a, b) => a[from].y - b[from].y || a[from].x - b[from].x);
  const half = Math.floor(Gt.cols / 2), rows = []; let pend = null;
  for (const c of src) {
    const q = c[from], narrow = q.w <= Gf.cols * 0.45, wCols = narrow ? half : Gt.cols;
    const h = Math.max(1, Math.round((q.h * ch(from) * ((wCols * cw(to)) / (q.w * cw(from)))) / ch(to)));
    if (narrow && pend) { pend.items.push({ c, w: Gt.cols - half }); pend.h = Math.max(pend.h, h); pend = null; continue; }
    const row = { items: [{ c, w: wCols }], h }; rows.push(row); pend = narrow ? row : null;
  }
  const total = rows.reduce((a, r) => a + r.h, 0), k = total > Gt.rows ? Gt.rows / total : 1; let y = 0;
  for (const r of rows) { const h = Math.max(1, Math.floor(r.h * k)); let x = 0; for (const it of r.items) { it.c[to] = y + h <= Gt.rows ? { x, y, w: it.w, h } : null; x += it.w; } y += h; }
  for (const c of cards.filter((x) => x.float && x[from])) { const at = c[from].at; c[to] = { at: to === "port" && /^(left|right)$/.test(at) ? "bottom" : to === "land" && /^(top|bottom)$/.test(at) ? "left" : at }; }
};

// Ready-made screens: which cards, and where on the wide screen (fine grid, 24 × 16)
const TEMPLATES = {
  home: ["Home overview", "mdi:home", null, [["roost-hero", 0, 0, 16, 5], ["roost-clock", 16, 0, 8, 5], ["tile", 0, 5, 4, 5], ["tile", 4, 5, 4, 5], ["tile", 8, 5, 4, 5], ["tile", 12, 5, 4, 5], ["tile", 0, 10, 4, 6], ["tile", 4, 10, 4, 6], ["tile", 8, 10, 4, 6], ["tile", 12, 10, 4, 6], ["roost-people", 16, 5, 8, 3], ["roost-weather", 16, 8, 8, 8]], { fit: true }],
  kitchen: ["Kitchen", "mdi:stove", /kitchen|مطبخ/i, [["roost-clock", 0, 0, 8, 5], ["roost-weather", 8, 0, 8, 5], ["roost-timer", 16, 0, 8, 8], ["roost-todo", 0, 5, 8, 11], ["tile", 8, 5, 4, 4], ["tile", 12, 5, 4, 4], ["tile", 8, 9, 4, 4], ["tile", 12, 9, 4, 4], ["tile", 8, 13, 4, 3], ["tile", 12, 13, 4, 3], ["roost-media", 16, 8, 8, 8]], { fit: true }],
  entrance: ["Entrance", "mdi:door", /entr|hall|door|مدخل|ممر/i, [["roost-doorbell", 0, 0, 12, 8], ["roost-now", 0, 8, 12, 3], ["tile", 0, 11, 4, 5], ["tile", 4, 11, 4, 5], ["tile", 8, 11, 4, 5], ["roost-lock", 12, 0, 6, 5], ["roost-people", 18, 0, 6, 5], ["roost-alarm", 12, 5, 12, 4], ["roost-weather", 12, 9, 6, 7], ["roost-clock", 18, 9, 6, 7]], { fit: true }],
  bedroom: ["Bedroom", "mdi:bed-king", /bed|نوم/i, [["roost-clock", 0, 0, 8, 6], ["roost-sleep", 8, 0, 8, 6], ["roost-weather", 16, 0, 8, 6], ["roost-light", 0, 6, 8, 7], ["tile", 0, 13, 4, 3], ["tile", 4, 13, 4, 3], ["roost-thermostat", 8, 6, 8, 10], ["roost-curtain", 16, 6, 8, 7], ["tile", 16, 13, 4, 3], ["tile", 20, 13, 4, 3]], { fit: true }],
  // the car-style kiosk: three pages (home, map, music), each button opens one of them; everything floats over a picture or a map
  // (each card is [type, x, y, w, h, its settings], or ["float", spot, card]; "@climate" and so on become your own devices)
  car: ["Car-style kiosk", "mdi:car", null, [
    // one screen, no pages, like a car's dashboard: the map with everyone on it fills the screen, the side bar's buttons
    // are shortcuts that change the card on the right in place (a Roost Switcher), and messages drop in above the music
    ["roost-map", 0, 0, 24, 16, { background: "map", entities: "@people", zoom: 16, buttons_side: "start", inset_start: 86 }],
    ["float", "left", "@rail"],
    ["float", "right", { type: "custom:roost-switcher", slot: "side", float_size: "medium", start: 1, fill: false, names: ["Music", "Your car", "Your home"], cards: [
      { type: "custom:roost-float", deck: "column", place: "top-end", spread: false, same_size: true, buttons: false, surface: "own",
        cards: [{ type: "custom:roost-alerts", look: "card", ha_notes: true, batteries: false, title: "Messages", max: 2 }, { type: "custom:roost-media", entity: "@media_player", style: "cover" }] },
      { type: "custom:roost-ev", show_views: false, name: "My car", battery: "@car_battery", fuel: "@car_fuel", range: "@car_range", lock: "@car_lock", climate: "@car_climate", tracker: "@car_tracker", look: "photo" },
      { type: "grid", columns: 1, square: false, cards: [{ type: "custom:roost-now", look: "list", hide_calm: false }, { type: "custom:roost-thermostat", entity: "@climate", style: "simple", name: "Home AC" }] },
    ] }],
  ], { nav: false, background: { kind: "preset", preset: "drive" }, preset: "car", pager: "none" }],
  // Orbit: no bar and no pages. One Roost Orbit fills the screen: a big dial in the middle, and the home in groups
  // on the ring around it. Turning the ring brings a group's cards in around the dial. It wears the graphite and
  // saffron colour scheme. The seventh item of a card is its place on a tall phone screen (null: not shown there).
  orbit: ["Orbit", "mdi:orbit", null, [
    ["roost-orbit", 0, 0, 24, 16, { per_group: 4, start: 1, hub: "clock", full_button: true,
      names: ["Climate", "Lights", "Security", "Music", "Home"], icons: ["mdi:thermostat", "mdi:lightbulb-group-outline", "mdi:shield-home-outline", "mdi:music", "mdi:home-heart"],
      cards: [
        { type: "custom:roost-thermostat", entity: "@climate", name: "Home AC" }, { type: "custom:roost-weather", entity: "@weather" },
        { type: "custom:roost-fan", entity: "@fan" }, { type: "custom:roost-curtain", entity: "@curtain" },
        { type: "custom:roost-light", entity: "@light5id" }, { type: "custom:roost-buttons", look: "list", title: "All lights", title_icon: "mdi:lightbulb-group-outline", items: ["@light1", "@light2", "@light3", "@light4"] },
        { type: "custom:roost-light", entity: "@light1id" }, { type: "custom:roost-light", entity: "@light3id" },
        { type: "custom:roost-alarm", entity: "@alarm_control_panel" }, { type: "custom:roost-garage", entity: "@garage", door: "photo", name: "Garage" },
        { type: "custom:roost-lock", entity: "@lock" }, { type: "custom:roost-lock", entity: "@lock" },
        { type: "custom:roost-media", entity: "@media_player", style: "cover" }, { type: "custom:roost-buttons", look: "list", title: "Speakers", title_icon: "mdi:speaker-multiple", items: "@speakers" },
        { type: "custom:roost-media", entity: "@media_player", style: "player" }, { type: "custom:roost-now", look: "list", hide_calm: false },
        { type: "custom:roost-people", entities: "@people" }, { type: "custom:roost-map", background: "map", entities: "@people", zoom: 16 },
        { type: "custom:roost-vacuum", entity: "@vacuum" }, { type: "custom:roost-todo", entity: "@todo" },
      ] }, { x: 0, y: 0, w: 16, h: 24 }],
  ], { nav: false, background: { kind: "scheme" }, pager: "none", scheme: "graphite" }],
  // River: no bar and no pages. One Roost River fills the screen: the day as a line, with every card at the time of
  // day it matters and a marker for now. It wears the sand and ink colour scheme.
  river: ["River", "mdi:timeline-clock-outline", null, [
    ["roost-river", 0, 0, 24, 16, { card_width: 300, follow_now: true, full_button: true,
      times: ["05:45", "06:30", "06:45", "07:15", "08:00", "08:05", "10:00", "13:00", "16:30", "18:30", "20:00", "21:30", "22:30", "23:00"],
      titles: ["Sunrise", "Wake up", "Hot water", "Weather", "Leaving", "Garage", "Clean", "Midday", "Everyone home", "Evening lights", "Music", "Wind down", "Lock up", "Lights out"],
      cards: [
        { type: "custom:roost-sun" }, { type: "custom:roost-curtain", entity: "@curtain" }, { type: "custom:roost-water-heater", entity: "@water_heater" }, { type: "custom:roost-weather", entity: "@weather" },
        { type: "custom:roost-lock", entity: "@lock" }, { type: "custom:roost-garage", entity: "@garage", door: "photo", name: "Garage" }, { type: "custom:roost-vacuum", entity: "@vacuum" },
        { type: "custom:roost-thermostat", entity: "@climate", style: "simple", name: "Home AC" }, { type: "custom:roost-people", entities: "@people" }, { type: "custom:roost-light", entity: "@light5id" },
        { type: "custom:roost-media", entity: "@media_player", style: "cover" }, { type: "custom:roost-fan", entity: "@fan" }, { type: "custom:roost-alarm", entity: "@alarm_control_panel" },
        { type: "custom:roost-buttons", look: "list", title: "Lights", title_icon: "mdi:lightbulb-group-outline", items: ["@light1", "@light2", "@light3", "@light4"] },
      ] }, { x: 0, y: 0, w: 16, h: 24 }],
  ], { nav: false, background: { kind: "scheme" }, pager: "none", scheme: "sand" }],
  // Deck: no bar and no pages. One Roost Deck fills the screen: a sheet for each room, stacked like folders; the one
  // in front shows its cards and the others peek out at the edge. It wears the deep sea and coral colour scheme.
  deck: ["Deck", "mdi:cards-outline", null, [
    ["roost-deck", 0, 0, 24, 16, { per_sheet: 4, start: 1, full_button: true,
      names: ["Living room", "Kitchen", "Bedroom", "Entrance", "Around home"], icons: ["mdi:sofa", "mdi:silverware-fork-knife", "mdi:bed-king", "mdi:door", "mdi:home-heart"],
      cards: [
        { type: "custom:roost-media", entity: "@media_player", style: "cover" }, { type: "custom:roost-light", entity: "@light5id" }, { type: "custom:roost-fan", entity: "@fan" }, { type: "custom:roost-curtain", entity: "@curtain" },
        { type: "custom:roost-light", entity: "@light3id" }, { type: "custom:roost-water-heater", entity: "@water_heater" }, { type: "custom:roost-vacuum", entity: "@vacuum" }, { type: "custom:roost-todo", entity: "@todo" },
        { type: "custom:roost-light", entity: "@light1id" }, { type: "custom:roost-thermostat", entity: "@climate", style: "simple", name: "Bedroom AC" }, { type: "custom:roost-curtain", entity: "@curtain" }, { type: "custom:roost-buttons", look: "list", title: "Lights", title_icon: "mdi:lightbulb-group-outline", items: ["@light1", "@light2"] },
        { type: "custom:roost-lock", entity: "@lock" }, { type: "custom:roost-garage", entity: "@garage", door: "photo", name: "Garage" }, { type: "custom:roost-alarm", entity: "@alarm_control_panel" }, { type: "custom:roost-lock", entity: "@lock" },
        { type: "custom:roost-weather", entity: "@weather" }, { type: "custom:roost-map", background: "map", entities: "@people", zoom: 16 }, { type: "custom:roost-people", entities: "@people" }, { type: "custom:roost-now", look: "list", hide_calm: false },
      ] }, { x: 0, y: 0, w: 16, h: 24 }],
  ], { nav: false, background: { kind: "scheme" }, pager: "none", scheme: "sea" }],
  // Sky: no bar and no pages. One Roost Sky fills the screen: the home under a lifelike sky, each room a star. Its
  // rooms come from the home's areas by themselves, so the card needs no settings here.
  sky: ["Sky", "mdi:weather-night", null, [
    ["roost-sky", 0, 0, 24, 16, {}, { x: 0, y: 0, w: 16, h: 24 }],
  ], { nav: false, background: { kind: "scheme" }, pager: "none" }],
  majlis: ["Majlis", "mdi:sofa", /majlis|مجلس|living|صالة|lounge/i, [["roost-clock", 0, 0, 8, 6], ["roost-thermostat", 0, 6, 8, 10], ["roost-prayer", 8, 0, 8, 10], ["roost-light", 8, 10, 8, 6], ["roost-media", 16, 0, 8, 8], ["roost-curtain", 16, 8, 8, 5], ["tile", 16, 13, 4, 3], ["tile", 20, 13, 4, 3]], { fit: true }],
};
const areaOf = (hass, id) => { const e = hass.entities?.[id]; return e?.area_id || hass.devices?.[e?.device_id]?.area_id || null; };
const inAreas = (hass, ids) => { const keep = new Set(ids); const h = Object.assign(Object.create(hass), hass); h.states = Object.fromEntries(Object.entries(hass.states).filter(([id]) => keep.has(areaOf(hass, id)))); return h; };
const hasDevice = (c) => Object.entries(c).some(([k, v]) => k !== "type" && (typeof v === "string" ? /^[a-z_]+\./.test(v) : Array.isArray(v) && v.length));
// a card set up for these devices: the card's own first choice in the room, or anywhere in the home if the room has none
const stubFor = async (type, hs, all) => {
  const cls = customElements.get(type); if (!cls?.getStubConfig) return { type: `custom:${type}` };
  let c = {}; try { c = (await cls.getStubConfig(hs, Object.keys(hs.states), Object.keys(hs.states))) || {}; } catch (e) { c = {}; }
  if (hs !== all && !hasDevice(c)) { try { c = (await cls.getStubConfig(all, Object.keys(all.states), Object.keys(all.states))) || c; } catch (e) { /* keep */ } }
  return { ...c, type: `custom:${type}` };
};
const SWITCHY = /^(light|switch|fan|input_boolean)\./;
// a ready-made screen starts with a wide task bar at the bottom, with a name under every button (a small side rail was hard to read and to press)
const navCard = async (hass) => ({ id: uid(), float: true, all_pages: true, card: { ...(await stubFor("roost-nav", hass, hass)), look: "taskbar", layout: "bar", show_labels: true, bar_height: 68, icon_size: 26 }, land: { at: "bottom" }, port: { at: "bottom" } });
// the car-style kiosk's side bar: shortcuts to cards (each one changes the card on the right in place), the cards panel and
// full screen; nothing that only looks like a button, and no pages to open
const CAR_SHORTCUTS = [{ icon: "mdi:music", name: "Music", action: "show", slot: "side", card: 1, app_color: "pink" },
  { icon: "mdi:car", name: "Your car", action: "show", slot: "side", card: 2, app_color: "green" }, { icon: "mdi:home-outline", name: "Your home", action: "show", slot: "side", card: 3, app_color: "blue" }];
const CAR_PANEL = { drawer_title: "Cards", drawer_cards: [{ type: "custom:roost-thermostat", entity: "@climate", style: "simple" }, { type: "custom:roost-buttons", look: "list", title: "Your home", title_icon: "mdi:home-outline", items: ["@switch", "@switch"] }, { type: "custom:roost-weather", entity: "@weather" }] };
const CAR_BARS = {
  rail: { type: "custom:roost-nav", layout: "rail", rail_style: "full", show_labels: false, background: "solid", push_content: false, tb_day_line: false, active_style: "edge",
    items: [...CAR_SHORTCUTS, { icon: "mdi:fullscreen", name: "Full screen", action: "fullscreen", bottom: true, app_color: "grey" }, { icon: "roost:side-panel", name: "Cards", action: "drawer", bottom: true, app_color: "grey" }], ...CAR_PANEL },
};
// "@climate", "@media_player", "@person" and so on in a template's settings become the first such device in the home
const fillIn = (v, hass, used) => {
  if (Array.isArray(v)) return v.flatMap((x) => { const r = fillIn(x, hass, used); return typeof x === "string" && Array.isArray(r) ? r : [r]; }).filter((x) => x !== "");
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillIn(x, hass, used)]));
  if (typeof v !== "string" || !v.startsWith("@")) return v;
  const want = v.slice(1), ids = Object.keys(hass.states);
  if (want === "people") return ids.filter((x) => x.startsWith("person."));
  // the car: its own sensors and lock, found by their names (car, ev, vehicle, or the car's brand in its name)
  const CAR = /car|ev_|vehicle|tesla|changan|toyota|nissan|hyundai|kia|bmw|mercedes|audi|volvo|byd/i;
  if (/^car_/.test(want)) { const t = { car_battery: (x) => x.startsWith("sensor.") && CAR.test(x) && hass.states[x].attributes?.device_class === "battery", car_fuel: (x) => x.startsWith("sensor.") && CAR.test(x) && /fuel/.test(x),
    car_range: (x) => x.startsWith("sensor.") && CAR.test(x) && /range/.test(x), car_lock: (x) => x.startsWith("lock.") && CAR.test(x), car_climate: (x) => x.startsWith("climate.") && CAR.test(x + " " + (hass.states[x].attributes?.friendly_name || "")),
    car_odometer: (x) => x.startsWith("sensor.") && CAR.test(x) && /odometer|mileage/.test(x), car_tracker: (x) => x.startsWith("device_tracker.") && CAR.test(x) }[want];
    return t ? ids.find(t) || "" : ""; }
  if (want === "climate") return ids.find((x) => x.startsWith("climate.") && !/car|vehicle/i.test(x + " " + (hass.states[x].attributes?.friendly_name || ""))) || ids.find((x) => x.startsWith("climate.")) || "";
  if (want === "garage") return ids.find((x) => x.startsWith("cover.") && /garage|gate/.test(x)) || ids.find((x) => x.startsWith("cover.")) || "";
  if (want === "speakers") return ids.filter((x) => x.startsWith("media_player.")).slice(0, 3).map((x) => ({ entity: x }));
  if (CAR_BARS[want]) return fillIn(CAR_BARS[want], hass, used);
  if (/^light\d(id)?$/.test(want)) { const id = ids.filter((x) => x.startsWith("light."))[Number(want.slice(5, 6)) - 1]; return id ? (want.endsWith("id") ? id : { entity: id }) : ""; } // the first, second… light of the home
  if (want === "temperature") return ids.find((x) => x.startsWith("sensor.") && hass.states[x].attributes?.device_class === "temperature") || "";
  if (want === "curtain") { const id = ids.find((x) => x.startsWith("cover.") && !/garage|gate/.test(x) && !used.has(`c:${x}`)) || ""; if (id) used.set(`c:${id}`, id); return id; }
  if (want === "lock") { const id = ids.find((x) => x.startsWith("lock.") && !/car|vehicle/i.test(x) && !used.has(`l:${x}`)) || ""; if (id) used.set(`l:${id}`, id); return id; }
  const test = { travel: (id) => id.startsWith("sensor.") && /travel|waze|commute/i.test(id), battery: (id) => id.startsWith("sensor.") && hass.states[id].attributes?.device_class === "battery" && /car|ev|vehicle/i.test(id), switch: (id) => SWITCHY.test(id) }[want] || ((id) => id.startsWith(`${want}.`));
  // the same "@media_player" means the same player everywhere in the screen; each "@switch" is another switch
  if (want !== "switch" && used.has(v)) return used.get(v);
  const id = want === "switch" ? ids.find((x) => test(x) && !used.has(x)) || "" : ids.find(test) || ""; if (id) used.set(want === "switch" ? id : v, id);
  return want === "switch" ? (id ? { entity: id } : "") : id;
};
const makeTemplate = async (hass, key, preset) => {
  await ensureLovelace(hass);
  const [, , re, items, opts = {}] = TEMPLATES[key], areas = Object.values(hass.areas || {}).filter((a) => re && (re.test(a.name || "") || re.test(a.area_id || "")));
  const hs = areas.length ? inAreas(hass, areas.map((a) => a.area_id)) : hass;
  const sw = Object.keys(hs.states).filter((id) => SWITCHY.test(id)), swAll = Object.keys(hass.states).filter((id) => SWITCHY.test(id)); let t = 0;
  const used = new Map();
  const build = async (list) => {
    const cards = opts.nav === false ? [] : [await navCard(hass)];
    for (const [type, x, y, w, h, extra, tall] of list) {
      if (type === "float") { cards.push({ id: uid(), float: true, card: fillIn(y, hass, used), land: { at: x }, port: { at: x } }); continue; }
      // the car card starts from nothing (its own first choice is a sample car): only your car's sensors go in
      let card = type === "tile" ? { type: "custom:roost-tile", entity: sw[t] || swAll[t] || "" } : type === "roost-ev" ? { type: "custom:roost-ev" } : await stubFor(type, hs, hass); if (type === "tile") t++;
      if (extra) card = { ...card, ...fillIn(extra, hass, used), type: `custom:${type}` };
      Object.keys(card).forEach((k) => { if (card[k] === "" || card[k] === false && k === "sample") delete card[k]; });
      if (type === "roost-ev" && (card.battery || card.fuel)) card.car = card.battery ? "electric" : "petrol";
      if (type === "roost-ev" && !card.battery && !card.fuel) card = { type: "custom:roost-people", entities: fillIn("@people", hass, used), layout: "list" }; // no car in Home Assistant yet: who is where instead
      if (type === "roost-garage" && !card.entity) card = { type: "custom:roost-lock", entity: Object.keys(hass.states).find((x) => x.startsWith("lock.")) || "" };
      if (Array.isArray(card.items) && !card.items.length) card.items = [{ name: "Lights", icon: "mdi:lightbulb-group" }]; // a home with no switches yet still gets a button to change
      cards.push({ id: uid(), card, land: { x, y, w, h }, port: null, ...(tall !== undefined ? { _tall: tall } : {}) });
    }
    return cards;
  };
  const cards = await build(items), more = [];
  for (const pg of opts.pages || []) more.push({ cards: await build(pg) });
  const cfg = { type: "custom:roost-builder-screen", screen: { preset: opts.preset && (!preset || preset === "auto") ? opts.preset : preset }, grid: "fine", gap: 12, cards, ...(more.length ? { pages: more } : {}), ...(opts.background ? { background: opts.background } : {}), ...(opts.pager ? { pager: opts.pager } : {}), ...(opts.fit ? { fit: true } : {}) };
  more.forEach((pg) => layoutOther(pg.cards, "land", "port", GRIDS.fine, screenSize(cfg)));
  layoutOther(cards, "land", "port", GRIDS.fine, screenSize(cfg));
  // a template can say where each card goes on a tall phone screen itself
  [cards, ...more.map((pg) => pg.cards)].flat().forEach((x) => { if ("_tall" in x) { x.port = x._tall; delete x._tall; } });
  if (opts.scheme) cfg.scheme = opts.scheme; if (opts.schemes) cfg.schemes = [...opts.schemes]; if (opts.page_hours) cfg.page_hours = [...opts.page_hours];
  return cfg;
};
// one half of the screen for each room you picked: the room, its switches, and its AC, curtain or TV; two rooms a page
const makeRooms = async (hass, areaIds, preset) => {
  await ensureLovelace(hass);
  const nav = await navCard(hass), pages = [];
  for (let i = 0; i < areaIds.length; i += 2) {
    const list = [];
    for (const [j, aid] of areaIds.slice(i, i + 2).entries()) {
      const a = hass.areas?.[aid] || { name: aid }, ids = Object.keys(hass.states).filter((id) => areaOf(hass, id) === aid), x = j * 12;
      const temp = ids.find((id) => hass.states[id].attributes?.device_class === "temperature"), hum = ids.find((id) => hass.states[id].attributes?.device_class === "humidity");
      const sws = ids.filter((id) => SWITCHY.test(id));
      list.push({ id: uid(), card: { type: "custom:roost-room", name: a.name, icon: a.icon || "mdi:sofa", ...(temp ? { temperature: temp } : {}), ...(hum ? { humidity: hum } : {}), entities: sws.slice(0, 6) }, land: { x, y: 0, w: 12, h: 4 }, port: null });
      sws.slice(0, 4).forEach((e, k) => list.push({ id: uid(), card: { type: "custom:roost-tile", entity: e }, land: { x: x + (k % 2) * 6, y: 4 + Math.floor(k / 2) * 3, w: 6, h: 3 }, port: null }));
      const pick = (d) => ids.find((id) => id.startsWith(d + "."));
      const big = pick("climate") ? { type: "custom:roost-thermostat", entity: pick("climate") } : pick("cover") ? { type: "custom:roost-curtain", entity: pick("cover") } : pick("media_player") ? { type: "custom:roost-media", entity: pick("media_player") } : pick("light") ? { type: "custom:roost-light", entity: pick("light") } : null;
      if (big) list.push({ id: uid(), card: big, land: { x, y: 10, w: 12, h: 6 }, port: null });
    }
    pages.push(list);
  }
  const cfg = { type: "custom:roost-builder-screen", screen: { preset }, grid: "fine", gap: 12, cards: [nav, ...(pages[0] || [])], ...(pages.length > 1 ? { pages: pages.slice(1).map((cards) => ({ cards: [{ ...nav }, ...cards] })) } : {}) };
  const ss = screenSize(cfg); layoutOther(cfg.cards, "land", "port", GRIDS.fine, ss); (cfg.pages || []).forEach((pg) => layoutOther(pg.cards, "land", "port", GRIDS.fine, ss));
  return cfg;
};
// ESP32 panels: the screen as an ESPHome file. The panel then runs the screen on its own (LVGL), talks to
// Home Assistant over Wi-Fi, and is flashed from the ESPHome add-on. Only boards checked against ESPHome's own
// device pages are listed; any other board works with "My own board" (its display and touch part pasted in).
const ESP_BOARDS = [
  { id: "guition4848", name: "Guition 4 inch, square", model: "ESP32-S3-4848S040", icon: "mdi:tablet", w: 480, h: 480, chip: "s3",
    hw: `esp32:
  board: esp32-s3-devkitc-1
  flash_size: 16MB
  framework:
    type: esp-idf

psram:
  mode: octal
  speed: 80MHz

output:
  - platform: ledc
    pin: GPIO38
    id: roost_backlight_pwm

light:
  - platform: monochromatic
    output: roost_backlight_pwm
    name: Screen light
    id: roost_backlight
    restore_mode: ALWAYS_ON

spi:
  - id: roost_lcd_spi
    clk_pin: GPIO48
    mosi_pin: GPIO47

i2c:
  sda: GPIO19
  scl:
    number: GPIO45
    ignore_strapping_warning: true

display:
  - platform: mipi_rgb
    model: GUITION-4848S040
    id: roost_display
    update_interval: never
    auto_clear_enabled: false

touchscreen:
  - platform: gt911
    id: roost_touch` },
  { id: "sunton8048", name: "Sunton 5 inch, wide", model: "ESP32-8048S050", icon: "mdi:monitor", w: 800, h: 480, chip: "s3",
    hw: `esp32:
  board: esp32-s3-devkitc-1
  flash_size: 16MB
  framework:
    type: esp-idf

psram:
  mode: octal
  speed: 80MHz

output:
  - platform: ledc
    pin: GPIO2
    id: roost_backlight_pwm

light:
  - platform: monochromatic
    output: roost_backlight_pwm
    name: Screen light
    id: roost_backlight
    restore_mode: ALWAYS_ON

i2c:
  sda: GPIO19
  scl: GPIO20

display:
  - platform: mipi_rgb
    model: ESP32-8048S050
    id: roost_display
    update_interval: never
    auto_clear_enabled: false

touchscreen:
  - platform: gt911
    id: roost_touch` },
  { id: "round2424", name: "Round 1.28 inch", model: "ESP32-2424S012", icon: "mdi:watch-variant", w: 240, h: 240, chip: "c3", round: true,
    hw: `esp32:
  board: esp32-c3-devkitm-1
  framework:
    type: esp-idf

output:
  - platform: ledc
    pin: GPIO3
    id: roost_backlight_pwm

light:
  - platform: monochromatic
    output: roost_backlight_pwm
    name: Screen light
    id: roost_backlight
    restore_mode: ALWAYS_ON

spi:
  - id: roost_lcd_spi
    clk_pin: GPIO6
    mosi_pin: GPIO7

i2c:
  sda: GPIO4
  scl: GPIO5

display:
  - platform: mipi_spi
    model: ESP32-2424S012
    id: roost_display
    update_interval: never
    auto_clear_enabled: false

touchscreen:
  - platform: cst816
    id: roost_touch
    interrupt_pin: GPIO0
    reset_pin: GPIO1` },
  { id: "lanbon8", name: "Lanbon L8 wall switch", model: "NSPanel-style wall panel, 2.8 inch", icon: "mdi:light-switch", w: 240, h: 320, chip: "s3",
    hw: `esp32:
  board: esp-wrover-kit
  framework:
    type: esp-idf

psram:

output:
  - platform: ledc
    pin: GPIO5
    id: roost_backlight_pwm

light:
  - platform: monochromatic
    output: roost_backlight_pwm
    name: Screen light
    id: roost_backlight
    restore_mode: ALWAYS_ON

spi:
  - id: roost_lcd_spi
    clk_pin: GPIO19
    mosi_pin: GPIO23
    miso_pin: GPIO25

i2c:
  sda: GPIO4
  scl:
    number: GPIO0
    ignore_strapping_warning: true

display:
  - platform: mipi_spi
    model: LANBON-L8
    id: roost_display
    update_interval: never
    auto_clear_enabled: false

touchscreen:
  - platform: ft63x6
    id: roost_touch
    calibration:
      x_min: 0
      y_min: 0
      x_max: 230
      y_max: 312` },
  { id: "own", name: "My own board", model: "Any ESP32 panel ESPHome knows", icon: "mdi:chip", w: 0, h: 0, chip: "s3" },
];
const espBoard = (id) => ESP_BOARDS.find((b) => b.id === id) || ESP_BOARDS[0];
const espSlug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 31).replace(/-+$/, "");
const espId = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28) || "x";
const yq = (s) => JSON.stringify(String(s ?? ""));
const R = (s) => ({ __raw: s }), L = (code) => R(`!lambda ${yq(code)}`), C = (hex) => R(`0x${hex}`);
// plain YAML from objects and lists; R("...") is written as it is (lambdas, !secret)
const toYaml = (v, ind = 0) => {
  const p = " ".repeat(ind), raw = (x) => x !== null && typeof x === "object" && x.__raw != null, one = (x) => x === null || typeof x !== "object" || raw(x);
  const sc = (x) => (raw(x) ? x.__raw : typeof x === "string" ? yq(x) : String(x));
  if (Array.isArray(v)) return v.map((it) => (one(it) ? `${p}- ${sc(it)}` : `${p}- ${toYaml(it, ind + 2).slice(ind + 2)}`)).join("\n");
  return Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => (one(x) ? `${p}${k}: ${sc(x)}` : Array.isArray(x) && !x.length ? `${p}${k}: []` : !Array.isArray(x) && !Object.keys(x).length ? `${p}${k}:` : `${p}${k}:\n${toYaml(x, ind + 2)}`)).join("\n");
};
// the panel's built-in letters are Latin only, so a name in another script is made from the device's own id
const espText = (s, id) => { const t = String(s || "").trim(); if (t && /^[\x20-\x7E°]+$/.test(t)) return t;
  const n = String(id || "").split(".").pop().replace(/[_-]+/g, " ").trim(); return n ? n[0].toUpperCase() + n.slice(1) : "Card"; };
const espHex = (c, d) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "")); return C((m ? m[1] : d).toUpperCase()); };
const SYM = { power: "\\uF011", plus: "\\uF067", minus: "\\uF068", up: "\\uF077", down: "\\uF078", stop: "\\uF04D", play: "\\uF04B", prev: "\\uF048", next: "\\uF051", left: "\\uF053", right: "\\uF054", home: "\\uF015", bell: "\\uF0F3", list: "\\uF00B" };
const sym = (k) => R(`"${SYM[k]}"`);
const TOGGLES = /^(light|switch|fan|input_boolean|automation|siren|humidifier)\./;
const PRESS = { scene: "scene.turn_on", script: "script.turn_on", button: "button.press", input_button: "input_button.press" };
const entsOf = (cc, out = []) => { if (!cc || typeof cc !== "object") return out;
  const add = (e) => { const id = typeof e === "string" ? e : e?.entity; if (typeof id === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(id) && !out.includes(id)) out.push(id); };
  ["entity", "weather", "climate", "light", "temperature", "humidity"].forEach((k) => add(cc[k]));
  ["entities", "buttons", "items", "lights", "switches"].forEach((k) => (Array.isArray(cc[k]) ? cc[k] : []).forEach(add));
  (Array.isArray(cc.cards) ? cc.cards : []).forEach((x) => entsOf(x?.card || x, out)); return out; };

// the ESPHome file for one screen on one board
const espYaml = (cfg, o, hass) => {
  const b = espBoard(o.board), W = b.id === "own" ? Number(o.w) || 480 : b.w, H = b.id === "own" ? Number(o.h) || 480 : b.h;
  const round = b.round || (b.id === "own" && !!o.round), name = espSlug(o.name) || "roost-panel", friendly = espText(o.title, name.replace(/-/g, "_")) || "Roost panel";
  const st = hass?.states || {}, gap = Math.max(4, Math.min(16, Number(cfg.gap) || 8)), ins = round ? Math.round(Math.min(W, H) * 0.146) : 0, mg = marginsOf(cfg);
  const g = gridOf(cfg), all = pagesOf(cfg);
  let dir = W > H ? "land" : W < H ? "port" : all.flat().some((x) => x.land && !x.float) ? "land" : "port";
  const pages = all.map((cards) => cards.filter((x) => x[dir] && x.card && !x.float)).filter((p, i) => i === 0 || p.length);
  const G = g[dir], LM = Math.max(gap, ins) + mg.l, T = Math.max(gap, ins) + mg.t, Rr = Math.max(gap, ins) + mg.r, B = Math.max(gap, ins) + mg.b + (pages.length > 1 ? 34 : 0);
  const cw = (W - LM - Rr - gap * (G.cols - 1)) / G.cols, ch = (H - T - B - gap * (G.rows - 1)) / G.rows;
  const bgc = cfg.background?.kind === "color" ? espHex(cfg.background.color, "14172B") : C("14172B"), CARD = C("23284A"), ACC = C("5B3FE0"), MUTED = C("A9B1E3"), WHITE = C("FFFFFF"), CHIP = C("343A66"), CHIP2 = C("2C3258");
  const bins = [], sens = [], texts = [], clocks = [], used = new Set(); let n = 0;
  const nid = (p) => { let id; do id = `${p}_${++n}`; while (used.has(id)); used.add(id); return id; };
  const act = (action, entity, tpl) => ({ "homeassistant.action": { action, data: { entity_id: entity }, ...(tpl ? { data_template: tpl.data, variables: tpl.vars } : {}) } });
  const lbl = (text, extra = {}) => ({ label: { text, text_color: WHITE, long_mode: "WRAP", ...extra } });
  const font = (h) => (h >= 150 ? "montserrat_40" : h >= 100 ? "montserrat_28" : h >= 64 ? "montserrat_20" : "montserrat_14");
  const nameOf = (cc, id) => espText(cc.name || cc.title || st[id]?.attributes?.friendly_name, id || String(cc.type || "").replace(/^custom:roost-/, ""));
  const unitOf = (id) => String(st[id]?.attributes?.unit_of_measurement || "").replace(/[^\x20-\x7E°%]/g, "");
  const stateLabel = (id, lid, prefix = "") => { const u = unitOf(id);
    texts.push({ platform: "homeassistant", id: nid("t"), entity_id: id, on_value: [{ "lvgl.label.update": { id: lid, text: L(`return std::string(${yq(prefix)}) + x${u ? ` + std::string(${yq(" " + u)})` : ""};`) } }] }); };
  const onOff = (id, bid, lid) => bins.push({ platform: "homeassistant", id: nid("s"), entity_id: id, on_state: [{ "lvgl.widget.update": { id: bid, state: { checked: L("return x;") } } }, ...(lid ? [{ "lvgl.label.update": { id: lid, text: L('return std::string(x ? "On" : "Off");') } }] : [])] });
  const small = (x, y, w, h, s, actions, align) => ({ button: { ...(align ? { align } : { x, y }), width: w, height: h, radius: Math.round(Math.min(w, h) / 2), bg_color: CHIP, shadow_width: 0, on_click: actions, widgets: [lbl(s, { align: "CENTER", long_mode: "CLIP", ...(Math.min(w, h) >= 38 ? { text_font: "montserrat_20" } : {}) })] } });
  const box = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y), width: Math.max(24, Math.round(w)), height: Math.max(24, Math.round(h)), radius: Math.min(18, Math.round(Math.min(w, h) / 5)), bg_color: CARD, bg_opa: "COVER", border_width: 0, shadow_width: 0, pad_all: 8, scrollable: false });
  // one card on the panel: its look follows the kind of device it is for
  const widget = (item) => { const p = item[dir]; if (item.full) { const r = fullBox(item, W, H - (pages.length > 1 ? 34 : 0)); return draw(item.card || {}, r.l, r.t, r.w, r.h); } return draw(item.card || {}, LM + p.x * (cw + gap), T + p.y * (ch + gap), p.w * cw + (p.w - 1) * gap, p.h * ch + (p.h - 1) * gap); };
  // a group made in the builder: its cards under each other, side by side where they share a row
  const group = (cc, x, y, w, h) => { const rows = []; let cur = null;
    (cc.cards || []).forEach((it) => { const part = Number(it.part) || 1; if (part < 1 && cur && cur.sum + part <= 1.001) { cur.items.push(it); cur.sum += part; } else { cur = { items: [it], sum: part }; rows.push(cur); } });
    const g2 = 8, fit = Math.max(1, Math.min(rows.length, Math.floor((h + g2) / (48 + g2)))), rh = (h - g2 * (fit - 1)) / fit;
    return rows.slice(0, fit).flatMap((r, i) => { const n2 = r.items.length, ww = (w - g2 * (n2 - 1)) / n2; return r.items.map((it, j) => draw(it.card || {}, x + j * (ww + g2), y + i * (rh + g2), ww, rh)); }); };
  const draw = (cc, x, y, w, h) => {
    if (cc.type === STACK && Array.isArray(cc.cards) && cc.cards.length) return group(cc, x, y, w, h);
    const iw = Math.max(16, Math.round(w) - 16), ih = Math.max(16, Math.round(h) - 16), ents = entsOf(cc), e = ents[0], dom = e ? e.split(".")[0] : "", ty = String(cc.type || "");
    // a short tile puts its name on the left and its value on the right, so nothing sits on anything
    const short = ih < 76, title = lbl(nameOf(cc, e), short ? { align: "LEFT_MID", width: Math.round(iw * 0.55), text_font: "montserrat_14", long_mode: "WRAP" } : { align: "TOP_LEFT", width: iw, text_font: ih >= 100 ? "montserrat_16" : "montserrat_14" });
    const right = (extra) => ({ align: "RIGHT_MID", width: Math.round(iw * 0.42), text_align: "RIGHT", long_mode: "WRAP", ...extra });
    if (/roost-clock$/.test(ty) || (!e && /roost-(top-bar|now)$/.test(ty))) {
      const t = nid("clock"), d = nid("date"); clocks.push([t, "%H:%M"]); if (ih >= 64) clocks.push([d, "%a %d %b"]);
      return { obj: { ...box(x, y, w, h), widgets: [lbl("--:--", { id: t, align: "CENTER", text_font: font(ih), long_mode: "CLIP", y: ih >= 64 ? -10 : 0 }), ...(ih >= 64 ? [lbl("", { id: d, align: "BOTTOM_MID", text_color: MUTED, long_mode: "CLIP" })] : [])] } };
    }
    if (ents.length > 1 && !/^(climate|weather)\./.test(e)) {
      const mt = lbl(espText(cc.name || cc.title, String(cc.type || "").replace(/^custom:roost-/, "").replace(/-/g, "_")), { align: "TOP_LEFT", width: iw, text_font: "montserrat_16" }), top = ih >= 70 ? 26 : 0, cols = Math.max(1, Math.floor(iw / 104)), rows = Math.max(1, Math.floor((ih - top + 6) / 48)), bw = (iw - (cols - 1) * 6) / cols, kids = top ? [mt] : [], ch2 = Math.max(24, Math.min(42, ih - top));
      ents.slice(0, cols * rows).forEach((id, i) => { const bx = (i % cols) * (bw + 6), by = top + Math.floor(i / cols) * (ch2 + 6), d2 = id.split(".")[0], txt = espText(st[id]?.attributes?.friendly_name, id);
        if (TOGGLES.test(id) || PRESS[d2]) { const bid = nid("b"); kids.push({ button: { id: bid, x: Math.round(bx), y: by, width: Math.round(bw), height: ch2, radius: 12, bg_color: CHIP, shadow_width: 0, checked: { bg_color: ACC }, on_click: [act(PRESS[d2] || "homeassistant.toggle", id)], widgets: [lbl(txt, { align: "CENTER", width: Math.round(bw) - 12, text_align: "CENTER" })] } }); if (!PRESS[d2]) onOff(id, bid); }
        else { const lid = nid("v"); kids.push({ obj: { x: Math.round(bx), y: by, width: Math.round(bw), height: ch2, radius: 12, bg_color: CHIP2, border_width: 0, pad_all: 4, scrollable: false, widgets: [lbl(txt, { align: "TOP_LEFT", text_color: MUTED, long_mode: "CLIP", width: Math.round(bw) - 8 }), lbl("", { id: lid, align: "BOTTOM_LEFT", long_mode: "CLIP", width: Math.round(bw) - 8 })] } }); stateLabel(id, lid); } });
      return { obj: { ...box(x, y, w, h), widgets: kids } };
    }
    if (!e) return { obj: { ...box(x, y, w, h), widgets: [title, ...(ih >= 60 && iw >= 150 ? [lbl("Shown on the tablet screen", { align: "BOTTOM_LEFT", width: iw, text_color: MUTED })] : [])] } };
    if (TOGGLES.test(e)) {
      const bid = nid("b"), sid = nid("on"), slide = dom === "light" && ih >= 100 && /brightness|hs|rgb|xy|color_temp/.test(String(st[e]?.attributes?.supported_color_modes || "brightness")) ? nid("dim") : "";
      onOff(e, bid, sid);
      if (slide) sens.push({ platform: "homeassistant", id: nid("br"), entity_id: e, attribute: "brightness", on_value: [{ "lvgl.slider.update": { id: slide, value: L("return isnan(x) ? 0 : x;") } }] });
      return { button: { id: bid, ...box(x, y, w, h), checked: { bg_color: ACC }, on_click: [act("homeassistant.toggle", e)], widgets: [title, lbl("Off", short ? right({ id: sid, text_color: MUTED }) : { id: sid, align: slide ? "LEFT_MID" : "BOTTOM_LEFT", text_color: MUTED, long_mode: "CLIP" }), ...(short ? [] : [lbl(sym("power"), { align: "TOP_RIGHT", long_mode: "CLIP" })]),
        ...(slide ? [{ slider: { id: slide, align: "BOTTOM_MID", width: iw - 8, height: 14, min_value: 0, max_value: 255, value: 0, on_release: [act("light.turn_on", e, { data: { brightness: "{{ level | int }}" }, vars: { level: L("return x;") } })] } }] : [])] } };
    }
    if (PRESS[dom]) return { button: { ...box(x, y, w, h), on_click: [act(PRESS[dom], e)], widgets: [title, lbl(sym("play"), { align: short ? "RIGHT_MID" : "BOTTOM_RIGHT", long_mode: "CLIP" })] } };
    if (dom === "climate") {
      const tg = nid("set"), now = nid("now"), sv = nid("tset"), a = st[e]?.attributes || {}, step = Number(a.target_temp_step) || (/F/.test(a.temperature_unit || "") ? 1 : 0.5), bs = Math.max(24, Math.min(ih >= 120 ? 44 : 34, ih));
      sens.push({ platform: "homeassistant", id: sv, entity_id: e, attribute: "temperature", on_value: [{ "lvgl.label.update": { id: tg, text: { format: "%.1f°", args: ["x"] } } }] },
        ...(ih >= 90 ? [{ platform: "homeassistant", id: nid("tcur"), entity_id: e, attribute: "current_temperature", on_value: [{ "lvgl.label.update": { id: now, text: { format: "Now %.0f°", args: ["x"] } } }] }] : []));
      const set = (d) => [act("climate.set_temperature", e, { data: { temperature: "{{ t }}" }, vars: { t: L(`return id(${sv}).state ${d < 0 ? "-" : "+"} ${Math.abs(d)};`) } })];
      if (short) return { obj: { ...box(x, y, w, h), widgets: [small(0, 0, bs, bs, sym("minus"), set(-step), "LEFT_MID"), lbl("--", { id: tg, align: "CENTER", text_font: "montserrat_20", long_mode: "CLIP" }), small(0, 0, bs, bs, sym("plus"), set(step), "RIGHT_MID")] } };
      return { obj: { ...box(x, y, w, h), widgets: [title, lbl("--", { id: tg, align: "CENTER", text_font: font(ih - 50), long_mode: "CLIP", y: ih >= 120 ? -6 : 0 }),
        ...(ih >= 90 ? [lbl("", { id: now, align: "TOP_RIGHT", text_color: MUTED, long_mode: "CLIP" })] : []),
        small(0, 0, bs, bs, sym("minus"), set(-step), "BOTTOM_LEFT"), small(0, 0, bs, bs, sym("plus"), set(step), "BOTTOM_RIGHT")] } };
    }
    if (dom === "cover") { const sid = nid("pos"), bs = Math.min(44, Math.max(30, Math.floor((iw - 12) / 3))); if (ih >= 90) stateLabel(e, sid);
      return { obj: { ...box(x, y, w, h), widgets: [title, ...(ih >= 90 ? [lbl("", { id: sid, align: "LEFT_MID", text_color: MUTED, long_mode: "CLIP" })] : []),
        small(0, 0, bs, bs, sym("up"), [act("cover.open_cover", e)], "BOTTOM_LEFT"), small(0, 0, bs, bs, sym("stop"), [act("cover.stop_cover", e)], "BOTTOM_MID"), small(0, 0, bs, bs, sym("down"), [act("cover.close_cover", e)], "BOTTOM_RIGHT")] } }; }
    if (dom === "media_player") { const tid = nid("song"), bs = Math.min(44, Math.max(30, Math.floor((iw - 12) / 3)));
      if (ih >= 90) texts.push({ platform: "homeassistant", id: nid("t"), entity_id: e, attribute: "media_title", on_value: [{ "lvgl.label.update": { id: tid, text: L("return x;") } }] });
      return { obj: { ...box(x, y, w, h), widgets: [title, ...(ih >= 90 ? [lbl("", { id: tid, align: "LEFT_MID", width: iw, text_color: MUTED })] : []),
        small(0, 0, bs, bs, sym("prev"), [act("media_player.media_previous_track", e)], "BOTTOM_LEFT"), small(0, 0, bs, bs, sym("play"), [act("media_player.media_play_pause", e)], "BOTTOM_MID"), small(0, 0, bs, bs, sym("next"), [act("media_player.media_next_track", e)], "BOTTOM_RIGHT")] } }; }
    if (dom === "weather") { const tid = nid("wt"), cid = nid("wc");
      sens.push({ platform: "homeassistant", id: nid("wtemp"), entity_id: e, attribute: "temperature", on_value: [{ "lvgl.label.update": { id: tid, text: { format: "%.0f°", args: ["x"] } } }] });
      if (ih >= 80) texts.push({ platform: "homeassistant", id: nid("t"), entity_id: e, on_value: [{ "lvgl.label.update": { id: cid, text: L('std::string s = x; if (s == "partlycloudy") s = "Partly cloudy"; else if (s == "clear-night") s = "Clear"; else if (s == "lightning-rainy") s = "Storm"; else if (!s.empty()) s[0] = toupper(s[0]); return s;') } }] });
      return { obj: { ...box(x, y, w, h), widgets: [title, lbl("--", short ? right({ id: tid, text_font: "montserrat_20" }) : { id: tid, align: "CENTER", text_font: font(ih - 40), long_mode: "CLIP" }), ...(ih >= 80 ? [lbl("", { id: cid, align: "BOTTOM_LEFT", text_color: MUTED, long_mode: "CLIP" })] : [])] } }; }
    // anything else shows how it is now (a lock or an alarm only shows: it is not opened from the panel)
    const vid = nid("v"); stateLabel(e, vid);
    return { obj: { ...box(x, y, w, h), widgets: [title, lbl("", short ? right({ id: vid, text_font: "montserrat_16" }) : { id: vid, align: "BOTTOM_LEFT", text_font: ih >= 110 ? "montserrat_28" : "montserrat_20", width: iw, long_mode: "WRAP" })] } };
  };
  const lv = { ...(b.chip === "c3" ? { buffer_size: "25%" } : {}), ...(pages.length > 1 ? { page_wrap: true } : {}),
    pages: pages.map((cards, i) => ({ id: `page_${i + 1}`, bg_color: bgc, scrollable: false, widgets: cards.flatMap((c2) => [].concat(widget(c2))) })) };
  if (!lv.pages[0].widgets.length) lv.pages[0].widgets = [{ label: { text: "This screen is empty", align: "CENTER", text_color: WHITE } }];
  if (pages.length > 1) { const s = 40, off = Math.max(8, ins), up = -Math.round(Math.max(6, ins / 2));
    lv.top_layer = { widgets: [small(0, 0, s, s, sym("left"), [{ "lvgl.page.previous": {} }]), small(0, 0, s, s, sym("right"), [{ "lvgl.page.next": {} }])] };
    Object.assign(lv.top_layer.widgets[0].button, { align: "BOTTOM_LEFT", x: off, y: up }); Object.assign(lv.top_layer.widgets[1].button, { align: "BOTTOM_RIGHT", x: -off, y: up }); }
  const rnd = (k) => { const a = new Uint8Array(k); (globalThis.crypto || window.crypto).getRandomValues(a); return a; };
  const key = btoa(String.fromCharCode(...rnd(32))), apPass = [...rnd(12)].map((v) => "abcdefghjkmnpqrstuvwxyz23456789"[v % 31]).join("");
  const hw = b.id === "own" ? String(o.hw || "").trim() : b.hw;
  const has = (k) => new RegExp(`^${k}:`, "m").test(hw);
  const tail = { ...(has("logger") ? {} : { logger: {} }), ...(has("api") ? {} : { api: { encryption: { key } } }), ...(has("ota") ? {} : { ota: [{ platform: "esphome" }] }),
    ...(has("wifi") ? {} : { wifi: { ...(o.wifiFrom === "roost" ? { "<<": R("!include roost_builder/wifi.yaml") } : { ssid: R("!secret wifi_ssid"), password: R("!secret wifi_password") }), ap: { ssid: `${friendly.slice(0, 20)} setup`, password: apPass } }, captive_portal: {} }),
    time: [{ platform: "homeassistant", id: "roost_time" }],
    ...(clocks.length ? { interval: [{ interval: "10s", then: clocks.map(([id, f]) => ({ "lvgl.label.update": { id, text: L(`if (!id(roost_time).now().is_valid()) return std::string(${yq(f === "%H:%M" ? "--:--" : "")}); return id(roost_time).now().strftime(${yq(f)});`) } })) }] } : {}),
    ...(bins.length ? { binary_sensor: bins } : {}), ...(sens.length ? { sensor: sens } : {}), ...(texts.length ? { text_sensor: texts } : {}), lvgl: lv };
  return `# Made by Roost Builder from the screen "${friendly.replace(/"/g, "")}" for ${b.id === "own" ? "your own board" : `${b.name} (${b.model})`}, ${W} × ${H}.
# Install it from the ESPHome add-on. ${has("wifi") ? "Its Wi-Fi is set below." : o.wifiFrom === "roost" ? "Its Wi-Fi comes from roost_builder/wifi.yaml (Roost Builder's own file)." : "Its Wi-Fi comes from wifi_ssid and wifi_password in ESPHome's Secrets."}
# The panel can only press buttons in Home Assistant after you allow it: Settings > Devices & services >
# ESPHome > this panel > Configure > "Allow the device to perform Home Assistant actions".
esphome:
  name: ${name}
  friendly_name: ${yq(friendly)}

${hw}

${toYaml(tail)}
`;
};
// a screen as a file, to keep or to give to someone else (their devices are chosen again in the builder)
const FILE_KIND = "roost-builder-screen";
const screenFile = (title, icon, card) => JSON.stringify({ kind: FILE_KIND, version: 1, title, icon, card }, null, 2);
const readScreenFile = (text) => { const o = JSON.parse(text); if (o?.kind !== FILE_KIND || !SCREEN_TYPES.includes(o.card?.type)) throw new Error("This is not a Roost Builder screen file."); return o; };

const copyView = async (hass, view, preset) => {
  // Home Assistant's dashboards: 8 px between cards, 32 px between columns and around them
  const cfg = { type: "custom:roost-builder-screen", screen: { preset }, gap: 8, grid: "fine", margin: { l: 20, r: 28, t: 8, b: 8 }, cards: [] };
  const g = GRIDS.fine.land, bare = (c) => { const o = clone(c); delete o.grid_options; delete o.view_layout; return o; };
  const secs = [];
  for (const sec of view?.type === "sections" ? view.sections || [] : [{ column_span: 1, cards: view?.cards || [] }]) {
    const keep = [];
    for (const c of sec.cards || []) {
      if (FLOATS.test(c?.type || "")) cfg.cards.push({ id: uid(), float: true, all_pages: true, card: bare(c), land: { at: c.layout === "bar" ? "bottom" : "left" }, port: null });
      else if (c?.type === "custom:roost-fullscreen") { if (c.hide_header !== false || c.hide_sidebar !== false) cfg.wall = true; }
      else if (c && isRoostCard(c.type)) keep.push(c);
      else if (c) cfg.skipped = (cfg.skipped || 0) + 1;
    }
    if (keep.length) secs.push({ span: Math.max(1, Number(sec.column_span) || 1), cards: keep });
  }
  // each column becomes one stack: its cards under each other, side by side where they shared a row
  const total = secs.reduce((a, x) => a + x.span, 0) || 1; let x0 = 0;
  secs.forEach((sec, i) => {
    const cols = i === secs.length - 1 ? g.cols - x0 : Math.max(1, Math.round((g.cols * sec.span) / total));
    const items = sec.cards.map((c) => { const go = c.grid_options?.columns; return { card: bare(c), ...(typeof go === "number" && go > 0 && go < 12 ? { part: go / 12 } : {}) }; });
    cfg.cards.push({ id: uid(), card: { type: STACK, inset: 12, cards: items }, own_height: true, land: { x: x0, y: 0, w: cols, h: g.rows }, port: null });
    x0 += cols;
  });
  return cfg;
};

class RoostBuilderPanel extends HTMLElement {
  constructor() { super(); swapIcons(this.attachShadow({ mode: "open" })); this._list = null; this._form = null; this._ask = null; }
  set hass(h) { const first = !this._hass; this._hass = h; if (this._b?.isConnected) this._b.hass = h;
    // Roost Cards brings the icon pack: load it now, so this page is drawn with Roost icons too
    if (first) { this._draw(); this._load(); ensureLovelace(h).then(() => this.shadowRoot._roostRescan?.()); } }
  get hass() { return this._hass; }
  set narrow(n) { if (this._narrow !== n) { this._narrow = n; if (this._hass) this._draw(); } }
  set panel(p) { this._panel = p; }

  async _load() {
    const h = this._hass;
    try {
      const dashes = (await h.callWS({ type: "lovelace/dashboards/list" })).filter((d) => d.mode === "storage");
      const out = [];
      for (const d of dashes) {
        try { const conf = await h.callWS({ type: "lovelace/config", url_path: d.url_path }); if (isRoost(conf)) out.push({ ...d, card: conf.views[0].cards[0], conf }); } catch (e) { /* empty dashboard */ }
      }
      // dashboards a new screen can start from (not Roost screens)
      const src = [];
      for (const d of [{ url_path: null, title: "Overview" }, ...dashes.filter((d) => d.url_path !== "lovelace")]) {
        try { const conf = await h.callWS({ type: "lovelace/config", url_path: d.url_path }); if (isRoost(conf) || conf.strategy) continue;
          (conf.views || []).forEach((v, i) => { if (v.type === "sections" ? (v.sections || []).length : (v.cards || []).length) src.push({ name: `${d.title}${conf.views.length > 1 ? ` › ${v.title || `Page ${i + 1}`}` : ""}`, view: v }); }); } catch (e) { /* no config */ }
      }
      this._src = src;
      this._list = out; this._err = "";
      this._editFromUrl();
    } catch (e) { this._list = []; this._err = "Could not read your dashboards. Roost Builder needs an admin user."; }
    this._draw();
  }

  // opened from a screen's pencil (/roost-builder?edit=…): go straight into the builder for that screen
  _editFromUrl() {
    const want = new URLSearchParams(location.search).get("edit"); if (!want || !this._list) return;
    history.replaceState(null, "", location.pathname); const d = this._list.find((x) => x.url_path === want);
    if (d && !this._b?.isConnected) this._builder(d.card, (cfg) => this._saveTo(d, cfg), d.url_path, d.title);
  }
  set route(r) { this._route = r; if (this._list && new URLSearchParams(location.search).get("edit")) this._load(); }
  _go(url) { history.pushState(null, "", `/${url}`); window.dispatchEvent(new CustomEvent("location-changed")); }
  _builder(card, save, key, title) {
    const b = this._b = document.createElement("roost-builder-studio");
    b.hass = this._hass; b.config = { gap: 12, cards: [], ...card }; b.draftKey = key || null; b.dashName = title || ""; b.stay = true; if (key) b.onopen = () => this._go(key);
    b.onsave = async (cfg) => { await save({ ...cfg, type: "custom:roost-builder-screen" }); this._load(); };
    mountBuilder(b);
  }
  // only dashboards Roost Builder made are saved, and only their screen page; read again just before, so nothing newer is lost
  async _saveTo(d, card) {
    let conf; try { conf = await this._hass.callWS({ type: "lovelace/config", url_path: d.url_path }); } catch (e) { conf = null; }
    if (conf && !isRoost(conf)) throw new Error("This dashboard is not a Roost Builder screen any more.");
    conf = conf || { title: d.title, views: [] };
    conf.views = [{ title: d.title, path: "screen", type: "panel", cards: [card] }, ...(conf.views || []).slice(1)];
    await this._hass.callWS({ type: "lovelace/config/save", url_path: d.url_path, config: conf });
  }
  async _create(f) {
    const h = this._hass, taken = new Set((await h.callWS({ type: "lovelace/dashboards/list" })).map((d) => d.url_path));
    let url = `roost-${slug(f.title)}`, n = 2; while (taken.has(url)) url = `roost-${slug(f.title)}-${n++}`;
    const v = String(f.from || ""), from = /^\d+$/.test(v) ? this._src?.[Number(v)] : null;
    const card = from ? await copyView(h, from.view, f.preset) : v.startsWith("t:") ? await makeTemplate(h, v.slice(2), f.preset) : v === "rooms" ? await makeRooms(h, f.areas || [], f.preset)
      : v === "file" && f.file ? { ...clone(f.file.card), screen: { ...(f.file.card.screen || {}), preset: f.preset || f.file.card.screen?.preset || "auto" } }
      : { type: "custom:roost-builder-screen", screen: { preset: f.preset }, gap: 12, cards: [] };
    // the cards were made first: if that fails, no empty dashboard is left behind
    const d = await h.callWS({ type: "lovelace/dashboards/create", url_path: url, title: f.title, icon: f.icon, mode: "storage", show_in_sidebar: f.sidebar, require_admin: false });
    const rec = { ...d, url_path: url, title: f.title, conf: null };
    await this._saveTo(rec, card);
    this._form = null; await this._load();
    if (f.stay) return;
    this._builder(card, (cfg) => this._saveTo({ ...rec, conf: { title: f.title, views: [] } }, cfg), url, f.title);
  }

  _draw() {
    const r = this.shadowRoot, list = this._list, f = this._form, nar = this._narrow; tips(r);
    let fullOn = false; try { fullOn = !!window.RoostFull?.isOn(); } catch (e) { fullOn = false; }
    TR = langOf(this._hass); this.dir = TR === "ar" ? "rtl" : "ltr"; this.lang = TR === "zh" ? "zh-Hans" : TR; localize(r, TR !== "en");
    r.innerHTML = `<style>
      :host{display:block;min-height:100vh;--tip-bg:var(--text);--tip-fg:var(--panel);--bg:#F3F4FB;--panel:#FFFFFF;--line:#E1E4F2;--text:#1A1F3D;--muted:#4A5178;--chip:#E8EAF7;--accent:#6D4BFF;--bad:#C4294A;background:var(--bg);color:var(--text);font:15px/1.4 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
      @media (prefers-color-scheme: dark){:host{--bg:#0B0D17;--panel:#141831;--line:#242A4D;--text:#EEF0FF;--muted:#A9B1E3;--chip:#232A5C;--accent:#8B6CFF;--bad:#FF7A93}}
      *{box-sizing:border-box}
      .top{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:2}
      .top h1{font-size:20px;margin:0;font-weight:700;flex:1}
      button{font:inherit;color:inherit;cursor:pointer}
      .menu{all:unset;cursor:pointer;width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:22px}
      .btn{min-height:44px;padding:0 16px;border-radius:14px;border:1px solid var(--line);background:var(--chip);font-weight:600;display:inline-flex;align-items:center;gap:8px}
      .btn.main{background:var(--accent);color:#fff;border-color:transparent}
      .btn.bad{color:var(--bad)}.btn.ib{width:44px;padding:0;justify-content:center;--mdc-icon-size:22px}
      .wrap{max-width:1100px;margin:0 auto;padding:20px 16px 40px;display:flex;flex-direction:column;gap:18px}
      .lead{color:var(--muted);margin:0}
      .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;align-items:start}
      .d{background:var(--panel);border:1px solid var(--line);border-radius:22px;padding:16px;display:flex;flex-direction:column;gap:12px}
      .dh{display:flex;align-items:center;gap:12px;min-width:0}
      .ic{width:48px;height:48px;border-radius:15px;flex:none;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(135deg,#8B6CFF,#6D4BFF);--mdc-icon-size:26px}
      .dt{min-width:0;flex:1}.dt b{display:block;font-size:17px;overflow-wrap:anywhere}.dt span{display:block;color:var(--muted);font-size:13px;overflow-wrap:anywhere}
      .acts{display:flex;gap:8px;flex-wrap:wrap}.acts .btn{flex:1 1 auto;justify-content:center}.acts .btn.bad{border-color:color-mix(in srgb,var(--bad) 35%,transparent);background:color-mix(in srgb,var(--bad) 10%,var(--panel))}
      .d .sk{all:unset;cursor:pointer;display:block;box-sizing:border-box;padding:16px 22%;border-radius:14px;background:var(--bg);color:var(--accent);overflow:hidden}.d .sk svg{display:block;width:100%;height:auto;filter:drop-shadow(0 1px 2px rgba(0,0,0,.25))}.d .sk:focus-visible{outline:2px solid var(--accent)}
      .acts.more .btn{flex:1 1 calc(50% - 4px)}.acts .btn.ib{flex:0 0 44px}
      .tps{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.tps button{display:flex;flex-direction:column;gap:4px;padding:8px 8px 10px;border-radius:16px;border:2px solid var(--line);background:var(--bg);text-align:start}.tps button[aria-pressed=true]{border-color:var(--accent);background:var(--chip)}.tps .sk{display:flex;align-items:center;justify-content:center;aspect-ratio:96/60;padding:10px;border-radius:10px;background:var(--panel);color:var(--accent);--mdc-icon-size:34px}.tps svg{display:block;width:100%;height:auto}.tps b,.tps small{padding:0 4px}.tps small{font-size:12px;color:var(--muted)}
      .row.end .btn{flex:0 1 auto}@media (max-width:560px){.top h1{font-size:17px!important}.row.end .main{flex:1 1 0;justify-content:center;padding:6px 12px}.tps{grid-template-columns:1fr 1fr!important}}
      .row.end .err{flex:1 0 100%;margin:0}.row.end{position:sticky;bottom:0;margin:0 -18px -18px;padding:12px 18px;background:var(--panel);border-top:1px solid var(--line);border-radius:0 0 22px 22px;z-index:1}
      .fg{display:flex;flex-direction:column;gap:6px;font-size:14px;color:var(--muted)}
      .empty{background:var(--panel);border:1px dashed var(--line);border-radius:22px;padding:28px;text-align:center;color:var(--muted);display:flex;flex-direction:column;gap:14px;align-items:center}
      .form{background:var(--panel);border:1px solid var(--line);border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:14px}
      .form h2{margin:0;font-size:18px}
      label{display:flex;flex-direction:column;gap:6px;font-size:14px;color:var(--muted)}
      input,select{font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:12px;min-height:44px;padding:0 12px}
      .icons{display:flex;flex-wrap:wrap;gap:8px}
      .icons button{width:48px;height:48px;border-radius:14px;border:2px solid var(--line);background:var(--bg);display:flex;align-items:center;justify-content:center;--mdc-icon-size:24px}
      .icons button[aria-pressed=true]{border-color:var(--accent);background:var(--chip)}
      .row{display:flex;gap:10px;flex-wrap:wrap}
      .rooms{display:flex;flex-direction:column;gap:8px}.rl{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px}
      .check{flex-direction:row;align-items:center;gap:10px;color:var(--text)}.check input{min-height:auto;width:20px;height:20px}
      .err{color:var(--bad)}
    </style>
    <div class="top">${nar ? '<button class="menu" data-menu aria-label="Menu"><ha-icon icon="mdi:menu"></ha-icon></button>' : ""}<h1>Roost Builder</h1>
      ${window.RoostFull ? `<button class="btn ib" data-full title="${fullOn ? "Bring back Home Assistant's bars" : "Hide Home Assistant's bars (full screen)"}" aria-label="${fullOn ? "Bring back Home Assistant's bars" : "Hide Home Assistant's bars (full screen)"}"><ha-icon icon="${fullOn ? "mdi:fullscreen-exit" : "mdi:fullscreen"}"></ha-icon></button>` : ""}
      ${f ? "" : '<button class="btn main" data-new><ha-icon icon="mdi:plus"></ha-icon>New dashboard</button>'}</div>
    <div class="wrap">
      <p class="lead">Make a wall screen by dragging cards onto it. Each screen is its own dashboard in the sidebar: open it on the tablet, Echo Show or wall panel it is for.</p>
      ${this._err ? `<p class="err">${esc(this._err)}</p>` : ""}
      ${f ? `<div class="form"><h2>New dashboard</h2>
        <label>Name<input data-f="title" value="${esc(f.title)}" placeholder="Kitchen screen" maxlength="40"></label>
        <label>Icon<div class="icons">${ICONS.map((i) => `<button type="button" data-icon="${i}" aria-pressed="${f.icon === i}" aria-label="${esc(i.slice(4))}"><ha-icon icon="${i}"></ha-icon></button>`).join("")}</div></label>
        <label>Screen<select data-f="preset">${PRESETS.map((p) => `<option value="${p[0]}" ${p[0] === f.preset ? "selected" : ""}>${esc(p[1])}</option>`).join("")}</select></label>
        <div class="fg">Start from<div class="tps">${[["", "An empty screen", "Drag your cards onto it", '<ha-icon icon="mdi:plus"></ha-icon>'], ["rooms", "From my rooms", "Pick rooms, their cards are made for you", '<ha-icon icon="mdi:sofa-outline"></ha-icon>'], ...Object.entries(TEMPLATES).map(([k, t]) => [`t:${k}`, t[0], SAYT[k] || "", sketchOf(k)]), ["file", "From a file", "A screen someone shared with you", '<ha-icon icon="mdi:file-upload-outline"></ha-icon>'], ...((this._src || []).length ? [["copy", "Copy a dashboard", "One you already have in Home Assistant", '<ha-icon icon="mdi:content-copy"></ha-icon>']] : [])]
          .map(([v, n, say, pic]) => `<button type="button" data-from="${v}" aria-pressed="${v === "copy" ? /^\d+$/.test(String(f.from)) : String(f.from || "") === v}"><span class="sk">${pic}</span><b>${esc(n)}</b><small>${esc(say)}</small></button>`).join("")}</div></div>
        ${/^\d+$/.test(String(f.from || "")) ? `<label>Which one<select data-f="from">${this._src.map((x, i) => `<option value="${i}" ${String(i) === String(f.from) ? "selected" : ""}>A copy of ${esc(x.name)}</option>`).join("")}</select></label>` : ""}
        ${/^t:/.test(f.from || "") ? '<span class="lead" style="font-size:13px">Its cards use your own devices, from the room with that name when you have one. You can change anything in the builder.</span>' : ""}
        ${f.from === "rooms" ? `<div class="rooms"><span class="lead" style="font-size:13px">Pick the rooms. Each gets half the screen: the room, its switches, and its AC, curtain or TV. Two rooms a page.</span>
          <div class="rl">${Object.values(this._hass?.areas || {}).sort((a, b) => String(a.name).localeCompare(String(b.name))).map((a) => `<label class="check"><input type="checkbox" data-area="${esc(a.area_id)}" ${(f.areas || []).includes(a.area_id) ? "checked" : ""}>${esc(a.name)}</label>`).join("") || '<span class="lead">No rooms (areas) in Home Assistant yet.</span>'}</div></div>` : ""}
        ${f.from === "file" ? `<label>The file<input type="file" accept=".json,application/json" data-file="1"></label>${f.fileName ? `<span class="lead" style="font-size:13px">${esc(f.fileName)}</span>` : ""}` : ""}
        ${/^\d+$/.test(String(f.from || "")) ? '<span class="lead" style="font-size:13px">Its cards are placed on the screen for you, the same way round. Your dashboard stays as it is.</span>' : ""}
        <label class="check"><input type="checkbox" data-f="sidebar" ${f.sidebar ? "checked" : ""}>Show it in the sidebar</label>
        <div class="row end">${f.err ? `<p class="err" role="alert">${esc(f.err)}</p>` : ""}<button class="btn main" data-make ${f.busy ? "disabled" : ""}>${f.busy ? "Making your screen…" : "Create and open the builder"}</button><button class="btn" data-cancel>Cancel</button></div></div>` : ""}
      ${list == null ? '<p class="lead">Loading your dashboards…</p>' : !list.length && !f ? `<div class="empty"><ha-icon icon="mdi:monitor-dashboard" style="--mdc-icon-size:40px"></ha-icon><div>No Roost dashboards yet.</div><button class="btn main" data-new><ha-icon icon="mdi:plus"></ha-icon>New dashboard</button></div>`
        : `<div class="grid">${list.map((d, i) => { const sz = screenSize(d.card), n = (d.card.cards || []).length;
          return `<div class="d"><button class="sk" data-edit="${i}" aria-label="Edit" style="${bgLayer(d.card.background).replace(/;filter:.*$/, "").replace(/"/g, "'")}">${sketchCard(d.card)}</button>
            ${this._ren === i ? `<div class="row"><input data-ren value="${esc(d.title)}" maxlength="40" aria-label="Name" style="flex:1;min-width:120px"><button class="btn main" data-renok="${i}">Save the name</button></div>` : `<div class="dh"><span class="ic"><ha-icon icon="${esc(d.icon || "mdi:monitor-dashboard")}"></ha-icon></span><div class="dt"><b data-own>${esc(d.title)}</b><span>${esc(sz.name)} · ${n} card${n === 1 ? "" : "s"}</span></div></div>`}
            <div class="acts"><button class="btn main" data-edit="${i}"><ha-icon icon="mdi:pencil"></ha-icon>Edit</button><button class="btn" data-open="${i}"><ha-icon icon="mdi:television-play"></ha-icon>See it</button><button class="btn" data-mo="${i}" aria-expanded="${this._mo === i}">More</button></div>
            ${this._mo === i ? `<div class="acts more"><button class="btn" data-rename="${i}"><ha-icon icon="mdi:pencil-outline"></ha-icon>Rename</button><button class="btn" data-copy="${i}"><ha-icon icon="mdi:content-copy"></ha-icon>Make a copy</button><button class="btn" data-down="${i}"><ha-icon icon="mdi:download"></ha-icon>Save as a file</button>
              <button class="btn bad" data-del="${i}"><ha-icon icon="mdi:delete-outline"></ha-icon>${this._ask === i ? "Tap again to delete" : "Delete"}</button></div>` : ""}</div>`; }).join("")}</div>`}
    </div>`;
    const q = (sel, fn) => r.querySelectorAll(sel).forEach((b) => b.addEventListener("click", fn));
    q("[data-menu]", () => this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })));
    // the way out of full screen from this page: without it, hidden bars could only be brought back from a screen that has the button
    q("[data-full]", () => { window.RoostFull.toggle(); setTimeout(() => this._draw(), 200); });
    q("[data-new]", () => { this._form = { title: "", icon: ICONS[0], preset: "auto", sidebar: true, from: "" }; this._draw(); r.querySelector('[data-f="title"]')?.focus(); });
    q("[data-from]", (e) => { this._keep(); const v = e.currentTarget.dataset.from; this._form.from = v === "copy" ? "0" : v; if (v === "t:car") this._form.preset = "car"; else if (this._form.preset === "car") this._form.preset = "auto"; if (!this._form.title && /^t:/.test(v)) this._form.title = trS(TEMPLATES[v.slice(2)][0]) || TEMPLATES[v.slice(2)][0]; const y = this.shadowRoot.host.scrollTop; this._draw(); this.scrollTop = y; });
    q("[data-mo]", (e) => { const i = +e.currentTarget.dataset.mo; this._mo = this._mo === i ? null : i; this._ren = null; this._draw(); });
    q("[data-rename]", (e) => { this._ren = +e.currentTarget.dataset.rename; this._mo = null; this._draw(); const n = this.shadowRoot.querySelector("[data-ren]"); n?.focus(); n?.select(); });
    const ren = async (i) => { const d = list[i], t = r.querySelector("[data-ren]").value.trim(); this._ren = null; if (t && t !== d.title) try { await this._hass.callWS({ type: "lovelace/dashboards/update", dashboard_id: d.id, title: t }); const conf = d.conf; conf.title = t; if (conf.views?.[0]) conf.views[0].title = t; await this._hass.callWS({ type: "lovelace/config/save", url_path: d.url_path, config: conf }); } catch (err) { this._err = "Could not rename it."; } this._load(); };
    q("[data-renok]", (e) => ren(+e.currentTarget.dataset.renok)); r.querySelector("[data-ren]")?.addEventListener("keydown", (e) => { if (e.key === "Enter") ren(this._ren); if (e.key === "Escape") { this._ren = null; this._draw(); } });
    q("[data-copy]", async (e) => { const d = list[+e.currentTarget.dataset.copy]; this._mo = null; try { await this._create({ title: `${d.title} 2`, icon: d.icon || ICONS[0], preset: d.card.screen?.preset, sidebar: d.show_in_sidebar !== false, from: "file", file: { card: d.card }, stay: true }); } catch (err) { this._err = "Could not copy it."; this._draw(); } });
    q("[data-cancel]", () => { this._form = null; this._draw(); });
    q("[data-icon]", (e) => { this._form.icon = e.currentTarget.dataset.icon; this._keep(); this._draw(); });
    r.querySelectorAll("[data-f]").forEach((i) => i.addEventListener(i.type === "checkbox" ? "change" : "input", () => { this._keep(); if (i.dataset.f === "from") this._draw(); }));
    q("[data-make]", async () => {
      this._keep(); const ff = this._form; if (!ff.title.trim()) { ff.err = "Give it a name, like Kitchen screen."; this._draw(); r.querySelector('[data-f="title"]')?.focus(); return; }
      if (ff.from === "rooms" && !(ff.areas || []).length) { ff.err = "Pick at least one room."; this._draw(); return; }
      if (ff.from === "file" && !ff.file) { ff.err = "Choose a Roost Builder screen file."; this._draw(); return; }
      ff.err = ""; if (ff.from !== "") { ff.busy = true; this._draw(); }
      try { await this._create({ ...ff, title: ff.title.trim() }); } catch (e) { ff.busy = false; ff.err = `Could not create it: ${e?.message || e?.code || "unknown problem"}`; this._draw(); }
    });
    r.querySelectorAll("[data-area]").forEach((c) => c.addEventListener("change", () => { const f = this._form; f.areas = [...r.querySelectorAll("[data-area]:checked")].map((x) => x.dataset.area); }));
    r.querySelector("[data-file]")?.addEventListener("change", async (e) => { const file = e.target.files?.[0], f = this._form; if (!file) return;
      try { const o = readScreenFile(await file.text()); f.file = o; f.fileName = file.name; f.err = ""; if (!f.title) f.title = o.title || ""; if (o.icon) f.icon = o.icon; } catch (err) { f.file = null; f.err = err.message || "This file could not be read."; }
      this._draw(); });
    q("[data-down]", (e) => { const d = list[+e.currentTarget.dataset.down], blob = new Blob([screenFile(d.title, d.icon, d.card)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${slug(d.title) || "screen"}.roost-screen.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
    q("[data-edit]", (e) => { const d = list[+e.currentTarget.dataset.edit]; this._builder(d.card, (cfg) => this._saveTo(d, cfg), d.url_path, d.title); });
    q("[data-open]", (e) => { const d = list[+e.currentTarget.dataset.open]; this._go(d.url_path); });
    q("[data-del]", async (e) => {
      const i = +e.currentTarget.dataset.del;
      if (this._ask !== i) { this._ask = i; clearTimeout(this._askT); this._askT = setTimeout(() => { this._ask = null; this._draw(); }, 3000); this._draw(); return; }
      this._ask = null; try { await this._hass.callWS({ type: "lovelace/dashboards/delete", dashboard_id: list[i].id }); } catch (err) { this._err = "Could not delete it."; }
      this._load();
    });
  }
  _keep() {
    const f = this._form, r = this.shadowRoot; if (!f) return;
    r.querySelectorAll("[data-f]").forEach((i) => { f[i.dataset.f] = i.type === "checkbox" ? i.checked : i.value; });
  }
}
DEFS.push(["roost-builder-panel", RoostBuilderPanel]);
defineAll();
