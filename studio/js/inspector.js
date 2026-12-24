// Settings for whatever is selected: crop, speed, movement, green screen, text style, volume.
import { app, on, change, selected, itemById, mediaOf, maxDur, mainItems, hasSound, ASPECTS, LOOK0, clamp, round3, checkpoint, touch } from "./model.js";
import { h, btn, ibtn, section, slider, seg, pick, toggle, color, refresh, dialog, toast } from "./ui.js";
import { MOVES, ANIMS, TRANSITIONS } from "./draw.js";
import { LOOK_LABELS, TWO_WAY } from "./fx.js";
import { FONTS, CAPTION_STYLES } from "./text.js";
import { SCENES, STICKERS } from "./stickers.js";
import { grabFrame, get } from "./media.js";
import { show } from "./panels.js";

let root, key = "";
export function init(el) { root = el; on("select", render); on("open", () => { key = ""; render(); }); on("change", () => (shape() === key ? refresh() : render())); }
const shape = () => { const i = selected(); return i ? `${i.id}|${i.key?.on}|${i.box}|${i.type}|${i.fit}|${i.track === "main" && mainItems()[0] === i}` : `none|${app.project?.id}`; };

const NAMES = { video: "Video", image: "Picture", scene: "Background", sticker: "Sticker", text: "Text", caption: "Captions", audio: "Sound" };
export function render() {
  key = shape();
  const i = selected();
  root.replaceChildren(h(".panel-head", h("h2", i ? NAMES[i.type] : "Video settings"), ibtn("close", "Close settings", () => document.body.classList.remove("inspect"), ".sheet-close")), h(".panel-body", i ? forItem(i) : forProject()));
}

function forProject() {
  const p = app.project;
  return [
    section("Shape", seg("Aspect ratio", { "9:16": "9:16", "4:5": "4:5", "1:1": "1:1", "16:9": "16:9" }, () => p.aspect, (v) => { p.aspect = v; }), h("p.hint", "9:16 for Shorts and Reels, 16:9 for normal YouTube videos."), color("Background colour", () => p.bg, (v) => { p.bg = v; })),
    h("p.hint", "Select something on the video or the timeline to change it."),
    section("Keyboard", h("dl.keys", [["Space", "play or pause"], ["S", "split"], ["Q / W", "trim start / end to here"], ["Del", "delete"], ["D", "duplicate"], ["← →", "one frame"], ["Ctrl Z", "undo"], ["Ctrl + wheel", "zoom timeline"]].map(([k, v]) => [h("dt", k), h("dd", v)]))),
  ];
}

