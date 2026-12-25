// Draws one frame of the project at time t. Used by both the preview and the export, so they always match.
import { app, mainItems, endOf, mediaOf, clamp } from "./model.js";
import { apply, blurInto, isPlain } from "./fx.js";
import { STICKERS, SCENES } from "./stickers.js";
import { drawText, drawCaption } from "./text.js";

const out3 = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
const back = (p) => { p = clamp(p, 0, 1); return 1 + 2.4 * Math.pow(p - 1, 3) + 1.4 * Math.pow(p - 1, 2); };

export const MOVES = { none: "Still", in: "Slow zoom in", out: "Slow zoom out", left: "Drift left", right: "Drift right", punch: "Punch zoom", pulse: "Beat pulse", shake: "Shake", sad: "Long sad zoom", swing: "Swing", talk: "Talking", laugh: "Laughing", shock: "Shocked" };
export const ANIMS = { none: "None", fade: "Fade", pop: "Pop", up: "Slide up", down: "Slide down", left: "Slide from left", right: "Slide from right", zoom: "Zoom", spin: "Spin" };
export const TRANSITIONS = { none: "Cut", fade: "Crossfade", black: "Dip to black", flash: "Flash", slide: "Slide", push: "Push up", zoom: "Zoom through", wipe: "Wipe", spin: "Spin", circle: "Circle open" };

/** Movement over the life of a clip: scale, shift (in frame widths) and rotation. */
function moveAt(item, lt) {
  const p = clamp(lt / item.dur, 0, 1), m = { s: 1, x: 0, y: 0, r: 0 };
  switch (item.move) {
    case "in": m.s = 1 + 0.16 * p; break;
    case "out": m.s = 1.16 - 0.16 * p; break;
    case "left": m.s = 1.14; m.x = 0.05 - 0.1 * p; break;
    case "right": m.s = 1.14; m.x = -0.05 + 0.1 * p; break;
    case "punch": m.s = 1 + 0.4 * back(lt / 0.18); break;
    case "pulse": m.s = 1.02 + 0.07 * Math.pow(1 - ((lt * 2) % 1), 3); break;
    case "shake": m.s = 1.08; m.x = Math.sin(lt * 71) * 0.012 + Math.sin(lt * 37) * 0.008; m.y = Math.cos(lt * 59) * 0.012; m.r = Math.sin(lt * 43) * 0.012; break;
    case "sad": m.s = 1 + 0.65 * p; break;
    case "talk": m.y = -Math.abs(Math.sin(lt * 7.5)) * 0.009; m.r = Math.sin(lt * 3.1) * 0.02; break;
    case "laugh": m.y = -Math.abs(Math.sin(lt * 13)) * 0.02; m.r = Math.sin(lt * 13) * 0.045; break;
    case "shock": m.s = 1 + 0.3 * back(lt / 0.14) * Math.exp(-lt * 1.1); m.x = Math.sin(lt * 70) * 0.014 * Math.exp(-lt * 2.5); break;
    case "swing": m.s = 1.12; m.r = Math.sin(lt * 2.2) * 0.05; break;
  }
  return m;
}
function animAt(kind, p) { // p: 0 = hidden, 1 = in place
  const m = { s: 1, x: 0, y: 0, r: 0, a: 1 };
  if (p >= 1 || kind === "none" || !kind) return m;
  const e = out3(p);
  if (kind === "fade") m.a = p;
  if (kind === "pop") { m.s = Math.max(0.01, back(p)); m.a = clamp(p * 4, 0, 1); }
  if (kind === "up") { m.y = 0.25 * (1 - e); m.a = e; }
  if (kind === "down") { m.y = -0.25 * (1 - e); m.a = e; }
  if (kind === "left") { m.x = -0.7 * (1 - e); m.a = clamp(p * 3, 0, 1); }
  if (kind === "right") { m.x = 0.7 * (1 - e); m.a = clamp(p * 3, 0, 1); }
  if (kind === "zoom") { m.s = 2.2 - 1.2 * e; m.a = e; }
  if (kind === "spin") { m.r = -3 * (1 - e); m.s = Math.max(0.01, e); }
  return m;
}
function motion(item, lt) {
  const a = moveAt(item, lt), i = animAt(item.animIn, lt / 0.35), o = animAt(item.animOut, (item.dur - lt) / 0.35);
  return { s: a.s * i.s * o.s, x: a.x + i.x + o.x, y: a.y + i.y + o.y, r: a.r + i.r + o.r, a: i.a * o.a };
}

/** Size of the picture on the frame before its own scale. Overlays start at about half the frame. */
function fitSize(item, sw, sh, W, H) {
  const c = item.crop, cw = sw * (1 - c.l - c.r), ch = sh * (1 - c.t - c.b);
  const k = item.track === "main" ? (item.fit === "cover" ? Math.max(W / cw, H / ch) : Math.min(W / cw, H / ch)) : Math.min((W * 0.55) / cw, (H * 0.45) / ch);
  return [cw * k, ch * k];
}

