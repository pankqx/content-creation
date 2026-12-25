// Clipzer Studio starts here. Built, developed and owned by K S Pankaj.
import { app, on, emit, newProject, open, saveNow, saveProject, listProjects, loadProject, deleteProject, change, undo, redo, canUndo, canRedo, select, selected, mainItems, splitAt, removeItem, duplicate, duration, endOf, ASPECTS, makeItem, clamp, round3, touch, checkpoint } from "./model.js";
import { loadProjectMedia, addFile, get } from "./media.js";
import { loadFonts } from "./text.js";
import * as player from "./player.js";
import * as timeline from "./timeline.js";
import * as stage from "./stage.js";
import * as panels from "./panels.js";
import * as inspector from "./inspector.js";
import { $, h, icon, ibtn, toast, refresh, dialog, btn, working } from "./ui.js";
import { openExport } from "./finish.js";
import { exportVideo, freezeMedia } from "./export.js";
import { buildShort, parseScripts } from "./auto.js";

const view = $("#view"), frame = $("#frame");

// ---------------------------------------------------------------- editor

function buildEditor() {
  for (const [k, label] of Object.entries(panels.TOOLS)) $("#rail").append(h("button", { type: "button", "data-tool": k, onclick: () => (document.body.classList.contains("sheet") && panels.currentTool() === k ? document.body.classList.remove("sheet") : panels.show(k)) }, icon(k), h("span", label)));
  on("tool", (t) => { for (const b of $("#rail").children) b.setAttribute("aria-current", String(b.dataset.tool === t)); });
  $("#undo").append(icon("undo")); $("#redo").append(icon("redo")); $("#undo").onclick = undo; $("#redo").onclick = redo;
  $("#export").onclick = openExport; $("#home-btn").onclick = goHome;
  $("#name").addEventListener("input", (e) => { app.project.name = e.target.value || "Untitled short"; touch(); });
  const play = ibtn("play", "Play (Space)", player.toggle, ".play");
  on("play", (v) => play.replaceChildren(icon(v ? "pause" : "play")));
  const need = (fn) => () => { const i = selected(); if (!i) return toast("Select a clip first."); fn(i); };
  $("#transport").append(
    h(".tools",
      ibtn("split", "Split here (S)", split), ibtn("left", "Trim the start to here (Q)", () => trimTo("start")), ibtn("right", "Trim the end to here (W)", () => trimTo("end")),
      ibtn("crop", "Crop", need((i) => (i.crop && i.mediaId ? inspector.cropDialog(i) : toast("Only videos and pictures can be cropped.")))), ibtn("freeze", "Freeze this frame", () => freeze(selected())),
      ibtn("copy", "Duplicate (D)", need(duplicate)), ibtn("trash", "Delete (Del)", need((i) => removeItem(i.id)))),
    h(".play-row", play, h("p.time.mono", h("span", { id: "now" }, "0:00.0"), h("span", { id: "total" }, " / 0:00.0"))),
    h(".tools.end", ibtn("edit", "Settings", () => { document.body.classList.toggle("inspect"); document.body.classList.remove("sheet"); }, ".only-phone"), ibtn("minus", "Zoom out", () => timeline.zoom(0.7)), ibtn("fit", "See everything", timeline.fit), ibtn("plus", "Zoom in", () => timeline.zoom(1.4))));
  player.init(view); stage.init(frame, view); timeline.init($("#timeline")); panels.init($("#panel")); inspector.init($("#inspector"));
  let had = 0;
  on("time", clock); on("change", () => { clock(); header(); size(); const n = app.project.items.length; if (!had && n) requestAnimationFrame(timeline.fit); had = n; $("#empty").hidden = app.project.items.length > 0; });
  on("open", () => { $("#name").value = app.project.name; panels.render(); });
  on("saved", (ok) => { $("#saved").textContent = ok ? "Saved on this device" : "Not saved: storage is full"; });
  on("toast", toast); on("thumbs", () => player.redraw());
  new ResizeObserver(size).observe($("#stage"));
  $("#empty").append(h("p", "Drop a video here"), h(".two", btn("Add a file", panels.chooseFiles, ".main"), btn("Paste a script", () => panels.show("auto"))));
}
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
function clock() { $("#now").textContent = fmt(app.t); $("#total").textContent = ` / ${fmt(duration())}`; }
function header() { $("#undo").disabled = !canUndo(); $("#redo").disabled = !canRedo(); if (document.activeElement !== $("#name")) $("#name").value = app.project.name; }

