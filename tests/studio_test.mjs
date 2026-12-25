// Opens Clipzer Studio in Chrome, builds a short from a script, edits it, and exports a real MP4.
//   npm install --no-save playwright-core && node tests/studio_test.mjs
// Needs Chrome and ffprobe (part of ffmpeg). Set CHROME=/path/to/chrome if it isn't found.
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../studio");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf" };
const server = http.createServer((req, res) => {
  const file = path.join(root, path.normalize(decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html")));
  fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, { "content-type": types[path.extname(file)] || "application/octet-stream" }); res.end(err ? "" : data); });
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" });
const page = await browser.newPage(), errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let failed = 0;
const check = (name, ok, note = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name} ${note}`); if (!ok) failed++; };

try {
  await page.goto(url);
  await page.waitForFunction(() => window.clipzer);
  await page.click("#go-script");
  await page.fill("textarea.script", "TITLE: Test short\nThis line is the hook.\nThis line has money in it.\nWhat do you think?");
  await page.getByRole("button", { name: "Make my short" }).click();
  await page.waitForFunction(() => clipzer.app.project.items.some((i) => i.tag === "music"));
  const count = () => page.evaluate(() => clipzer.app.project.items.filter((i) => i.track === "main").length);
  check("a script becomes one scene per line", (await count()) === 3);

  await page.evaluate(() => { document.activeElement.blur(); clipzer.player.seek(1); });
  await page.keyboard.press("s");
  check("S splits the clip at the playhead", (await count()) === 4);
  await page.keyboard.press("Control+z");
  check("Ctrl+Z puts it back", (await count()) === 3);

  const out = path.join(os.tmpdir(), "clipzer-test.mp4");
  const b64 = await page.evaluate(async () => {
    const { blob } = await clipzer.exportVideo(clipzer.app.project, { size: 360, fps: 30 });
    return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.readAsDataURL(blob); });
  });
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  const info = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,duration", "-of", "json", out]));
  const video = info.streams.find((s) => s.codec_type === "video"), audio = info.streams.find((s) => s.codec_type === "audio");
  const length = await page.evaluate(() => clipzer.app.project.items.filter((i) => i.track === "main").reduce((m, i) => Math.max(m, i.start + i.dur), 0));
  check("the MP4 is upright and the right size", video.width === 360 && video.height === 640, `${video.codec_name} ${video.width}x${video.height}`);
  check("the MP4 has sound", !!audio, audio?.codec_name);
  check("the MP4 is as long as the timeline", Math.abs(video.duration - length) < 0.1, `${(+video.duration).toFixed(2)} s`);
  // A reaction: the clip just made becomes the video to comment on, once per layout.
  const react = await page.evaluate(async (data) => {
    const R = await import("./js/react.js"), M = await import("./js/media.js"), blob = await (await fetch(`data:video/mp4;base64,${data}`)).blob(), out = {};
    await clipzer.start(clipzer.newProject("Reaction"), "react");
    clipzer.panels.placeMedia((await M.addFile(blob, { kind: "video", name: "clip.mp4" })).meta);
    const end = () => clipzer.app.project.items.reduce((m, i) => Math.max(m, i.start + i.dur), 0); out.clip = end();
    Object.assign(R.reactOf(), { voice: "", rows: [{ t: 1.5, text: "Notice how short this first line is." }, { t: 4, text: "Haha, that is a good point!" }] });
    for (const layout of ["pause", "split", "corner"]) { R.reactOf().layout = layout; await R.buildReaction(); out[layout] = end(); }
    return out;
  }, b64);
  check("pausing to talk makes the video longer", react.pause > react.clip + 3, JSON.stringify(react));
  check("the other layouts start again from the clean clip, long enough for the last comment", react.split < react.clip + 2 && react.corner === react.split);
  check("no errors on the page", errors.length === 0, errors[0]);
} finally { await browser.close(); server.close(); }
process.exit(failed ? 1 : 0);
