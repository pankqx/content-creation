// Sound effects and background music, synthesised from scratch in the browser.
// They are original, so there is nothing for a copyright claim to match.
import { wavBlob } from "./media.js";

const RATE = 44100;
let noiseBuf;
function noise(ctx) {
  if (!noiseBuf) { noiseBuf = new AudioBuffer({ length: RATE * 2, sampleRate: RATE, numberOfChannels: 1 }); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; return n;
}
function env(ctx, t, peak, attack, decay, out) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out || ctx.destination); return g;
}
/** A single note that can slide from f0 to f1. */
function tone(ctx, { t = 0, f0, f1 = f0, type = "sine", peak = 0.5, attack = 0.005, decay = 0.3, out }) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
  o.connect(env(ctx, t, peak, attack, decay, out)); o.start(t); o.stop(t + attack + decay + 0.05); return o;
}
function hiss(ctx, { t = 0, type = "bandpass", f0, f1 = f0, q = 1, peak = 0.5, attack = 0.01, decay = 0.3, out }) {
  const n = noise(ctx), f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
  n.connect(f).connect(env(ctx, t, peak, attack, decay, out)); n.start(t, Math.random()); n.stop(t + attack + decay + 0.05);
}

export const SFX = {
  boom: { label: "Deep boom", dur: 1.9, go: (c) => { tone(c, { f0: 110, f1: 34, peak: 0.95, decay: 1.7 }); tone(c, { f0: 220, f1: 60, type: "triangle", peak: 0.4, decay: 0.7 }); hiss(c, { type: "lowpass", f0: 900, f1: 80, peak: 0.5, decay: 0.5 }); } },
  whoosh: { label: "Whoosh", dur: 0.55, go: (c) => hiss(c, { f0: 300, f1: 3800, q: 1.4, peak: 0.9, attack: 0.22, decay: 0.28 }) },
  pop: { label: "Pop", dur: 0.16, go: (c) => tone(c, { f0: 420, f1: 1100, peak: 0.8, decay: 0.09 }) },
  ding: { label: "Ding", dur: 1.3, go: (c) => { tone(c, { f0: 1568, peak: 0.45, decay: 1.2 }); tone(c, { f0: 3136, peak: 0.15, decay: 0.7 }); } },
  boing: { label: "Boing", dur: 0.8, go: (c) => { const o = tone(c, { f0: 150, f1: 420, type: "triangle", peak: 0.75, decay: 0.7 }), l = c.createOscillator(), g = c.createGain(); l.frequency.value = 17; g.gain.value = 70; l.connect(g).connect(o.frequency); l.start(); l.stop(0.8); } },
  buzzer: { label: "Wrong!", dur: 0.75, go: (c) => { for (const f of [116, 155]) tone(c, { f0: f, type: "sawtooth", peak: 0.38, attack: 0.01, decay: 0.68 }); } },
  correct: { label: "Correct!", dur: 0.7, go: (c) => { tone(c, { f0: 784, type: "triangle", peak: 0.5, decay: 0.16 }); tone(c, { t: 0.13, f0: 1175, type: "triangle", peak: 0.55, decay: 0.5 }); } },
  badum: { label: "Ba-dum-tss", dur: 1.7, go: (c) => { tone(c, { f0: 190, f1: 95, peak: 0.8, decay: 0.16 }); tone(c, { t: 0.17, f0: 150, f1: 70, peak: 0.85, decay: 0.2 }); hiss(c, { t: 0.42, type: "highpass", f0: 6500, peak: 0.6, decay: 1.1 }); tone(c, { t: 0.42, f0: 120, f1: 50, peak: 0.7, decay: 0.2 }); } },
  scratch: { label: "Record scratch", dur: 0.6, go: (c) => { hiss(c, { f0: 700, f1: 3400, q: 3.5, peak: 1, attack: 0.08, decay: 0.12 }); hiss(c, { t: 0.19, f0: 3600, f1: 380, q: 3.5, peak: 1, attack: 0.04, decay: 0.32 }); } },
  sad: { label: "Sad trombone", dur: 2.2, go: (c) => [311, 293, 277, 261].forEach((f, i) => { const f1 = i === 3 ? f * 0.86 : f; tone(c, { t: i * 0.36, f0: f, f1, type: "sawtooth", peak: 0.26, attack: 0.04, decay: i === 3 ? 1 : 0.3 }); tone(c, { t: i * 0.36, f0: f / 2, f1: f1 / 2, type: "triangle", peak: 0.4, attack: 0.04, decay: i === 3 ? 1 : 0.3 }); }) },
  riser: { label: "Riser", dur: 1.6, go: (c) => { hiss(c, { f0: 200, f1: 7000, q: 1.2, peak: 0.7, attack: 1.45, decay: 0.1 }); tone(c, { f0: 90, f1: 900, type: "sawtooth", peak: 0.16, attack: 1.45, decay: 0.1 }); } },
  hit: { label: "Punch", dur: 0.32, go: (c) => { hiss(c, { type: "lowpass", f0: 3200, f1: 200, peak: 1, attack: 0.002, decay: 0.12 }); tone(c, { f0: 170, f1: 48, peak: 0.95, decay: 0.24 }); } },
  shutter: { label: "Camera", dur: 0.3, go: (c) => { hiss(c, { type: "highpass", f0: 3000, peak: 0.6, attack: 0.002, decay: 0.04 }); hiss(c, { t: 0.09, type: "highpass", f0: 2200, peak: 0.5, attack: 0.002, decay: 0.07 }); } },
  coin: { label: "Coin", dur: 0.6, go: (c) => { tone(c, { f0: 988, type: "square", peak: 0.22, decay: 0.07 }); tone(c, { t: 0.08, f0: 1319, type: "square", peak: 0.22, decay: 0.45 }); } },
  tick: { label: "Clock tick", dur: 1, go: (c) => { hiss(c, { type: "highpass", f0: 4200, peak: 0.6, attack: 0.001, decay: 0.025 }); hiss(c, { t: 0.5, type: "highpass", f0: 2900, peak: 0.5, attack: 0.001, decay: 0.025 }); } },
  glitch: { label: "Glitch", dur: 0.5, go: (c) => { for (let i = 0; i < 9; i++) tone(c, { t: i * 0.05, f0: 200 + ((i * 977) % 2300), type: "square", peak: 0.22, attack: 0.001, decay: 0.035 }); } },
};

