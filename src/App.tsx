import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { useCreateBlockNote } from "@blocknote/react";
import {
  BlockNoteSchema,
  createCodeBlockSpec,
  defaultBlockSpecs,
} from "@blocknote/core";
import { codeBlockOptions, syntaxHighlighter } from "@blocknote/code-block";
import { BlockNoteView } from "@blocknote/mantine";
import type { PartialBlock } from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/mantine/style.css";
import { deleteDoc, getDoc, listDocs, putDoc, type StoredDoc } from "./db";
import { PwaPrompts } from "./pwa";

// Storage keys for persisted preferences.
const THEME_KEY = "markfree:theme";
const SIDEBAR_KEY = "markfree:sidebar";
const LAST_CODE_LANGUAGE_KEY = "markfree:last-code-language";
const SAVE_DELAY_MS = 800;
const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 420;
const DEFAULT_SIDEBAR_WIDTH = 260;
const MOBILE_QUERY = "(max-width: 720px)";
const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

type Theme = "light" | "dark";
type SaveStatus = "idle" | "saving" | "saved";

// Code blocks get a language picker and Shiki syntax highlighting.
const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    codeBlock: createCodeBlockSpec(codeBlockOptions),
  },
});

function newId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function makeDoc(blocks: unknown[] = []): StoredDoc {
  return { id: newId(), title: "Untitled", blocks, updatedAt: Date.now() };
}

function titleFromMarkdown(markdown: string): string {
  const line = markdown
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean) ?? "";
  const cleaned = line
    .replace(/^#{1,6}\s*/, "")
    .replace(/^>\s*/, "")
    .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
    .replace(/^[-*+]\s+/, "")
    .replace(/^\d+\.\s+/, "")
    .trim();
  return cleaned.slice(0, 60) || "Untitled";
}

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return slug || "notes";
}

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** Last code language the user picked, so new code blocks start with it. */
function readLastCodeLanguage(): string {
  try {
    const saved = localStorage.getItem(LAST_CODE_LANGUAGE_KEY);
    if (saved && saved in codeBlockOptions.supportedLanguages) return saved;
  } catch {
    // ignore
  }
  return codeBlockOptions.defaultLanguage;
}

function isMobile(): boolean {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function clampSidebarWidth(width: number): number {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, width));
}

function readSidebar(): { open: boolean; width: number } {
  const mobile = isMobile();
  try {
    const raw = localStorage.getItem(SIDEBAR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { open?: unknown; width?: unknown };
      return {
        open: mobile ? false : parsed.open !== false,
        width: clampSidebarWidth(
          typeof parsed.width === "number" ? parsed.width : DEFAULT_SIDEBAR_WIDTH,
        ),
      };
    }
  } catch {
    // ignore
  }
  return { open: !mobile, width: DEFAULT_SIDEBAR_WIDTH };
}

