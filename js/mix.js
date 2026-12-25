// Sound: how loud each item is at any moment, and mixing everything into one track for export.
import { app, duration, endOf, hasSound, mediaOf, clamp } from "./model.js";
import { get, decodeAudio } from "./media.js";

/** Stretches where someone is speaking. Things with "duck" on get quieter there: music for everyone, a clip only for the voice-over. */
export function voiceRanges(p) {
  const at = (list) => list.map((i) => [i.start, endOf(i)]), voice = at(p.items.filter((i) => i.type === "audio" && i.tag === "voice"));
  return { voice, all: [...voice, ...at(p.items.filter((i) => i.type === "video" && hasSound(i, p) && i.vol > 0.05))] };
}
function duckAt(ranges, t) {
  let near = 1; // 0 = inside speech, 1 = at least 0.3 s away from it
  for (const [a, b] of ranges) near = Math.min(near, t < a ? (a - t) / 0.3 : t > b ? (t - b) / 0.3 : 0);
  return 0.28 + 0.72 * clamp(near, 0, 1);
}
export function volumeAt(item, t, ranges) {
  const lt = t - item.start;
  let v = item.vol;
  if (item.fadeIn > 0) v *= clamp(lt / item.fadeIn, 0, 1);
  if (item.fadeOut > 0) v *= clamp((item.dur - lt) / item.fadeOut, 0, 1);
  return item.duck ? v * duckAt(item.type === "video" ? ranges.voice : ranges.all, t) : v;
}

/** Changes speed without changing pitch (WSOLA: overlapping slices, each nudged to line up with the last). */
export function stretch(buffer, speed) {
  if (Math.abs(speed - 1) < 0.01) return buffer;
  const rate = buffer.sampleRate, size = Math.round(rate * 0.06) & ~1, hop = size / 2, seek = Math.round(rate * 0.012);
  const len = Math.max(1, Math.floor(buffer.length / speed)), chans = buffer.numberOfChannels;
  const out = new AudioBuffer({ length: len, numberOfChannels: chans, sampleRate: rate });
  const src = Array.from({ length: chans }, (_, c) => buffer.getChannelData(c)), dst = src.map((_, c) => out.getChannelData(c));
  const win = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  let prev = 0;
  for (let o = 0; o < len; o += hop) {
    const ideal = Math.round(o * speed);
    let best = ideal;
    if (o > 0) {
      const want = prev + hop; let top = -Infinity;
      for (let s = -seek; s <= seek; s += 4) {
        const at = ideal + s; if (at < 0 || at + hop >= buffer.length || want + hop >= buffer.length) continue;
        let sum = 0; for (let i = 0; i < hop; i += 8) sum += src[0][at + i] * src[0][want + i];
        if (sum > top) { top = sum; best = at; }
      }
    }
    for (let c = 0; c < chans; c++) for (let i = 0; i < size && o + i < len; i++) dst[c][o + i] += (src[c][best + i] || 0) * (o === 0 && i < hop ? 1 : win[i]);
    prev = best;
  }
  return out;
}

/** Renders the project's sound. `filter` picks items (speech only, for captions). */
export async function renderMix(p, { rate = 48000, channels = 2, filter = () => true, onProgress } = {}) {
  const total = duration(p);
  const ctx = new OfflineAudioContext(channels, Math.max(1, Math.ceil(total * rate)), rate);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12;
  limiter.connect(ctx.destination);
  const items = p.items.filter((i) => hasSound(i, p) && i.vol > 0 && i.start < total && filter(i)), ranges = voiceRanges(p);
  let done = 0;
  for (const item of items) {
    const m = get(item.mediaId), dur = Math.min(item.dur, total - item.start);
    let buf = m && (await decodeAudio(m, item.in, Math.min(m.meta.dur, item.in + dur * item.speed)));
    onProgress?.(++done / items.length);
    if (!buf) continue;
    if (item.pitch) buf = stretch(buf, item.speed);
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; if (!item.pitch) src.playbackRate.value = item.speed;
    g.gain.setValueAtTime(volumeAt(item, item.start, ranges), item.start);
    for (let t = item.start + 0.04; t < item.start + dur; t += 0.04) g.gain.linearRampToValueAtTime(volumeAt(item, t, ranges), t);
    src.connect(g).connect(limiter); src.start(item.start, 0, item.pitch ? dur : dur * item.speed);
  }
  return ctx.startRendering();
}
export const isSpeech = (i) => i.type === "video" || i.tag === "voice" || i.tag === "audio";
export const mediaReady = (item) => !!get(mediaOf(item, app.project)?.id);
