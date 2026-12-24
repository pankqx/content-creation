// Export, save, share, and the last steps before YouTube.
import { app, duration, saveNow, ASPECTS } from "./model.js";
import { h, btn, dialog, working, save, copy, toast } from "./ui.js";
import { exportVideo, coverBlob, safeName } from "./export.js";
import { fullDescription, suggestPost } from "./publish.js";
import { pause } from "./player.js";

export function openExport() {
  if (!duration()) return toast("Put something on the timeline first.");
  pause();
  const o = { size: 1080, fps: 30 }, choose = (key, opts) => { const row = h(".seg", { role: "radiogroup" }, Object.entries(opts).map(([v, t]) => h("button", { type: "button", role: "radio", "aria-checked": String(+v === o[key]), onclick: (e) => { o[key] = +v; [...row.children].forEach((b) => b.setAttribute("aria-checked", String(b === e.currentTarget))); } }, t))); return row; };
  const mins = duration();
  const d = dialog("Export", h("p.lbl", "Quality"), choose("size", { 720: "720p, quicker", 1080: "1080p, best" }), h("p.lbl", "Smoothness"), choose("fps", { 30: "30 fps", 60: "60 fps" }),
    h("p.hint", `${mins.toFixed(1)} seconds · ${app.project.aspect}. Made on this device, no watermark. Keep this tab open until it's done.`), app.project.aspect === "9:16" && mins > 180 ? h("p.hint.warn", "Shorts can be 3 minutes at most. This one will post as a normal video.") : null,
    btn("Make the video", async () => { d.close(); await run(o); }, ".main"));
}

async function run(o) {
  let lock; try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not allowed, not needed */ }
  app.exporting = true;
  try {
    const started = performance.now();
    const r = await working("Making your video", (p, signal) => exportVideo(app.project, { ...o, signal, onProgress: p }), { cancel: true });
    finished(r, (performance.now() - started) / 1000);
  } catch (e) { if (e.name === "AbortError") toast("Export cancelled."); else { console.error(e); toast(e.message || "The export failed."); } } finally { app.exporting = false; lock?.release?.(); document.dispatchEvent(new CustomEvent("exported")); }
}

function finished(r, took) {
  const p = app.project, s = suggestPost(p); for (const k of ["title", "description", "tags"]) p.post[k] ||= s[k]; saveNow();
  const name = safeName(p.post.title || p.name), file = new File([r.blob], `${name}.mp4`, { type: "video/mp4" }), canShare = navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches;
  const vid = h("video", { src: URL.createObjectURL(r.blob), controls: true, playsInline: true, loop: true });
  const cover = async () => { const c = h("canvas", { width: vid.videoWidth, height: vid.videoHeight }); c.getContext("2d").drawImage(vid, 0, 0); save(await coverBlob(c), `${name}-cover.png`); };
  const step = (n, title, ...kids) => h("li", h("strong", title), kids);
  const d = dialog("Your video is ready", h(".ready", vid, h(".ready-side",
    h("p.hint", `${r.width} × ${r.height} · ${(r.blob.size / 1e6).toFixed(1)} MB · made in ${Math.round(took)} s`),
    h("ol.steps",
      step(1, canShare ? "Send it to the YouTube app" : "Save it", canShare ? btn("Share to YouTube", async () => { try { await navigator.share({ files: [file], title: p.post.title, text: p.post.title }); } catch { /* closed */ } }, ".main") : null, btn("Save the MP4", () => save(r.blob, `${name}.mp4`), canShare ? "" : ".main"), btn("Save this frame as cover", cover)),
      step(2, "Copy the words", btn("Copy title", () => copy(p.post.title, "Title")), btn("Copy description", () => copy(fullDescription(p), "Description"))),
      step(3, "Post it", h("a.btn", { href: "https://www.youtube.com/upload", target: "_blank", rel: "noopener" }, "Open YouTube upload"))))));
  d.el.classList.add("wide");
}
export const frameSize = () => ASPECTS[app.project.aspect];
