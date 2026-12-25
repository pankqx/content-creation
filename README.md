# Clipzer

Make shorts for free: a full video editor in your browser, plus an app for your own laptop that clips long videos.

**Built, developed and owned by K S Pankaj.**

| | Clipzer Studio | Clipzer for laptop |
|---|---|---|
| What it is | Video editor and script-to-short maker | Turns one long video into captioned clips |
| Where it runs | Any laptop or Android phone with Chrome | Ubuntu, with Python and ffmpeg |
| Open it | <https://pankqx.github.io/content-creation/> | `./run.sh` |
| Code | `studio/` | `app/` and `web/` |

## Clipzer Studio

![Clipzer Studio: tools on the left, the short in the middle, settings on the right and the timeline below](assets/studio.png)

Everything happens on your own device. Videos are not uploaded, there is no account, no watermark and no server to pay for.

- **Edit:** trim, split, reorder, crop, speed with natural voice, freeze frame, picture-in-picture, green screen, undo and autosave.
- **Memes:** one-tap punch zoom, sad zoom, deep fry, freeze and scratch; 22 stickers, emoji, meme text layouts, 16 sound effects.
- **Looks:** 12 ready-made looks, 14 sliders, 9 transitions, animated text, 10 moving backgrounds.
- **Captions:** speech to text in the browser (Whisper), eight animated styles, SRT in and out. Captions follow the clip when you cut or move it.
- **Autopilot:** paste a script and get a finished short, or paste ten and get ten. Finds the liveliest parts of a long video. Cuts silences.
- **React:** your photo cut out as a sticker, your comments spoken by an AI voice, and three layouts (pause and talk, split screen, corner). A meter shows how much of the video is your own voice.
- **Sound:** music written by the app itself and an AI voice-over (Kokoro, English).
- **Post:** MP4 up to 1080p 60 fps, title, description, hashtags and credit lines ready to copy, and the share sheet on a phone.

### Good to know

- Exporting needs Chrome or Edge. Firefox and Safari can miss parts of it.
- Auto captions and the AI voice download a model from Hugging Face the first time (75 to 480 MB). After that they come from the browser's storage.
- Projects are saved in the browser. Clearing the site's data deletes them, so export what you want to keep.
- "Find the best moments" listens to loudness and pauses only. The laptop app also reads the words, so it picks better clips from talks and podcasts.
- Free pictures come from Openverse, limited to CC0, public domain and CC BY. The CC BY credit line is added to your description.
- YouTube links: the website plays the video and lets you mark moments (by time, or while it plays), but a website can't take a video out of YouTube. Opened from the laptop app (`./run.sh`, then <http://localhost:8000/studio/>), it reads the "most replayed" graph, lists the best moments and brings them in as vertical projects. It asks why you may use the video first: it is yours, the creator allows it, or it is Creative Commons.
- The app does not upload to YouTube by itself. YouTube keeps uploads from unaudited apps private, so you post the finished file.

### Run it yourself

It is plain HTML, CSS and JavaScript with no build step. Serve the `studio/` folder with any web server:

```bash
python3 -m http.server 8080 --directory studio
```

The website updates by itself: a push to `main` that touches `studio/` copies the folder to the `gh-pages` branch.

### Libraries it uses

