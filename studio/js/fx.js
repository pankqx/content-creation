// Colour, effects and green screen, done on the graphics card with one small shader.
// apply() takes a picture (video frame, image, canvas) and returns a canvas with the look applied.
import { LOOK0 } from "./model.js";

export const LOOKS = {
  none: { label: "None", v: {} },
  vivid: { label: "Vivid", v: { sat: 0.35, contrast: 0.14, bright: 0.03 } },
  film: { label: "Film", v: { fade: 0.35, contrast: 0.08, sat: -0.12, grain: 0.35, temp: 0.12, vignette: 0.25 } },
  noir: { label: "Noir", v: { sat: -1, contrast: 0.35, vignette: 0.5, grain: 0.25 } },
  warm: { label: "Golden", v: { temp: 0.45, bright: 0.04, sat: 0.1 } },
  cold: { label: "Cold", v: { temp: -0.45, contrast: 0.1 } },
  dream: { label: "Dream", v: { blur: 0.12, bright: 0.1, fade: 0.25, sat: 0.1 } },
  sad: { label: "Sad zoom", v: { sat: -0.9, vignette: 0.6, temp: -0.2, grain: 0.15 } },
  fried: { label: "Deep fried", v: { contrast: 0.95, sat: 1, poster: 0.55, grain: 0.7, temp: 0.25, bright: 0.05 } },
  vhs: { label: "VHS", v: { split: 0.5, scan: 0.6, grain: 0.5, fade: 0.2, wave: 0.25, sat: 0.15 } },
  glitch: { label: "Glitch", v: { split: 1, wave: 0.8, scan: 0.25 } },
  pixel: { label: "Pixel", v: { pixel: 0.45, poster: 0.35, sat: 0.2 } },
  censor: { label: "Censor", v: { pixel: 0.9 } },
};
export const LOOK_LABELS = { bright: "Brightness", contrast: "Contrast", sat: "Saturation", temp: "Warmth", hue: "Hue", fade: "Fade", vignette: "Dark edges",
  grain: "Grain", blur: "Blur", split: "RGB split", pixel: "Pixelate", scan: "Scan lines", wave: "Wobble", poster: "Crunch" };
