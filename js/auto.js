// The automation: script to finished short, cutting silences, finding moments in long videos, captions, batches.
import { app, makeItem, newProject, change, duration, endOf, mainItems, mediaOf, pack, splitAt, clamp, round3, uid } from "./model.js";
import { get, addFile, waitForLoudness, PEAK_RATE, searchPictures, addPicture, wavBlob } from "./media.js";
import { sfxBlob, musicBlob, SFX, MUSIC } from "./sound.js";
import { renderMix, isSpeech } from "./mix.js";
import { transcribe, speak } from "./speech.js";
import { TEXT_PRESETS, spread } from "./text.js";

// ---------------------------------------------------------------- script to short

export const THEMES = {
  ink: { label: "Grid paper", scenes: ["paper", "halftone", "paper", "globe"], caption: "paper", dark: "bold", music: "lofi" },
  meme: { label: "Meme", scenes: ["rays", "halftone", "marbles", "tunnel"], caption: "bold", music: "happy" },
  night: { label: "Night facts", scenes: ["globe", "stars", "waves", "tunnel"], caption: "karaoke", music: "suspense" },
  kids: { label: "Kids cartoon", scenes: ["hills", "marbles", "rays", "waves"], caption: "gaming", music: "nursery" },
  hype: { label: "Hype", scenes: ["tunnel", "halftone", "stars", "rays"], caption: "block", music: "hype" },
};
// Whole words only, most specific first. Vague words (first, right, up) are left out because they pick silly pictures.
const EMOJI_FOR = Object.entries({
  "🗑️": "delete clear clean trash remove junk", "🔄": "restart reboot repeat again update", "🗂️": "file files folder storage data", "🎬": "video videos movie film camera", "👨‍🍳": "cook chef kitchen", "🍕": "eat food pizza lunch dinner hungry", "☕": "coffee tea chai",
  "💸": "money rich rupee rupees salary cash pay earn income ₹", "📈": "growth grow profit invest stock stocks", "📉": "loss crash debt", "⏰": "time clock minute minutes hour hours alarm deadline", "🧠": "brain mind think memory smart learn", "📱": "phone mobile app apps android iphone whatsapp", "💻": "laptop code coding computer software program programmer bug website",
  "🤖": "ai robot machine chatgpt", "🤫": "secret hidden nobody", "❌": "wrong mistake never fail failed error", "✅": "correct done solved", "🔥": "fire hot crazy trending", "😂": "laugh funny joke meme comedy", "😭": "sad cry crying", "🤯": "shock shocking amazing insane unbelievable mindblowing", "😴": "sleep night dream tired bed lazy",
  "💡": "idea trick tip hack", "🏆": "win winner best champion", "🌍": "world earth country planet", "🇮🇳": "india indian bharat", "🚀": "rocket fast faster speed launch", "❤️": "love heart", "⚠️": "danger warning careful risk scam", "👀": "look watch eyes", "💪": "strong gym muscle exercise workout", "📚": "book books study school college exam student",
  "🎮": "game games gaming", "🏏": "cricket ipl", "🎵": "music song songs", "🐶": "dog dogs puppy", "🐱": "cat cats kitten", "🦁": "lion tiger", "🐒": "monkey", "🐘": "elephant", "🐠": "fish ocean sea", "🌧️": "rain water river", "🌞": "sun morning summer", "🌙": "moon", "⭐": "star stars", "🔋": "battery charge charging", "👇": "comment comments follow subscribe",
}).map(([e, w]) => [new Set(w.split(" ")), e]);
const plainWords = (line) => line.toLowerCase().match(/[\p{L}\p{M}\p{N}₹]+/gu) || [];
const emojiFor = (line) => { const w = plainWords(line); return EMOJI_FOR.find(([set]) => w.some((x) => set.has(x)))?.[1] || (/\?\s*$/.test(line) ? "🤔" : null); };
const STOP = new Set("the a an and or but of to in on for with is are was were be been it its this that these those you your we our they their he she his her i my me at as by from not no do does did so if then than when what why how who will just can could would should have has had about into over out up down very really most more much many some any all every there here also because like get got make made one two between being really around almost every something things thing always during while still even enough before after without within through across another other each both same such many percent keep kept gets goes going want wants need needs take takes come comes using used than these those their where".split(" "));
export const keywords = (text, n = 3) => { const c = new Map(); for (const w of text.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || []) if (!STOP.has(w)) c.set(w, (c.get(w) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]); };

