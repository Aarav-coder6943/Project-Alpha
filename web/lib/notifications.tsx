"use client";

/**
 * Notification hook & context (PROMPT 26).
 *
 * Provides:
 *   - `notifications` — all fetched notifications (newest first)
 *   - `unreadCount` — number of unread notifications
 *   - `fetchNotifications()` — re-fetch from the API
 *   - `markRead(id)` — mark one as read
 *   - `markAllRead()` — mark all as read
 *   - `requestPermission()` — ask the browser for Notification permission
 *   - `browserPermission` — current browser Notification permission state
 *
 * The hook polls ``GET /api/notifications?unread=true`` every 15 seconds
 * and shows a browser Notification when new unread items arrive (if
 * permission is granted).  If the browser doesn't support Notifications
 * it silently falls back to returning data for the UI to show as toasts.
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiGet, apiPost } from "@/lib/api";
import type { Notification } from "@/lib/types";

// ── Context ──────────────────────────────────────────────────────────────────

interface NotificationState {
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  browserPermission: NotificationPermission | "unsupported";
  fetchNotifications: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  requestPermission: () => Promise<NotificationPermission | "unsupported">;
}

const NotificationCtx = createContext<NotificationState | null>(null);

export function useNotifications(): NotificationState {
  const ctx = useContext(NotificationCtx);
  if (!ctx) throw new Error("useNotifications must be used within NotificationProvider");
  return ctx;
}

// ── Provider ─────────────────────────────────────────────────────────────────

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const seenTagsRef = useRef<Set<string>>(new Set());

  // Detect browser support
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setBrowserPermission(window.Notification.permission);
    }
  }, []);

  const markRead = useCallback(
    async (id: string) => {
      try {
        await apiPost(`/api/notifications/${id}/read`);
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        /* ignore */
      }
    },
    []
  );

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const [items, countResp] = await Promise.all([
        apiGet<Notification[]>("/api/notifications?limit=50"),
        apiGet<{ count: number }>("/api/notifications/unread-count"),
      ]);
      setNotifications(items);
      setUnreadCount(countResp.count);

      // Show browser notifications for new unread items
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        window.Notification.permission === "granted"
      ) {
        const newUnread = items.filter(
          (n) => !n.is_read && n.tag && !seenTagsRef.current.has(n.tag)
        );
        for (const n of newUnread.slice(0, 3)) {
          try {
            const bn = new window.Notification(n.title, {
              body: n.body || undefined,
              icon: n.icon || undefined,
              tag: n.tag || `project-alpha-${n.id}`,
              data: { url: n.url, notificationId: n.id },
            });
            bn.onclick = () => {
              window.focus();
              if (n.url) window.location.href = n.url;
              markRead(n.id);
            };
          } catch {
            // Some browsers throw on Notification constructor — silently ignore
          }
          if (n.tag) seenTagsRef.current.add(n.tag);
        }
      }
    } catch {
      // API unreachable — silently degrade
    } finally {
      setLoading(false);
    }
  }, [markRead]);

  // Initial fetch + polling
  useEffect(() => {
    fetchNotifications();
    const t = setInterval(fetchNotifications, 15_000);
    return () => clearInterval(t);
  }, [fetchNotifications]);

  const markAllRead = useCallback(async () => {
    try {
      await apiPost("/api/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      /* ignore */
    }
  }, []);

  const requestPermission = useCallback(async (): Promise<
    NotificationPermission | "unsupported"
  > => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }
    try {
      const perm = await window.Notification.requestPermission();
      setBrowserPermission(perm);
      return perm;
    } catch {
      return "denied";
    }
  }, []);

  return (
    <NotificationCtx.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        browserPermission,
        fetchNotifications,
        markRead,
        markAllRead,
        requestPermission,
      }}
    >
      {children}
    </NotificationCtx.Provider>
  );
}
