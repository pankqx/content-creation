// Small building blocks for the interface: elements, sliders, switches, pop-ups.
import { change } from "./model.js";

export const $ = (s, r = document) => r.querySelector(s);
/** h("button.big", { onclick }, "Save") makes an element. */
export function h(tag, attrs, ...kids) {
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  const [name, ...cls] = tag.split("."), el = document.createElement(name || "div");
  if (cls.length) el.className = cls.join(" ");
  for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue; if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else if (k in el && !["list", "style", "form"].includes(k)) el[k] = v; else el.setAttribute(k, v === true ? "" : v); }
  el.append(...kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}

const ICONS = {
  media: "M4 5h16v14H4zM4 15l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.2h.01", text: "M5 7V5h14v2M12 5v14M9 19h6", captions: "M3 6h18v12H3zM7 13h4M13 13h4M7 10h2M11 10h6", memes: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 10h.01M16 10h.01M7.5 13.5a4.7 4.7 0 0 0 9 0z",
  sound: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z", looks: "M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18M12 8h7.5M12 12.5h9M12 17h7", auto: "M13 3 5 14h6l-1 7 8-11h-6z", post: "M12 16V4M7 9l5-5 5 5M4 16v4h16v-4",
  react: "M9 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM7 13h.01M11 13h.01M7 16a3 3 0 0 0 4 0M13 6V3h8v7h-4l-2 2v-2",
  play: "M7 4.5v15l12-7.5z", pause: "M8 5v14M16 5v14", undo: "M4 9h10a6 6 0 0 1 0 12H9M4 9l5-5M4 9l5 5", redo: "M20 9H10a6 6 0 0 0 0 12h5M20 9l-5-5M20 9l-5 5", split: "M12 3v18M8 8 4 12l4 4M16 8l4 4-4 4", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  crop: "M6 2v16h16M2 6h16v16", freeze: "M12 2v20M3.5 7l17 10M20.5 7l-17 10", left: "M20 5v14M16 12H4M9 7l-5 5 5 5", right: "M4 5v14M8 12h12M15 7l5 5-5 5", close: "M5 5l14 14M19 5 5 19", plus: "M12 5v14M5 12h14", minus: "M5 12h14", fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", edit: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4", back: "M15 5l-7 7 7 7",
};
export const icon = (n) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = `<path d="${ICONS[n]}"/>`; return s; };

/** Controls add a function here that re-reads their value after an undo or a drag on the stage. */
let refreshers = [];
const watch = (el, fn) => { refreshers.push({ el, fn }); fn(); };
export const refresh = () => { refreshers = refreshers.filter((r) => r.el.isConnected); refreshers.forEach((r) => r.fn()); };

export function slider(label, get, set, { min = 0, max = 1, step = 0.01, fmt = (v) => Math.round(v * 100), zero = null } = {}) {
  const out = h("output"), input = h("input", { type: "range", min, max, step, "aria-label": label });
  const paint = () => { const v = get(); if (document.activeElement !== input || +input.value !== v) input.value = v; out.textContent = fmt(v); input.style.setProperty("--p", `${((v - min) / (max - min)) * 100}%`); };
  input.addEventListener("input", () => { change(() => set(+input.value), `s-${label}`); paint(); });
  const row = h(".ctl", h(".ctl-head", h("span", label), out), input);
  if (zero !== null) { out.title = "Double-tap to reset"; row.addEventListener("dblclick", () => { change(() => set(zero)); input.blur(); paint(); }); }
  watch(row, paint);
  return row;
}
export function seg(label, options, get, set) {
  const row = h(".seg", { role: "radiogroup", "aria-label": label });
  for (const [v, text] of Object.entries(options)) row.append(h("button", { type: "button", role: "radio", "data-v": v, onclick: () => { change(() => set(v)); paint(); } }, text));
  const paint = () => { for (const b of row.children) b.setAttribute("aria-checked", String(b.dataset.v === String(get()))); };
  watch(row, paint);
  return h(".ctl", h(".ctl-head", h("span", label)), row);
}
export function pick(label, options, get, set) {
  const s = h("select", { "aria-label": label, onchange: () => change(() => set(s.value)) }, Object.entries(options).map(([v, t]) => h("option", { value: v }, t)));
  watch(s, () => { s.value = get(); });
  return h(".ctl.line", h("span", label), s);
}
export function toggle(label, get, set) {
  const i = h("input.switch", { type: "checkbox", "aria-label": label, onchange: () => change(() => set(i.checked)) });
  watch(i, () => { i.checked = get(); });
  return h("label.ctl.line", h("span", label), i);
}
export function color(label, get, set) {
  const i = h("input.color", { type: "color", "aria-label": label, oninput: () => change(() => set(i.value), `c-${label}`) });
  watch(i, () => { i.value = get(); });
  return h("label.ctl.line", h("span", label), i);
}
export const section = (title, ...kids) => h("section.sec", title && h("h3", title), kids);
export const btn = (text, onclick, cls = "") => h(`button.btn${cls}`, { type: "button", onclick }, text);
export const ibtn = (name, label, onclick, cls = "") => h(`button.ibtn${cls}`, { type: "button", title: label, "aria-label": label, onclick }, icon(name));

let toastTimer;
export function toast(msg, action) {
  const t = $("#toast"); t.replaceChildren(h("span", msg), action ? h("button", { onclick: () => { t.hidden = true; action.go(); } }, action.label) : "");
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 4200);
}

/** A pop-up window. Returns { close, body }. */
export function dialog(title, ...kids) {
  const d = h("dialog.dlg", { "aria-label": title }), close = () => { d.close(); d.remove(); };
  const body = h(".dlg-body", kids);
  d.append(h(".dlg-head", h("h2", title), ibtn("close", "Close", close)), body);
  d.addEventListener("cancel", (e) => { e.preventDefault(); if (!d.dataset.busy) close(); });
  document.body.append(d); d.showModal();
  return { close, body, el: d };
}

/** Shows progress for a longer job, with a cancel button when the job supports it. */
export async function working(title, job, { cancel = false } = {}) {
  const ctl = new AbortController(), pct = h("p.work-pct", "0%"), note = h("p.work-note", "Starting"), bar = h("i");
  const d = h("dialog.dlg.work", h("h2", title), pct, h(".work-bar", bar), note, cancel && btn("Cancel", () => { ctl.abort(); note.textContent = "Stopping"; }));
  d.addEventListener("cancel", (e) => e.preventDefault());
  document.body.append(d); d.showModal();
  const progress = (v, text) => { pct.textContent = `${Math.round(v * 100)}%`; bar.style.width = `${v * 100}%`; if (text) note.textContent = text; };
  try { return await job(progress, ctl.signal); } finally { d.close(); d.remove(); }
}
export function save(blob, name) { const a = h("a", { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
export async function copy(text, what) { try { await navigator.clipboard.writeText(text); toast(`${what} copied`); } catch { const d = dialog("Copy this", h("textarea", { value: text, rows: 10 })); d.body.firstChild.select(); } }
