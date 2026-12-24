// The media library: importing files, reading frames and sound out of them, thumbnails and waveforms.
// Nothing is uploaded: files are read in the browser with the Mediabunny library.
import { app, uid, saveBlob, loadBlob, emit } from "./model.js";
import * as MB from "mediabunny";

const lib = new Map(); // mediaId -> { meta, blob, url, img, frames, thumbs, peaks, input... } (never saved)
export const get = (id) => lib.get(id);
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi|ts|3gp)$/i, AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i, IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i;

export function kindOf(file) {
  const type = file.type || "", name = file.name || "";
  if (type === "image/gif" || /\.gif$/i.test(name)) return "gif";
  if (type.startsWith("image/") || IMAGE_EXT.test(name)) return "image";
  if (type.startsWith("audio/") || AUDIO_EXT.test(name)) return "audio";
  if (type.startsWith("video/") || VIDEO_EXT.test(name)) return "video";
  return null;
}

function openInput(blob) { return new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS }); }

/** Prepares the runtime side of a media entry. Used for new files and for reopened projects. */
async function prepare(meta, blob) {
  const m = { meta, blob, url: URL.createObjectURL(blob), thumbs: [], peaks: null };
  if (meta.kind === "image") {
    m.img = new Image();
    m.img.src = m.url;
    await m.img.decode();
    meta.w = m.img.naturalWidth || 1000; meta.h = m.img.naturalHeight || 1000;
  } else if (meta.kind === "gif") {
    await decodeGif(m, blob);
  } else {
    m.input = openInput(blob);
    m.video = meta.kind === "video" ? await m.input.getPrimaryVideoTrack() : null;
    m.audio = await m.input.getPrimaryAudioTrack();
    if (meta.kind === "video" && !m.video) { meta.kind = "audio"; }
    if (!m.video && !m.audio) throw new Error("There is no picture or sound in this file.");
    if (m.video) {
      if (!(await m.video.canDecode())) throw new Error("This browser can't open this video's format (often HEVC from a phone). Set the phone camera to “Most compatible / H.264”, or convert the file to MP4.");
      meta.w = await m.video.getDisplayWidth(); meta.h = await m.video.getDisplayHeight();
      m.first = Math.max(0, await m.video.getFirstTimestamp());
    }
    if (m.audio && !(await m.audio.canDecode())) m.audio = null;
    meta.hasAudio = !!m.audio;
    meta.dur ||= Math.round((await (m.video || m.audio).computeDuration()) * 1000) / 1000;
  }
  lib.set(meta.id, m);
  if (m.video) makeThumbs(m).catch(() => {});
  if (m.audio) makePeaks(m).catch(() => {});
  return m;
}

async function decodeGif(m, blob) {
  const { meta } = m;
  m.frames = [];
  if ("ImageDecoder" in window) {
    const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: "image/gif" });
    await dec.tracks.ready;
    const count = Math.min(dec.tracks.selectedTrack.frameCount, 300);
    let at = 0;
    for (let i = 0; i < count; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      const dur = Math.max(0.02, (image.duration || 100000) / 1e6);
      m.frames.push({ at, bmp: await createImageBitmap(image) });
      at += dur;
      image.close();
    }
    meta.dur = at;
  }
  if (!m.frames.length) { const img = new Image(); img.src = m.url; await img.decode(); m.frames = [{ at: 0, bmp: img }]; meta.dur = 1; }
  meta.w = m.frames[0].bmp.width; meta.h = m.frames[0].bmp.height;
}

export function gifFrame(m, t) {
  const at = t % (m.meta.dur || 1);
  let f = m.frames[0];
  for (const x of m.frames) { if (x.at <= at) f = x; else break; }
  return f.bmp;
}

/** Adds a file (or a made-up Blob such as a sound effect) to the open project. */
export async function addFile(file, extra = {}) {
  const kind = extra.kind || kindOf(file);
  if (!kind) throw new Error("Clipzer can't use this kind of file. Try MP4, MOV, WEBM, PNG, JPG, GIF, MP3 or WAV.");
  const meta = { id: uid(), kind, name: (extra.name || file.name || "Untitled").slice(0, 80), tag: extra.tag || "", credit: extra.credit || "", ...(extra.meta || {}) };
  const m = await prepare(meta, file);
  app.project.media[meta.id] = meta;
  try { await saveBlob(meta.id, file); } catch { emit("toast", "This file is too big to keep in the browser. Export before you close the tab."); }
  emit("media");
  return m;
}

/** Loads the files of a saved project. Returns the names of any that are missing. */
export async function loadProjectMedia(project) {
  const missing = [];
  await Promise.all(Object.values(project.media).map(async (meta) => {
    if (lib.has(meta.id)) { lib.get(meta.id).meta = meta; return; }
    try {
      const blob = await loadBlob(meta.id);
      if (!blob) throw new Error("gone");
      await prepare(meta, blob);
    } catch { missing.push(meta.name); }
  }));
  return missing;
}

async function makeThumbs(m) {
  const { meta } = m, h = 96, w = Math.max(20, Math.round((h * meta.w) / meta.h));
  const count = Math.min(60, Math.max(2, Math.ceil(meta.dur / 1.2)));
  const sink = new MB.CanvasSink(m.video, { width: w, height: h, fit: "fill" });
  const at = Array.from({ length: count }, (_, i) => m.first + ((i + 0.3) / count) * Math.max(0.1, meta.dur - m.first));
  let i = 0;
  for await (const c of sink.canvasesAtTimestamps(at)) {
    if (c) m.thumbs.push({ t: at[i], canvas: c.canvas });
    if (++i % 8 === 0) emit("thumbs", meta.id);
  }
  emit("thumbs", meta.id);
}

