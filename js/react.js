// Reaction videos: your photo, your comments and a voice on top of a clip, and finding the moment worth reacting to.
import { app, makeItem, newProject, change, clamp, duration, endOf, mainItems, mediaOf, pack, round3, saveBlob, loadBlob, saveProject, splitAt, uid, ASPECTS } from "./model.js";
import { addFile, get, wavBlob } from "./media.js";
import { freezeMedia } from "./export.js";
import { speak, cutOut } from "./speech.js";
import { addSfx } from "./auto.js";

export const LAYOUTS = { pause: "Pause and talk", split: "Split screen", corner: "Corner" };
export const reactOf = (p = app.project) => (p.react ||= { rows: [], layout: "pause", voice: "am_puck", base: null, holds: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
export const isBuilt = (p = app.project) => p.items.some((i) => i.r) && !!p.react?.base;

// ---------------------------------------------------------------- your photos (kept in this browser, shared by all projects)

export function faces() { try { return JSON.parse(localStorage.getItem("cz-faces") || "[]"); } catch { return []; } }
const saveFaces = (list) => localStorage.setItem("cz-faces", JSON.stringify(list));
export const faceBlob = (id) => loadBlob(`face-${id}`);
export function removeFace(id) { saveFaces(faces().filter((f) => f.id !== id)); saveBlob(`face-${id}`, new Blob()).catch(() => {}); }

/** Adds a photo: cuts the person out when it can, then gives it a white sticker edge. */
export async function addFace(file, onProgress = () => {}) {
  let cut = file, plain = false;
  if (!(await hasHoles(file))) { try { cut = await cutOut(file, (x) => onProgress(x.value, x.step)); } catch { plain = true; } }
  const id = uid();
  await saveBlob(`face-${id}`, await stickerEdge(cut, plain));
  saveFaces([...faces(), { id }]);
  return { id, plain };
}
async function toCanvas(blob, max = 900) {
  const bmp = await createImageBitmap(blob), k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d", { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}
async function hasHoles(blob) { // true when the photo is already a cut-out
  const c = await toCanvas(blob, 120), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let clear = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 30) clear++;
  return clear > (d.length / 4) * 0.08;
}
async function stickerEdge(blob, round) {
  let src = await toCanvas(blob); const g0 = src.getContext("2d");
  if (round) { // no cut-out available: a round photo
    const s = Math.min(src.width, src.height), c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d");
    g.beginPath(); g.arc(s / 2, s / 2, s / 2, 0, 7); g.clip(); g.drawImage(src, (src.width - s) / 2, (src.height - s) * 0.25, s, s, 0, 0, s, s); src = c;
  } else {
    const { data } = g0.getImageData(0, 0, src.width, src.height); let l = src.width, t = src.height, r = 0, b = 0;
    for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (data[(y * src.width + x) * 4 + 3] > 60) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    if (r > l && b > t) { const c = document.createElement("canvas"); c.width = r - l + 1; c.height = b - t + 1; c.getContext("2d").drawImage(src, -l, -t); src = c; }
  }
  const e = Math.max(4, Math.round(Math.max(src.width, src.height) * 0.016)), shape = document.createElement("canvas"); shape.width = src.width; shape.height = src.height;
  const s = shape.getContext("2d"); s.drawImage(src, 0, 0); s.globalCompositeOperation = "source-in"; s.fillStyle = "#fff"; s.fillRect(0, 0, shape.width, shape.height);
  const out = document.createElement("canvas"); out.width = src.width + e * 2; out.height = src.height + e * 2; const g = out.getContext("2d");
  for (let i = 0; i < 28; i++) g.drawImage(shape, e + Math.cos((i / 28) * 6.2832) * e, e + Math.sin((i / 28) * 6.2832) * e);
  g.drawImage(src, e, e);
  return new Promise((ok) => out.toBlob(ok, "image/png"));
}
async function faceMedia(id) {
  const known = Object.values(app.project.media).find((m) => m.key === `face-${id}`);
  if (known) return known;
  const blob = await faceBlob(id); if (!blob?.size) return null;
  return (await addFile(new Blob([blob], { type: "image/png" }), { kind: "image", name: "My photo", tag: "face", meta: { key: `face-${id}` } })).meta;
}

// ---------------------------------------------------------------- comments

/** The comments keep their time in the original clip, so the reaction can be made again after a change. */
export function toClipTime(t, p = app.project) {
  if (!isBuilt(p)) return t;
  let shift = 0;
  for (const h of p.react.holds) { if (t >= h.at + h.dur) shift += h.dur; else if (t > h.at) return h.at - shift; }
  return t - shift;
}
export function toBuiltTime(t, p = app.project) {
  if (!isBuilt(p)) return t;
  let shift = 0; for (const h of p.react.holds) if (h.at - shift < t - 0.001) shift += h.dur;
  return t + shift;
}
const moodOf = (text) => (/\b(ha(ha)+|lol|lmao|funny|hilarious|laugh\w*)\b|😂|🤣/i.test(text) ? "laugh" : /\b(wow|crazy|insane|shock\w*|no way|unbelievable|omg)\b|😱|🤯/i.test(text) ? "shock" : "talk");

/** How much of the video has your own voice in it, from 0 to 1. */
export function ownShare(p = app.project) {
  const total = duration(p); if (!total) return 0;
  const spans = p.items.filter((i) => i.tag === "voice").map((i) => [i.start, Math.min(total, endOf(i))]).sort((a, b) => a[0] - b[0]);
  let sum = 0, at = 0; for (const [a, b] of spans) { if (b > at) sum += b - Math.max(a, at); at = Math.max(at, b); }
  return sum / total;
}

/** Builds the reaction on top of the clip that is on the main track. */
export async function buildReaction(onProgress = () => {}) {
  const p = app.project, r = reactOf(p), base = isBuilt(p) ? JSON.parse(r.base) : clone(p.items), main = base.filter((i) => i.track === "main").sort((a, b) => a.start - b.start);
  if (!main.length) throw new Error("Add the clip you are reacting to first.");
  const rows = r.rows.filter((x) => x.text.trim()).map((x) => ({ ...x })).sort((a, b) => a.t - b.t);
  if (!rows.length) throw new Error("Write at least one comment. That is what makes the video yours.");
  const end = endOf(main.at(-1)), [W, H] = ASPECTS[p.aspect], layout = r.layout === "split" && W >= H ? "corner" : r.layout, list = faces();

  const untouched = JSON.stringify(base), pics = new Map();
  for (const f of list) { const m = await faceMedia(f.id); if (m) pics.set(f.id, m); }
  const first = pics.values().next().value || null;
  // Everything slow happens before the timeline is touched: the voice and the frozen frames.
  for (const [i, row] of rows.entries()) {
    row.t = clamp(row.t, 0.1, end - 0.1); row.pic = pics.get(row.face) || first;
    row.dur = Math.max(1.6, row.text.trim().split(/\s+/).length / 2.6 + 0.5);
    if (r.voice) {
      onProgress(i / rows.length, `Recording comment ${i + 1} of ${rows.length}`);
      const v = await speak(row.text.trim(), r.voice, 1, (x) => onProgress((i + x.value * 0.9) / rows.length, x.step)), b = new AudioBuffer({ length: v.samples.length, sampleRate: v.rate, numberOfChannels: 1 });
      b.copyToChannel(v.samples, 0); row.voice = (await addFile(wavBlob(b), { kind: "audio", name: row.text.slice(0, 30), tag: "voice" })).meta; row.dur = row.voice.dur + 0.25;
    }
    row.pop = await addSfx("pop", 0, 0.4);
    const host = main.find((m) => row.t >= m.start && row.t < endOf(m));
    if (layout === "pause" && host?.type === "video") row.still = (await freezeMedia(host, row.t)).meta;
  }
  if (layout !== "pause") { let free = 0; for (const row of rows) { row.t = Math.max(row.t, free); free = row.t + row.dur + 0.15; } }
  const over = layout === "pause" ? 0 : Math.max(0, rows.at(-1).t + rows.at(-1).dur - end), tail = over > 0.05 && main.at(-1).type === "video" ? (await freezeMedia(main.at(-1), end - 0.05)).meta : null;

  const mine = (type, props) => makeItem(type, { ...props, r: 1 });
  const portrait = (pic, start, dur, share, x, extra = {}) => { // `share` is its height as a part of the frame, standing on the bottom edge
    const k = Math.min((W * 0.55) / pic.w, (H * 0.45) / pic.h), scale = Math.min((share * H) / (pic.h * k), (W * 0.96) / (pic.w * k)), tall = (pic.h * k * scale) / H;
    return mine("image", { mediaId: pic.id, track: "over", start: round3(start), dur: round3(dur), x, y: 1.012 - tall / 2, scale: round3(scale), animIn: "none", ...extra });
  };
  const bubble = (row, start, y, x = 0.5, wrap = 0.76) => { const n = row.text.trim().length; return mine("text", { text: row.text.trim(), start: round3(start), dur: round3(row.dur), font: "Poppins ExtraBold", size: n < 42 ? 70 : n < 95 ? 56 : 44, color: "#0a0a0a", strokeW: 0, box: "round", boxColor: "#ffffff", wrap, x, y, animIn: "pop" }); };
  const speech = (row, start) => [row.voice && mine("audio", { mediaId: row.voice.id, start: round3(start + 0.08), dur: row.voice.dur, tag: "voice", name: row.text }), Object.assign(row.pop, { start: round3(start), r: 1 })].filter(Boolean);

  change(() => {
    p.items = base; const holds = [];
    if (layout === "pause") {
      // Last comment first, so the times of the earlier ones stay right while the timeline grows.
      for (const row of [...rows].reverse()) {
        const d = round3(row.dur + 0.15), host = mainItems(p).find((m) => row.t >= m.start && row.t < endOf(m)); let t = row.t;
        if (!splitAt(host, t)) t = t - host.start < host.dur / 2 ? host.start : endOf(host);
        for (const i of p.items) {
          if (i.type === "caption") { for (const w of i.words) if (!w.a && w.s >= t) { w.s += d; w.e += d; } }
          else if (i.start >= t - 0.001) i.start = round3(i.start + d);
          else if (i.sticker === "progress" && endOf(i) > t) i.dur = round3(i.dur + d);
        }
        const hold = row.still ? mine("image", { ...clone(host), id: uid(), type: "image", mediaId: row.still.id, in: 0, speed: 1, vol: 0 }) : { ...clone(host), id: uid(), r: 1 };
        Object.assign(hold, { start: round3(t), dur: d, trans: "none", animIn: "none", animOut: "none", move: "none", look: { ...host.look, blur: 0.18, bright: (host.look?.bright || 0) - 0.3, sat: (host.look?.sat || 0) - 0.35 } });
        p.items.push(hold);
        if (row.pic) p.items.push(portrait(row.pic, t, d, 0.52, 0.5, { move: moodOf(row.text), animIn: "up", animOut: "down" }));
        p.items.push(bubble(row, t, row.pic ? 0.27 : 0.45), ...speech(row, t)); holds.unshift({ clip: t, dur: d });
      }
    } else {
      const all = mainItems(p), total = end + over;
      for (const m of all) {
        m.duck = true;
        if (layout === "split") { // the clip fills the top half, you get the bottom half
          const src = mediaOf(m, p) || { w: W, h: H }, c = m.crop, w = src.w * (1 - c.l - c.r), h = src.h * (1 - c.t - c.b), want = W / (H * 0.48);
          if (w / h > want) { const cut = (1 - (h * want) / w) * (1 - c.l - c.r); c.l += cut / 2; c.r += cut / 2; } else { const cut = (1 - w / want / h) * (1 - c.t - c.b); c.t += cut * 0.4; c.b += cut * 0.6; }
          Object.assign(m, { fit: "contain", x: 0.5, y: 0.24, scale: 1, move: "none" });
        }
      }
      if (over > 0.05) p.items.push(mine("image", { ...clone(all.at(-1)), ...(tail ? { type: "image", mediaId: tail.id, in: 0, speed: 1, vol: 0 } : {}), id: uid(), r: 1, start: end, dur: round3(over + 0.1), trans: "none", animIn: "none" }));
      if (layout === "split") p.items.push(mine("scene", { track: "over", scene: "halftone", start: 0, dur: round3(total), y: 0.765, scale: 1.84 }));
      const share = layout === "split" ? 0.4 : 0.27, x = layout === "split" ? 0.5 : 0.25; let at = 0;
      for (const row of rows) { // your photo stays on screen; it changes and moves while you comment
        if (first && row.t - at > 0.05) p.items.push(portrait(first, at, row.t - at, share, x));
        if (row.pic) p.items.push(portrait(row.pic, row.t, row.dur, share, x, { move: moodOf(row.text) }));
        p.items.push(bubble(row, row.t, layout === "split" ? 0.52 : 0.66), ...speech(row, row.t)); at = row.t + row.dur;
      }
      if (first && total - at > 0.05) p.items.push(portrait(first, at, total - at, share, x));
    }
    r.base = untouched; let shift = 0; r.holds = holds.map((h) => { const o = { at: h.clip + shift, dur: h.dur }; shift += h.dur; return o; });
  });
}

// ---------------------------------------------------------------- the moment worth reacting to

export const videoId = (url) => url.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|live|embed)\/)([\w-]{11})/)?.[1] || null;
export const BASIS = { "": "Choose one…", mine: "It is my own video", allowed: "The creator allows it", cc: "It has a Creative Commons licence" };