/** Where an item sits on the stage: used to draw the selection box. Pixels of a W x H frame. */
export function boxOf(g, item, t, W, H) {
  let w, h;
  if (item.type === "caption") { const b = drawCaption(g, item, t, W, H, true); if (!b) return null; return { cx: item.x * W, cy: item.y * H, w: b.w, h: b.h, rot: 0 }; }
  if (item.type === "text") ({ w, h } = drawText(g, item, Math.max(0, t - item.start), W, true));
  else if (item.type === "sticker") { if (STICKERS[item.sticker]?.full) return { cx: W / 2, cy: H / 2, w: W, h: H, rot: 0, full: true }; w = h = W * 0.3; }
  else if (item.type === "scene") { [w, h] = item.track === "main" ? [W, H] : [W * 0.55, W * 0.55]; }
  else { const m = mediaOf(item); if (!m) return null; [w, h] = fitSize(item, m.w, m.h, W, H); }
  return { cx: item.x * W, cy: item.y * H, w: w * item.scale, h: h * item.scale, rot: (item.rot * Math.PI) / 180 };
}

function drawPicture(g, item, frame, lt, W, H, time) {
  const { src, w: sw, h: sh } = frame, c = item.crop, m = motion(item, lt), blur = item.look?.blur || 0;
  const [bw, bh] = fitSize(item, sw, sh, W, H), sx = c.l * sw, sy = c.t * sh, scw = sw * (1 - c.l - c.r), sch = sh * (1 - c.t - c.b);
  g.save();
  g.globalAlpha *= item.opacity * m.a;
  if (item.track === "main" && item.fit === "blur") {
    const k = Math.max(W / scw, H / sch) * 1.1;
    g.save(); blurInto(g, src, sx, sy, scw, sch, (W - scw * k) / 2, (H - sch * k) / 2, scw * k, sch * k, 0.7);
    g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(0, 0, W, H); g.restore();
  }
  g.translate((item.x + m.x) * W, item.y * H + m.y * W);
  g.rotate((item.rot * Math.PI) / 180 + m.r);
  g.scale(item.scale * m.s * (item.flip ? -1 : 1), item.scale * m.s);
  g.imageSmoothingQuality = "high";
  if (isPlain(item.look, item.key)) {
    if (blur) blurInto(g, src, sx, sy, scw, sch, -bw / 2, -bh / 2, bw, bh, blur); else g.drawImage(src, sx, sy, scw, sch, -bw / 2, -bh / 2, bw, bh);
  } else {
    const z = Math.min(2, Math.max(0.2, item.scale)), fx = apply(src, item.look, item.key, c, bw * z, bh * z, time);
    if (!fx) g.drawImage(src, sx, sy, scw, sch, -bw / 2, -bh / 2, bw, bh);
    else if (blur) blurInto(g, fx, 0, 0, fx.width, fx.height, -bw / 2, -bh / 2, bw, bh, blur);
    else g.drawImage(fx, -bw / 2, -bh / 2, bw, bh);
  }
  g.restore();
}

const sceneCanvas = document.createElement("canvas"), sceneG = sceneCanvas.getContext("2d");
function drawScene(g, item, lt, W, H, time) {
  const s = SCENES[item.scene] || SCENES.plain, m = motion(item, lt);
  if (item.track === "main" && isPlain(item.look) && !item.look?.blur) {
    g.save(); g.globalAlpha *= item.opacity * m.a; g.translate(W / 2 + m.x * W, H / 2 + m.y * W); g.rotate(m.r); g.scale(m.s, m.s); g.translate(-W / 2, -H / 2);
    s.draw(g, lt + (item.phase || 0), W, H, item.a || s.a, item.b || s.b); g.restore(); return;
  }
  const q = Math.min(2, Math.max(1, item.scale)), [w, h] = item.track === "main" ? [W, H] : [Math.round(W * 0.55 * q), Math.round(W * 0.55 * q)];
  sceneCanvas.width = w; sceneCanvas.height = h; s.draw(sceneG, lt + (item.phase || 0), w, h, item.a || s.a, item.b || s.b);
  drawPicture(g, { ...item, fit: "cover", crop: { l: 0, t: 0, r: 0, b: 0 } }, { src: sceneCanvas, w, h }, lt, W, H, time);
}

