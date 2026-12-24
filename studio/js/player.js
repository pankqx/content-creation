// The live preview: plays videos and sound in step with the playhead and draws the frame.
import { app, on, emit, duration, endOf, mainItems, hasSound, clamp } from "./model.js";
import { get, gifFrame } from "./media.js";
import { drawFrame } from "./draw.js";
import { volumeAt, voiceRanges } from "./mix.js";

let canvas, g, ctx, dirty = true, last = 0, waiting = 0;
const els = new Map(); // item id -> { el, gain, media }

export function init(c) {
  canvas = c; g = c.getContext("2d");
  on("change", () => { prune(); dirty = true; });
  on("open", () => { for (const id of [...els.keys()]) drop(id); dirty = true; });
  requestAnimationFrame(tick);
}
export const redraw = () => { dirty = true; };
export const context = () => g;

function drop(id) { const e = els.get(id); if (!e) return; e.el.pause(); e.el.removeAttribute("src"); e.el.load(); e.gain?.disconnect(); els.delete(id); }
function prune() { for (const id of [...els.keys()]) { const i = app.project.items.find((x) => x.id === id); if (!i || i.mediaId !== els.get(id).media) drop(id); } }

function element(item) {
  let e = els.get(item.id);
  if (e) return e;
  const m = get(item.mediaId);
  if (!m) return null;
  const el = document.createElement(item.type === "video" ? "video" : "audio");
  el.src = m.url; el.preload = "auto"; el.playsInline = true; el.disableRemotePlayback = true;
  el.addEventListener("seeked", () => { dirty = true; }); el.addEventListener("loadeddata", () => { dirty = true; });
  e = { el, media: item.mediaId, gain: null };
  if (ctx && hasSound(item)) wire(e); else el.muted = true;
  els.set(item.id, e);
  return e;
}
function wire(e) { if (e.gain) return; e.gain = ctx.createGain(); ctx.createMediaElementSource(e.el).connect(e.gain).connect(ctx.destination); e.el.muted = false; }

export function play() {
  if (!duration()) return;
  ctx ||= new AudioContext();
  ctx.resume();
  for (const [id, e] of els) if (hasSound(app.project.items.find((i) => i.id === id) || {})) wire(e);
  if (app.t >= duration() - 0.04) app.t = 0;
  app.playing = true; last = performance.now(); waiting = 0;
  emit("play", true);
}
export function pause() { app.playing = false; for (const e of els.values()) e.el.pause(); dirty = true; emit("play", false); }
export const toggle = () => (app.playing ? pause() : play());
export function seek(t) { app.t = clamp(t, 0, Math.max(0, duration())); dirty = true; emit("time"); }

/** Keeps every video and sound near the playhead loaded, in place, and at the right volume. */
function sync() {
  const t = app.t, p = app.project, ranges = voiceRanges(p), main = mainItems(p);
  let ready = true;
  for (const item of p.items) {
    if (item.type !== "video" && item.type !== "audio") continue;
    const active = t >= item.start && t < endOf(item), i = main.indexOf(item), next = i >= 0 ? main[i + 1] : null;
    const leaving = next && next.trans !== "none" && t >= next.start && t < next.start + next.transDur; // still on screen under a transition
    const soon = item.start > t && item.start - t < 2.5;
    if (!active && !soon && !leaving) { const e = els.get(item.id); if (e) { if (!e.el.paused) e.el.pause(); if (els.size > 10) drop(item.id); } continue; }
    const e = element(item); if (!e) continue;
    const local = active ? t - item.start : leaving ? item.dur - 0.04 : 0, want = item.in + local * item.speed, el = e.el;
    if (active && app.playing) {
      if (el.playbackRate !== item.speed) { el.playbackRate = clamp(item.speed, 0.1, 16); el.preservesPitch = item.pitch; }
      if (el.paused) { if (Math.abs(el.currentTime - want) > 0.06) el.currentTime = want; el.play().catch(() => {}); }
      else if (Math.abs(el.currentTime - want) > 0.22 && !el.seeking) el.currentTime = want;
      if (e.gain) e.gain.gain.value = volumeAt(item, t, ranges);
      if (item.type === "video" && el.readyState < 2) ready = false;
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - want) > 0.02 && !el.seeking && el.readyState >= 1) el.currentTime = want;
      if ((active || leaving) && item.type === "video" && (el.readyState < 2 || el.seeking)) ready = false;
    }
  }
  return ready;
}

export function frameOf(item, t) {
  const m = get(item.mediaId);
  if (!m) return null;
  if (item.type === "image") return m.frames ? { src: gifFrame(m, (t - item.start) * item.speed), w: m.meta.w, h: m.meta.h } : { src: m.img, w: m.meta.w, h: m.meta.h };
  const el = els.get(item.id)?.el;
  return el && el.readyState >= 2 && el.videoWidth ? { src: el, w: el.videoWidth, h: el.videoHeight } : null;
}

function tick(now) {
  requestAnimationFrame(tick);
  if (!app.project || app.exporting) return;
  if (app.playing) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!waiting) app.t += dt;
    const end = duration();
    if (app.t >= end) { app.t = end; pause(); emit("time"); }
    else emit("time");
    dirty = true;
  }
  if (!dirty) return;
  const ready = sync();
  // If a video is still loading, hold the old picture for a moment instead of flashing black.
  if (!ready && (waiting ||= now) && now - waiting < 1200) return;
  waiting = 0; dirty = false;
  drawFrame(g, app.project, Math.min(app.t, Math.max(0, duration() - 0.001)), canvas.width, canvas.height, frameOf);
  emit("drawn");
}
