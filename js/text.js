// Text and word-by-word captions, drawn on canvas. The same code draws the preview and the final video.
import { clamp } from "./model.js";

// Kannada and Hindi letters come from the bundled Noto fonts; the display fonts only cover English.
const FALLBACK = '"Noto Kannada", "Noto Devanagari", "Noto Sans Kannada", sans-serif';
export const fontOf = (name, px) => `${name === "Archivo Black" ? "900 " : ""}${px}px "${name === "Archivo Black" ? "Archivo" : name}", ${FALLBACK}`;
export const FONTS = ["Anton", "Bangers", "Bebas Neue", "Poppins ExtraBold", "Poppins SemiBold", "Poppins Medium", "Archivo Black", "Noto Kannada", "Noto Devanagari"];
export const loadFonts = () => Promise.all(FONTS.map((f) => document.fonts.load(fontOf(f, 40), f === "Noto Kannada" ? "ಕನ್ನಡ" : f === "Noto Devanagari" ? "हिंदी" : "Clipzer")));

/** Ready-made text looks, including the classic meme layouts. */
export const TEXT_PRESETS = {
  title: { label: "Big title", v: { text: "BIG TITLE", font: "Anton", size: 150, strokeW: 0, upper: true, y: 0.3, animIn: "pop" } },
  hook: { label: "Hook box", v: { text: "Nobody tells you this", font: "Poppins ExtraBold", size: 72, color: "#0a0a0a", strokeW: 0, box: "round", boxColor: "#ffffff", y: 0.2, animIn: "pop" } },
  meme: { label: "Meme text", v: { text: "WHEN IT WORKS", font: "Anton", size: 118, strokeW: 13, upper: true, y: 0.12, animIn: "none" } },
  bar: { label: "White meme bar", v: { text: "POV: the code works on the first try", font: "Poppins SemiBold", size: 58, color: "#0a0a0a", strokeW: 0, box: "bar", boxColor: "#ffffff", y: 0.1, animIn: "none", align: "center" } },
  type: { label: "Typing", v: { text: "typing it out…", font: "Poppins Medium", size: 66, strokeW: 0, box: "round", boxColor: "#0a0a0a", y: 0.75, effect: "type", animIn: "none" } },
  comic: { label: "Comic shout", v: { text: "BRUH", font: "Bangers", size: 220, color: "#ffe14d", strokeW: 18, y: 0.5, rot: -8, effect: "shake", animIn: "pop" } },
  neon: { label: "Neon", v: { text: "GLOW UP", font: "Archivo Black", size: 124, color: "#ffffff", stroke: "#2f5bff", strokeW: 0, effect: "glow", upper: true, y: 0.4, animIn: "fade" } },
  lower: { label: "Name tag", v: { text: "Your name", font: "Poppins SemiBold", size: 50, color: "#ffffff", strokeW: 0, box: "round", boxColor: "#2f5bff", x: 0.3, y: 0.82, animIn: "left" } },
  cinema: { label: "Cinematic", v: { text: "One year later", font: "Bebas Neue", size: 110, strokeW: 0, upper: true, y: 0.5, effect: "track", animIn: "fade", animOut: "fade" } },
};

export const CAPTION_STYLES = { // same six looks as the laptop app, plus two
  bold: { label: "Bold Creator", font: "Anton", size: 104, text: "#FFFFFF", active: "#FFE14D", outline: 9, upper: true, words: 3, anim: "pop" },
  clean: { label: "Clean Minimal", font: "Poppins SemiBold", size: 60, text: "#FFFFFF", active: "#FFFFFF", outline: 0, box: "#000000a8", words: 5, anim: "none" },
  karaoke: { label: "Karaoke Fill", font: "Poppins ExtraBold", size: 80, text: "#FFFFFF", active: "#7CFFB2", outline: 8, upper: true, words: 4, anim: "karaoke" },
  gaming: { label: "Gaming Energy", font: "Bangers", size: 118, text: "#FFFFFF", active: "#00F0FF", outline: 11, upper: true, words: 2, anim: "pop" },
  podcast: { label: "Podcast", font: "Poppins Medium", size: 58, text: "#F2F2F2", active: "#FFB238", outline: 5, words: 6, anim: "color" },
  cinema: { label: "Cinematic", font: "Bebas Neue", size: 92, text: "#F4F1EA", active: "#F4F1EA", outline: 0, shadow: true, upper: true, words: 4, anim: "fade", spacing: 4 },
  block: { label: "Blue Block", font: "Poppins ExtraBold", size: 78, text: "#FFFFFF", active: "#FFFFFF", chip: "#2f5bff", outline: 7, words: 4, anim: "chip" },
  paper: { label: "Ink on paper", font: "Archivo Black", size: 88, text: "#0a0a0a", active: "#2f5bff", outline: 0, upper: true, words: 3, anim: "color" },
};

const spacing = (g, px) => { if ("letterSpacing" in g) g.letterSpacing = `${px}px`; };