export const PEAK_RATE = 50; // loudness samples per second, for waveforms and for finding pauses
async function makePeaks(m) {
  const peaks = new Float32Array(Math.ceil(m.meta.dur * PEAK_RATE) + 2);
  const rms = new Float32Array(peaks.length), n = new Uint32Array(peaks.length);
  let last = 0;
  for await (const { buffer, timestamp } of new MB.AudioBufferSink(m.audio).buffers()) {
    const d = buffer.getChannelData(0), rate = buffer.sampleRate;
    for (let i = 0; i < d.length; i += 4) {
      const k = Math.floor((timestamp + i / rate) * PEAK_RATE);
      if (k < 0 || k >= peaks.length) continue;
      const v = Math.abs(d[i]);
      if (v > peaks[k]) peaks[k] = v;
      rms[k] += v * v; n[k]++;
    }
    if (timestamp - last > 60) { last = timestamp; m.peaks = peaks; m.peaksDone = timestamp / m.meta.dur; emit("thumbs", m.meta.id); await new Promise((r) => setTimeout(r)); }
  }
  for (let k = 0; k < rms.length; k++) rms[k] = n[k] ? Math.sqrt(rms[k] / n[k]) : 0;
  m.peaks = peaks; m.rms = rms; m.peaksDone = 1;
  emit("thumbs", m.meta.id);
}
export async function waitForLoudness(m, onProgress) {
  while (m.audio && !m.rms) { onProgress?.(m.peaksDone || 0); await new Promise((r) => setTimeout(r, 120)); }
  return m.rms;
}

/** Decodes a stretch of sound into one AudioBuffer. */
export async function decodeAudio(m, from, to) {
  if (!m.audio) return null;
  const parts = [];
  for await (const b of new MB.AudioBufferSink(m.audio).buffers(Math.max(0, from), to)) parts.push(b);
  if (!parts.length) return null;
  const rate = parts[0].buffer.sampleRate, chans = Math.min(2, parts[0].buffer.numberOfChannels);
  const out = new AudioBuffer({ length: Math.max(1, Math.ceil((to - from) * rate)), numberOfChannels: chans, sampleRate: rate });
  for (const { buffer, timestamp } of parts) for (let c = 0; c < chans; c++) {
    const offset = Math.round((timestamp - from) * rate), src = buffer.getChannelData(c);
    if (offset >= out.length) continue;
    if (offset >= 0) out.copyToChannel(src.subarray(0, out.length - offset), c, offset);
    else if (-offset < src.length) out.copyToChannel(src.subarray(-offset, -offset + out.length), c, 0);
  }
  return out;
}

/** One frame of a video as a canvas, at full size. Used for freeze frames, cropping and covers. */
export async function grabFrame(m, t) {
  const sink = new MB.CanvasSink(m.video, {});
  return (await sink.getCanvas(Math.max(m.first, t)))?.canvas || null;
}

export function wavBlob(buffer) {
  const ch = buffer.numberOfChannels, len = buffer.length, view = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const text = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + len * ch * 2, true); text(8, "WAVEfmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, ch, true); view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * ch * 2, true);
  view.setUint16(32, ch * 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, len * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  for (let i = 0, o = 44; i < len; i++) for (let c = 0; c < ch; c++, o += 2) view.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true);
  return new Blob([view.buffer], { type: "audio/wav" });
}

// ---------------------------------------------------------------- free pictures (Openverse: CC0, public domain and CC BY only)

const OPENVERSE = "https://api.openverse.org/v1/images/";
export async function searchPictures(q, { tall = true, count = 18 } = {}) {
  const url = `${OPENVERSE}?q=${encodeURIComponent(q)}&license=cc0,pdm,by&page_size=${count}&mature=false${tall ? "&aspect_ratio=tall" : ""}`;
  const res = await fetch(url);
  if (res.status === 429) throw new Error("The free picture library has a daily limit and it's used up for now. Try later, or add your own pictures.");
  if (!res.ok) throw new Error("The free picture library isn't answering right now.");
  const { results = [] } = await res.json();
  if (!results.length && tall) return searchPictures(q, { tall: false, count });
  return results.map((r) => ({ id: r.id, title: r.title || "Untitled", thumb: r.thumbnail || `${OPENVERSE}${r.id}/thumb/`, by: r.creator || "Unknown", license: `${r.license} ${r.license_version || ""}`.trim().toUpperCase(), page: r.foreign_landing_url, url: r.url }));
}
export async function addPicture(p) {
  let blob = null;
  // The original is sharper, but not every site allows it to be read; the library's own copy always is.
  for (const url of [p.url, `${OPENVERSE}${p.id}/thumb/?full_size=true`, p.thumb]) {
    try { const r = await fetch(url); if (r.ok) { const b = await r.blob(); if (b.type.startsWith("image/") && b.size < 25e6) { blob = b; break; } } } catch { /* try the next copy */ }
  }
  if (!blob) throw new Error("That picture could not be downloaded.");
  const free = /^(CC0|PDM)/.test(p.license);
  return addFile(blob, { kind: "image", name: p.title, credit: free ? "" : `“${p.title}” by ${p.by} (CC ${p.license}) ${p.page || ""}`.trim() });
}
