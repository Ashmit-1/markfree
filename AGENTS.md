# AGENTS.md - MarkFree

MarkFree is a local-first, Notion-style markdown editor built with React, Vite, TypeScript and
BlockNote, shipped as an installable PWA. There is no backend: documents live in IndexedDB and
preferences in localStorage.

## Navigation

Every directory in this repo has an `AGENTS.md`. Read it before working in that directory - each
one routes you deeper into its subdirectories and files.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Typecheck + production build (also emits the PWA manifest and service worker) |
| `npm run preview` | Serve the production build - required to test the PWA/offline behavior |
| `npm run lint` | Run oxlint |
| `npm run icons` | Regenerate the app icons in `public/` |

There is no test suite. Verify changes with `npm run build` and `npm run lint`.

## Where to go

| Path | Go there when |
| --- | --- |
| `src/` | Working on any application code (editor, persistence, PWA prompts, styles) |
| `public/` | Changing static assets or the app icons |
| `scripts/` | Changing developer tooling |
| `technical.md` | You need architecture, data model or implementation details |
| `README.md` | You need the product overview |

## Conventions

- Use conventional commit messages (`feat:`, `fix:`, `docs:`, `chore:`).
- Persisted identifiers are lowercase on purpose: IndexedDB database `markfree`, localStorage keys
  `markfree:*`, npm package `markfree`. Do not rename them when changing display branding.
- Never edit or commit `dist/` or `node_modules/`; they are generated.
- Update `technical.md` when behavior or structure changes.

## Parent

None - this is the repository root.
