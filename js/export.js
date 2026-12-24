// Renders the project to an MP4 inside the browser: every frame is drawn, encoded and packed. No server.
import * as MB from "mediabunny";
import { app, ASPECTS, duration, endOf, mainItems } from "./model.js";
import { get, gifFrame, addFile } from "./media.js";
import { drawFrame } from "./draw.js";
import { renderMix } from "./mix.js";
import { loadFonts } from "./text.js";

/** Reads the frames of one timeline item in order, decoding each part of the file only once. */
class ItemFrames {
  constructor(item, fps, first, count) {
    const m = get(item.mediaId), scale = Math.min(1, 1920 / Math.max(m.meta.w, m.meta.h));
    const sink = new MB.CanvasSink(m.video, { width: Math.round(m.meta.w * scale), poolSize: 3 });
    const times = (function* () { for (let k = 0; k < count; k++) yield Math.max(m.first, Math.min(m.meta.dur - 0.001, item.in + Math.max(0, (first + k) / fps - item.start) * item.speed)); })();
    this.iter = sink.canvasesAtTimestamps(times);
    this.next = first; this.frame = null;
  }
  async at(k) { while (this.next <= k) { const r = await this.iter.next(); this.next++; if (r.done) break; if (r.value) this.frame = r.value.canvas; } return this.frame; }
  close() { this.iter.return?.(); }
}

// Hidden tabs slow timers down, so the export hands control back through a message instead.
const channel = new MessageChannel(), breathe = () => new Promise((ok) => { channel.port1.onmessage = ok; channel.port2.postMessage(0); });

/** Returns { blob, width, height, codec }. `size` is the short side in pixels: 720 or 1080. */
export async function exportVideo(project, { size = 1080, fps = 30, onProgress = () => {}, signal } = {}) {
  if (!("VideoEncoder" in window)) throw new Error("This browser can't make videos. Open Clipzer in Chrome or Edge.");
  const total = duration(project);
  if (!total) throw new Error("There is nothing on the timeline yet.");
  const [aw, ah] = ASPECTS[project.aspect], k = size / 1080, W = Math.round((aw * k) / 2) * 2, H = Math.round((ah * k) / 2) * 2;
  const frames = Math.max(1, Math.round(total * fps)), bitrate = Math.round(W * H * fps * 0.14);
  const stop = () => { if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError"); };
  await loadFonts();

  const codec = await MB.getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: W, height: H, bitrate });
  if (!codec) throw new Error("This browser can't encode video at this size. Try 720p, or use Chrome.");
  if (!(await MB.canEncodeAudio("aac"))) (await import("../vendor/mediabunny-aac-encoder.min.mjs")).registerAacEncoder(); // Chrome on Linux has no AAC encoder
  onProgress(0.01, "Mixing the sound");
  const sound = await renderMix(project, { onProgress: (v) => onProgress(0.01 + v * 0.05, "Mixing the sound") });
  stop();

  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d", { alpha: false });
  const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: "in-memory" }), target: new MB.BufferTarget() });
  const video = new MB.CanvasSource(canvas, { codec, bitrate }), audio = new MB.AudioBufferSource({ codec: "aac", bitrate: 160000 });
  output.addVideoTrack(video, { frameRate: fps }); output.addAudioTrack(audio);
  await output.start();

  const readers = new Map(), held = new Map(), main = mainItems(project), videos = project.items.filter((i) => i.type === "video" && get(i.mediaId)?.video);
  let failed = null;
  const audioDone = audio.add(sound).then(() => audio.close()).catch((e) => { failed = e; });
  try {
    for (let n = 0; n < frames; n++) {
      stop(); if (failed) throw failed;
      const t = n / fps + 0.0005;
      for (const item of videos) {
        const nextMain = item.track === "main" ? main[main.indexOf(item) + 1] : null, until = endOf(item) + (nextMain && nextMain.trans !== "none" ? nextMain.transDur : 0);
        if (t >= item.start && t < endOf(item)) {
          if (!readers.has(item.id)) readers.set(item.id, new ItemFrames(item, fps, n, Math.ceil(item.dur * fps) + 2));
          held.set(item.id, await readers.get(item.id).at(n));
        } else if (t >= until && readers.has(item.id)) { readers.get(item.id).close(); readers.delete(item.id); held.delete(item.id); }
      }
      drawFrame(g, project, t, W, H, (item, at) => {
        const m = get(item.mediaId); if (!m) return null;
        if (item.type === "image") return m.frames ? { src: gifFrame(m, (at - item.start) * item.speed), w: m.meta.w, h: m.meta.h } : { src: m.img, w: m.meta.w, h: m.meta.h };
        const c = held.get(item.id); return c ? { src: c, w: c.width, h: c.height } : null;
      });
      await video.add(n / fps, 1 / fps);
      if (n % 6 === 0) { onProgress(0.06 + 0.92 * (n / frames), `Frame ${n + 1} of ${frames}`); await breathe(); }
    }
    video.close(); await audioDone; if (failed) throw failed;
    onProgress(0.99, "Packing the file");
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => {}); throw e; } finally { for (const r of readers.values()) r.close(); }
  onProgress(1, "Done");
  return { blob: new Blob([output.target.buffer], { type: "video/mp4" }), width: W, height: H, codec };
}

/** The current frame as a picture, for thumbnails. */
export async function coverBlob(source) { return new Promise((ok) => source.toBlob(ok, "image/png")); }

/** Holds one frame of a video still for a moment (freeze frame). Returns the new image's media entry. */
export async function freezeMedia(item, t) {
  const { grabFrame } = await import("./media.js");
  const m = get(item.mediaId), canvas = await grabFrame(m, item.in + (t - item.start) * item.speed);
  const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: "image/png" }) : await coverBlob(canvas);
  return addFile(blob, { kind: "image", name: `Freeze of ${m.meta.name}` });
}
export const safeName = (s) => (s || "clipzer-short").replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-").slice(0, 60).toLowerCase() || "clipzer-short";
export const isExporting = () => !!app.exporting;