export const TWO_WAY = new Set(["bright", "contrast", "sat", "temp", "hue"]); // sliders that go below zero

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D tex; uniform vec4 crop; uniform vec2 size; uniform vec4 key; uniform float keyTol, time;
uniform float bright, contrast, sat, temp, hue, fade, vignette, grain, split, pixel, scan, wave, poster;
vec4 pick(vec2 p) { vec4 c = texture(tex, crop.xy + clamp(p, 0.0, 1.0) * crop.zw); return c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : c; }
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 chroma(vec3 c) { return vec2(-0.169 * c.r - 0.331 * c.g + 0.5 * c.b, 0.5 * c.r - 0.419 * c.g - 0.081 * c.b); }
void main() {
  vec2 p = v;
  if (wave > 0.0) {
    float band = floor(p.y * 24.0), tick = floor(time * 12.0);
    p.x += (rnd(vec2(band, tick)) - 0.5) * 0.09 * wave * step(0.72, rnd(vec2(band * 1.7, tick + 3.0)));
    p.x += sin(p.y * 40.0 + time * 6.0) * 0.0025 * wave;
  }
  if (pixel > 0.0) { float cells = mix(160.0, 14.0, sqrt(pixel)); vec2 g = vec2(cells, cells * size.y / size.x); p = (floor(p * g) + 0.5) / g; }
  vec4 c = pick(p);
  if (split > 0.0) { float d = 0.012 * split; c.r = pick(p + vec2(d, 0.0)).r; c.b = pick(p - vec2(d, 0.0)).b; }
  float a = c.a;
  if (key.a > 0.0) {
    float d = distance(chroma(c.rgb), chroma(key.rgb));
    a *= smoothstep(keyTol * 0.55, keyTol * 0.55 + 0.07, d);
    if (key.g > key.r && key.g > key.b) c.g = min(c.g, max(c.r, c.b) + 0.04);        // green spill on edges
    else if (key.b > key.r && key.b > key.g) c.b = min(c.b, max(c.r, c.g) + 0.04);
  }
  vec3 k = c.rgb;
  k += bright * 0.5;
  k = (k - 0.5) * (contrast >= 0.0 ? 1.0 + contrast * 1.8 : 1.0 + contrast * 0.8) + 0.5;
  float l = dot(k, vec3(0.2126, 0.7152, 0.0722));
  k = mix(vec3(l), k, 1.0 + sat * (sat > 0.0 ? 1.4 : 1.0));
  k += vec3(0.16, 0.03, -0.16) * temp;
  if (hue != 0.0) {
    float h = hue * 3.14159, cs = cos(h), sn = sin(h); vec3 w = vec3(0.57735);
    k = k * cs + cross(w, k) * sn + w * dot(w, k) * (1.0 - cs);
  }
  if (poster > 0.0) { float n = mix(24.0, 5.0, poster); k = mix(k, floor(k * n + 0.5) / n, 0.85); }
  k = mix(k, k * 0.78 + 0.14, fade);
  if (scan > 0.0) k *= 1.0 - scan * 0.28 * (0.5 + 0.5 * sin(v.y * size.y * 1.05));
  if (grain > 0.0) k += (rnd(floor(v * size / 1.6) + fract(time) * 91.0) - 0.5) * 0.3 * grain;
  k *= 1.0 - vignette * smoothstep(0.35, 0.95, distance(v, vec2(0.5)) * 1.25);
  o = vec4(clamp(k, 0.0, 1.0) * a, a);
}`;

let gl, prog, loc = {}, canvas, broken = false;
function boot() {
  canvas = document.createElement("canvas");
  gl = canvas.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) { broken = true; return; }
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(prog, "p"));
  gl.vertexAttribPointer(gl.getAttribLocation(prog, "p"), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (const name of ["crop", "size", "key", "keyTol", "time", ...Object.keys(LOOK0)]) loc[name] = gl.getUniformLocation(prog, name);
  canvas.addEventListener("webglcontextlost", () => { gl = null; });
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const isPlain = (look, key) => !key?.on && Object.keys(LOOK0).every((k) => k === "blur" || !look?.[k]);

/** `crop` is {l,t,r,b} as fractions of the source. Returns a canvas of w x h, valid until the next call. */
export function apply(source, look, key, crop, w, h, time) {
  if (!gl && !broken) boot();
  if (broken) return null;
  w = Math.max(2, Math.min(1920, Math.round(w))); h = Math.max(2, Math.min(1920, Math.round(h)));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.uniform4f(loc.crop, crop.l, crop.t, 1 - crop.l - crop.r, 1 - crop.t - crop.b);
  gl.uniform2f(loc.size, w, h);
  gl.uniform4f(loc.key, ...rgb(key?.color || "#00ff00"), key?.on ? 1 : 0);
  gl.uniform1f(loc.keyTol, key?.tol ?? 0.28);
  gl.uniform1f(loc.time, time % 600);
  for (const k of Object.keys(LOOK0)) if (loc[k]) gl.uniform1f(loc[k], look?.[k] || 0);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return canvas;
}

// Blur by shrinking and growing the picture: cheap, and works in every browser.
const small = document.createElement("canvas"), sg = small.getContext("2d");
export function blurInto(ctx, source, sx, sy, sw, sh, dx, dy, dw, dh, amount) {
  const f = Math.max(0.018, 0.34 * Math.pow(1 - amount, 3));
  small.width = Math.max(6, Math.round(dw * f)); small.height = Math.max(6, Math.round(dh * f));
  sg.imageSmoothingQuality = "high";
  sg.drawImage(source, sx, sy, sw, sh, 0, 0, small.width, small.height);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, small.width, small.height, dx, dy, dw, dh);
}