/** The strongest word of a line, shown huge when a scene has no picture. */
const bigWord = (line) => (line.match(/[\p{L}\p{M}\p{N}]{3,12}/gu) || []).filter((w) => !STOP.has(w.toLowerCase())).sort((a, b) => b.length - a.length)[0] || null;
const BIG = { paper: ["#0a0a0a", 0], halftone: ["#ffffff", 0], rays: ["#ffffff", 16], hills: ["#ffffff", 16], marbles: ["#ffffff", 0] }; // colour and outline that read on each background

/** The request to paste into Claude or ChatGPT. Their answer pastes straight back into the script box. */
export const promptFor = (topic, count, language) => `Write ${count} YouTube Shorts script${count > 1 ? "s" : ""} about: ${topic || "(your topic)"}
Language: ${language}. Each one is 25 to 45 seconds when read aloud.

Rules:
- Line 1 is the hook: under 10 words, specific, makes a scroller stop.
- 6 to 9 lines in total, one idea per line, at most 14 words per line.
- Only true facts you are sure of. No invented numbers, quotes or stories.
- Give it a point of view or a joke, so it doesn't sound like every other channel.
- The last line asks one real question people will want to answer in the comments.
- End every line with [picture: two or three simple search words].

Use exactly this format, with --- between scripts:
TITLE: (under 60 characters)
TAGS: three to five words, separated by commas
the lines, one per row`;

