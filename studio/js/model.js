// The project: what is on the timeline, undo/redo, and saving in the browser (IndexedDB).
// Everything else reads `app.project` and changes it through change().

export const ASPECTS = { "9:16": [1080, 1920], "1:1": [1080, 1080], "4:5": [1080, 1350], "16:9": [1920, 1080] };
export const LOOK0 = { bright: 0, contrast: 0, sat: 0, temp: 0, hue: 0, fade: 0, vignette: 0, grain: 0, blur: 0, split: 0, pixel: 0, scan: 0, wave: 0, poster: 0 };
export const uid = () => Math.random().toString(36).slice(2, 10);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const round3 = (v) => Math.round(v * 1000) / 1000;

const bus = new EventTarget();
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));

export const app = { project: null, sel: null, t: 0, playing: false };

export function newProject(name = "Untitled short", aspect = "9:16") {
  return { id: uid(), name, aspect, fps: 30, bg: "#000000", items: [], media: {}, created: Date.now(), updated: Date.now(),
    post: { title: "", description: "", tags: "", credits: "" } };
}

// ---------------------------------------------------------------- items

const VISUAL = { x: 0.5, y: 0.5, scale: 1, rot: 0, flip: false, opacity: 1, move: "none", animIn: "none", animOut: "none" };

/** Makes a timeline item. `track` is main, over, text or audio. Times are in seconds. */
export function makeItem(type, props = {}) {
  const base = { id: uid(), type, start: 0, dur: 3 };
  if (type === "video" || type === "image" || type === "scene")
    Object.assign(base, VISUAL, { track: "main", in: 0, speed: 1, pitch: true, fit: "cover", crop: { l: 0, t: 0, r: 0, b: 0 },
      look: { ...LOOK0 }, key: { on: false, color: "#00ff00", tol: 0.28 }, trans: "none", transDur: 0.4, vol: 1, fadeIn: 0, fadeOut: 0 });
  if (type === "sticker") Object.assign(base, VISUAL, { track: "over", animIn: "pop", animOut: "none", color: "#ffe14d", dur: 2 });
  if (type === "text") Object.assign(base, VISUAL, { track: "text", text: "Your text", font: "Anton", size: 96, color: "#ffffff", stroke: "#000000",
    strokeW: 8, box: "none", boxColor: "#000000", align: "center", upper: false, wrap: 0.86, effect: "none", animIn: "pop" });
  if (type === "caption") Object.assign(base, { track: "text", words: [], style: "bold", x: 0.5, y: 0.7, scale: 1, color: "", active: "", upper: null });
  if (type === "audio") Object.assign(base, { track: "audio", in: 0, speed: 1, pitch: true, vol: 1, fadeIn: 0, fadeOut: 0, duck: false, tag: "audio" });
  return Object.assign(base, props);
}

export const mediaOf = (item, p = app.project) => (item && item.mediaId ? p.media[item.mediaId] : null);
export const itemById = (id, p = app.project) => p?.items.find((i) => i.id === id) || null;
export const selected = () => itemById(app.sel);
export const mainItems = (p = app.project) => p.items.filter((i) => i.track === "main").sort((a, b) => a.start - b.start);
export const endOf = (i) => i.start + i.dur;
export const hasSound = (i, p = app.project) => i.type === "audio" || (i.type === "video" && !!mediaOf(i, p)?.hasAudio);

/** Longest an item can be: limited by its media for video and sound, free for everything else. */
export function maxDur(item, p = app.project) {
  const m = mediaOf(item, p);
  return m && (m.kind === "video" || m.kind === "audio") && !item.loop ? (m.dur - item.in) / item.speed : 3600;
}

/** Length of the video. Background music never makes it longer; it is cut at the end. */
export function duration(p = app.project) {
  if (!p) return 0;
  const body = p.items.filter((i) => i.type !== "caption" && i.tag !== "music");
  const list = body.length ? body : p.items;
  return list.reduce((m, i) => Math.max(m, endOf(i)), 0);
}

/** The main track has no gaps: items sit one after another. Captions follow the clip they were spoken in. */
export function pack(p = app.project) {
  let at = 0;
  for (const item of mainItems(p)) { item.start = round3(at); at += item.dur; }
  const byId = new Map(p.items.map((i) => [i.id, i]));
  for (const cap of p.items) {
    if (cap.type !== "caption") continue;
    for (const w of cap.words) {
      if (!w.a) continue;
      const host = byId.get(w.a);
      if (!host) { w.hide = true; continue; }
      const local = (w.at - (host.in || 0)) / (host.speed || 1);
      w.hide = local < -0.05 || local >= host.dur - 0.02;
      w.s = round3(host.start + local);
      w.e = round3(Math.min(host.start + local + w.len / (host.speed || 1), endOf(host)));
    }
    cap.start = 0;
    cap.dur = Math.max(0.5, duration(p));
  }
}

// ---------------------------------------------------------------- undo and change

const past = [], future = [];
let lastMerge = { key: null, at: 0 };
const snap = () => JSON.stringify({ items: app.project.items, aspect: app.project.aspect, bg: app.project.bg });

