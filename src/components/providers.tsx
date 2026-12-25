"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { flushOfflineOutbox, listOfflineOutbox } from "@/lib/pwa/offline-queue";

type ThemeMode = "light" | "dark";
type ToastKind = "success" | "error" | "info";

interface ToastMessage {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface AppUiContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setThemeExplicit: (mode: ThemeMode) => void;
  notify: (params: { kind?: ToastKind; title: string; description?: string }) => void;
  isOnline: boolean;
  outboxCount: number;
  syncOfflineQueueNow: () => Promise<void>;
}

const AppUiContext = createContext<AppUiContextValue | null>(null);

const themeListeners = new Set<() => void>();

function readClientTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem("umkm_theme");
    if (saved === "dark" || saved === "light") return saved;
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  } catch {
    // ignore
  }
  return "light";
}

function subscribeTheme(cb: () => void): () => void {
  themeListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === "umkm_theme") cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function subscribeOnline(cb: () => void): () => void {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore<ThemeMode>(
    subscribeTheme,
    readClientTheme,
    () => "light",
  );
  const isOnline = useSyncExternalStore<boolean>(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [outboxCount, setOutboxCount] = useState<number>(0);

  const applyDomTheme = useCallback((mode: ThemeMode) => {
    try {
      localStorage.setItem("umkm_theme", mode);
    } catch {
      // ignore
    }
    themeListeners.forEach((fn) => fn());
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  const notify = useCallback(
    ({ kind = "success", title, description }: { kind?: ToastKind; title: string; description?: string }) => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, kind, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  const refreshOutboxCount = useCallback(async () => {
    const items = await listOfflineOutbox();
    setOutboxCount(items.length);
  }, []);

  const syncOfflineQueueNow = useCallback(async () => {
    const res = await flushOfflineOutbox();
    await refreshOutboxCount();
    if (res.synced > 0) {
      notify({
        kind: "success",
        title: `${res.synced} transaksi offline berhasil disinkronkan`,
      });
    }
  }, [notify, refreshOutboxCount]);

  useEffect(() => {
    let cancelled = false;
    listOfflineOutbox().then((items) => {
      if (!cancelled) setOutboxCount(items.length);
    });

    const onOnline = () => {
      void syncOfflineQueueNow();
    };
    const onOutboxChanged = () => {
      void refreshOutboxCount();
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("umkm-outbox-changed", onOutboxChanged);

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("umkm-outbox-changed", onOutboxChanged);
    };
  }, [refreshOutboxCount, syncOfflineQueueNow]);

  const toggleTheme = useCallback(() => {
    applyDomTheme(theme === "light" ? "dark" : "light");
  }, [applyDomTheme, theme]);

  return (
    <AppUiContext.Provider
      value={{
        theme,
        toggleTheme,
        setThemeExplicit: applyDomTheme,
        notify,
        isOnline,
        outboxCount,
        syncOfflineQueueNow,
      }}
    >
      {children}

      {/* Floating Toast Stack — responsive width on HP so it never overflows left edge or covers bottom nav */}
      <div
        aria-live="polite"
        className="no-print fixed inset-x-3 bottom-20 z-50 flex flex-col gap-2.5 sm:inset-x-auto sm:right-4 sm:w-full sm:max-w-sm md:bottom-5"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
          >
            {t.kind === "success" && (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            {t.kind === "error" && (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            {t.kind === "info" && (
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.title}</p>
              {t.description && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{t.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              aria-label="Tutup notifikasi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </AppUiContext.Provider>
  );
}

export function useAppUi() {
  const ctx = useContext(AppUiContext);
  if (!ctx) {
    throw new Error("useAppUi harus dipanggil di dalam AppProviders");
  }
  return ctx;
}
