// Editing directly on the picture: tap to select, drag to move, pull the corner to resize, the top handle to turn.
import { app, on, select, selected, checkpoint, touch, clamp } from "./model.js";
import { boxOf, hit } from "./draw.js";
import { context, pause } from "./player.js";

let wrap, canvas, box, act = null;
export function init(frame, view) {
  wrap = frame; canvas = view;
  box = document.createElement("div"); box.className = "sel-box"; box.hidden = true;
  box.innerHTML = `<i data-h="size"></i><i data-h="size"></i><i data-h="size"></i><i data-h="size"></i><i data-h="turn"></i>`; wrap.append(box);
  const guides = document.createElement("div"); guides.className = "guides"; guides.innerHTML = "<u></u><s></s>"; wrap.append(guides);
  wrap.addEventListener("pointerdown", down); wrap.addEventListener("pointermove", move); wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
  wrap.addEventListener("dblclick", () => { if (["text", "caption"].includes(selected()?.type)) document.dispatchEvent(new CustomEvent("edit-text")); });
  on("drawn", place); on("select", place);
}
const frac = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };

function place() {
  const item = selected(), g = context(), seen = item && item.track !== "audio" && !app.playing && app.t >= item.start - 0.001 && app.t <= item.start + item.dur + 0.001;
  const b = seen ? boxOf(g, item, app.t, canvas.width, canvas.height) : null;
  box.hidden = !b; if (!b) return;
  const k = canvas.clientWidth / canvas.width;
  box.classList.toggle("fixed", !!b.full || item.type === "caption");
  Object.assign(box.style, { width: `${b.w * k}px`, height: `${b.h * k}px`, transform: `translate(${(b.cx - b.w / 2) * k}px, ${(b.cy - b.h / 2) * k}px) rotate(${b.rot}rad)` });
}

function down(e) {
  if (e.button) return;
  const [x, y] = frac(e), h = e.target.dataset?.h;
  let item = selected();
  if (!h) { const under = hit(context(), app.t, x, y, canvas.width, canvas.height); if (!under) { select(null); return; } if (under !== item) { select(under.id); item = under; } }
  if (!item || !("x" in item) || item.sticker && box.classList.contains("fixed")) return;
  pause(); wrap.setPointerCapture(e.pointerId);
  const dx = (x - item.x) * canvas.width, dy = (y - item.y) * canvas.height;
  act = { h: h || "move", item, x, y, from: { x: item.x, y: item.y, scale: item.scale, rot: item.rot }, dist: Math.hypot(dx, dy) || 1, ang: Math.atan2(dy, dx), moved: false };
}
function move(e) {
  if (!act) return;
  const [x, y] = frac(e), { item, from } = act;
  if (!act.moved) { if (Math.hypot(x - act.x, y - act.y) * canvas.clientWidth < 3) return; act.moved = true; checkpoint(); }
  if (act.h === "move") {
    let nx = from.x + x - act.x, ny = from.y + y - act.y;
    const cx = Math.abs(nx - 0.5) < 0.014, cy = Math.abs(ny - 0.5) < 0.01; if (cx) nx = 0.5; if (cy) ny = 0.5;
    wrap.classList.toggle("gx", cx); wrap.classList.toggle("gy", cy);
    item.x = clamp(nx, -0.5, 1.5); item.y = clamp(ny, -0.5, 1.5);
  } else {
    const dx = (x - item.x) * canvas.width, dy = (y - item.y) * canvas.height;
    if (act.h === "size") item.scale = clamp((from.scale * Math.hypot(dx, dy)) / act.dist, 0.05, 12);
    else { let r = from.rot + ((Math.atan2(dy, dx) - act.ang) * 180) / Math.PI; r = ((r + 540) % 360) - 180; for (const s of [-90, 0, 90, 180, -180]) if (Math.abs(r - s) < 4) r = s; item.rot = Math.round(r * 10) / 10; }
  }
  touch();
}
function up() { act = null; wrap.classList.remove("gx", "gy"); }
