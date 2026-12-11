# AGENTS.md - scripts/

Parent: ../AGENTS.md

Developer tooling that is not part of the shipped app.

## Files

| File | Purpose |
| --- | --- |
| `generate-icons.mjs` | Renders the MarkFree logo SVG to the PNG icons and favicon in `public/` using sharp |

## Where to go

- App code: `../src/`
- Icon output: `../public/`
- Manifest and PWA config: `../vite.config.ts`

## Local rules

- Run from the repo root with `npm run icons`.
- This script is the single source of truth for the logo geometry - change it here, not in the
  generated files.
