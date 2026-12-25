// The timeline: drag to move, pull the edges to trim, snap to neighbours, pinch or Ctrl+wheel to zoom.
import { app, on, select, selected, duration, endOf, mainItems, mediaOf, maxDur, checkpoint, touch, itemById, clamp, round3 } from "./model.js";
import { get, PEAK_RATE } from "./media.js";
import { STICKERS, SCENES } from "./stickers.js";
import { seek, pause } from "./player.js";

const ROW = { text: 30, over: 34, main: 58, audio: 34 }, GAP = 4, HEAD = 26, PAD = 18;
let root, scroller, inner, ruler, head, pps = 60, drag = null;
const nodes = new Map();
export const zoomLevel = () => pps;

export function init(el) {
  root = el;
  root.innerHTML = `<div class="tl-scroll" tabindex="0" aria-label="Timeline"><div class="tl-inner"><canvas class="tl-ruler"></canvas><div class="tl-rows"></div><div class="tl-head"><i></i></div></div></div>`;
  scroller = root.firstChild; inner = scroller.firstChild; ruler = inner.children[0]; head = inner.children[2];
  on("change", layout); on("select", mark); on("thumbs", (id) => { for (const [k, n] of nodes) if (itemById(k)?.mediaId === id) { n.key = ""; } layout(); });
  on("time", follow); on("open", () => { nodes.forEach((n) => n.el.remove()); nodes.clear(); requestAnimationFrame(fit); });
  scroller.addEventListener("scroll", drawRuler, { passive: true });
  new ResizeObserver(() => layout()).observe(scroller);
  scroller.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0022), e.clientX); }, { passive: false });
  inner.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  // Two-finger pinch
  let pinch = 0;
  scroller.addEventListener("touchmove", (e) => { if (e.touches.length !== 2) return; e.preventDefault(); const d = Math.abs(e.touches[0].clientX - e.touches[1].clientX) + 1; if (pinch) zoom(d / pinch, (e.touches[0].clientX + e.touches[1].clientX) / 2); pinch = d; }, { passive: false });
  scroller.addEventListener("touchend", () => { pinch = 0; });
}

const toX = (t) => PAD + t * pps, toT = (clientX) => (clientX - inner.getBoundingClientRect().left - PAD) / pps;
export function zoom(f, clientX = scroller.getBoundingClientRect().left + scroller.clientWidth / 2) {
  const t = toT(clientX), from = scroller.getBoundingClientRect().left; pps = clamp(pps * f, 4, 420); layout(); scroller.scrollLeft = toX(t) - (clientX - from);
}
export function fit() { const d = duration(); if (d) pps = clamp((scroller.clientWidth - PAD * 2 - 30) / d, 4, 160); layout(); scroller.scrollLeft = 0; }

/** Gives overlapping items in a track their own row. */
function lanes(track) {
  const ends = [], map = new Map();
  for (const i of app.project.items.filter((x) => x.track === track).sort((a, b) => (a.type === "caption" ? 1 : 0) - (b.type === "caption" ? 1 : 0) || a.start - b.start)) {
    let l = i.type === "caption" ? -1 : ends.findIndex((e) => e <= i.start + 0.001);
    if (l < 0) { l = ends.length; ends.push(0); }
    ends[l] = i.type === "caption" ? 1e9 : endOf(i); map.set(i.id, l);
  }
  return { count: ends.length, map };
}

function title(i) {
  if (i.type === "text") return i.text.replace(/\n/g, " "); if (i.type === "caption") return `Captions · ${i.words.filter((w) => !w.hide).length} words`;
  if (i.type === "sticker") return i.emoji || STICKERS[i.sticker]?.label; if (i.type === "scene") return SCENES[i.scene]?.label;
  return i.name || mediaOf(i)?.name || "";
}

