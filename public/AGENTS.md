# AGENTS.md - public/

Parent: ../AGENTS.md

Static assets served from the site root.

## Contents

| File | Purpose |
| --- | --- |
| `favicon.svg` | Browser favicon |
| `pwa-192x192.png`, `pwa-512x512.png` | PWA manifest icons |
| `pwa-maskable-512x512.png` | Maskable (adaptive) icon for Android |
| `apple-touch-icon.png` | iOS home-screen icon |

## Where to go

- To change the logo: edit the SVG definitions in `../scripts/generate-icons.mjs`, then run
  `npm run icons`.
- Manifest icon declarations: `../vite.config.ts`.

## Local rules

- These files are generated - do not hand-edit the PNGs or the favicon.
