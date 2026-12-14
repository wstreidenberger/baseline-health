# Contributing

- Node 22 (`.nvmrc`). `npm install`, `npm run build`, `npx playwright test --workers=1`.
- `node build/check.mjs` runs before every build and blocks real exports, keys and owner data.
- Never commit real health data, exports (`baseline-export*.json`), keystores, `.dev.vars` or `store/owner.json`.
- Source language for UI texts is German; translations live in `src/i18n/`.
- Small, focused pull requests with a test are easiest to review.
