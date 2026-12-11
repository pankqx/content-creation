# AGENTS.md: Clipzer — long video to captioned shorts, locally

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. People can read it too.

## What this is
Turns one long video into captioned vertical shorts on an Ubuntu laptop for free: scores moments on seven signals, explains each pick, renders shorts.

## Stack
Python (`app/`), a web UI (`web/`), desktop launcher (`desktop/`).

## Run it
```bash
pip install -r requirements.txt
./run.sh
```

## Deploy
Runs locally.

## Layout
- `app/`: app module / source
- `assets/`: images, fonts and other assets
- `desktop/`: desktop launcher
- `tests/`: automated tests
- `web/`: web UI

## Project rules
- Zero budget: no paid APIs. Keep it working offline on a laptop without a GPU.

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