const live = (i) => itemById(i.id) || i; // an undo swaps the objects, so controls always look the item up again
function forItem(i0) {
  const id = i0.id, i = new Proxy({}, { get: (_, k) => live(i0)[k], set: (_, k, v) => { const it = itemById(id); if (it) it[k] = v; return true; } });
  const pct = (v) => `${Math.round(v * 100)}%`, sec = (v) => `${v.toFixed(1)} s`, x = (v) => `${(+v).toFixed(2).replace(/0$/, "")}×`;
  const place = section("Place",
    slider("Size", () => i.scale, (v) => { i.scale = v; }, { min: 0.1, max: 4, fmt: pct, zero: 1 }), slider("Turn", () => i.rot, (v) => { i.rot = v; }, { min: -180, max: 180, step: 1, fmt: (v) => `${Math.round(v)}°`, zero: 0 }),
    slider("Opacity", () => i.opacity, (v) => { i.opacity = v; }, { fmt: pct, zero: 1 }), i0.type !== "text" && toggle("Mirror", () => i.flip, (v) => { i.flip = v; }), btn("Centre it", () => change(() => { i.x = 0.5; i.y = 0.5; i.rot = 0; i.scale = 1; })));
  const motion = section("Movement", pick("While on screen", MOVES, () => i.move, (v) => { i.move = v; }), pick("Comes in", ANIMS, () => i.animIn, (v) => { i.animIn = v; }), pick("Goes out", ANIMS, () => i.animOut, (v) => { i.animOut = v; }),
    i0.track === "main" && mainItems()[0]?.id !== id && pick("Transition before it", TRANSITIONS, () => i.trans, (v) => { i.trans = v; }),
    i0.track === "main" && mainItems()[0]?.id !== id && slider("Transition length", () => i.transDur, (v) => { i.transDur = v; }, { min: 0.1, max: 1.5, step: 0.05, fmt: sec, zero: 0.4 }));
  const length = slider("Length", () => i.dur, (v) => { i.dur = round3(clamp(v, 0.1, maxDur(live(i0)))); }, { min: 0.2, max: 20, step: 0.1, fmt: sec });
  const speed = mediaOf(i0) && i0.type !== "image" && section("Speed", slider("Speed", () => Math.log2(i.speed), (v) => { const s = Math.abs(v) < 0.06 ? 1 : 2 ** v, it = live(i0); it.dur = round3((it.dur * it.speed) / s); it.speed = round3(s); }, { min: -2, max: 3, step: 0.05, fmt: (v) => x(2 ** v), zero: 0 }), toggle("Keep the voice natural", () => i.pitch, (v) => { i.pitch = v; }));
  const sound = hasSound(i0) && section("Sound", slider("Volume", () => i.vol, (v) => { i.vol = v; }, { max: 2, fmt: pct, zero: 1 }), slider("Fade in", () => i.fadeIn, (v) => { i.fadeIn = v; }, { max: 5, step: 0.1, fmt: sec, zero: 0 }), slider("Fade out", () => i.fadeOut, (v) => { i.fadeOut = v; }, { max: 5, step: 0.1, fmt: sec, zero: 0 }), i0.type === "audio" && toggle("Quieter when someone speaks", () => i.duck, (v) => { i.duck = v; }));

  if (i0.type === "audio") return [sound, speed];
  if (i0.type === "caption") return [section("Style", pick("Look", Object.fromEntries(Object.entries(CAPTION_STYLES).map(([k, s]) => [k, s.label])), () => i.style, (v) => { i.style = v; }), slider("Size", () => i.scale, (v) => { i.scale = v; }, { min: 0.4, max: 2, fmt: pct, zero: 1 }), color("Words", () => i.color || CAPTION_STYLES[i.style].text.toLowerCase(), (v) => { i.color = v; }), color("Spoken word", () => i.active || CAPTION_STYLES[i.style].active.toLowerCase(), (v) => { i.active = v; }), toggle("ALL CAPITALS", () => i.upper ?? !!CAPTION_STYLES[i.style].upper, (v) => { i.upper = v; })), btn("Fix the words", () => show("captions"), ".main")];
  if (i0.type === "text") {
    const words = h("textarea.big", { rows: 3, value: i.text, "aria-label": "Text", oninput: () => { change(() => { i.text = words.value; }, "text"); } });
    return [section("Words", words), section("Style", pick("Font", Object.fromEntries(FONTS.map((f) => [f, f.replace("Noto ", "Noto · ")])), () => i.font, (v) => { i.font = v; }), slider("Letter size", () => i.size, (v) => { i.size = v; }, { min: 24, max: 360, step: 2, fmt: (v) => v }), color("Colour", () => i.color, (v) => { i.color = v; }), slider("Outline", () => i.strokeW, (v) => { i.strokeW = v; }, { max: 30, step: 1, fmt: (v) => v, zero: 0 }), color("Outline colour", () => i.stroke, (v) => { i.stroke = v; }),
      seg("Box", { none: "None", square: "Square", round: "Round", bar: "Full bar" }, () => i.box, (v) => { i.box = v; }), i0.box !== "none" && color("Box colour", () => i.boxColor, (v) => { i.boxColor = v; }), seg("Align", { left: "Left", center: "Centre", right: "Right" }, () => i.align, (v) => { i.align = v; }), toggle("ALL CAPITALS", () => i.upper, (v) => { i.upper = v; }),
      pick("Effect", { none: "None", type: "Typing", words: "Word by word", wave: "Wave", shake: "Shake", glow: "Neon glow", track: "Slow spread" }, () => i.effect, (v) => { i.effect = v; })), motion, place, section("Time", length)];
  }
  if (i0.type === "sticker") return [!i0.emoji && section("Colour", color("Main colour", () => i.color, (v) => { i.color = v; })), motion, !STICKERS[i0.sticker]?.full && place, section("Time", length)];

  const looks = section("Colour and effects", btn("Ready-made looks", () => show("looks")), h("details.more", h("summary", "Fine-tune"), Object.keys(LOOK0).map((k) => slider(LOOK_LABELS[k], () => i.look[k] || 0, (v) => { i.look[k] = v; }, { min: TWO_WAY.has(k) ? -1 : 0, max: 1, zero: 0 }))));
  if (i0.type === "scene") { const s = SCENES[i0.scene]; return [section("Colours", color("Main colour", () => i.a || s.a, (v) => { i.a = v; }), color("Second colour", () => i.b || s.b, (v) => { i.b = v; })), motion, looks, section("Time", length)]; }
  return [
    section("Frame", i0.track === "main" && seg("Fit", { cover: "Fill", contain: "Whole", blur: "Blur sides" }, () => i.fit, (v) => { i.fit = v; }), btn("Crop", () => cropDialog(live(i0)), ".main"), i0.track === "main" ? btn("Put it on top of the video", () => change(() => { i.track = "over"; i.trans = "none"; })) : btn("Move to the main track", () => change(() => { i.track = "main"; i.scale = 1; i.x = i.y = 0.5; }))),
    speed, i0.type === "image" && section("Time", length), motion, sound, looks,
    section("Green screen", toggle("Remove background colour", () => i.key.on, (v) => { i.key.on = v; }), i0.key.on && [color("Colour to remove", () => i.key.color, (v) => { i.key.color = v; }), btn("Pick it from the picture", () => pickColour(live(i0))), slider("How much", () => i.key.tol, (v) => { i.key.tol = v; }, { min: 0.05, max: 0.8, zero: 0.28 })]), place,
  ];
}

