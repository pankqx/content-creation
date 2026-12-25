// The tool panels (left on a laptop, bottom sheet on a phone).
import { app, on, emit, change, makeItem, addItem, selected, duration, mainItems, mediaOf, endOf, open, saveProject, saveNow, LOOK0, select, round3 } from "./model.js";
import { addFile, get, searchPictures, addPicture, wavBlob } from "./media.js";
import { h, btn, ibtn, icon, section, slider, toast, working, save, copy } from "./ui.js";
import { TEXT_PRESETS, CAPTION_STYLES, fontOf, fromSrt, toSrt, groupWords, drawCaption, drawText } from "./text.js";
import { STICKERS, SCENES, EMOJI } from "./stickers.js";
import { LOOKS } from "./fx.js";
import { SFX, MUSIC, sfxBuffer } from "./sound.js";
import * as auto from "./auto.js";
import { QUALITY, VOICES, speak } from "./speech.js";
import { suggestPost, fullDescription, creditLines } from "./publish.js";
import { seek, pause, play } from "./player.js";
import { openExport } from "./finish.js";
import * as react from "./react.js";
import { clock, fit } from "./timeline.js";

let root, tool = "media", raf = 0;
export const TOOLS = { media: "Media", auto: "Autopilot", react: "React", text: "Text", captions: "Captions", memes: "Memes", sound: "Sound", looks: "Looks", post: "Post" };
export const currentTool = () => tool;

export function init(el) {
  root = el;
  on("media", () => { if (tool === "media") render(); });
  on("change", () => { if (["captions", "looks", "post"].includes(tool) && !root.contains(document.activeElement)) render(); });
  on("select", () => { if (tool === "looks") render(); });
  on("change", () => root.querySelectorAll(".share").forEach((e) => e.replaceWith(shareMeter())));
  on("thumbs", (id) => root.querySelectorAll(`canvas[data-media="${id}"]`).forEach(paintThumb));
}
export function show(name) { tool = name; render(); root.scrollTop = 0; document.body.classList.add("sheet"); document.body.classList.remove("inspect"); emit("tool", name); }
export function render() {
  if (!app.project) return;
  cancelAnimationFrame(raf); const top = root.scrollTop;
  root.replaceChildren(h(".panel-head", h("h2", TOOLS[tool]), ibtn("close", "Close panel", () => document.body.classList.remove("sheet"), ".sheet-close")), h(".panel-body", PANELS[tool]()));
  root.scrollTop = top;
}

/** Tiles whose little canvases move while you look at them. */
function liveTiles(list, w, hgt, cls = "") {
  const tiles = list.map(({ label, draw, go }) => { const c = h("canvas", { width: w, height: hgt }); return { el: h(`button.tile${cls}`, { type: "button", title: label, onclick: go }, c, h("span", label)), g: c.getContext("2d"), draw }; });
  const start = performance.now(), still = matchMedia("(prefers-reduced-motion: reduce)").matches; let lastPaint = 0;
  const paint = (now) => { if (!tiles[0]?.el.isConnected && now - start > 500) return; if (now - lastPaint > 45) { lastPaint = now; const t = Math.max(0, (now - start) / 1000) % 60; for (const x of tiles) { x.g.setTransform(1, 0, 0, 1, 0, 0); x.g.globalAlpha = 1; x.g.clearRect(0, 0, w, hgt); x.g.save(); x.draw(x.g, still ? 1 : t, w, hgt); x.g.restore(); } } raf = still && now - start > 600 ? 0 : requestAnimationFrame(paint); };
  raf = requestAnimationFrame(paint);
  return h(`.tiles${cls}`, tiles.map((x) => x.el));
}
const here = () => Math.min(app.t, Math.max(0, duration()));
const done = () => document.body.classList.remove("sheet");

// ---------------------------------------------------------------- media

function paintThumb(c) {
  const r = get(c.dataset.media), pic = r?.img || r?.frames?.[0]?.bmp || r?.thumbs[0]?.canvas; if (!pic) return;
  const w = pic.naturalWidth || pic.width, hh = pic.naturalHeight || pic.height, k = Math.max(96 / w, 96 / hh);
  c.getContext("2d").drawImage(pic, (96 - w * k) / 2, (96 - hh * k) / 2, w * k, hh * k);
}
export async function importFiles(files, at = null) {
  let added = 0;
  for (const f of files) {
    try {
      if (/\.srt$/i.test(f.name)) { auto.setCaptions(auto.anchorWords(fromSrt(await f.text()))); added++; continue; }
      const m = await working("Opening your file", async (p) => { p(0.4, f.name); return addFile(f); });
      placeMedia(m.meta, at); added++;
    } catch (e) { toast(e.message || "That file could not be opened."); }
  }
  return added;
}
export function placeMedia(meta, at = null) {
  if (meta.kind === "audio") return addItem(makeItem("audio", { mediaId: meta.id, dur: meta.dur, tag: meta.tag || "audio", name: meta.name }), { at: at ?? here() });
  const type = meta.kind === "video" ? "video" : "image", wide = meta.w / meta.h > (app.project.aspect === "16:9" ? 2 : 1.05) && app.project.aspect !== "16:9";
  const gif = meta.kind === "gif";
  return addItem(makeItem(type, { mediaId: meta.id, dur: type === "video" ? meta.dur : gif ? Math.max(2, meta.dur) : 3, fit: wide ? "blur" : "cover", ...(gif && mainItems().length ? { track: "over", animIn: "pop" } : {}) }), { at: at ?? (mainItems().length && type !== "video" ? here() : null) });
}
export function chooseFiles() { const i = h("input", { type: "file", multiple: true, accept: "video/*,image/*,audio/*,.mkv,.srt", onchange: () => importFiles(i.files) }); i.click(); }