/** Links work fully only when the studio is opened from the laptop app, which can read YouTube's "most replayed" graph. */
let laptop;
export const onLaptop = () => (laptop ??= /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? fetch("/api/health").then((r) => r.ok && r.json()).then((h) => !!h?.ytdlp).catch(() => false) : Promise.resolve(false));
async function post(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "The laptop app did not answer."); return data;
}
export async function readLink(url) { const info = await post("/api/check", { url }); if (!info.ok) throw new Error(info.reason); return info; }

/** Brings one moment in as its own vertical project and returns it. */
export async function bringMoment(link, moment, n, { basis, proof }) {
  const part = await post("/api/part", { url: link.url, start: moment.start, end: moment.end, basis, proof }), blob = await (await fetch(part.file)).blob();
  const p = newProject(`${link.title.slice(0, 40)} · moment ${n}`, "9:16"), before = app.project; app.project = p;
  try {
    const { meta } = await addFile(blob, { kind: "video", name: link.title.slice(0, 60), credit: `Original video: “${link.title}” by ${link.channel}. ${link.url}` }), wide = meta.w > meta.h;
    p.items.push(makeItem("video", { mediaId: meta.id, dur: meta.dur, fit: wide ? "blur" : "cover", scale: wide ? 1.35 : 1 }));
    p.source = { url: link.url, title: link.title, channel: link.channel, start: moment.start, end: moment.end, basis, proof, on: new Date().toISOString().slice(0, 10) };
    pack(p); await saveProject(p);
  } finally { app.project = before; }
  return p;
}
export const readyFaces = () => faces().length > 0;
export const clipOf = () => mainItems()[0] || null;
export const hasClip = () => mainItems().some((i) => i.type === "video" && get(i.mediaId));
