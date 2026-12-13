# Contributing

Thanks for your interest in WiiM Music Bridge.

## Before you start

- Read `README.md` and `docs/architecture.md`.
- For non-trivial changes, open an issue first to discuss the approach.
- Do not commit secrets (`.env`, tokens, signed URLs).

## Development setup

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm ci
cp .env.example .env   # add your YANDEX_MUSIC_TOKEN locally
npm start
```

## Checks before a PR

```bash
npm run typecheck
npm test
node --check src/main.mjs
```

Hardware-dependent changes: describe what you tested on a real WiiM device and what
you could not test. Do not claim hardware tests you did not run.

## Style

- Keep the Node.js + Python stack; the frontend is built to `frontend/dist`
  (`npm run build -w wiim-music-bridge-web`). Backend runtime dependencies: none.
- Add JSDoc to new functions and comments where the reason is not obvious.
- Prefer stable object IDs over list positions.
- Do not add dependencies without a documented reason.
- Keep changes small and focused; do not rewrite working components.

## Commits

Conventional-ish prefixes: `feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`.

## Code of Conduct

Participation is governed by `CODE_OF_CONDUCT.md`.