async function sourceCanvas(item) {
  const m = get(item.mediaId); if (m.img) return m.img; if (m.frames) return m.frames[0].bmp;
  const t = clamp(app.t - item.start, 0, item.dur - 0.01);
  return grabFrame(m, item.in + t * item.speed);
}

export async function cropDialog(item) {
  const m = mediaOf(item); if (!m) return;
  const pic = await sourceCanvas(item), k = Math.min(1, 900 / Math.max(m.w, m.h)), c = h("canvas", { width: m.w * k, height: m.h * k }); c.getContext("2d").drawImage(pic, 0, 0, c.width, c.height);
  let r = { l: item.crop.l, t: item.crop.t, r: 1 - item.crop.r, b: 1 - item.crop.b }, ratio = 0, act = null;
  const box = h(".crop-box", ["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((d) => h(`i.${d}`, { "data-d": d }))), wrap = h(".crop", c, box);
  const paint = () => Object.assign(box.style, { left: `${r.l * 100}%`, top: `${r.t * 100}%`, width: `${(r.r - r.l) * 100}%`, height: `${(r.b - r.t) * 100}%` });
  const force = () => { if (!ratio) return; const w = (r.r - r.l) * m.w, hh = (r.b - r.t) * m.h, cx = (r.l + r.r) / 2, cy = (r.t + r.b) / 2; let nw = Math.min(w, hh * ratio), nh = nw / ratio; if (nw < m.w * 0.05) { nw = Math.min(m.w, m.h * ratio); nh = nw / ratio; } r = { l: cx - nw / m.w / 2, r: cx + nw / m.w / 2, t: cy - nh / m.h / 2, b: cy + nh / m.h / 2 }; };
  wrap.addEventListener("pointerdown", (e) => { const q = c.getBoundingClientRect(); act = { d: e.target.dataset?.d || "move", x: e.clientX / q.width, y: e.clientY / q.height, r: { ...r } }; wrap.setPointerCapture(e.pointerId); e.preventDefault(); });
  wrap.addEventListener("pointermove", (e) => {
    if (!act) return; const q = c.getBoundingClientRect(), dx = e.clientX / q.width - act.x, dy = e.clientY / q.height - act.y, a = act.r;
    if (act.d === "move") { const sx = clamp(dx, -a.l, 1 - a.r), sy = clamp(dy, -a.t, 1 - a.b); r = { l: a.l + sx, r: a.r + sx, t: a.t + sy, b: a.b + sy }; }
    else { r = { ...a }; if (act.d.includes("w")) r.l = clamp(a.l + dx, 0, a.r - 0.05); if (act.d.includes("e")) r.r = clamp(a.r + dx, a.l + 0.05, 1); if (act.d.includes("n")) r.t = clamp(a.t + dy, 0, a.b - 0.05); if (act.d.includes("s")) r.b = clamp(a.b + dy, a.t + 0.05, 1); force(); }
    paint();
  });
  const end = () => { act = null; }; wrap.addEventListener("pointerup", end); wrap.addEventListener("pointercancel", end);
  const ratios = { Free: 0, "9:16": 9 / 16, "4:5": 4 / 5, "1:1": 1, "16:9": 16 / 9 }, row = h(".seg", Object.entries(ratios).map(([t, v]) => h("button", { type: "button", "aria-checked": String(v === 0), onclick: (e) => { ratio = v; [...row.children].forEach((b) => b.setAttribute("aria-checked", String(b === e.currentTarget))); if (v) { r = { l: 0, t: 0, r: 1, b: 1 }; force(); } paint(); } }, t)));
  const d = dialog("Crop", wrap, row, h(".two", btn("Whole picture", () => { ratio = 0; r = { l: 0, t: 0, r: 1, b: 1 }; paint(); }), btn("Use this crop", () => { change(() => { itemById(item.id).crop = { l: round3(Math.max(0, r.l)), t: round3(Math.max(0, r.t)), r: round3(Math.max(0, 1 - r.r)), b: round3(Math.max(0, 1 - r.b)) }; }); d.close(); }, ".main")));
  d.el.classList.add("wide"); paint();
}

async function pickColour(item) {
  const pic = await sourceCanvas(item), m = mediaOf(item), k = Math.min(1, 900 / Math.max(m.w, m.h)), c = h("canvas.picker", { width: m.w * k, height: m.h * k }), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(pic, 0, 0, c.width, c.height);
  const d = dialog("Tap the colour to remove", c); d.el.classList.add("wide");
  c.addEventListener("click", (e) => { const q = c.getBoundingClientRect(), [r, gg, b] = g.getImageData(((e.clientX - q.left) / q.width) * c.width, ((e.clientY - q.top) / q.height) * c.height, 1, 1).data; change(() => { itemById(item.id).key.color = `#${[r, gg, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`; }); d.close(); });
}