/** Fits the frame into the space on the stage. */
function size() {
  if (!app.project) return;
  const [w, hh] = ASPECTS[app.project.aspect], el = $("#stage"), box = { width: el.clientWidth, height: el.clientHeight - parseFloat(getComputedStyle(el).paddingBottom) }, pad = box.width < 700 ? 12 : 26, k = Math.min((box.width - pad * 2) / w, (box.height - pad * 2) / hh);
  if (k <= 0) return;
  // The preview is drawn at the size it is shown (up to 1080 wide), which keeps older laptops and phones smooth.
  const q = Math.min(1, Math.max(0.34, k * Math.min(2, devicePixelRatio || 1))), vw = Math.round((w * q) / 2) * 2, vh = Math.round((hh * q) / 2) * 2;
  if (view.width !== vw || view.height !== vh) { view.width = vw; view.height = vh; player.redraw(); }
  Object.assign(frame.style, { width: `${Math.round(w * k)}px`, height: `${Math.round(hh * k)}px` });
}

const under = () => { const s = selected(); return s && s.type !== "caption" && app.t > s.start && app.t < endOf(s) ? s : mainItems().find((i) => app.t > i.start && app.t < endOf(i)); };
function split() { const i = under(); if (!i) return toast("Move the playhead over a clip first."); let r; change(() => { r = splitAt(i, app.t); }); if (r) select(r.id); else toast("Too close to the edge to split."); }
function trimTo(edge) {
  const i = under(); if (!i) return toast("Move the playhead over a clip first.");
  const cut = app.t - i.start; if (cut < 0.1 || cut > i.dur - 0.1) return;
  change(() => { if (edge === "end") i.dur = round3(cut); else { if ("in" in i) i.in = round3(i.in + cut * i.speed); i.dur = round3(i.dur - cut); if (i.track !== "main") i.start = round3(app.t); } });
  if (edge === "start") player.seek(i.start);
}
async function freeze(item) {
  const i = item?.type === "video" ? item : under(); if (i?.type !== "video") return toast("Freeze works on a video clip.");
  const t = app.t, m = await freezeMedia(i, t);
  change((p) => { splitAt(i, t); const hold = makeItem("image", { ...JSON.parse(JSON.stringify(i)), id: undefined, type: "image", mediaId: m.meta.id, dur: 1, in: 0, speed: 1, trans: "none", start: endOf(i) - 0.001 }); hold.id = Math.random().toString(36).slice(2, 10); if (i.track !== "main") hold.start = endOf(i); p.items.push(hold); });
}
document.addEventListener("cut-here", (e) => { const i = e.detail; if (!i) return; let r; if (app.t > i.start + 0.1 && app.t < endOf(i) - 0.1) change(() => { r = splitAt(i, app.t); }); select((r || i).id); });
document.addEventListener("freeze", (e) => freeze(e.detail));
document.addEventListener("edit-text", () => { if (selected()?.type === "caption") return panels.show("captions"); document.body.classList.add("inspect"); document.body.classList.remove("sheet"); setTimeout(() => { const t = $("#inspector textarea"); t?.focus(); t?.select(); }, 60); });
document.addEventListener("exported", () => player.redraw());

document.addEventListener("keydown", (e) => {
  if ($("#edit").hidden || document.querySelector("dialog[open]")) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !["range", "checkbox", "color"].includes(e.target.type), mod = e.ctrlKey || e.metaKey;
  if (typing) return;
  const key = e.key.toLowerCase(), go = (fn) => { e.preventDefault(); fn(); };
  if (mod && key === "z") return go(e.shiftKey ? redo : undo);
  if (mod && key === "y") return go(redo);
  if (mod && key === "s") return go(() => saveNow().then(() => toast("Saved on this device.")));
  if (mod) return;
  const s = selected();
  if (key === " ") go(player.toggle); else if (key === "s") go(split); else if (key === "q") go(() => trimTo("start")); else if (key === "w") go(() => trimTo("end"));
  else if ((key === "delete" || key === "backspace") && s) go(() => removeItem(s.id)); else if (key === "d" && s) go(() => duplicate(s)); else if (key === "escape") select(null);
  else if (key === "arrowleft" || key === "arrowright") go(() => { player.pause(); player.seek(app.t + (key === "arrowleft" ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)); timeline.reveal(); });
  else if (key === "home") go(() => player.seek(0)); else if (key === "end") go(() => player.seek(duration()));
});
for (const type of ["dragover", "dragleave", "drop"]) window.addEventListener(type, async (e) => {
  if (!e.dataTransfer?.types.includes("Files")) return; e.preventDefault();
  document.body.classList.toggle("dropping", type === "dragover");
  if (type === "drop") { if ($("#edit").hidden) await start(newProject()); panels.importFiles(e.dataTransfer.files); }
});
document.addEventListener("paste", (e) => { const files = [...(e.clipboardData?.files || [])]; if (files.length && !$("#edit").hidden) { e.preventDefault(); panels.importFiles(files); } });
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (app.playing) player.pause(); if (app.project && !$("#edit").hidden) saveNow(); } });