/** Saves the current state so the next edits can be undone. `merge` groups a slider drag into one step. */
export function checkpoint(merge) {
  const now = Date.now();
  if (merge && merge === lastMerge.key && now - lastMerge.at < 900) { lastMerge.at = now; return; }
  lastMerge = { key: merge || null, at: now };
  past.push(snap());
  if (past.length > 120) past.shift();
  future.length = 0;
}

export function touch() {
  pack();
  if (app.sel && !itemById(app.sel)) app.sel = null;
  app.project.updated = Date.now();
  saveSoon();
  emit("change");
}

export function change(fn, merge) {
  checkpoint(merge);
  fn(app.project);
  touch();
}

function restore(json) {
  Object.assign(app.project, JSON.parse(json));
  touch();
}
export function undo() { if (!past.length) return false; future.push(snap()); restore(past.pop()); return true; }
export function redo() { if (!future.length) return false; past.push(snap()); restore(future.pop()); return true; }
export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

export function select(id) { if (app.sel !== id) { app.sel = id; emit("select"); } }

export function open(project) {
  past.length = future.length = 0;
  app.project = project; app.sel = null; app.t = 0; app.playing = false;
  pack(project);
  emit("open");
  emit("change");
}

// ---------------------------------------------------------------- edits used by several parts of the app

export function addItem(item, { at = null, silent = false } = {}) {
  const run = (p) => {
    if (item.track === "main") {
      // Dropped at the playhead: goes in before or after the clip there, whichever edge is nearer.
      const list = mainItems(p);
      const host = at === null ? null : list.find((i) => at >= i.start && at < endOf(i));
      item.start = !host ? (at === 0 && list.length ? -1 : 1e6) : at - host.start < host.dur / 2 ? host.start - 0.001 : endOf(host) - 0.001;
    } else if (at !== null) item.start = round3(at);
    p.items.push(item);
  };
  if (silent) run(app.project); else { change(run); select(item.id); }
  return item;
}

export function splitAt(item, t) {
  const local = t - item.start;
  if (local < 0.08 || local > item.dur - 0.08 || item.type === "caption") return null;
  const right = JSON.parse(JSON.stringify(item));
  right.id = uid();
  right.start = round3(item.start + local);
  right.dur = round3(item.dur - local);
  if ("in" in item) right.in = round3(item.in + local * item.speed);
  right.trans = "none"; right.animIn = "none"; right.fadeIn = 0;
  item.dur = round3(local); item.animOut = "none"; item.fadeOut = 0;
  // Words spoken after the cut now belong to the right half.
  for (const cap of app.project.items) if (cap.type === "caption")
    for (const w of cap.words) if (w.a === item.id && w.at >= right.in - 0.02) w.a = right.id;
  app.project.items.splice(app.project.items.indexOf(item) + 1, 0, right);
  return right;
}

export function removeItem(id) { change((p) => { p.items = p.items.filter((i) => i.id !== id); }); }

export function duplicate(item) {
  const copy = JSON.parse(JSON.stringify(item));
  copy.id = uid();
  copy.start = item.track === "main" ? endOf(item) - 0.001 : endOf(item);
  change((p) => p.items.push(copy));
  select(copy.id);
}

// ---------------------------------------------------------------- saving (IndexedDB)

let dbPromise;
function db() {
  dbPromise ||= new Promise((ok, fail) => {
    const req = indexedDB.open("clipzer-studio", 1);
    req.onupgradeneeded = () => { req.result.createObjectStore("projects", { keyPath: "id" }); req.result.createObjectStore("blobs"); };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
  return dbPromise;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((ok, fail) => {
    const t = d.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => fail(t.error || req?.error);
  });
}
export const saveBlob = (id, blob) => tx("blobs", "readwrite", (s) => s.put(blob, id));
export const loadBlob = (id) => tx("blobs", "readonly", (s) => s.get(id));
export const listProjects = async () => ((await tx("projects", "readonly", (s) => s.getAll())) || []).sort((a, b) => b.updated - a.updated);
export const loadProject = (id) => tx("projects", "readonly", (s) => s.get(id));
export async function saveProject(p) { await tx("projects", "readwrite", (s) => s.put(JSON.parse(JSON.stringify(p)))); }
export async function deleteProject(id) {
  const all = await listProjects(), gone = all.find((p) => p.id === id);
  await tx("projects", "readwrite", (s) => s.delete(id));
  // Media shared with another project (shorts made from one long video) is kept.
  const used = new Set(all.filter((p) => p.id !== id).flatMap((p) => Object.keys(p.media)));
  for (const m of Object.keys(gone?.media || {})) if (!used.has(m)) await tx("blobs", "readwrite", (s) => s.delete(m));
}

let saveTimer;
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700); }
export async function saveNow() {
  clearTimeout(saveTimer);
  if (!app.project) return;
  try { await saveProject(app.project); emit("saved", true); } catch (e) { console.warn("save failed", e); emit("saved", false); }
}