function drawSticker(g, item, lt, W, H) {
  const m = motion(item, lt), s = STICKERS[item.sticker], k = (W * 0.3) / 400;
  g.save(); g.globalAlpha *= item.opacity * m.a;
  if (s?.full) { s.draw(g, lt, item.color, item.dur, W, H); g.restore(); return; }
  g.translate((item.x + m.x) * W, item.y * H + m.y * W); g.rotate((item.rot * Math.PI) / 180 + m.r); g.scale(k * item.scale * m.s * (item.flip ? -1 : 1), k * item.scale * m.s);
  if (item.emoji) { g.font = '300px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000"; g.fillText(item.emoji, 0, 18); }
  else s?.draw(g, lt, item.color, item.dur, W, H);
  g.restore();
}

function drawItem(g, item, t, W, H, frameOf) {
  const lt = clamp(t - item.start, 0, item.dur);
  if (item.type === "scene") return drawScene(g, item, lt, W, H, t);
  if (item.type === "sticker") return drawSticker(g, item, lt, W, H);
  if (item.type === "caption") return drawCaption(g, item, t, W, H);
  if (item.type === "text") {
    const m = motion(item, lt);
    g.save(); g.globalAlpha *= item.opacity * m.a; g.translate((item.x + m.x) * W, item.y * H + m.y * W); g.rotate((item.rot * Math.PI) / 180 + m.r); g.scale(item.scale * m.s, item.scale * m.s);
    drawText(g, item, lt, W); g.restore(); return;
  }
  const frame = frameOf(item, t);
  if (frame) drawPicture(g, item, frame, lt, W, H, t);
}

/** Everything visible at t, back to front, plus the outgoing clip when a transition is running. */
export function visible(project, t) {
  const main = mainItems(project), i = main.findIndex((m) => t >= m.start && t < endOf(m));
  const cur = main[i] || null, prev = cur && i > 0 && cur.trans !== "none" && t - cur.start < cur.transDur ? main[i - 1] : null;
  const rest = (track) => project.items.filter((x) => x.track === track && t >= x.start && t < endOf(x));
  return { cur, prev, over: rest("over"), text: rest("text") };
}

/** frameOf(item, t) returns { src, w, h } for videos, pictures and GIFs, or null when nothing is ready. */
export function drawFrame(g, project, t, W, H, frameOf) {
  const v = visible(project, t);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.shadowBlur = 0;
  g.fillStyle = project.bg; g.fillRect(0, 0, W, H);
  if (v.cur) {
    if (!v.prev) drawItem(g, v.cur, t, W, H, frameOf);
    else {
      const p = clamp((t - v.cur.start) / v.cur.transDur, 0, 1), e = out3(p), tEnd = endOf(v.prev) - 0.001;
      const prev = () => drawItem(g, v.prev, tEnd, W, H, frameOf), cur = () => drawItem(g, v.cur, t, W, H, frameOf);
      const at = (fn, set) => { g.save(); set(); fn(); g.restore(); };
      const about = (s, r = 0) => { g.translate(W / 2, H / 2); g.rotate(r); g.scale(s, s); g.translate(-W / 2, -H / 2); };
      switch (v.cur.trans) {
        case "fade": prev(); at(cur, () => { g.globalAlpha = p; }); break;
        case "black": if (p < 0.5) prev(); else cur(); g.fillStyle = `rgba(0,0,0,${1 - Math.abs(p - 0.5) * 2})`; g.fillRect(0, 0, W, H); break;
        case "flash": cur(); g.fillStyle = `rgba(255,255,255,${Math.pow(1 - p, 1.6)})`; g.fillRect(0, 0, W, H); break;
        case "slide": at(prev, () => g.translate(-W * 0.3 * e, 0)); at(cur, () => { g.translate(W * (1 - e), 0); g.beginPath(); g.rect(0, 0, W, H); g.clip(); }); break;
        case "push": at(prev, () => g.translate(0, -H * e)); at(cur, () => { g.translate(0, H * (1 - e)); g.beginPath(); g.rect(0, 0, W, H); g.clip(); }); break;
        case "zoom": at(cur, () => about(0.6 + 0.4 * e)); at(prev, () => { about(1 + 1.6 * e); g.globalAlpha = 1 - e; }); break;
        case "wipe": prev(); at(cur, () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 1.3 * e, 0); g.lineTo(W * 1.3 * e - W * 0.3, H); g.lineTo(0, H); g.clip(); }); break;
        case "spin": if (p < 0.5) at(prev, () => about(1 + p, p * 2.4)); else at(cur, () => about(2 - p, (p - 1) * 2.4)); break;
        case "circle": prev(); at(cur, () => { g.beginPath(); g.arc(W / 2, H / 2, Math.hypot(W, H) * 0.55 * e, 0, 7); g.clip(); }); break;
        default: cur();
      }
    }
  }
  for (const item of v.over) drawItem(g, item, t, W, H, frameOf);
  for (const item of v.text) drawItem(g, item, t, W, H, frameOf);
}

/** The topmost item under a point of the stage (fractions of the frame). */
export function hit(g, t, fx, fy, W, H) {
  const v = visible(app.project, t), stack = [v.cur, ...v.over, ...v.text].filter(Boolean).reverse();
  for (const item of stack) {
    const b = boxOf(g, item, t, W, H);
    if (!b || (b.full && item !== v.cur)) continue;
    const dx = fx * W - b.cx, dy = fy * H - b.cy, x = dx * Math.cos(-b.rot) - dy * Math.sin(-b.rot), y = dx * Math.sin(-b.rot) + dy * Math.cos(-b.rot);
    if (Math.abs(x) <= b.w / 2 + W * 0.015 && Math.abs(y) <= b.h / 2 + W * 0.015) return item;
  }
  return null;
}