// ---------------------------------------------------------------- home

async function start(project, tool = "media") {
  $("#home").hidden = true; $("#edit").hidden = false; document.body.classList.add("editing"); document.body.classList.remove("sheet", "inspect");
  const missing = await loadProjectMedia(project);
  open(project); size(); panels.show(tool); if (matchMedia("(max-width: 900px)").matches && tool === "media" && project.items.length) document.body.classList.remove("sheet");
  history.replaceState(null, "", `#p=${project.id}`);
  if (missing.length) toast(`Some files are missing from this browser: ${missing.slice(0, 2).join(", ")}`);
}
async function goHome() { player.pause(); await saveNow(); app.project = null; $("#edit").hidden = true; $("#home").hidden = false; document.body.classList.remove("editing", "sheet", "inspect"); history.replaceState(null, "", location.pathname); drawProjects(); }
document.addEventListener("go-home", goHome);

async function drawProjects() {
  const list = await listProjects().catch(() => []), grid = $("#projects"); $("#library").hidden = !list.length;
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  grid.replaceChildren(...list.map((p) => h(".proj", h("button.proj-open", { type: "button", onclick: async () => start(await loadProject(p.id)) }, h("strong", p.name), h("span", `${p.aspect} · ${fmt(duration(p))} · ${ago(p.updated)}`)), ibtn("trash", `Delete ${p.name}`, () => { const d = dialog("Delete this project?", h("p", `“${p.name}” and its files will be removed from this browser. This can't be undone.`), h(".two", btn("Keep it", () => d.close()), btn("Delete", async () => { await deleteProject(p.id); d.close(); drawProjects(); }, ".danger"))); }))));
}

const DEMO = `TITLE: Your phone isn't slow. You are here 👇
TAGS: phone tips, tech explained, android
A full phone is a slow phone.
It needs empty space to move files around, like a cook needs an empty table.
When the storage is almost full, every small job takes longer.
So clear old videos first. They are the biggest files you have.
Then restart it. That closes apps that got stuck.
What is eating your storage right now?`;
async function demo() {
  await start(newProject("Demo short"), "auto");
  await working("Making the demo", (p) => buildShort(parseScripts(DEMO)[0], { theme: "ink" }, p));
  document.body.classList.remove("sheet"); timeline.fit(); player.seek(0); player.play(); toast("Made from six lines of text, on your device. Change anything you like.");
}

async function boot() {
  buildEditor(); panels.show("media"); document.body.classList.remove("sheet");
  $("#go-script").onclick = () => start(newProject(), "auto"); $("#go-long").onclick = () => start(newProject("Clips from a long video"), "auto").then(() => { [...document.querySelectorAll("#panel h3")].find((x) => x.textContent.startsWith("Long"))?.scrollIntoView(); });
  $("#go-react").onclick = () => start(newProject("Untitled reaction"), "react"); $("#go-meme").onclick = () => start(newProject("Untitled meme"), "memes"); $("#go-blank").onclick = () => start(newProject()); $("#go-demo").onclick = demo;
  $("#year").textContent = new Date().getFullYear();
  if (window.Globe) new window.Globe($("#globe"), { bands: [{ lat0: 6, lat1: 30, text: "CLIPZER  ✦  MAKE THE SHORT  ✦  " }, { lat0: -26, lat1: -8, text: "CUT  ✦  CAPTION  ✦  POST  ✦  " }] });
  await Promise.race([loadFonts(), new Promise((r) => setTimeout(r, 2500))]);
  if (!("VideoEncoder" in window)) { $("#warn").hidden = false; }
  drawProjects();
  const q = new URLSearchParams(location.search), src = q.get("open"), id = location.hash.match(/^#p=(\w+)/)?.[1];
  if (src) await openFromLaptop(src, q.get("name")); else if (id) { const p = await loadProject(id).catch(() => null); if (p) await start(p); }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}
/** The laptop app links here with one of its rendered clips. Only files from the same address are accepted. */
async function openFromLaptop(src, name) {
  const url = new URL(src, location.href); if (url.origin !== location.origin) return toast("That link points to another site, so it was not opened.");
  try { const r = await fetch(url); if (!r.ok) throw 0; const blob = await r.blob(); await start(newProject(name || "From Clipzer")); const m = await addFile(blob, { kind: "video", name: name || "clip.mp4" }); panels.placeMedia(m.meta); document.body.classList.remove("sheet"); } catch { toast("That clip could not be opened."); }
}
// For automatic tests and the browser console.
window.clipzer = { app, player, exportVideo, buildShort, parseScripts, start, newProject, panels, timeline, get };
boot();