export default function App() {
  const editor = useCreateBlockNote({
    schema,
    extensions: [syntaxHighlighter],
  });

  const [docs, setDocs] = useState<StoredDoc[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [copied, setCopied] = useState(false);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const initialSidebar = useMemo(() => readSidebar(), []);
  const [sidebarOpen, setSidebarOpen] = useState(initialSidebar.open);
  const [sidebarWidth, setSidebarWidth] = useState(initialSidebar.width);

  const activeIdRef = useRef<string | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const copiedTimer = useRef<number | undefined>(undefined);
  const lastCodeLanguageRef = useRef(readLastCodeLanguage());
  const loadedBlockIdsRef = useRef<Set<string>>(new Set());
  const initRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#17181c" : "#ffffff");
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SIDEBAR_KEY,
        JSON.stringify({ open: sidebarOpen, width: sidebarWidth }),
      );
    } catch {
      // ignore
    }
  }, [sidebarOpen, sidebarWidth]);

  // Close the drawer when the layout switches to mobile.
  useEffect(() => {
    const query = window.matchMedia(MOBILE_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setSidebarOpen(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const startResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = sidebarWidth;
      const onMove = (moveEvent: PointerEvent) => {
        setSidebarWidth(clampSidebarWidth(startWidth + moveEvent.clientX - startX));
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        document.body.classList.remove("resizing");
      };
      document.body.classList.add("resizing");
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [sidebarWidth],
  );

  const onResizerKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const delta = event.key === "ArrowLeft" ? -16 : 16;
        setSidebarWidth((width) => clampSidebarWidth(width + delta));
      }
    },
    [],
  );

  // Load the document list once.
  useEffect(() => {
    if (!initRef.current) {
      initRef.current = (async () => {
        try {
          let list = await listDocs();
          if (list.length === 0) {
            const doc = makeDoc();
            await putDoc(doc);
            list = [doc];
          }
          setDocs(list);
          setActiveId(list[0].id);
        } catch (error) {
          console.error("IndexedDB unavailable; documents won't persist:", error);
          const doc = makeDoc();
          setDocs([doc]);
          setActiveId(doc.id);
        }
      })();
    }
  }, []);

  // Load the active document into the editor.
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    void (async () => {
      const doc = await getDoc(activeId);
      if (cancelled || !doc) return;
      const blocks =
        doc.blocks.length > 0
          ? (doc.blocks as PartialBlock[])
          : [{ type: "paragraph" as const, content: "" }];
      // Don't let the "last language" default rewrite blocks of a loaded doc.
      loadedBlockIdsRef.current = new Set(
        blocks.flatMap((block) => (typeof block.id === "string" ? [block.id] : [])),
      );
      editor.replaceBlocks(editor.document, blocks);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, editor]);

  // New code blocks inherit the last language the user picked. Any language
  // change is remembered for the next block and across sessions.
  useEffect(() => {
    return editor.onChange((_instance, { getChanges }) => {
      const changes = getChanges();
      for (const change of changes) {
        if (change.type === "delete") continue;
        const block = change.block;
        if (block.type !== "codeBlock") continue;
        if (loadedBlockIdsRef.current.has(block.id)) continue;

        const language = block.props.language;
        const prev = change.type === "insert" ? undefined : change.prevBlock;

        if (!prev || prev.type !== "codeBlock") {
          // A paragraph turned into a code block (slash menu, markdown fence):
          // start it with the last language the user picked.
          if (
            language === codeBlockOptions.defaultLanguage &&
            lastCodeLanguageRef.current !== codeBlockOptions.defaultLanguage
          ) {
            editor.updateBlock(block.id, {
              props: { language: lastCodeLanguageRef.current },
            });
          }
          continue;
        }
        if (prev.props.language === language) continue;

        // The user picked a language: remember it for the next code block.
        lastCodeLanguageRef.current = language;
        try {
          localStorage.setItem(LAST_CODE_LANGUAGE_KEY, language);
        } catch {
          // ignore
        }
      }
    });
  }, [editor]);

  const saveNow = useCallback(async () => {
    window.clearTimeout(saveTimer.current);
    const id = activeIdRef.current;
    if (!id) return;
    const blocks = editor.document;
    const title = titleFromMarkdown(editor.blocksToMarkdownLossy(blocks));
    const updatedAt = Date.now();
    try {
      await putDoc({ id, title, blocks, updatedAt });
      setDocs((prev) =>
        prev.map((doc) =>
          doc.id === id ? { ...doc, title, blocks, updatedAt } : doc,
        ),
      );
      setStatus("saved");
    } catch {
      setStatus("idle");
    }
  }, [editor]);

  const handleChange = useCallback(() => {
    if (!activeIdRef.current) return;
    setStatus("saving");
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveNow(), SAVE_DELAY_MS);
  }, [saveNow]);

  const openDoc = useCallback(
    async (id: string) => {
      if (id === activeIdRef.current) return;
      await saveNow();
      setActiveId(id);
      setStatus("idle");
      if (isMobile()) setSidebarOpen(false);
    },
    [saveNow],
  );

  const createDoc = useCallback(async () => {
    await saveNow();
    const doc = makeDoc();
    try {
      await putDoc(doc);
    } catch {
      // Keep working in memory if persistence is unavailable.
    }
    setDocs((prev) => [doc, ...prev]);
    setActiveId(doc.id);
    setStatus("idle");
    if (isMobile()) setSidebarOpen(false);
  }, [saveNow]);

  const removeDoc = useCallback(
    async (id: string) => {
      if (!window.confirm("Delete this document? This can't be undone.")) return;
      window.clearTimeout(saveTimer.current);
      try {
        await deleteDoc(id);
      } catch {
        // ignore
      }
      let remaining = docs.filter((doc) => doc.id !== id);
      if (remaining.length === 0) {
        const doc = makeDoc();
        try {
          await putDoc(doc);
        } catch {
          // ignore
        }
        remaining = [doc];
      }
      setDocs(remaining);
      if (id === activeIdRef.current) {
        setActiveId(remaining[0].id);
        setStatus("idle");
      }
    },
    [docs],
  );

  const exportMarkdown = useCallback(() => {
    const markdown = editor.blocksToMarkdownLossy(editor.document);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slugify(titleFromMarkdown(markdown))}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }, [editor]);

  const copyMarkdown = useCallback(async () => {
    const markdown = editor.blocksToMarkdownLossy(editor.document);
    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      // Clipboard API needs a secure context; fall back for plain HTTP.
      const textarea = document.createElement("textarea");
      textarea.value = markdown;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    setCopied(true);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 1500);
  }, [editor]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === "light" ? "dark" : "light"));
  }, []);

  // Flush pending edits when the tab is hidden or closed.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") void saveNow();
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [saveNow]);

  // Cmd/Ctrl+S saves immediately.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveNow]);

  const activeDoc = useMemo(
    () => docs.find((doc) => doc.id === activeId),
    [docs, activeId],
  );

  return (
    <div className={`app${sidebarOpen ? " sidebar-open" : ""}`}>
      <aside className="sidebar" style={{ width: sidebarWidth }}>
        <div className="sidebar-header">
          <span className="brand">MarkFree</span>
          <button
            type="button"
            className="icon-button"
            onClick={() => void createDoc()}
            title="New document"
            aria-label="New document"
          >
            <PlusIcon />
          </button>
        </div>
        <nav className="doc-list" aria-label="Documents">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className={`doc-item${doc.id === activeId ? " active" : ""}`}
            >
              <button
                type="button"
                className="doc-open"
                onClick={() => void openDoc(doc.id)}
              >
                <span className="doc-title">{doc.title}</span>
                <span className="doc-date">
                  {DATE_FORMAT.format(doc.updatedAt)}
                </span>
              </button>
              <button
                type="button"
                className="doc-delete"
                onClick={() => void removeDoc(doc.id)}
                title="Delete document"
                aria-label={`Delete ${doc.title}`}
              >
                <TrashIcon />
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="status" role="status">
            {status === "saving" && "Saving…"}
            {status === "saved" && "Saved"}
            {status === "idle" && "Autosaves locally"}
          </span>
        </div>
      </aside>

      <div
        className="sidebar-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-valuemin={MIN_SIDEBAR_WIDTH}
        aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={onResizerKeyDown}
      />

      <button
        type="button"
        className="sidebar-backdrop"
        aria-label="Close sidebar"
        tabIndex={-1}
        onClick={() => setSidebarOpen(false)}
      />

      <div className="main">
        <header className="toolbar">
          <button
            type="button"
            className="icon-button"
            onClick={() => setSidebarOpen((open) => !open)}
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
            aria-expanded={sidebarOpen}
          >
            <PanelLeftIcon />
          </button>
          <span className="toolbar-title">
            {activeDoc?.title ?? "Untitled"}
          </span>
          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-button"
              onClick={toggleTheme}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              aria-label="Toggle light and dark mode"
            >
              {theme === "light" ? <MoonIcon /> : <SunIcon />}
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => void copyMarkdown()}
              title={copied ? "Copied!" : "Copy markdown"}
              aria-label={copied ? "Markdown copied" : "Copy markdown"}
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
            </button>
            <button
              type="button"
              className="primary"
              onClick={exportMarkdown}
            >
              Export .md
            </button>
          </div>
        </header>
        <main
          className="editor-pane"
          // The editor steals mousedown from the code block language select;
          // stop it in the capture phase so the native dropdown can open.
          onMouseDownCapture={(event) => {
            if ((event.target as HTMLElement).closest("select")) {
              event.stopPropagation();
            }
          }}
        >
          <BlockNoteView
            editor={editor}
            theme={theme}
            onChange={handleChange}
          />
        </main>
      </div>
      <PwaPrompts onBeforeUpdate={saveNow} />
    </div>
  );
}

function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  );
}

function PanelLeftIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="8" y="8" width="14" height="14" rx="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
