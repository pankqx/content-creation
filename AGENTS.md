# AGENTS.md: Clipzer — free shorts maker (browser editor + laptop clipper)

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. People can read it too.

## What this is
Two apps. **Clipzer Studio** (`studio/`) is a full video editor and script-to-short maker that runs in the browser with no server. **Clipzer for laptop** (`app/`, `web/`) turns one long video into captioned vertical shorts on an Ubuntu laptop: scores moments on seven signals, explains each pick, renders shorts.

## Stack
- Studio: plain HTML, CSS and JavaScript modules, no build step. Mediabunny (`studio/vendor/`) reads and writes video.
- Laptop: Python (`app/`), a web UI (`web/`), desktop launcher (`desktop/`).

## Run it
```bash
pip install -r requirements.txt
./run.sh                                            # laptop app, with the studio at /studio
python3 -m http.server 8080 --directory studio      # studio only
python tests/link_test.py                           # YouTube link test, no internet needed
node tests/studio_test.mjs                          # studio test (needs Chrome, ffprobe, playwright-core)
```

## Deploy
The laptop app runs locally. The studio is on GitHub Pages: `.github/workflows/pages.yml` copies `studio/` to the `gh-pages` branch on every push to `main`. Never edit `gh-pages` by hand.

## Layout
- `app/`: app module / source
- `assets/`: images, fonts and other assets
- `desktop/`: desktop launcher
- `tests/`: automated tests
- `web/`: laptop web UI
- `studio/`: browser editor. `js/model.js` project and undo, `js/draw.js` draws one frame (preview and export share it), `js/player.js` preview, `js/export.js` MP4, `js/auto.js` automation, `js/react.js` reaction videos and YouTube moments, `js/panels.js` and `js/inspector.js` interface

## Project rules
- Zero budget: no paid APIs. Keep it working offline on a laptop without a GPU.
- Linked videos are only downloaded after the person says why they may use them (`/api/part`). Don't remove that check or add a way around it.
- The studio never uploads the user's files. Keep it that way.
- No other people's memes, characters, songs or logos in the repo: stickers, sounds and music are made by code.
- Keep the look: black room, wireframe globe, grid paper, big italic Archivo, one blue (`#2f5bff`).

## Owner rules (same in every one of Pankaj's repos)

### Git identity: hard rule
- Author every commit as the owner only:
  ```bash
  git config user.name "pankqx"
  git config user.email "pankqx@gmail.com"
  ```
- Never commit with `17rhytms@gmail.com` or any other email.
- No `Co-Authored-By` lines, no "Generated with ..." lines, no AI or tool names and no session links in commit messages, PR titles or PR descriptions.
- Small commits with plain messages that say what changed. Never push a broken build to `main`.

### Safety
- Never commit secrets: `.env` files, API keys, tokens, service-role keys, passwords. Keep `.env.example` (if any) up to date with the names only.
- Do not commit `node_modules/`, build output, caches or editor junk.
- Do not add a dependency without saying what it does and why it is needed.

### Working with Pankaj
- Pankaj rebuilds and extends these projects himself with his private build guides. When he asks how something works or asks for help with a step, explain it in plain English and give a hint first. Write the full solution only when he asks for it.
- Prefer readable code over clever code. Add a short comment where the reason is not obvious.
- Update the README when setup or behaviour changes.
