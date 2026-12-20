# MarkFree - Technical Documentation

This document covers how MarkFree is built: the stack, the architecture, the data model, and the moving parts behind the editor, the PWA, and the UI.

For the product introduction, see [README.md](README.md).

## 1. Overview

MarkFree is a client-only single-page application. There is no backend, no API, and no network dependency after the assets load. The browser is the entire runtime: editing happens in memory, documents persist in IndexedDB, preferences in localStorage, and a service worker makes the app shell available offline.

- **Source of truth for a document:** the active editor's block tree, serialized to JSON and saved to IndexedDB.
- **Source of truth for markdown:** the editor, via BlockNote's markdown exporter.
- **Deployment model:** static files. Any static host works; the service worker requires HTTPS (or localhost).

## 2. Stack

| Layer | Choice |
| --- | --- |
| UI framework | React 19 + React DOM |
| Editor | [BlockNote](https://www.blocknotejs.org/) (`@blocknote/core`, `@blocknote/react`, `@blocknote/mantine`) |
| Code highlighting | `@blocknote/code-block` (Shiki) |
| Build tool | Vite 8 with `@vitejs/plugin-react` |
| Language | TypeScript 7 |
| PWA | `vite-plugin-pwa` 2 (Workbox under the hood) |
| Linting | oxlint |
| Icon generation | sharp (dev dependency, used by `scripts/generate-icons.mjs`) |
| Styling | Plain CSS with custom properties, plus BlockNote's Mantine theme CSS |

No state-management library, no router, no CSS framework, no editor model written from scratch - BlockNote/ProseMirror does the heavy lifting.

Key dependencies as declared in `package.json`:

```json
"dependencies": {
  "@blocknote/code-block": "^0.57.1",
  "@blocknote/core": "^0.57.1",
  "@blocknote/mantine": "^0.57.1",
  "@blocknote/react": "^0.57.1",
  "react": "^19.3.1",
  "react-dom": "^19.3.1"
},
"devDependencies": {
  "typescript": "~7.0.2",
  "vite": "^8.4.0",
  "vite-plugin-pwa": "^2.0.0",
  "oxlint": "^1.94.0",
  "sharp": "..."
}
```

## 3. Project structure

```
.
├── index.html            app shell, meta tags, pre-paint theme script
├── vite.config.ts        Vite + PWA (manifest, service worker) config
├── AGENTS.md             agent navigation entry point (one per directory)
├── public/               generated favicon and PWA icons (PNG + SVG)
├── scripts/
│   └── generate-icons.mjs  renders the logo SVG to the icons in public/
├── src/
│   ├── main.tsx          React entry point (StrictMode)
│   ├── App.tsx           app shell, document state, autosave, layout, theming
│   ├── db.ts             IndexedDB access layer
│   ├── pwa.tsx           install / update / offline-ready prompts
│   ├── index.css         all application styles and theme variables
│   └── vite-env.d.ts     Vite and PWA virtual-module types
├── README.md
├── technical.md
└── LICENSE
```

Every directory carries an `AGENTS.md` that describes its contents and routes to the next
directory, so an agent (or a new contributor) can navigate the repo top-down.

## 4. Editor

The editor is a BlockNote instance created with `useCreateBlockNote()` and rendered with `<BlockNoteView editor={editor} theme={theme} onChange={...} />` from `@blocknote/mantine`.

What BlockNote provides out of the box:

- Block-based, Notion-style editing (headings, lists, checklists, tables, code blocks, quotes, images, etc.)
- The `/` slash menu and the inline formatting toolbar
- Drag handles for reordering blocks
- Nested blocks and keyboard shortcuts
- A ProseMirror (TipTap-based) document model

Markdown conversion uses BlockNote's exporter:

```ts
const markdown = editor.blocksToMarkdownLossy(editor.document);
```

The toolbar's copy button writes the same markdown to the clipboard (showing a checkmark for 1.5s), while **Export .md** downloads it as a file. Both are wired in `src/App.tsx`.

The "lossy" qualifier matters: markdown cannot represent every editor construct (for example custom text colors or editor-only block types), so those are approximated or dropped on export. Standard structures - headings, lists, tables, code, links - round-trip well.

### Syntax highlighting

Code blocks are highlighted with Shiki through `@blocknote/code-block`:

- `src/App.tsx` builds a custom schema with `createCodeBlockSpec(codeBlockOptions)`, which adds the language picker (47 languages) to code blocks.
- The picker stays visible at low opacity instead of appearing only on hover, so the language is always discoverable.
- New code blocks inherit the last language the user picked (persisted in `localStorage`), so writing Python repeatedly doesn't require reselecting it.
- `syntaxHighlighter` is registered as an editor extension; it lazily creates the Shiki highlighter on first use.
- Language grammars are split into separate chunks by the bundler, so they load on demand rather than up front.
- Code blocks keep BlockNote's dark code surface in both themes, matched by the GitHub dark token palette.

Switching documents replaces the whole block tree:

```ts
editor.replaceBlocks(editor.document, storedBlocks);
```

Markdown import is not implemented, although BlockNote exposes `editor.tryParseMarkdownToBlocks(markdown)` for when it is.

## 5. Persistence

### IndexedDB

Handled by `src/db.ts`, using the raw IndexedDB API with small promise wrappers (no `idb` dependency).

- Database: `markfree` (version 1)
- Object store: `documents`, `keyPath: "id"`, with an index on `updatedAt`
- Record shape:

```ts
interface StoredDoc {
  id: string;
  title: string;
  blocks: unknown[];   // BlockNote block JSON
  updatedAt: number;   // epoch ms
}
```

API surface:

```ts
listDocs(): Promise<StoredDoc[]>       // sorted by updatedAt desc
getDoc(id): Promise<StoredDoc | undefined>
putDoc(doc): Promise<IDBValidKey>
deleteDoc(id): Promise<undefined>
```

The connection is opened lazily and cached in a module-level promise. Reads/writes await transaction completion, not just the request, so a resolved promise means the data is durable.

### Autosave

- Debounced **800 ms** after the last edit (`onChange` from `BlockNoteView`), not on every keystroke.
- Immediate flush on `visibilitychange` when the tab becomes hidden.
- Immediate flush on `Cmd/Ctrl+S` (the browser save dialog is suppressed).
- Saved before switching or creating documents and before a PWA update reloads the page; deleting a document cancels any pending save.
- A pending timer is cancelled before deleting a document so a late save cannot resurrect it.

### Document titles

Titles are derived from the first non-empty line of the exported markdown, with heading/list/quote markers stripped and the result truncated to 60 characters. The same helper names the exported `.md` file (slugified).

### Preferences (localStorage)

| Key | Contents |
| --- | --- |
| `markfree:theme` | `"light"` or `"dark"` |
| `markfree:sidebar` | JSON `{ open: boolean, width: number }` |
| `markfree:install-dismissed` | `"1"` once the install pill is dismissed |
| `markfree:ios-hint-dismissed` | `"1"` once the iOS install hint is dismissed |
| `markfree:last-code-language` | Last language picked in a code block |

### Failure handling

If IndexedDB is unavailable (for example a locked-down private mode), the app logs the error and continues with an in-memory document, so editing and markdown export still work - only persistence is lost.

## 6. Layout and responsiveness

- The app shell is `100dvh` with `overflow: hidden`; only the editor pane scrolls internally, so the page never grows as you type (code-editor behavior).
- Editor content is capped at a readable `900px` column and centered.
- **Sidebar:** resizable 200-420px by dragging a pointer-event handle (or arrow keys when focused), collapsible from the toolbar, and persisted. Default width is 260px.
- **Mobile (≤720px):** the sidebar becomes a fixed overlay drawer with a backdrop; the resizer is hidden; the toolbar compacts. At ≤420px the toolbar title is hidden.
- Safe-area insets (`env(safe-area-inset-*)`) are respected for installed-app status bars and the bottom notices.
- No CSS framework: everything lives in `src/index.css` as plain CSS with custom properties.

## 7. Theming

- The active theme is stored on `<html data-theme="light|dark">`.
- Two palettes of CSS custom properties (`--bg`, `--text`, `--border`, etc.) defined in `index.css`.
- A tiny inline script in `index.html` applies the saved (or system) theme before React renders, avoiding a flash of the wrong theme.
- BlockNote is themed separately via its `theme` prop; `--bn-colors-editor-background` is overridden so the writing surface matches the app background in both themes.
- The `<meta name="theme-color">` tag is kept in sync with the active theme for mobile status bars.

## 8. PWA

Configured with `VitePWA` in `vite.config.ts`:

- `registerType: "prompt"` - a new service worker waits instead of silently taking over.
- `injectRegister: null` - registration is done by `useRegisterSW()` in `src/pwa.tsx` via `virtual:pwa-register/react`.
- Manifest: name/short name `MarkFree`, `display: "standalone"`, `start_url`/`scope` `/`, dark theme/background colors, 192/512 icons plus a maskable 512 icon, and an Apple touch icon.
- Workbox precaches the app shell (`**/*.{js,css,html,svg,png,ico,woff2}`, ~49 entries) with `navigateFallback: "index.html"` and `cleanupOutdatedCaches: true`.

### Install flow

- Listens for `beforeinstallprompt`, calls `preventDefault()`, stores the event, and shows a small dismissible pill: *"Install MarkFree for offline use."*
- Clicking **Install** calls `event.prompt()` and reads `userChoice`; `appinstalled` hides the UI permanently.
- If already running in standalone display mode, no prompt is shown.
- iOS Safari never fires `beforeinstallprompt`, so a one-time hint explains Share → Add to Home Screen instead.
- Dismissals are remembered in localStorage.

### Update flow

When `needRefresh` becomes true, a pill offers **Reload**. Before reloading, pending edits are flushed (`onBeforeUpdate` → `saveNow`), then `updateServiceWorker(true)` activates the new worker and reloads.

### Offline

Once installed/precached, the entire app shell is served from the service worker cache. Documents are local anyway, so the app is fully usable offline.

**Note:** the service worker is only active in a production build (`npm run build && npm run preview`), not in `npm run dev`.

## 9. Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Vite dev server with HMR |
| `npm run build` | TypeScript project build (`tsc -b`) followed by the Vite production build (also emits the PWA manifest and service worker) |
| `npm run preview` | Serves the production build locally |
| `npm run lint` | oxlint |
| `npm run icons` | Renders the logo SVG to the PNG icons and favicon in `public/` (uses sharp) |

## 10. Browser support

Modern evergreen browsers (Chromium, Firefox, Safari). IndexedDB and service workers are available everywhere relevant; the custom install prompt is Chromium-only, with an iOS-specific hint. The editor relies on modern DOM APIs but has no exotic requirements.

## 11. Known limitations and next steps

- Markdown export is one-way; importing `.md` files is not implemented.
- Markdown export is lossy for editor-only styling.
- Undo history belongs to the editor instance, so it can cross document switches.
- Single-device storage by design; exporting is the way to move notes.
- Possible next steps: markdown import, PDF/HTML export, document search, and a richer multi-document management UI.