const master = (ctx) => { const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 6; comp.connect(ctx.destination); return comp; };
const cache = new Map();
export async function sfxBuffer(name) {
  if (!cache.has(name)) { const s = SFX[name], ctx = new OfflineAudioContext(1, Math.ceil(s.dur * RATE), RATE); s.go(ctx); cache.set(name, await ctx.startRendering()); }
  return cache.get(name);
}
export const sfxBlob = async (name) => wavBlob(await sfxBuffer(name));

// ---------------------------------------------------------------- music

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
export const MUSIC = {
  lofi: { label: "Lo-fi study", bpm: 78, swing: 0.12, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 59, 64], [55, 59, 62, 65]], kick: "x..x..x...x.....", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x.", pad: "triangle", padGain: 0.09, bass: 0.34, lead: 0.05, cut: 1500 },
  hype: { label: "Hype", bpm: 142, chords: [[45, 52, 57], [45, 52, 57], [48, 55, 60], [43, 50, 55]], kick: "x.....x...x.....", snare: "........x.......", hat: "x.xxx.x.x.xxx.xx", pad: "sawtooth", padGain: 0.045, bass: 0.6, lead: 0.07, cut: 2400 },
  suspense: { label: "Suspense", bpm: 92, chords: [[45, 48, 52], [45, 48, 53], [45, 48, 52], [44, 47, 52]], kick: "x.x.............", snare: "................", hat: "....x.......x...", pad: "sawtooth", padGain: 0.055, bass: 0.42, lead: 0.03, cut: 700 },
  happy: { label: "Happy bounce", bpm: 118, chords: [[60, 64, 67], [57, 60, 64], [65, 69, 72], [55, 59, 62]], kick: "x...x...x...x...", snare: "....x.......x...", hat: "..x...x...x...x.", pad: "square", padGain: 0.035, bass: 0.36, lead: 0.1, cut: 3200, stab: true },
  nursery: { label: "Kids playtime", bpm: 104, chords: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], kick: "x.......x.......", snare: "................", hat: "....x.......x...", pad: "sine", padGain: 0.09, bass: 0.26, lead: 0.2, cut: 5000, stab: true },
  epic: { label: "Cinematic", bpm: 84, chords: [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64]], kick: "x.......x.x.....", snare: "............x...", hat: "................", pad: "sawtooth", padGain: 0.06, bass: 0.5, lead: 0.05, cut: 1800 },
};

/** Writes a loop-based track of the asked length. The seed changes the melody. */
export async function musicBlob(style, seconds, seed = 1) {
  const m = MUSIC[style], ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), bus = master(ctx);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = m.cut; lp.connect(bus);
  const step = 60 / m.bpm / 4, bar = step * 16;
  let r = seed * 7919; const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const motif = Array.from({ length: 16 }, (_, i) => (rand() < (i % 4 === 0 ? 0.75 : 0.3) ? Math.floor(rand() * 5) : -1));
  for (let b = 0; b * bar < seconds; b++) {
    const chord = m.chords[b % m.chords.length], t0 = b * bar, full = b % 8 !== 7;
    if (m.stab) for (let k = 2; k < 16; k += 4) chord.forEach((n) => tone(ctx, { t: t0 + k * step, f0: hz(n), type: m.pad, peak: m.padGain, decay: 0.14, out: lp }));
    else chord.forEach((n, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = m.pad; o.frequency.value = hz(n); o.detune.value = (i - 1) * 6;
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(m.padGain, t0 + bar * 0.2); g.gain.setValueAtTime(m.padGain, t0 + bar * 0.8); g.gain.linearRampToValueAtTime(0.0001, t0 + bar * 1.05);
      o.connect(g).connect(lp); o.start(t0); o.stop(t0 + bar * 1.06); });
    for (let k = 0; k < 16; k++) {
      const t = t0 + k * step + (k % 2 ? (m.swing || 0) * step : 0);
      if (t >= seconds) break;
      if (m.kick[k] === "x") { tone(ctx, { t, f0: 150, f1: 42, peak: 0.75, decay: 0.24, out: bus }); tone(ctx, { t, f0: hz(chord[0] - 12), type: "triangle", peak: m.bass, attack: 0.01, decay: step * 3, out: bus }); }
      if (full && m.snare[k] === "x") { hiss(ctx, { t, f0: 1900, q: 0.7, peak: 0.42, attack: 0.002, decay: 0.15, out: bus }); tone(ctx, { t, f0: 210, f1: 140, peak: 0.2, decay: 0.09, out: bus }); }
      if (full && m.hat[k] === "x") hiss(ctx, { t, type: "highpass", f0: 7800, peak: k % 4 === 0 ? 0.11 : 0.07, attack: 0.001, decay: 0.035, out: bus });
      if (b % 4 !== 0 || b > 3) if (motif[k] >= 0) { const n = chord[motif[k] % chord.length] + 12 + (motif[k] > 3 ? 12 : 0); tone(ctx, { t, f0: hz(n), type: style === "nursery" ? "sine" : "triangle", peak: m.lead, decay: step * 2.4, out: lp }); }
    }
  }
  return wavBlob(await ctx.startRendering());
}
