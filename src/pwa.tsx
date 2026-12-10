import { useCallback, useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const INSTALL_DISMISSED_KEY = "writedown:install-dismissed";
const IOS_HINT_DISMISSED_KEY = "writedown:ios-hint-dismissed";

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // ignore
  }
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
}

interface PwaPromptsProps {
  /** Runs before a service-worker update reloads the page (e.g. flush edits). */
  onBeforeUpdate?: () => Promise<void>;
}

/**
 * Subtle PWA affordances: install, update, and offline-ready notices
 * rendered as small dismissible pills in the bottom-left corner.
 */
export function PwaPrompts({ onBeforeUpdate }: PwaPromptsProps) {
  const [installEvent, setInstallEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  const [installDismissed, setInstallDismissed] = useState(() =>
    readFlag(INSTALL_DISMISSED_KEY),
  );
  const [iosHintDismissed, setIosHintDismissed] = useState(() =>
    readFlag(IOS_HINT_DISMISSED_KEY),
  );
  const [updating, setUpdating] = useState(false);

  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // The "ready offline" note is informational - let it fade out on its own.
  useEffect(() => {
    if (!offlineReady) return;
    const timer = window.setTimeout(() => setOfflineReady(false), 4000);
    return () => window.clearTimeout(timer);
  }, [offlineReady, setOfflineReady]);

  const install = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setInstallEvent(null);
  }, [installEvent]);

  const dismissInstall = useCallback(() => {
    writeFlag(INSTALL_DISMISSED_KEY);
    setInstallDismissed(true);
  }, []);

  const dismissIosHint = useCallback(() => {
    writeFlag(IOS_HINT_DISMISSED_KEY);
    setIosHintDismissed(true);
  }, []);

  const reload = useCallback(async () => {
    setUpdating(true);
    try {
      await onBeforeUpdate?.();
    } catch {
      // Reload anyway.
    }
    await updateServiceWorker(true);
  }, [onBeforeUpdate, updateServiceWorker]);

  const showInstall =
    !installed && installEvent !== null && !installDismissed;
  const showIosHint =
    !installed && installEvent === null && !iosHintDismissed && isIosSafari();

  if (!showInstall && !showIosHint && !needRefresh && !offlineReady) {
    return null;
  }

  return (
    <div className="pwa-toasts">
      {needRefresh && (
        <div className="pwa-toast" role="status">
          <span className="pwa-toast-text">A new version is available.</span>
          <button
            type="button"
            className="pwa-action"
            onClick={() => void reload()}
            disabled={updating}
          >
            {updating ? "Reloading…" : "Reload"}
          </button>
          <button
            type="button"
            className="pwa-close"
            onClick={() => setNeedRefresh(false)}
            aria-label="Dismiss update"
          >
            ×
          </button>
        </div>
      )}
      {showInstall && (
        <div className="pwa-toast" role="status">
          <span className="pwa-toast-text">Install WriteDown for offline use.</span>
          <button
            type="button"
            className="pwa-action"
            onClick={() => void install()}
          >
            Install
          </button>
          <button
            type="button"
            className="pwa-close"
            onClick={dismissInstall}
            aria-label="Dismiss install prompt"
          >
            ×
          </button>
        </div>
      )}
      {showIosHint && (
        <div className="pwa-toast" role="status">
          <span className="pwa-toast-text">
            To install: tap Share, then “Add to Home Screen”.
          </span>
          <button
            type="button"
            className="pwa-close"
            onClick={dismissIosHint}
            aria-label="Dismiss install hint"
          >
            ×
          </button>
        </div>
      )}
      {offlineReady && (
        <div className="pwa-toast" role="status">
          <span className="pwa-toast-text">
            WriteDown is ready to work offline.
          </span>
        </div>
      )}
    </div>
  );
}
