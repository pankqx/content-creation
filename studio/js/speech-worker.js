// Runs the speech models away from the page, so the editor never freezes.
const HF = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1", KOKORO = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const loaded = {};
const gpu = async () => { try { return !!(await navigator.gpu?.requestAdapter()); } catch { return false; } };

function watch(id, what) { // turns per-file download messages into one percentage
  const files = {};
  return (p) => { if (p.status === "progress" && p.total) { files[p.file] = [p.loaded, p.total]; const v = Object.values(files); self.postMessage({ id, progress: { step: `Downloading the ${what} (first time only)`, value: v.reduce((n, x) => n + x[0], 0) / v.reduce((n, x) => n + x[1], 0) } }); } };
}

async function listen({ id, samples, quality, language }) {
  const { pipeline } = await import(HF), key = `asr-${quality}`;
  if (!loaded[key]) {
    const progress_callback = watch(id, "caption model"), model = `onnx-community/whisper-${quality}_timestamped`;
    const load = (device) => pipeline("automatic-speech-recognition", model, { device, dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8", progress_callback });
    loaded[key] = (await gpu()) ? await load("webgpu").catch(() => load("wasm")) : await load("wasm");
  }
  // Long recordings go through in 28-second pieces, cut at the quietest nearby moment, so progress can be shown.
  const rate = 16000, words = []; let at = 0;
  while (at < samples.length) {
    let end = Math.min(samples.length, at + 28 * rate);
    if (end < samples.length) { let best = Infinity, cut = end; for (let p = end - 4 * rate; p < end; p += 800) { let e = 0; for (let i = p; i < p + 1600; i += 4) e += Math.abs(samples[i]); if (e < best) { best = e; cut = p + 800; } } end = cut; }
    self.postMessage({ id, progress: { step: "Listening to every word", value: at / samples.length } });
    const piece = samples.subarray(at, end); let loud = 0; for (let i = 0; i < piece.length; i += 16) loud = Math.max(loud, Math.abs(piece[i]));
    if (loud > 0.01) {
      const res = await loaded[key](piece, { return_timestamps: "word", ...(language ? { language } : {}), task: "transcribe" });
      for (const c of res.chunks || []) { const w = c.text.trim(); if (!w || /^[[(♪]/.test(w)) continue; const s = at / rate + c.timestamp[0]; words.push({ w, s, e: Math.max(s + 0.06, at / rate + (c.timestamp[1] ?? c.timestamp[0] + 0.3)) }); }
    }
    at = end;
  }
  return words;
}

async function speak({ id, text, voice, speed }) {
  if (!loaded.tts) {
    const { KokoroTTS } = await import(KOKORO);
    loaded.tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "wasm", progress_callback: watch(id, "voice") });
  }
  self.postMessage({ id, progress: { step: "Speaking the line", value: 0.95 } });
  const out = await loaded.tts.generate(text, { voice, speed });
  return { samples: out.audio, rate: out.sampling_rate };
}

async function cut({ id, blob }) {
  const { pipeline } = await import(HF);
  loaded.cut ||= await pipeline("background-removal", "Xenova/modnet", { dtype: "fp32", device: "wasm", progress_callback: watch(id, "photo cutter") });
  self.postMessage({ id, progress: { step: "Cutting you out of the photo", value: 0.95 } });
  const url = URL.createObjectURL(blob), out = await loaded.cut(url);
  URL.revokeObjectURL(url);
  return (Array.isArray(out) ? out[0] : out).toBlob("image/png");
}

self.onmessage = async ({ data }) => {
  try { self.postMessage({ id: data.id, result: await { listen, speak, cut }[data.type](data) }); }
  catch (e) { self.postMessage({ id: data.id, error: /fetch|network|import/i.test(String(e)) ? "The model could not be downloaded. Check your internet connection and try again." : String(e.message || e).slice(0, 200) }); }
};