const PANELS = {
  media() {
    const list = Object.values(app.project.media).filter((m) => !["sfx", "music", "voice"].includes(m.tag));
    const results = h(".pics"), q = h("input", { type: "search", placeholder: "rainy street, old computer…", "aria-label": "Search free pictures" });
    const find = async (e) => {
      e.preventDefault(); if (!q.value.trim()) return;
      results.replaceChildren(h("p.hint", "Searching…"));
      try {
        const found = await searchPictures(q.value, { tall: app.project.aspect !== "16:9" });
        results.replaceChildren(...(found.length ? found.map((p) => h("button.pic", { type: "button", title: `${p.title} · ${p.by} · ${p.license}`, onclick: async (ev) => { ev.currentTarget.classList.add("busy"); try { const m = await addPicture(p); placeMedia(m.meta); toast(m.meta.credit ? "Added. Its credit line goes into your description." : "Added. No credit needed for this one."); } catch (x) { toast(x.message); } results.querySelectorAll(".busy").forEach((b) => b.classList.remove("busy")); } }, h("img", { src: p.thumb, alt: p.title, loading: "lazy" }))) : [h("p.hint", "Nothing found. Try simpler words.")]));
      } catch (x) { results.replaceChildren(h("p.hint", x.message.includes("fetch") ? "The picture library could not be reached. Check your internet and try again." : x.message)); }
    };
    return [
      h("button.drop", { type: "button", onclick: chooseFiles }, icon("plus"), h("strong", "Add video, photo, GIF or sound"), h("span", "or drop files anywhere. They stay on your device.")),
      list.length ? section("In this project", h(".lib", list.map((m) => { const c = h("canvas", { width: 96, height: 96, "data-media": m.id }); paintThumb(c);
        return h(".lib-item", c, h(".lib-text", h("strong", m.name), h("span", m.kind === "image" ? `${m.w} × ${m.h}` : `${m.kind} · ${m.dur.toFixed(1)} s`)), ibtn("plus", "Put on the main track", () => placeMedia(m)), m.kind !== "audio" && ibtn("copy", "Put on top as an overlay", () => { addItem(makeItem(m.kind === "video" ? "video" : "image", { mediaId: m.id, dur: m.kind === "video" ? m.dur : 3, track: "over", animIn: "pop" }), { at: here() }); }, ".over")); }))) : null,
      section("Moving backgrounds", liveTiles(Object.entries(SCENES).map(([k, s]) => ({ label: s.label, draw: (g, t, w, hh) => s.draw(g, t, w, hh, s.a, s.b), go: () => { addItem(makeItem("scene", { scene: k, dur: 4 }), { at: mainItems().length ? here() : null }); done(); } })), 72, 108)),
      section("Free pictures", h("p.hint", "From Openverse. Only licences that allow editing and earning."), h("form.find", { onsubmit: find }, q, h("button.ibtn", { type: "submit", "aria-label": "Search" }, icon("search"))), results),
    ];
  },

  text() {
    const demo = (v) => (g, t, w, hh) => { g.translate(w / 2, hh / 2); const it = { ...makeItem("text"), ...v, wrap: 5, box: v.box === "bar" ? "square" : v.box || "none" }, b = drawText(g, it, 9, 1080, true), k = Math.min((w * 0.86) / b.w, (hh * 0.62) / b.h); g.scale(k, k); g.rotate(((v.rot || 0) * Math.PI) / 180); drawText(g, it, t % 4, 1080); };
    return [h("p.hint", "Tap one, then change the words on the right (or double-tap it on the video)."), liveTiles(Object.values(TEXT_PRESETS).map((p) => ({ label: p.label, draw: demo(p.v), go: () => { addItem(makeItem("text", { ...p.v }), { at: here() }); done(); document.dispatchEvent(new CustomEvent("edit-text")); } })), 260, 104, ".wide")];
  },

  captions() {
    const cap = app.project.items.find((i) => i.type === "caption"), opt = JSON.parse(localStorage.getItem("cz-cap") || '{"quality":"base","language":""}');
    const lang = h("select", { "aria-label": "Spoken language" }, [["", "Detect language"], ["en", "English"], ["kn", "Kannada"], ["hi", "Hindi"], ["ta", "Tamil"], ["te", "Telugu"], ["ml", "Malayalam"]].map(([v, t]) => h("option", { value: v, selected: v === opt.language }, t)));
    const qual = h("select", { "aria-label": "Quality" }, Object.entries(QUALITY).map(([v, t]) => h("option", { value: v, selected: v === opt.quality }, t)));
    lang.addEventListener("change", () => { if (["kn", "hi", "ta", "te", "ml"].includes(lang.value)) qual.value = "small"; });
    const run = async () => { const o = { language: lang.value, quality: qual.value }; try { localStorage.setItem("cz-cap", JSON.stringify(o)); } catch { /* private window */ } pause(); try { const n = await working("Writing your captions", (p) => auto.autoCaptions(o, (x) => p(x.value, x.step))); toast(`${n} words captioned. Fix any misheard word below.`); render(); } catch (e) { toast(e.message); } };
    const sample = [{ w: "Every", s: 0, e: 0.4 }, { w: "word", s: 0.4, e: 0.8 }, { w: "pops", s: 0.8, e: 1.3 }];
    const styles = liveTiles(Object.entries(CAPTION_STYLES).map(([k, s]) => ({ label: s.label, go: () => { if (cap) change(() => { cap.style = k; cap.color = cap.active = ""; }); else toast("Make captions first, then pick a style."); render(); },
      draw: (g, t, w, hh) => { g.fillStyle = k === "paper" ? "#f2f2f0" : "#26262a"; g.fillRect(0, 0, w, hh); const it = { words: sample, style: k, x: 0, y: 0, scale: 1 }, b = drawCaption(g, it, 0.1, 1080, 1920, true), z = Math.min(0.3, (w * 0.92) / b.w); g.translate(w / 2, hh / 2); g.scale(z, z); drawCaption(g, it, t % 1.7, 1080, 1920); } })), 150, 64, ".half");
    if (cap) [...styles.children].forEach((b, i) => b.classList.toggle("on", Object.keys(CAPTION_STYLES)[i] === cap.style));
    const typed = h("textarea", { rows: 4, placeholder: "One line per row. They are spread over the video.", "aria-label": "Type captions" });
    const words = cap ? groupWords([...cap.words].filter((w) => !w.hide).sort((a, b) => a.s - b.s), 6) : [];
    return [
      section("Automatic", h("p.hint", "Listens to the video on your own device. Free, with no minute limit. The first run downloads the model."), lang, qual, btn("Caption my video", run, ".main")),
      section("Style", styles),
      cap && section("Look", slider("Size", () => cap.scale, (v) => { cap.scale = v; }, { min: 0.4, max: 2, zero: 1 }), slider("Height on screen", () => 1 - cap.y, (v) => { cap.y = 1 - v; }, { min: 0.05, max: 0.95 })),
      cap && section(`Words (${words.length} lines)`, h(".words", words.slice(0, 250).map((g) => h("label.word-row", h("button.mono", { type: "button", onclick: () => seek(g[0].s + 0.01) }, g[0].s.toFixed(1)), h("input", { value: g.map((w) => w.w).join(" "), "aria-label": `Caption at ${g[0].s.toFixed(1)} seconds`, onchange: (e) => editLine(cap, g, e.target.value) })))), h(".two", btn("Save as SRT", () => save(new Blob([toSrt(cap.words)], { type: "text/plain" }), "captions.srt")), btn("Remove captions", () => { change((p) => { p.items = p.items.filter((i) => i !== cap); }); render(); }))),
      section("Type them yourself", typed, h(".two", btn("Add as captions", () => { if (!typed.value.trim()) return; auto.typedCaptions(typed.value); render(); }), btn("Open an SRT file", () => { const i = h("input", { type: "file", accept: ".srt", onchange: () => importFiles(i.files).then(render) }); i.click(); }))),
    ];
  },

  memes() {
    const put = (props) => { addItem(makeItem("sticker", props), { at: here() }); done(); };
    const act = (label, note, go) => h("button.move", { type: "button", onclick: go }, h("strong", label), h("span", note));
    const clip = () => { const s = selected(); return s && ["video", "image", "scene"].includes(s.type) ? s : mainItems().find((i) => app.t >= i.start && app.t < endOf(i)) || mainItems().at(-1); };
    const onClip = (fn) => async () => { const c = clip(); if (!c) return toast("Add a video or picture first."); pause(); await fn(c); done(); };
    const effect = async (name, vol = 0.8) => addItem(await auto.addSfx(name, here(), vol), { at: here() });
    const cutHere = (c) => document.dispatchEvent(new CustomEvent("cut-here", { detail: c })); // returns through app.sel
    return [
      section("One-tap meme moves", h("p.hint", "They start at the playhead."), h(".moves",
        act("Punch zoom", "sudden zoom with a hit", onClip(async (c) => { cutHere(c); const x = clip(); change(() => { x.move = "punch"; }); await effect("hit"); })),
        act("Sad zoom", "slow, grey, sad trombone", onClip(async (c) => { cutHere(c); const x = clip(); change(() => { x.move = "sad"; x.look = { ...LOOK0, ...LOOKS.sad.v }; }); await effect("sad"); })),
        act("Deep fry", "crunchy colours and a boom", onClip(async (c) => { cutHere(c); const x = clip(); change(() => { x.move = "shake"; x.look = { ...LOOK0, ...LOOKS.fried.v }; }); await effect("boom"); })),
        act("Freeze + scratch", "stops the video for a second", onClip(async (c) => { if (c.type !== "video") return toast("Freeze needs a video clip."); document.dispatchEvent(new CustomEvent("freeze", { detail: c })); await effect("scratch"); })),
        act("Earthquake", "shake with speed lines", onClip(async (c) => { cutHere(c); const x = clip(), t = here(); change(() => { x.move = "shake"; }); addItem(makeItem("sticker", { sticker: "lines", dur: 1, animIn: "none", color: "#ffffff" }), { at: t }); await effect("boom"); })),
        act("Wrong!", "red cross and a buzzer", async () => { const t = here(); await effect("buzzer"); addItem(makeItem("sticker", { sticker: "cross", dur: 1.2, color: STICKERS.cross.color }), { at: t }); done(); }))),
      section("Stickers", liveTiles(Object.entries(STICKERS).map(([k, s]) => ({ label: s.label, go: () => put({ sticker: k, color: s.color || "#ffe14d", dur: k === "progress" ? Math.max(1, duration()) : k === "countdown" ? 4 : k === "flash" ? 0.5 : 2.5, animIn: s.full || ["circle", "countdown", "target"].includes(k) ? "none" : "pop" }), draw: (g, t, w, hh) => { if (s.full) { g.fillStyle = "#3a3a42"; g.fillRect(0, 0, w, hh); s.draw(g, t % 3, s.color || "#ffe14d", 3, w, hh); } else { g.translate(w / 2, hh / 2); g.scale(w / 490, w / 490); s.draw(g, t % 3, s.color || "#ffe14d", 3, w, hh); } } })), 84, 84)),
      section("Emoji", h(".emoji", EMOJI.map((e) => h("button", { type: "button", onclick: () => put({ emoji: e }) }, e)))),
      section("Your own memes", h("p.hint", "Add a PNG, GIF or green-screen video. For green screen, select it and switch on “Remove background colour”."), btn("Add a meme file", chooseFiles)),
    ];
  },

  sound() {
    const opt = { style: "lofi", vol: 0.5 }, pickStyle = h(".seg.wrap", { role: "radiogroup", "aria-label": "Music style" }, Object.entries(MUSIC).map(([k, m]) => h("button", { type: "button", role: "radio", "aria-checked": String(k === opt.style), onclick: (e) => { opt.style = k; [...pickStyle.children].forEach((b) => b.setAttribute("aria-checked", String(b === e.currentTarget))); } }, m.label)));
    const text = h("textarea", { rows: 3, placeholder: "Type what the voice should say (English)…", "aria-label": "Voice text" }), voice = h("select", { "aria-label": "Voice" }, Object.entries(VOICES).map(([v, t]) => h("option", { value: v }, t)));
    let ctx;
    const hear = async (k) => { ctx ||= new AudioContext(); const s = ctx.createBufferSource(); s.buffer = await sfxBuffer(k); s.connect(ctx.destination); s.start(); };
    return [
      section("Sound effects", h("p.hint", "Tap to hear, + to add at the playhead."), h(".sfx", Object.entries(SFX).map(([k, s]) => h(".sfx-item", h("button", { type: "button", onclick: () => hear(k) }, s.label), ibtn("plus", `Add ${s.label}`, async () => addItem(await auto.addSfx(k, here()), { at: here() })))))),
      section("Background music", h("p.hint", "Written fresh by the app every time, so there is no one to send a copyright claim. It gets quieter when someone speaks."), pickStyle, btn("Make music for this video", async () => { const len = Math.max(10, duration() + 0.5); try { const it = await working("Writing the music", async (p) => { p(0.5, MUSIC[opt.style].label); return auto.makeMusic(opt.style, len, Math.ceil(Math.random() * 9999), opt.vol); }); change((p) => { p.items = p.items.filter((i) => i.tag !== "music"); p.items.push(it); }); select(it.id); } catch (e) { toast(e.message); } }, ".main")),
      section("AI voice-over", h("p.hint", "No need to record yourself. English for now. The first use downloads the voice (about 90 MB)."), text, voice, btn("Add the voice", async () => { if (!text.value.trim()) return; pause(); try { await working("Recording the voice", async (p) => { let at = here(); const lines = text.value.match(/[^.!?\n]+[.!?]*/g).map((s) => s.trim()).filter(Boolean); for (const [i, l] of lines.entries()) { p(i / lines.length, l); const v = await speak(l, voice.value, 1, (x) => p(x.value, x.step)), b = new AudioBuffer({ length: v.samples.length, sampleRate: v.rate, numberOfChannels: 1 }); b.copyToChannel(v.samples, 0); const m = await addFile(wavBlob(b), { kind: "audio", name: l.slice(0, 30), tag: "voice" }); addItem(makeItem("audio", { mediaId: m.meta.id, dur: m.meta.dur, tag: "voice", name: l }), { at }); at += m.meta.dur + 0.1; } }); toast("Voice added."); } catch (e) { toast(e.message); } }, ".main")),
      section("Your own sound", btn("Add a sound file", chooseFiles)),
    ];
  },

  looks() {
    const s = selected(), c = s && ["video", "image", "scene"].includes(s.type) ? s : mainItems().find((i) => app.t >= i.start && app.t < endOf(i));
    if (!c) return [h("p.hint", "Add a video or picture, then come back here to change its colours.")];
    const same = (v) => Object.keys(LOOK0).every((k) => (c.look[k] || 0) === (v[k] || 0));
    const pic = () => { const m = get(c.mediaId); return m?.img || m?.frames?.[0]?.bmp || m?.thumbs[Math.floor(m.thumbs.length / 2)]?.canvas; };
    const grid = h(".tiles", Object.entries(LOOKS).map(([k, l]) => { const cv = h("canvas", { width: 84, height: 84 }), g = cv.getContext("2d"); import("./fx.js").then(({ apply, isPlain }) => { const p = pic(); let src = p, w = p?.width || p?.naturalWidth, hh = p?.height || p?.naturalHeight; if (!p) { src = h("canvas", { width: 84, height: 84 }); const sc = SCENES[c.scene] || SCENES.rays; sc.draw(src.getContext("2d"), 2, 84, 84, c.a || sc.a, c.b || sc.b); w = hh = 84; } const look = { ...LOOK0, ...l.v }, out = isPlain(look) ? null : apply(src, look, null, { l: 0, t: 0, r: 0, b: 0 }, 168, (168 * hh) / w, 2), k2 = Math.max(84 / w, 84 / hh); g.drawImage(out || src, (84 - w * k2) / 2, (84 - hh * k2) / 2, w * k2, hh * k2); });
      return h(`button.tile${same(l.v) ? ".on" : ""}`, { type: "button", onclick: () => { change(() => { c.look = { ...LOOK0, ...l.v }; }); render(); } }, cv, h("span", l.label)); }));
    return [h("p.hint", `For: ${mediaOf(c)?.name || SCENES[c.scene]?.label}. Fine-tune it on the right.`), grid, btn("Use on every clip", () => { change((p) => { for (const i of p.items) if (i.look && i.track === "main") i.look = { ...c.look }; }); toast("Applied to the whole video."); })];
  },

  auto() {
    const saved = (() => { try { return JSON.parse(localStorage.getItem("cz-auto") || "{}"); } catch { return {}; } })(), o = { theme: "ink", voice: "", pictures: false, music: true, sounds: true, ...saved };
    const keep = () => { try { localStorage.setItem("cz-auto", JSON.stringify(o)); } catch { /* private window */ } };
    const box = h("textarea.script", { rows: 9, placeholder: "Paste a script here, one line per scene.\n\nPut --- between scripts to make several shorts in one go.", "aria-label": "Script" });
    const topic = h("input", { type: "text", placeholder: "Topic, e.g. why phones slow down", "aria-label": "Topic" }), many = h("select", { "aria-label": "How many" }, [1, 3, 5, 10].map((n) => h("option", { value: n }, `${n} script${n > 1 ? "s" : ""}`))), lang = h("select", { "aria-label": "Language" }, ["English", "Kannada", "Hindi", "Hinglish"].map((l) => h("option", l)));
    const themes = h(".seg.wrap", { role: "radiogroup", "aria-label": "Style" }, Object.entries(auto.THEMES).map(([k, t]) => h("button", { type: "button", role: "radio", "aria-checked": String(k === o.theme), onclick: (e) => { o.theme = k; keep(); [...themes.children].forEach((b) => b.setAttribute("aria-checked", String(b === e.currentTarget))); } }, t.label)));
    const sw = (key, label) => h("label.ctl.line", h("span", label), h("input.switch", { type: "checkbox", checked: o[key], onchange: (e) => { o[key] = e.target.checked; keep(); } }));
    const voice = h("select", { "aria-label": "Voice", onchange: () => { o.voice = voice.value; keep(); } }, h("option", { value: "" }, "No voice, words on screen"), Object.entries(VOICES).map(([v, t]) => h("option", { value: v, selected: v === o.voice }, `AI voice: ${t}`)));
    const vids = Object.values(app.project.media).filter((m) => m.kind === "video" && m.hasAudio), list = h(".moments");
    const len = h("select", { "aria-label": "Clip length" }, [["15,30", "15 to 30 s"], ["20,50", "20 to 50 s"], ["35,60", "35 to 60 s"], ["60,175", "1 to 3 min"]].map(([v, t], i) => h("option", { value: v, selected: i === 1 }, t)));
    const src = h("select", { "aria-label": "Long video" }, vids.map((m) => h("option", { value: m.id }, m.name)));
    return [
      section("Script to short", h("p.hint", "Paste a script and get a finished short: scenes, moving captions, sounds and music."),
        h("details.ask", h("summary", "No script? Get one from Claude or ChatGPT"), topic, h(".two", many, lang), btn("Copy the request", () => copy(auto.promptFor(topic.value.trim(), +many.value, lang.value), "Request")), h("p.hint", "Paste it into Claude or ChatGPT, then paste the answer below. Change the lines so they sound like you.")),
        box, h("p.lbl", "Style"), themes, voice, sw("pictures", "Add free pictures (needs internet)"), sw("sounds", "Sound effects"), sw("music", "Music"),
        btn("Make my short", () => runScripts(box.value, o), ".main")),
      section("Long video to shorts", h("p.hint", "Finds the liveliest parts by sound: strong starts, reactions, few pauses. Use only videos you own or may clip."),
        vids.length ? [src, len, btn("Find the best moments", async () => { const [lo, hi] = len.value.split(",").map(Number); try { const found = await working("Finding moments", (p) => auto.findMoments(src.value, { lo, hi }, p)); showMoments(list, app.project.media[src.value], found); } catch (e) { toast(e.message); } }, ".main"), list] : btn("Add a long video", chooseFiles)),
      section("Cut the silences", h("p.hint", "Removes every pause longer than half a second from the main track."), btn("Cut the pauses", async () => { try { const r = await working("Cutting pauses", (p) => auto.cutSilences({}, p)); toast(r.cuts ? `${r.cuts} pauses cut, ${r.saved.toFixed(1)} s shorter. Ctrl+Z brings them back.` : "No long pauses found."); } catch (e) { toast(e.message); } })),
    ];
  },

  react() {
    const r = react.reactOf(), rows = h(".rows"), photos = h(".faces"), ideas = ["What did he do well here?", "What would you have done?", "What did most people miss?", "Why is this so funny?", "Do you agree with this?"];
    const paintPhotos = () => {
      photos.replaceChildren(...react.faces().map((f, i) => { const im = h("img", { alt: `My photo ${i + 1}` }); react.faceBlob(f.id).then((b) => { if (b?.size) im.src = URL.createObjectURL(b); }); return h(".face", im, ibtn("close", "Remove this photo", () => { react.removeFace(f.id); paintPhotos(); paintRows(); })); }),
        h("button.face.add", { type: "button", onclick: addPhoto }, icon("plus"), h("span", "Photo")));
    };
    const addPhoto = () => { const i = h("input", { type: "file", accept: "image/*", multiple: true, onchange: async () => { for (const f of i.files) try { const x = await working("Preparing your photo", (p) => react.addFace(f, p)); if (x.plain) toast("Added as a round photo. Cutting you out needs internet the first time."); } catch { toast("That photo could not be opened."); } paintPhotos(); paintRows(); } }); i.click(); };
    const face = (row) => { const list = react.faces(); if (!list.length) return null; const at = Math.max(0, list.findIndex((f) => f.id === row.face)), im = h("img", { alt: "" }); react.faceBlob(list[at].id).then((b) => { if (b?.size) im.src = URL.createObjectURL(b); }); return h("button.row-face", { type: "button", title: "Use another photo for this comment", "aria-label": "Use another photo for this comment", onclick: () => { row.face = list[(at + 1) % list.length].id; saveNow(); paintRows(); } }, im); };
    const paintRows = () => rows.replaceChildren(...r.rows.sort((a, b) => a.t - b.t).map((row, i) => h(".row", h("button.mono", { type: "button", title: "Go to this moment", onclick: () => { pause(); seek(react.toBuiltTime(row.t)); } }, clock(row.t, true)),
      h("textarea", { rows: 2, value: row.text, placeholder: ideas[i % ideas.length], "aria-label": `Comment at ${clock(row.t, true)}`, oninput: (e) => { row.text = e.target.value; clearTimeout(rows.t); rows.t = setTimeout(saveNow, 500); } }), face(row),
      ibtn("trash", "Remove this comment", () => { r.rows = r.rows.filter((x) => x !== row); saveNow(); paintRows(); }))));
    const addRow = () => { pause(); r.rows.push({ id: String(Date.now()), t: round3(react.toClipTime(app.t)), text: "", face: react.faces()[r.rows.length % Math.max(1, react.faces().length)]?.id || null }); paintRows(); saveNow(); [...rows.querySelectorAll("textarea")].find((t) => !t.value)?.focus(); };
    const layout = h(".seg", { role: "radiogroup", "aria-label": "Layout" }, Object.entries(react.LAYOUTS).map(([k, l]) => h("button", { type: "button", role: "radio", "aria-checked": String(k === r.layout), onclick: (e) => { r.layout = k; saveNow(); [...layout.children].forEach((b) => b.setAttribute("aria-checked", String(b === e.currentTarget))); } }, l)));
    const voice = h("select", { "aria-label": "Voice for your comments", onchange: () => { r.voice = voice.value; saveNow(); } }, Object.entries(VOICES).map(([v, t]) => h("option", { value: v, selected: v === r.voice }, `AI voice: ${t}`)), h("option", { value: "", selected: !r.voice }, "No voice, only text"));
    paintPhotos(); paintRows();
    return [
      section("1. The clip", h("p.hint", "Paste a YouTube link to find the best moment, or add your own video file."), linkFinder(), btn("Add a video file", chooseFiles)),
      section("2. Your photos", h("p.hint", "Laughing, shocked, thinking. The app cuts you out. Photos stay on this device."), photos),
      section("3. Your comments", h("p.hint", "Play the clip, stop where you have something to say, and add it. Say why, not just “superb”."), rows, btn("Add a comment here", addRow)),
      section("4. Put it together", layout, voice, btn("Make the reaction", async () => { try { await working("Making your reaction", (p) => react.buildReaction(p)); select(null); done(); fit(); seek(0); play(); toast("Ready. Change a comment and press it again any time."); if (tool === "react") render(); } catch (e) { toast(e.message || "The reaction could not be made."); } }, ".main"), shareMeter()),
    ];
  },

  post() {
    const p = app.project, s = suggestPost(p), field = (key, label, rows, hint, max) => { const c = h("output"), i = h(rows > 1 ? "textarea" : "input", { value: p.post[key] || s[key], ...(rows > 1 ? { rows } : { type: "text" }), maxLength: max, "aria-label": label, oninput: () => { p.post[key] = i.value; c.textContent = `${i.value.length}/${max}`; clearTimeout(field.t); field.t = setTimeout(saveNow, 600); } }); p.post[key] ||= s[key]; c.textContent = `${i.value.length}/${max}`; return h(".ctl", h(".ctl-head", h("span", label), c), i, hint && h("p.hint", hint)); };
    const lic = creditLines(p);
    return [
      section("For the upload page", field("title", "Title", 1, null, 100), field("description", "Description", 4, null, 4000), field("tags", "Hashtags", 1, null, 200), field("credits", "Your credits", 2, "Name anyone whose work you were allowed to use.", 1000), lic.length ? h("p.hint", `Added automatically: ${lic.join(" · ")}`) : null,
        h(".two", btn("Copy title", () => copy(p.post.title, "Title")), btn("Copy description", () => copy(fullDescription(p), "Description")))),
      section("Before you post", h("ul.checks", h("li", h("strong", "Is every clip yours, or allowed?"), " Giving credit is not permission. Clips from other creators can bring a copyright strike."), h("li", h("strong", "Is there something of you in it?"), " YouTube doesn't pay for template videos made in bulk. Change the script, add your joke or opinion."), h("li", h("strong", "Is it made for kids?"), " Rhymes and cartoons must be marked “made for kids”. Those videos have no comments and earn less from ads."))),
      shareMeter(), p.source ? h("p.hint", `Made from “${p.source.title}” by ${p.source.channel}. ${react.BASIS[p.source.basis]}${p.source.proof ? `: ${p.source.proof}` : ""}.`) : null,
      btn("Export and post", openExport, ".main"),
    ];
  },
};