function wrapLines(g, text, max) {
  const out = [];
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > max) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** Draws a text item around 0,0 and returns its size, so it can be selected on the stage. `lt` is seconds since it appeared. */
export function drawText(g, item, lt, W, dry = false) {
  const k = W / 1080, size = item.size * k, text = item.upper ? item.text.toUpperCase() : item.text;
  g.font = fontOf(item.font, size); g.textBaseline = "middle"; g.lineJoin = "round";
  const track = item.effect === "track" ? size * 0.08 * (1 + Math.min(1.2, lt * 0.25)) : 0;
  spacing(g, track);
  const lines = wrapLines(g, text, W * (item.box === "bar" ? 0.9 : item.wrap)), lh = size * 1.16;
  const widths = lines.map((l) => g.measureText(l).width), w = Math.max(size * 0.5, ...widths), h = lh * lines.length;
  const padX = item.box === "none" ? 0 : size * 0.38, padY = item.box === "none" ? 0 : size * 0.22;
  const box = { w: item.box === "bar" ? W / item.scale : w + padX * 2, h: h + padY * 2 };
  if (dry) { spacing(g, 0); return box; }
  if (item.box !== "none") { g.fillStyle = item.boxColor; g.beginPath(); g.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, item.box === "round" ? size * 0.22 : 0); g.fill(); }
  let budget = item.effect === "type" ? Math.floor(lt * 22) : Infinity;
  if (item.effect === "words") { const n = Math.floor(lt * 5) + 1; budget = text.split(/(\s+)/).slice(0, n * 2 - 1).join("").length; }
  if (item.effect === "glow") { g.shadowColor = item.stroke; g.shadowBlur = size * (0.35 + 0.12 * Math.sin(lt * 7)); }
  lines.forEach((full, i) => {
    const line = budget >= full.length ? full : full.slice(0, Math.max(0, budget));
    budget -= full.length + 1;
    if (!line) return;
    let x = item.align === "left" ? -w / 2 : item.align === "right" ? w / 2 - widths[i] : -widths[i] / 2, y = -h / 2 + lh * (i + 0.5) + size * 0.04;
    if (item.effect === "shake") { x += Math.sin(lt * 61 + i) * size * 0.03; y += Math.cos(lt * 47 + i * 2) * size * 0.03; }
    g.textAlign = "left";
    const draw = (s, dx, dy) => { if (item.strokeW > 0) { g.lineWidth = item.strokeW * k * 2; g.strokeStyle = item.stroke; g.strokeText(s, dx, dy); } g.fillStyle = item.color; g.fillText(s, dx, dy); if (item.effect === "glow") g.fillText(s, dx, dy); };
    if (item.effect === "wave") { let cx = x; for (const [n, ch] of [...line].entries()) { draw(ch, cx, y + Math.sin(lt * 6 - n * 0.55) * size * 0.12); cx += g.measureText(ch).width; } } else draw(line, x, y);
  });
  g.shadowBlur = 0; spacing(g, 0);
  return box;
}

// ---------------------------------------------------------------- captions