- [Mediabunny](https://mediabunny.dev) and its AAC encoder (MPL-2.0, in `studio/vendor/`): read and write video files in the browser.
- [Transformers.js](https://github.com/huggingface/transformers.js) , [Kokoro](https://github.com/hexgrad/kokoro) and [MODNet](https://github.com/ZHKKKe/MODNet) (Apache-2.0, loaded only when used): captions, voice and cutting you out of a photo.
- Fonts: Archivo, Geist, Anton, Bangers, Bebas Neue, Poppins and Noto (SIL Open Font License).

## Clipzer for laptop

Turn one long video into a stack of captioned vertical shorts, on your own Ubuntu laptop. The **Open in Studio** button sends a finished clip to the editor above for memes, effects and music.

Clipzer listens to the whole video, scores every possible moment on seven signals, explains why it
picked each one, cuts the best into 9:16 (or 1:1, 4:5, 16:9), keeps the speaker's face in frame, burns
in word-by-word animated captions, and writes titles, descriptions and hashtags for each platform.

### Install on Ubuntu (one time)

```bash
git clone https://github.com/pankqx/content-creation.git
cd content-creation
./desktop/install.sh
```

The installer adds any missing system packages (ffmpeg, python3-venv, Noto fonts for Kannada and Hindi)
and puts **Clipzer** in your app menu and on the desktop. Open it like any other app: press the Super key
and type *Clipzer*. It opens in its own window and stops its server when you close the window. The
first start installs the Python packages, so give it a few minutes.

You can also run it from a terminal with `./run.sh` and open <http://localhost:8000>.

#### Use the GTX 1650

Speech-to-text runs on the GPU when the CUDA libraries are present, and falls back to the CPU otherwise:

```bash
.venv/bin/pip install nvidia-cublas-cu12 "nvidia-cudnn-cu12>=9,<10"
```

Video encoding uses the GPU encoder (NVENC) automatically when the Nvidia driver supports it. The chips at
the top of the app show what is active.

#### Optional: an AI judge and copywriter

Without one, Clipzer ranks clips with its built-in scorer and writes copy from templates. With one, the AI
re-reads the shortlist (30% of the final score), writes better titles, and writes per-platform copy.
Add either option to the `.env` file:

- **OpenRouter** (online, free models): put a key from <https://openrouter.ai/keys> in `OPENROUTER_API_KEY`.
- **Ollama** (fully offline): install from <https://ollama.com>, then run `ollama pull gemma3:4b`. On a
  4 GB GPU, `gemma3:4b` may be slow; `gemma3:1b` is lighter (set `OLLAMA_MODEL`).

### Features

- **Input:** paste a link (YouTube and the other sites yt-dlp supports). It is checked before download,
  showing the title, channel and length, or the reason it can't be imported. You can also drag in a file.
- **Seven-signal scoring:** hook, stands alone, pacing, novelty, emotion (including loud peaks and
  laughter-like bursts), visual energy (camera cuts) and match to your focus. Every score lists its evidence.
- **AI director:** pick the kind of video (podcast, founders and business, comedy, education, motivation,
  entertainment, gaming) and say what to look for, such as "money lessons" or "the funniest bits".
- **Six caption styles:** Bold Creator, Clean Minimal, Karaoke Fill, Gaming Energy, Podcast Lower Third and
  Cinematic. The fonts are bundled. Kannada and Hindi captions switch to Noto fonts automatically.
- **Framing:** follow the face, centre, blurred fill, or a manual crop position.
- **Editor:** trim on a loudness timeline with handles that snap to words, fix misheard caption words,
  change title, style, aspect and framing, cut long pauses, even out loudness, add fades and a corner
  watermark, then re-render. Download the MP4 or an SRT file.
- **Publish:** titles, descriptions, hashtags and a pinned comment for YouTube Shorts, Instagram Reels,
  X and LinkedIn, in six tones, each with a copy button.
- **Learns your taste:** the up and down arrows on a clip shift future scoring toward what you like.
- Projects are saved, can be cancelled while running, and can be reopened later.

## Check that it works

```bash
.venv/bin/python tests/smoke_test.py
```

This generates a test video and runs scoring, all six caption styles, every aspect ratio, pause
cutting and caption editing. It needs ffmpeg only.

For YouTube links ("most replayed" and bringing in a part, without internet): `python tests/link_test.py`

For the Studio, this opens it in Chrome, builds a short, edits it and checks the exported MP4:

```bash
npm install --no-save playwright-core
node tests/studio_test.mjs
```

## Which videos to clip

Clip videos you own, videos licensed for reuse, or videos from clipping campaigns that invite clips.
The app asks you to confirm this for every project. Re-uploading other people's videos without permission
can get a channel removed, and it does not qualify for YouTube ad revenue.

## Honest limits (laptop app)

- Scores estimate how well a moment stands alone. They are not view predictions.
- Face tracking uses OpenCV's classic detector: fast, but weaker on side profiles and dark scenes. The
  crop is set once per clip, so it doesn't follow someone walking across the frame.
- The editor preview shows the last render. Changes appear after **Render changes** finishes.
- Emoji can't be burned into video, so they stay in the publishing text.

## Project layout

```
app/main.py        web server, job queue, API
app/pipeline.py    generate (whole video) and render (one clip)
app/ingest.py      link checking and download (yt-dlp)
app/transcribe.py  speech to text with word timings (faster-whisper)
app/analyze.py     loudness, laughter-like bursts, camera cuts
app/highlights.py  seven-signal scoring, genres, AI pass, feedback
app/captions.py    caption styles, .ass and .srt
app/render.py      reframing, pause cutting, loudness, fades, encode
app/publish.py     per-platform titles, descriptions, hashtags
app/llm.py         OpenRouter or Ollama, with fallbacks
web/               the laptop interface (globe, stage, controls, editor)
studio/            the browser editor (js/draw.js draws a frame, js/export.js makes the MP4)
desktop/           Ubuntu installer and launcher
assets/fonts/      caption fonts (SIL Open Font License, see OFL.txt)
```

Feature ideas were inspired by the open-source HypeSift AI project (MIT). The code here is Clipzer's own.

© K S Pankaj. All rights reserved.