/** Shows how much of the video is the person's own voice. */
function shareMeter() {
  const v = react.ownShare(), pct = Math.round(v * 100);
  return h(".share", h(".ctl-head", h("span", "Your voice in this video"), h("output", `${pct}%`)), h(".work-bar", h("i", { style: `width:${pct}%` })),
    h("p.hint", !pct ? "None yet. YouTube says silent reactions can't earn, so let a voice say your comments." : pct < 30 ? "YouTube gives no exact number, but this is low. Add another comment or shorten the clip." : "Good. YouTube gives no exact number, but more of you is safer."));
}

let ytReady;
const ytApi = () => (ytReady ||= new Promise((ok, fail) => { if (window.YT?.Player) return ok(); window.onYouTubeIframeAPIReady = ok; document.head.append(h("script", { src: "https://www.youtube.com/iframe_api", onerror: () => { ytReady = null; fail(new Error("YouTube could not be reached.")); } })); }));

/** Paste a link: on the laptop app it reads the "most replayed" graph, on the website you mark the moment yourself. */
function linkFinder() {
  const url = h("input", { type: "search", placeholder: "https://youtube.com/watch?v=…", "aria-label": "YouTube link" }), out = h(".link-out"); let player;
  const span = (m) => `${clock(m.start)} to ${clock(m.end)}`;
  const go = async (e) => {
    e.preventDefault(); const id = react.videoId(url.value.trim()); if (!id) return toast("Paste the link of one YouTube video.");
    out.replaceChildren(h("p.hint", "Reading the video…")); const local = await react.onLaptop(), box = h(".yt", h("div")), list = h(".moments");
    const watch = (m) => { player?.seekTo?.(m.start, true); player?.playVideo?.(); }, remix = (m) => h("a.btn", { href: `https://youtu.be/${id}?t=${Math.floor(m.start)}`, target: "_blank", rel: "noopener" }, "Open in YouTube");
    ytApi().then(() => { player = new window.YT.Player(box.firstChild, { videoId: id, host: "https://www.youtube-nocookie.com", width: "100%", height: "100%", playerVars: { playsinline: 1, rel: 0 } }); }).catch((x) => toast(x.message));
    const remixHint = h("p.hint", "Not allowed to use it? Open it in the YouTube app and tap Remix, then Green screen. YouTube allows that and credits the creator.");
    if (local) {
      let link; try { link = await react.readLink(url.value.trim()); } catch (x) { return out.replaceChildren(h("p.hint.warn", x.message)); }
      const basis = h("select", { "aria-label": "Why you may use this video" }, Object.entries(react.BASIS).map(([v, t]) => h("option", { value: v }, t))), proof = h("input", { type: "text", placeholder: "Link or note where they allow it", "aria-label": "Where the creator allows it", hidden: true });
      if (/creative commons/i.test(link.license)) basis.value = "cc"; basis.addEventListener("change", () => { proof.hidden = basis.value !== "allowed"; });
      const bring = async (moments) => { if (!basis.value) return toast("First say why you may use this video."); if (basis.value === "allowed" && proof.value.trim().length < 8) return toast("Add the link or note where the creator allows it. Keep it in case of a dispute."); let last;
        try { await working("Bringing it in", async (p) => { for (const [i, m] of moments.entries()) { p((i + 0.3) / moments.length, span(m)); last = await react.bringMoment(link, m, link.moments.indexOf(m) + 1, { basis: basis.value, proof: proof.value.trim() }); } }); } catch (x) { return toast(x.message); }
        if (moments.length === 1) { await saveNow(); open(last); show("react"); } else toast(`${moments.length} moments are ready in your projects.`, { label: "See them", go: () => document.dispatchEvent(new CustomEvent("go-home")) }); };
      list.append(...link.moments.map((m) => h(".moment", h("b", String(m.score)), h(".lib-text", h("strong", span(m)), h("span", m.score >= 70 ? "replayed the most" : m.score >= 40 ? "replayed often" : "a calmer part")), ibtn("play", "Watch this moment", () => watch(m)), btn("Bring in", () => bring([m])))));
      out.replaceChildren(h("strong.link-title", link.title), h("p.hint", link.channel), box, link.heat.length ? heatGraph(link) : null, h("p.lbl", "Why may you use this video?"), basis, proof, list,
        link.moments.length ? btn(`Bring in all ${link.moments.length}`, () => bring(link.moments)) : h("p.hint.warn", "YouTube has no “most replayed” graph for this video yet. That is normal for new or small videos."), remixHint);
    } else {
      const when = h("input", { type: "text", inputMode: "decimal", placeholder: "Time, e.g. 2:14", "aria-label": "Time of the moment" }), marks = [], file = () => Object.values(app.project.media).filter((m) => m.kind === "video").sort((a, b) => b.dur - a.dur)[0];
      const paint = () => list.replaceChildren(...marks.map((m, i) => h(".moment", h(".lib-text", h("strong", span(m)), h("span", "30 seconds")), ibtn("play", "Watch this moment", () => watch(m)), file()?.dur >= m.start + 5 ? btn("Cut from my file", async () => { await saveNow(); const f = file(), p = auto.momentProject(f, { start: m.start, end: Math.min(f.dur, m.end) }, i + 1); await saveProject(p); open(p); show("react"); }) : remix(m))));
      out.replaceChildren(box, h("p.hint", "To see what people replay the most, open the video on YouTube on a computer and move over the red bar. The hills above it are the best parts. Type that time here, or play to it."), remix({ start: 0 }),
        h(".two", when, btn("Mark it", () => { const typed = when.value.trim().split(":").map(Number), t = when.value.trim() ? typed.reduce((n, x) => n * 60 + x, 0) : player?.getCurrentTime?.(); if (t === undefined || Number.isNaN(t)) return toast("Type a time such as 2:14, or play the video first."); marks.push({ start: Math.max(0, Math.round(t) - 3), end: Math.round(t) + 27 }); when.value = ""; paint(); }, ".main")), list,
        h("p.hint", "A website can't take the video out of YouTube. Add the file itself with the button below, or open Clipzer on your laptop, where links find the moments by themselves."), remixHint);
    }
  };
  return h(".link-finder", h("form.find", { onsubmit: go }, url, h("button.ibtn", { type: "submit", "aria-label": "Find the moments" }, icon("search"))), out);
}
function heatGraph(link) {
  const c = h("canvas.heat", { width: 560, height: 90, role: "img", "aria-label": "Most replayed graph" }), g = c.getContext("2d"), n = link.heat.length, x = (i) => (i / (n - 1)) * 560;
  g.fillStyle = "#2f5bff"; for (const m of link.moments) g.fillRect((m.start / link.duration) * 560, 0, Math.max(3, ((m.end - m.start) / link.duration) * 560), 90);
  g.fillStyle = "rgba(255,255,255,.82)"; g.beginPath(); g.moveTo(0, 90); link.heat.forEach((v, i) => g.lineTo(x(i), 88 - v * 80)); g.lineTo(560, 90); g.fill();
  return c;
}