export function layout() {
  if (!app.project || !root.offsetParent) return;
  const rows = inner.children[1], seen = new Set(); let y = HEAD;
  for (const track of ["main", "text", "over", "audio"]) { // the main track stays on top so it is always in view
    const { count, map } = lanes(track), h = ROW[track];
    for (const item of app.project.items) if (item.track === track) {
      seen.add(item.id);
      let n = nodes.get(item.id);
      if (!n) { const el = document.createElement("div"); el.dataset.id = item.id; el.innerHTML = `<canvas></canvas><span></span><b data-grip="l"></b><b data-grip="r"></b>`; rows.append(el); n = { el, key: "" }; nodes.set(item.id, n); }
      const w = Math.max(6, item.dur * pps - 2);
      n.el.className = `tl-item t-${item.type} k-${item.track} ${item.tag ? `g-${item.tag}` : ""} ${item.id === app.sel ? "on" : ""} ${item.vol === 0 ? "muted" : ""}`;
      Object.assign(n.el.style, { width: `${w}px`, height: `${h}px`, top: `${y + map.get(item.id) * (h + GAP)}px` });
      if (drag?.id !== item.id || drag.mode !== "order") n.el.style.transform = `translateX(${toX(item.start)}px)`;
      n.el.children[1].textContent = title(item);
      n.el.classList.toggle("cut", item.track === "main" && item.trans !== "none" && item.start > 0);
      const key = `${Math.round(w)}|${item.in}|${item.speed}|${item.mediaId}|${get(item.mediaId)?.thumbs.length}|${get(item.mediaId)?.peaksDone}|${h}`;
      if (n.key !== key && item.mediaId) { n.key = key; paintItem(n.el.firstChild, item, w, h); }
    }
    y += Math.max(count, track === "main" ? 1 : 0) * (h + GAP);
  }
  for (const [id, n] of nodes) if (!seen.has(id)) { n.el.remove(); nodes.delete(id); }
  inner.style.width = `${Math.max(scroller.clientWidth, toX(duration()) + scroller.clientWidth * 0.4)}px`;
  inner.style.height = `${Math.max(scroller.clientHeight - 2, y + 10)}px`;
  drawRuler(); follow(true);
}
function mark() { for (const [id, n] of nodes) n.el.classList.toggle("on", id === app.sel); }

/** Film strip for pictures, waveform for sound. */
function paintItem(c, item, w, h) {
  const m = get(item.mediaId); if (!m) return;
  const dpr = Math.min(2, devicePixelRatio || 1), cw = Math.min(4000, w), g = c.getContext("2d");
  c.width = cw * dpr; c.height = h * dpr; c.style.width = `${w}px`; c.style.height = `${h}px`; g.scale(dpr, dpr);
  const wave = m.audio && m.peaks, strip = item.type !== "audio", sh = strip && wave ? h * 0.72 : h;
  if (strip) {
    const ratio = m.meta.w / m.meta.h, tw = Math.max(18, sh * ratio);
    for (let x = 0; x < cw; x += tw) {
      const t = item.in + ((x + tw / 2) / cw) * item.dur * item.speed;
      const pic = m.img || m.frames?.[0]?.bmp || m.thumbs.reduce((b, f) => (!b || Math.abs(f.t - t) < Math.abs(b.t - t) ? f : b), null)?.canvas;
      if (pic) g.drawImage(pic, x, 0, tw, sh);
    }
  }
  if (wave) {
    g.fillStyle = strip ? "#8fa8ff" : "rgba(255,255,255,.82)"; const top = strip ? sh : 0, hh = h - top, mid = top + hh / 2;
    for (let x = 0; x < cw; x += 2) { const a = Math.floor((item.in + (x / cw) * item.dur * item.speed) * PEAK_RATE), b = Math.max(a + 1, Math.floor((item.in + ((x + 2) / cw) * item.dur * item.speed) * PEAK_RATE)); let p = 0; for (let i = a; i < b; i++) p = Math.max(p, m.peaks[i] || 0); const v = Math.max(1, Math.min(1, p) * hh * 0.9); g.fillRect(x, mid - v / 2, 1.3, v); }
  }
}

function drawRuler() {
  const w = scroller.clientWidth, dpr = Math.min(2, devicePixelRatio || 1), g = ruler.getContext("2d"), off = scroller.scrollLeft;
  if (ruler.width !== Math.round(w * dpr)) { ruler.width = Math.round(w * dpr); ruler.height = HEAD * dpr; ruler.style.width = `${w}px`; ruler.style.height = `${HEAD}px`; }
  ruler.style.transform = `translateX(${off}px)`;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, HEAD);
  const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * pps >= 58) || 1200;
  g.font = '500 10px "Geist Mono", monospace'; g.textBaseline = "middle";
  for (let t = Math.max(0, Math.floor((off - PAD) / pps / step) * step); toX(t) < off + w; t += step) {
    const x = toX(t) - off; g.fillStyle = "#77777d"; g.fillText(clock(t, step < 1), x + 4, 11); g.fillStyle = "#3a3a40"; g.fillRect(x, 4, 1, 16);
    for (let k = 1; k < 5; k++) g.fillRect(x + (k * step * pps) / 5, 15, 1, 5);
  }
}
export const clock = (t, fine) => `${Math.floor(t / 60)}:${(fine ? (t % 60).toFixed(1) : String(Math.floor(t % 60))).padStart(fine ? 4 : 2, "0")}`;

