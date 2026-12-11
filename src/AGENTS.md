# AGENTS.md - src/

Parent: ../AGENTS.md

Application source for the React frontend.

## Files

| File | Purpose |
| --- | --- |
| `main.tsx` | React entry point (mounts `App` in StrictMode) |
| `App.tsx` | App shell: BlockNote editor, document list state, autosave wiring, sidebar layout, theme state |
| `db.ts` | IndexedDB layer: `StoredDoc` type and `listDocs` / `getDoc` / `putDoc` / `deleteDoc` |
| `pwa.tsx` | Install, update and offline-ready notices via `virtual:pwa-register/react` |
| `index.css` | All styles: theme variables, layout, sidebar, responsive rules |
| `vite-env.d.ts` | Type references for Vite and the PWA virtual modules |

## Where to go

| Goal | File |
| --- | --- |
| Editor behavior, document switching, autosave, theme toggle | `App.tsx` |
| Persistence schema or queries | `db.ts` |
| Install/update prompts | `pwa.tsx` |
| Styling, breakpoints (720px, 420px) | `index.css` |
| PWA manifest and service worker config | `../vite.config.ts` - see `../technical.md` |

## Local rules

- Storage keys and the database name stay lowercase (`markfree:*`).
- The app shell is `100dvh`; the editor pane must remain the only scroll container.
- New subdirectories need their own `AGENTS.md`.