/** Splits words into on-screen groups: a few words at a time, breaking at pauses and punctuation. */
export function groupWords(words, limit) {
  const groups = [];
  let cur = [];
  for (const w of words) {
    if (w.hide || !w.w) continue;
    const last = cur[cur.length - 1];
    if (last && (cur.length >= limit || cur.reduce((n, x) => n + x.w.length, w.w.length) > limit * 7 || w.s - last.e > 0.6 || /[.?!,;:।]$/.test(last.w) || w.nl)) { groups.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);
  // A single leftover word joins the group before it, unless a new sentence or a pause begins there.
  return groups.reduce((out, gr) => {
    const prev = out[out.length - 1], last = prev?.[prev.length - 1];
    if (last && gr.length === 1 && limit > 2 && !gr[0].nl && gr[0].s - last.e < 0.35 && !/[.?!।]$/.test(last.w)) prev.push(gr[0]); else out.push(gr);
    return out;
  }, []);
}

export function drawCaption(g, item, t, W, H, dry = false) {
  const st = CAPTION_STYLES[item.style] || CAPTION_STYLES.bold, k = (W / 1080) * item.scale, size = st.size * k;
  const upper = item.upper ?? st.upper, color = item.color || st.text, active = item.active || st.active;
  // Grouping depends on word times, so it is worked out only for the part of the video near the playhead.
  const words = item.words.filter((w) => !w.hide).sort((a, b) => a.s - b.s);
  const groups = groupWords(words, st.words);
  let gi = groups.findIndex((gr, i) => t >= gr[0].s - 0.02 && t < Math.min(gr[gr.length - 1].e + 0.35, groups[i + 1]?.[0].s ?? 1e9));
  if (gi < 0) { if (!dry) return null; gi = 0; if (!groups.length) return null; }
  const group = groups[gi], g0 = group[0].s, g1 = Math.min(group[group.length - 1].e + 0.35, groups[gi + 1]?.[0].s ?? 1e9);
  g.font = fontOf(st.font, size); g.textBaseline = "middle"; g.textAlign = "left"; g.lineJoin = "round";
  spacing(g, (st.spacing || 0) * k);
  const show = group.map((w) => (upper ? w.w.toUpperCase() : w.w)), space = g.measureText(" ").width + (st.outline ? size * 0.05 : 0), max = W * 0.86;
  const lines = [[]]; let lw = 0;
  show.forEach((s, i) => { const w = g.measureText(s).width; if (lines[lines.length - 1].length && lw + space + w > max) { lines.push([]); lw = 0; } lines[lines.length - 1].push({ s, i, w }); lw += w + (lw ? space : 0); });
  const lh = size * 1.18, h = lh * lines.length, widest = Math.max(...lines.map((l) => l.reduce((n, x) => n + x.w, 0) + space * (l.length - 1)));
  const box = { w: widest + size * 0.6, h: h + size * 0.3 };
  if (dry) { spacing(g, 0); return box; }
  g.save();
  g.translate(item.x * W, item.y * H);
  if (st.anim === "fade") g.globalAlpha *= clamp((t - g0) / 0.14, 0, 1) * clamp((g1 - t) / 0.14, 0, 1);
  if (st.box) { g.fillStyle = st.box; g.beginPath(); g.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, size * 0.2); g.fill(); }
  if (st.shadow) { g.shadowColor = "rgba(0,0,0,.75)"; g.shadowBlur = size * 0.16; g.shadowOffsetY = size * 0.05; }
  let now = 0; group.forEach((w, i) => { if (t >= w.s - 0.02) now = i; });
  const put = (s, x, y, fill) => { if (st.outline) { g.lineWidth = st.outline * k * 2; g.strokeStyle = "#000"; g.strokeText(s, x, y); } g.fillStyle = fill; g.fillText(s, x, y); };
  lines.forEach((line, li) => {
    let x = -(line.reduce((n, c) => n + c.w, 0) + space * (line.length - 1)) / 2;
    const y = -h / 2 + lh * (li + 0.5) + size * 0.04;
    for (const c of line) {
      const on = c.i === now, since = t - group[c.i].s;
      if (st.anim === "pop" && on) {
        const s = since < 0.09 ? 0.88 + (since / 0.09) * 0.26 : 1.14 - clamp((since - 0.09) / 0.07, 0, 1) * 0.08;
        g.save(); g.translate(x + c.w / 2, y); g.scale(s, s); put(c.s, -c.w / 2, 0, active); g.restore();
      } else if (st.anim === "karaoke") {
        put(c.s, x, y, color);
        const p = clamp(since / Math.max(0.05, group[c.i].e - group[c.i].s), 0, 1);
        if (p > 0) { g.save(); g.beginPath(); g.rect(x, y - size, c.w * p, size * 2); g.clip(); g.fillStyle = active; g.fillText(c.s, x, y); g.restore(); }
      } else {
        if (st.anim === "chip" && on) { g.fillStyle = st.chip; g.beginPath(); g.roundRect(x - size * 0.16, y - size * 0.6, c.w + size * 0.32, size * 1.12, size * 0.18); g.fill(); }
        put(c.s, x, y, on && (st.anim === "color" || st.anim === "chip") ? active : color);
      }
      x += c.w + space;
    }
  });
  g.restore(); spacing(g, 0);
  return box;
}

const stamp = (t) => { const ms = Math.max(0, Math.round(t * 1000)), p = (v, n = 2) => String(v).padStart(n, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
export const toSrt = (words) => groupWords(words.filter((w) => !w.hide).sort((a, b) => a.s - b.s), 7).map((g, i) => `${i + 1}\n${stamp(g[0].s)} --> ${stamp(g[g.length - 1].e + 0.15)}\n${g.map((w) => w.w).join(" ")}\n`).join("\n");

export function fromSrt(text) {
  const words = [], sec = (s) => { const [h, m, r] = s.trim().replace(",", ".").split(":"); return +h * 3600 + +m * 60 + +r; };
  for (const block of text.replace(/\r/g, "").split(/\n\n+/)) {
    const m = block.match(/(\d+:\d+:\d+[.,]\d+)\s*-->\s*(\d+:\d+:\d+[.,]\d+)[^\n]*\n([\s\S]+)/);
    if (m) words.push(...spread(m[3].replace(/<[^>]+>/g, "").replace(/\n/g, " "), sec(m[1]), sec(m[2])));
  }
  return words;
}
/** Shares a stretch of time between the words of a line, longer words getting longer. */
export function spread(line, from, to) {
  const list = line.split(/\s+/).filter(Boolean), weight = (w) => Math.max(2, w.length) + (/[.?!,;:]$/.test(w) ? 3 : 0), total = list.reduce((n, w) => n + weight(w), 0) || 1;
  let at = from;
  return list.map((w, i) => { const len = ((to - from) * weight(w)) / total, word = { w, s: at, e: at + len * 0.94 }; if (!i) word.nl = true; at += len; return word; });
}