/** Understands the format above, and also plain text with one sentence after another. */
export function parseScripts(text) {
  return text.replace(/\r/g, "").split(/^\s*-{3,}\s*$/m).map((part) => {
    const s = { title: "", tags: "", lines: [] };
    for (let row of part.split("\n")) {
      row = row.replace(/\*\*/g, "").trim();
      if (!row || /^```/.test(row)) continue;
      const head = row.match(/^(title|tags|hashtags|description)\s*:\s*(.*)$/i);
      if (head) { if (/title/i.test(head[1])) s.title = head[2]; else if (/tags/i.test(head[1])) s.tags = head[2]; continue; }
      let picture = "";
      row = row.replace(/\[\s*(?:picture|image|visual)s?\s*:\s*([^\]]*)\]/gi, (_, q) => { picture = q.trim(); return ""; }).replace(/^\s*(?:\d+[.)]|[-•*])\s+/, "").trim();
      const sentences = row.match(/[^.!?।]+[.!?।]+["”’)]*|[^.!?।]+$/g)?.map((x) => x.trim()).filter(Boolean) || [];
      // Very short sentences share a scene, so the pictures don't flicker.
      let hold = "";
      for (const x of sentences) { hold = hold ? `${hold} ${x}` : x; if (hold.split(/\s+/).length >= 4) { s.lines.push({ text: hold, picture }); hold = ""; } }
      if (hold) { if (s.lines.length && sentences.length > 1) s.lines[s.lines.length - 1].text += ` ${hold}`; else s.lines.push({ text: hold, picture }); }
    }
    return s;
  }).filter((s) => s.lines.length);
}

async function sound(name, cacheKey) {
  // The same effect is stored once per project however often it is used.
  const known = Object.values(app.project.media).find((m) => m.key === cacheKey);
  return known ? get(known.id) : addFile(await sfxBlob(name), { kind: "audio", name: SFX[name].label, tag: "sfx", meta: { key: cacheKey } });
}
export async function addSfx(name, at, vol = 0.8) {
  const m = await sound(name, `sfx-${name}`);
  return makeItem("audio", { mediaId: m.meta.id, start: round3(at), dur: m.meta.dur, vol, tag: "sfx", name: SFX[name].label });
}
export async function makeMusic(style, seconds, seed, vol = 0.4) {
  const m = await addFile(await musicBlob(style, Math.min(600, Math.max(8, seconds)), seed), { kind: "audio", name: `${MUSIC[style].label} music`, tag: "music" });
  return makeItem("audio", { mediaId: m.meta.id, start: 0, dur: m.meta.dur, vol, tag: "music", duck: true, fadeIn: 0.4, fadeOut: 1.2, name: m.meta.name });
}

/** Fills the open project from a script: scenes, words on screen, movement, sounds, music, optional voice and pictures. */
export async function buildShort(script, { theme = "ink", voice = "", pictures = false, music = true, sounds = true, pace = 1 }, onProgress = () => {}) {
  const th = THEMES[theme], p = app.project, items = [], words = [], n = script.lines.length;
  let at = 0, missed = 0;
  const cap = makeItem("caption", { style: th.caption, y: 0.68, scale: 1.2 }), looks = ["in", "out", "left", "right"], cuts = ["slide", "zoom", "push", "wipe"];
  for (let i = 0; i < n; i++) {
    const line = script.lines[i], count = line.text.split(/\s+/).length;
    onProgress(i / n, voice ? `Recording line ${i + 1} of ${n}` : `Building scene ${i + 1} of ${n}`);
    let dur = Math.max(1.5, (count / 2.7 + 0.45) / pace), spoken = null;
    if (voice) {
      const v = await speak(line.text, voice, pace, (x) => onProgress((i + x.value * 0.9) / n, x.step));
      const buf = new AudioBuffer({ length: v.samples.length, sampleRate: v.rate, numberOfChannels: 1 }); buf.copyToChannel(v.samples, 0);
      spoken = await addFile(wavBlob(buf), { kind: "audio", name: `Voice ${i + 1}`, tag: "voice" });
      dur = spoken.meta.dur + 0.12;
      items.push(makeItem("audio", { mediaId: spoken.meta.id, start: round3(at), dur: spoken.meta.dur, tag: "voice", name: `Voice ${i + 1}` }));
    }
    let pic = null;
    if (pictures) {
      onProgress((i + 0.5) / n, `Finding a picture for scene ${i + 1}`);
      try { const found = await searchPictures(line.picture || keywords(line.text, 2).join(" ") || script.title, { count: 6 }); for (const f of found.slice(0, 3)) { try { pic = await addPicture(f); break; } catch { /* next picture */ } } } catch { /* offline or limit reached */ }
      if (!pic) missed++;
    }
    const scene = th.scenes[i % th.scenes.length], common = { start: at, dur: round3(dur), move: looks[i % 4], trans: i ? cuts[(i - 1) % 4] : "none", transDur: 0.3 };
    items.push(pic ? makeItem("image", { ...common, mediaId: pic.meta.id }) : makeItem("scene", { ...common, scene, phase: i * 3.1 }));
    const emoji = !pic && emojiFor(line.text);
    if (emoji) items.push(makeItem("sticker", { emoji, start: round3(i ? at + 0.12 : 0), dur: round3(i ? dur - 0.12 : dur), animIn: i ? "pop" : "none", y: i === 0 && script.title ? 0.41 : 0.37, scale: 1.7, move: "swing", animOut: "pop" }));
    const word = !pic && !emoji && bigWord(line.text);
    if (word) { const [color, strokeW] = BIG[scene] || ["#ffe14d", 0]; items.push(makeItem("text", { text: word, font: "Archivo Black", size: Math.min(250, Math.round(1180 / Math.max(4, word.length))), upper: true, color, strokeW, wrap: 2, start: round3(at + 0.1), dur: round3(dur - 0.1), y: 0.38, rot: i % 2 ? 5 : -5, move: "in", animIn: i ? ["zoom", "left", "right"][i % 3] : "none", animOut: "none" })); }
    words.push(...spread(line.text, i ? at + 0.05 : 0, at + dur - (voice ? 0.18 : 0.28)));
    if (sounds) { if (i) items.push(await addSfx("whoosh", at - 0.12, 0.28)); if (emoji) items.push(await addSfx("pop", at + 0.12, 0.3)); }
    at += dur;
  }
  // Dark ink captions only read well on paper, so a mixed theme switches to an outlined style.
  if (th.dark && (pictures || th.scenes.some((s) => s !== "paper"))) cap.style = th.dark;
  cap.words = words; cap.dur = at;
  if (script.title) items.push(makeItem("text", { ...TEXT_PRESETS.hook.v, text: script.title, animIn: "none", start: 0, dur: round3(Math.min(at, Math.max(2.4, script.lines.length ? words.filter((w) => w.nl)[1]?.s || at : at))), animOut: "up", y: 0.17 }));
  items.push(makeItem("sticker", { sticker: "progress", start: 0, dur: round3(at), color: "#ffe14d", animIn: "none" }), cap);
  if (music) { onProgress(0.96, "Writing the music"); items.push(await makeMusic(th.music, at + 0.5, Math.ceil(Math.random() * 900), voice ? 0.35 : 0.55)); }
  change(() => {
    p.items = items;
    if (script.title) { p.name = script.title.slice(0, 60); p.post.title = script.title; }
    if (script.tags) p.post.tags = script.tags;
  });
  return { missed };
}

// ---------------------------------------------------------------- listening to loudness

/** Splits a stretch of a file into talking and silence, judged against that recording's own noise level. */
function loudness(m, from, to) {
  const a = Math.floor(from * PEAK_RATE), b = Math.min(m.rms.length, Math.ceil(to * PEAK_RATE)), step = 5; // 0.1 s slices
  const db = [];
  for (let i = a; i < b; i += step) { let s = 0, c = 0; for (let k = i; k < Math.min(b, i + step); k++) { s += m.rms[k] ** 2; c++; } db.push(20 * Math.log10(Math.sqrt(s / Math.max(1, c)) + 1e-5)); }
  const sorted = [...db].sort((x, y) => x - y), q = (p) => sorted[Math.floor(clamp(p, 0, 0.999) * sorted.length)] ?? -100, floor = q(0.08), loud = q(0.85);
  const gate = Math.min(loud - 9, Math.max(floor + 5, loud - 24));
  return { db, gate, loud, top: q(0.97), step: step / PEAK_RATE };
}
function quietGaps({ db, gate, step }, min) {
  const gaps = []; let start = -1;
  for (let i = 0; i <= db.length; i++) { const quiet = i < db.length && db[i] < gate; if (quiet && start < 0) start = i; if (!quiet && start >= 0) { if ((i - start) * step >= min) gaps.push([start * step, i * step]); start = -1; } }
  return gaps;
}

/** Removes pauses longer than `min` seconds from the main track. Returns how many were cut and the time saved. */
export async function cutSilences({ min = 0.5, keep = 0.12 } = {}, onProgress = () => {}) {
  const clips = mainItems().filter((i) => i.type === "video" && mediaOf(i)?.hasAudio), plan = [];
  if (!clips.length) throw new Error("Add a video with sound to the main track first.");
  for (const c of clips) {
    const m = get(c.mediaId); await waitForLoudness(m, (v) => onProgress(v, "Listening for pauses"));
    const gaps = quietGaps(loudness(m, c.in, c.in + c.dur * c.speed), min).map(([a, b]) => [(a + keep) / c.speed, (b - keep) / c.speed]).filter(([a, b]) => b - a > 0.15);
    if (gaps.length) plan.push([c.id, gaps]);
  }
  const before = duration(); let cuts = 0;
  if (plan.length) change((p) => {
    for (const [id, gaps] of plan) for (const [a, b] of [...gaps].reverse()) { // last gap first, so earlier times stay right
      const c = p.items.find((i) => i.id === id), s = c.start, right = b < c.dur - 0.1 ? splitAt(c, s + b) : null;
      if (a <= 0.1) { if (!right) continue; p.items = p.items.filter((i) => i !== c); } else { const mid = splitAt(c, s + a); if (mid) p.items = p.items.filter((i) => i !== mid); }
      cuts++;
    }
  });
  return { cuts, saved: before - duration() };
}

/** Finds the liveliest stretches of a long video by sound alone: strong starts, reactions, few pauses. */
export async function findMoments(mediaId, { count = 6, lo = 20, hi = 50 } = {}, onProgress = () => {}) {
  const m = get(mediaId);
  if (!m?.audio) throw new Error("This video has no sound, so there is nothing to listen for.");
  await waitForLoudness(m, (v) => onProgress(v, "Listening to the whole video"));
  const L = loudness(m, 0, m.meta.dur), gaps = quietGaps(L, 0.35), total = L.db.length * L.step;
  if (total <= lo) return [{ start: 0, end: total, score: 50, why: ["the whole video is this short"] }];
  const norm = (v) => clamp((v - L.gate) / Math.max(3, L.top - L.gate), 0, 1), level = L.db.map(norm);
  const starts = [0, ...gaps.map((g) => g[1])].map((s) => Math.max(0, s - 0.1)), ends = [...gaps.map((g) => g[0] + 0.25), total];
  const mean = (a, b) => { let s = 0, n = 0; for (let i = Math.floor(a / L.step); i < b / L.step && i < level.length; i++) { s += level[i]; n++; } return n ? s / n : 0; };
  const found = [];
  const steps = starts.length > 1 ? starts : Array.from({ length: Math.floor(total / 5) }, (_, i) => i * 5);
  for (const s of steps) {
    let options = ends.filter((e) => e - s >= lo && e - s <= hi); if (!options.length && s + lo < total) options = [Math.min(total, s + (lo + hi) / 2)];
    for (const e of options) {
      const i0 = Math.floor(s / L.step), i1 = Math.floor(e / L.step), slice = level.slice(i0, i1);
      const energy = mean(s, e), open = mean(s, s + 2.5), talk = slice.filter((v) => v > 0.05).length / slice.length, big = slice.filter((v) => v > 0.93).length / slice.length;
      let swing = 0; for (let k = 5; k < slice.length; k++) swing += Math.abs(slice[k] - slice[k - 5]); swing /= slice.length;
      const score = 0.28 * energy + 0.24 * open + 0.2 * talk + 0.16 * Math.min(1, big * 9) + 0.12 * Math.min(1, swing * 4);
      const why = []; if (open > 0.55) why.push("strong start"); if (big > 0.05) why.push("big reaction"); if (talk > 0.86) why.push("almost no pauses"); if (swing > 0.2) why.push("voice goes up and down"); if (energy > 0.6 && why.length < 3) why.push("high energy"); if (!why.length) why.push("steady talking");
      found.push({ start: round3(s), end: round3(Math.min(e, total)), score: Math.round(score * 100), why });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const f of found) { if (picked.every((x) => f.end <= x.start + 1 || f.start >= x.end - 1)) picked.push(f); if (picked.length >= count) break; }
  return picked;
}

/** A new vertical project holding one moment of a long video. The big file itself is shared, not copied. */
export function momentProject(meta, moment, n) {
  const p = newProject(`${meta.name.replace(/\.\w+$/, "").slice(0, 40)} · clip ${n}`, "9:16"), wide = meta.w > meta.h;
  p.media[meta.id] = { ...meta };
  p.items.push(makeItem("video", { mediaId: meta.id, in: moment.start, dur: round3(moment.end - moment.start), fit: wide ? "blur" : "cover", scale: wide ? 1.35 : 1, fadeOut: 0.2 }));
  p.items.push(makeItem("sticker", { sticker: "progress", start: 0, dur: round3(moment.end - moment.start), color: "#ffe14d", animIn: "none" }));
  if (meta.credit) p.post.credits = meta.credit;
  pack(p);
  return p;
}

// ---------------------------------------------------------------- captions

/** Ties words to the clip they were spoken in, so they follow it when it is trimmed, moved or sped up. */
export function anchorWords(words) {
  const p = app.project, hosts = [...p.items.filter((i) => i.type === "audio" && i.tag === "voice"), ...p.items.filter((i) => i.type === "video" && i.vol > 0), ...p.items.filter((i) => i.tag === "audio")];
  return words.map((w) => { const h = hosts.find((i) => w.s >= i.start - 0.01 && w.s < endOf(i)); return h ? { ...w, a: h.id, at: round3(h.in + (w.s - h.start) * h.speed), len: round3((w.e - w.s) * h.speed) } : w; });
}
export function setCaptions(words, props = {}) {
  change((p) => { const old = p.items.find((i) => i.type === "caption"); p.items = p.items.filter((i) => i.type !== "caption"); p.items.push(makeItem("caption", { ...(old ? { style: old.style, x: old.x, y: old.y, scale: old.scale, color: old.color, active: old.active, upper: old.upper } : {}), ...props, id: old?.id || uid(), words })); });
}
export async function autoCaptions(options, onProgress) {
  if (!app.project.items.some((i) => isSpeech(i) && i.type !== "caption" && (i.type === "audio" || mediaOf(i)?.hasAudio))) throw new Error("There is no speech on the timeline to listen to. Add a video with sound, or type your captions.");
  onProgress({ step: "Preparing the sound", value: 0 });
  const mix = await renderMix(app.project, { rate: 16000, channels: 1, filter: isSpeech });
  const words = await transcribe(mix.getChannelData(0).slice(), options, onProgress);
  if (!words.length) throw new Error("No words were heard. Check that the clip isn't muted, or pick the language yourself.");
  setCaptions(anchorWords(words));
  return words.length;
}
/** Turns typed text into captions: one line per row, spread over the talking parts of the video. */
export function typedCaptions(text) {
  const rows = text.split("\n").map((r) => r.trim()).filter(Boolean), total = duration() || rows.length * 2, chars = rows.reduce((n, r) => n + r.length + 6, 0);
  let at = 0; const words = [];
  for (const r of rows) { const len = (total * (r.length + 6)) / chars; words.push(...spread(r, at + 0.04, at + len - 0.12)); at += len; }
  setCaptions(anchorWords(words));
}
