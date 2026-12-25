// Free AI tools that run on the user's own device: Whisper for captions, Kokoro for a voice-over, MODNet to cut a person out of a photo.
// The models download once from Hugging Face (about 80 to 250 MB) and then stay in the browser.
let worker, seq = 0;
const jobs = new Map();
function call(type, data, transfer, onProgress) {
  worker ||= Object.assign(new Worker(new URL("./speech-worker.js", import.meta.url), { type: "module" }), {
    onmessage: ({ data: d }) => { const j = jobs.get(d.id); if (!j) return; if (d.progress) j.onProgress?.(d.progress); else { jobs.delete(d.id); d.error ? j.fail(new Error(d.error)) : j.ok(d.result); } },
    onerror: () => { for (const j of jobs.values()) j.fail(new Error("The speech tool could not start. Check your internet connection for the first download.")); jobs.clear(); worker = null; },
  });
  const id = ++seq;
  return new Promise((ok, fail) => { jobs.set(id, { ok, fail, onProgress }); worker.postMessage({ id, type, ...data }, transfer); });
}

export const QUALITY = { tiny: "Fast, 75 MB download", base: "Better, 145 MB download", small: "Best for Indian languages, 480 MB" };
export const VOICES = { af_heart: "Heart · warm woman", af_bella: "Bella · lively woman", bf_emma: "Emma · British woman", am_michael: "Michael · calm man", am_puck: "Puck · upbeat man", bm_george: "George · British man", am_fenrir: "Fenrir · deep man" };

/** samples: mono 16 kHz. Returns [{ w, s, e }] with times in seconds. */
export const transcribe = (samples, { quality = "base", language = "" }, onProgress) => call("listen", { samples, quality, language }, [samples.buffer], onProgress);
/** Returns { samples, rate } for one sentence. English only. */
export const speak = (text, voice, speed, onProgress) => call("speak", { text, voice, speed }, [], onProgress);
/** Returns the photo as a PNG blob with everything except the person see-through. */
export const cutOut = (blob, onProgress) => call("cut", { blob }, [], onProgress);