function follow(still) {
  const x = toX(app.t); head.style.transform = `translateX(${x}px)`;
  if (still === true || drag) return;
  const l = scroller.scrollLeft, w = scroller.clientWidth;
  if (app.playing && (x > l + w * 0.85 || x < l)) scroller.scrollLeft = x - w * 0.15;
}
export function reveal() { const x = toX(app.t), l = scroller.scrollLeft, w = scroller.clientWidth; if (x < l + 20 || x > l + w - 40) scroller.scrollLeft = x - w * 0.4; }

// ---------------------------------------------------------------- dragging

function snaps(item) {
  const out = [0, app.t];
  for (const i of app.project.items) if (i !== item && i.type !== "caption") out.push(i.start, endOf(i));
  return out;
}
function snap(t, list) { let best = t, d = 8 / pps; for (const s of list) if (Math.abs(s - t) < d) { d = Math.abs(s - t); best = s; } return best; }

function down(e) {
  if (e.button) return;
  const el = e.target.closest(".tl-item"), grip = e.target.dataset.grip;
  const y = e.clientY - inner.getBoundingClientRect().top;
  if (!el || y < HEAD) {
    // On touch, empty space scrolls the timeline; only the ruler scrubs.
    if (e.pointerType === "touch" && y >= HEAD) { drag = { mode: "tap", x: e.clientX }; return; }
    pause(); drag = { mode: "scrub" }; seek(toT(e.clientX)); if (!el && y >= HEAD) select(null); return;
  }
  const item = itemById(el.dataset.id), was = app.sel === item.id;
  if (e.pointerType === "touch" && !was) { drag = { mode: "tap", x: e.clientX, id: item.id }; return; } // first tap selects, then it can be dragged
  select(item.id);
  if (item.type === "caption") { drag = { mode: "tap", x: e.clientX }; return; }
  drag = { id: item.id, x: e.clientX, mode: grip === "l" ? "left" : grip === "r" ? "right" : item.track === "main" ? "order" : "move", from: { start: item.start, dur: item.dur, in: item.in || 0 }, moved: false, el };
  e.preventDefault();
}
function move(e) {
  if (!drag) return;
  if (drag.mode === "scrub") return seek(toT(e.clientX));
  if (drag.mode === "tap") { if (Math.abs(e.clientX - drag.x) > 8) drag = null; return; }
  const dx = e.clientX - drag.x, dt = dx / pps, item = itemById(drag.id), f = drag.from;
  if (!item) return;
  if (!drag.moved) { if (Math.abs(dx) < 4) return; drag.moved = true; pause(); checkpoint(); drag.snaps = snaps(item); drag.el.classList.add("drag"); }
  if (drag.mode === "order") { drag.el.style.transform = `translateX(${toX(f.start) + dx}px)`; drag.drop = f.start + dt + item.dur / 2; return; }
  if (drag.mode === "move") {
    let s = Math.max(0, f.start + dt); const a = snap(s, drag.snaps), b = snap(s + item.dur, drag.snaps) - item.dur;
    s = Math.abs(a - s) > 1e-6 ? a : b; item.start = round3(Math.max(0, s));
  } else if (drag.mode === "right") {
    const end = snap(f.start + f.dur + dt, drag.snaps); item.dur = round3(clamp(end - item.start, 0.1, maxDur(item)));
  } else {
    let s = snap(f.start + dt, drag.snaps), d = s - f.start; const free = !mediaOf(item) || item.type === "image";
    d = clamp(d, item.track === "main" ? (free ? -3600 : -f.in / item.speed) : Math.max(-f.start, free ? -3600 : -f.in / item.speed), f.dur - 0.1);
    if (!free) item.in = round3(f.in + d * item.speed);
    item.dur = round3(f.dur - d); if (item.track !== "main") item.start = round3(f.start + d);
  }
  touch();
}
function up() {
  const d = drag; drag = null;
  if (!d) return;
  if (d.mode === "tap") { select(d.id || null); return; }
  if (d.mode === "order" && d.moved) {
    const item = itemById(d.id); let before = null;
    for (const m of mainItems()) if (m !== item && d.drop < m.start + m.dur / 2) { before = m; break; }
    item.start = before ? before.start - 0.001 : 1e6; touch();
  }
  d.el?.classList.remove("drag");
}
export { selected };