function editLine(cap, group, text) {
  const parts = text.split(/\s+/).filter(Boolean), first = group[0], last = group[group.length - 1];
  change(() => {
    if (parts.length === group.length) { group.forEach((w, i) => { w.w = parts[i]; }); return; }
    // A different number of words: share the same stretch of time between the new ones.
    const span = last.e - first.s, at = cap.words.indexOf(first);
    cap.words = cap.words.filter((w) => !group.includes(w));
    cap.words.splice(Math.max(0, at), 0, ...parts.map((w, i) => { const s = first.s + (span * i) / parts.length, e = first.s + (span * (i + 1)) / parts.length - 0.02, k = (first.len && first.e > first.s) ? first.len / (first.e - first.s) : 1; return { w, s: round3(s), e: round3(e), ...(first.a ? { a: first.a, at: round3(first.at + (s - first.s) * k), len: round3((e - s) * k) } : {}), ...(i ? {} : { nl: true }) }; }));
  });
}

export async function runScripts(text, o) {
  const scripts = auto.parseScripts(text);
  if (!scripts.length) return toast("Paste a script first, one line per scene.");
  pause();
  try {
    if (scripts.length === 1) {
      if (mainItems().length && !confirm("This replaces what is on the timeline. Continue? (Ctrl+Z brings it back)")) return;
      const r = await working("Making your short", (p) => auto.buildShort(scripts[0], o, p));
      seek(0); done(); toast(r.missed && o.pictures ? `Ready. No picture found for ${r.missed} scene${r.missed > 1 ? "s" : ""}, so moving backgrounds were used.` : "Ready. Press play, then make it yours.");
    } else {
      const { newProject } = await import("./model.js"), aspect = app.project.aspect; let made = 0;
      await working(`Making ${scripts.length} shorts`, async (p) => { for (const [i, s] of scripts.entries()) { open(newProject(s.title || `Short ${i + 1}`, aspect)); await auto.buildShort(s, o, (v, t) => p((i + v) / scripts.length, `Short ${i + 1}: ${t}`)); await saveNow(); made++; } });
      toast(`${made} shorts are ready in your projects.`, { label: "See them", go: () => document.dispatchEvent(new CustomEvent("go-home")) });
    }
  } catch (e) { toast(e.message || "Something went wrong while building."); }
}

function showMoments(list, meta, found) {
  const t = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  list.replaceChildren(...found.map((m, i) => h(".moment", h("b", String(m.score)), h(".lib-text", h("strong", `${t(m.start)} to ${t(m.end)}`), h("span", m.why.join(", "))), btn("Edit", async () => { await saveNow(); const p = auto.momentProject(meta, m, i + 1); await saveProject(p); open(p); done(); }))),
    btn(`Make all ${found.length} as projects`, async () => { for (const [i, m] of found.entries()) await saveProject(auto.momentProject(meta, m, i + 1)); toast(`${found.length} shorts are ready in your projects.`, { label: "See them", go: () => document.dispatchEvent(new CustomEvent("go-home")) }); }),
    h("p.hint", "The score is about energy in the sound, not a promise of views."));
}
