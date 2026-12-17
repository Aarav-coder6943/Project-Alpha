"use client";

/**
 * NotificationCenter (PROMPT 26).
 *
 * Slide-out panel showing all notifications. Includes:
 * - Browser permission prompt (if supported but not yet granted)
 * - Category filters (All / Reminder / Approval / Task)
 * - Unread / read toggle
 * - Mark all read
 * - Click to navigate + mark read
 */

import { useState } from "react";
import { motion } from "framer-motion";
import { useNotifications } from "@/lib/notifications";
import {
  NOTIFICATION_CATEGORY_LABELS,
  NOTIFICATION_CATEGORY_COLORS,
  type Notification,
} from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (id: string) => void;
}

export default function NotificationCenter({ open, onClose, onNavigate }: Props) {
  const {
    notifications,
    unreadCount,
    loading,
    browserPermission,
    markRead,
    markAllRead,
    requestPermission,
  } = useNotifications();

  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  if (!open) return null;

  const filtered = notifications.filter((n) => {
    if (categoryFilter !== "all" && n.category !== categoryFilter) return false;
    if (showUnreadOnly && n.is_read) return false;
    return true;
  });

  const handleNotificationClick = async (n: Notification) => {
    if (!n.is_read) await markRead(n.id);
    if (n.node_id) {
      onNavigate(n.node_id);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[110]">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/60"
        onClick={onClose}
      />
      <motion.div
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 320, damping: 34 }}
        className="absolute inset-y-0 right-0 w-full max-w-[420px] bg-[#0c0c13] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <div>
            <div className="text-[15px] font-bold text-white">Notifications</div>
            <div className="text-[11px] text-[#8b8ba3]">
              {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="text-[11px] text-[#7c6cf0] hover:text-[#a78bfa]"
              >
                Mark all read
              </button>
            )}
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b8ba3] hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Browser permission banner */}
        {browserPermission === "default" && (
          <div className="border-b border-[#7c6cf0]/20 bg-[#7c6cf0]/[0.06] px-4 py-3">
            <div className="text-[12px] font-semibold text-[#a78bfa]">
              Enable browser notifications
            </div>
            <p className="mt-0.5 text-[11px] text-[#8b8ba3]">
              Get notified even when Project Alpha isn&apos;t in focus.
            </p>
            <button
              onClick={requestPermission}
              className="mt-2 rounded-lg bg-[#7c6cf0]/20 px-3 py-1.5 text-[11px] font-medium text-[#a78bfa] hover:bg-[#7c6cf0]/30"
            >
              Allow notifications
            </button>
          </div>
        )}

        {browserPermission === "unsupported" && (
          <div className="border-b border-white/[0.06] bg-white/[0.02] px-4 py-2.5">
            <div className="text-[11px] text-[#8b8ba3]">
              Browser notifications not supported — showing in-app only.
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex items-center gap-1 border-b border-white/[0.06] px-4 py-2">
          {(["all", "reminder", "approval", "task", "general"] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                categoryFilter === cat
                  ? "bg-[#7c6cf0]/25 text-white"
                  : "text-[#8b8ba3] hover:text-white"
              }`}
            >
              {cat === "all" ? "All" : NOTIFICATION_CATEGORY_LABELS[cat] ?? cat}
            </button>
          ))}
          <div className="ml-auto">
            <button
              onClick={() => setShowUnreadOnly((v) => !v)}
              className={`rounded-lg px-2 py-1 text-[10px] font-medium transition-colors ${
                showUnreadOnly
                  ? "bg-[#fbbf24]/20 text-[#fbbf24]"
                  : "text-[#6b6b85] hover:text-[#8b8ba3]"
              }`}
            >
              {showUnreadOnly ? "Unread only" : "Show all"}
            </button>
          </div>
        </div>

        {/* Notification list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading && (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="shimmer h-16 rounded-xl" />
              ))}
            </div>
          )}

          {!loading && filtered.length === 0 && (
            <div className="flex flex-col items-center gap-3 pt-16 text-center">
              <div className="text-2xl">🔔</div>
              <div className="text-[13px] text-[#8b8ba3]">
                {showUnreadOnly ? "No unread notifications" : "No notifications yet"}
              </div>
            </div>
          )}

          {!loading &&
            filtered.map((n) => {
              const catColor = NOTIFICATION_CATEGORY_COLORS[n.category] ?? "#8b8ba3";
              const timeAgo = formatTimeAgo(n.created_at);

              return (
                <motion.button
                  key={n.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  onClick={() => handleNotificationClick(n)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    n.is_read
                      ? "border-white/[0.04] bg-white/[0.01] opacity-70"
                      : "border-white/[0.08] bg-white/[0.03]"
                  } hover:bg-white/[0.06]`}
                >
                  <div className="flex items-start gap-3">
                    {/* Unread dot */}
                    <div className="mt-1 flex flex-col items-center gap-1">
                      {!n.is_read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#7c6cf0]" />
                      )}
                      {n.is_read && <span className="h-2 w-2" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ background: catColor }}
                        />
                        <span className="text-[13px] font-semibold text-white truncate">
                          {n.title}
                        </span>
                      </div>
                      {n.body && (
                        <div className="mt-0.5 text-[11px] text-[#8b8ba3] line-clamp-2">
                          {n.body}
                        </div>
                      )}
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-[#6b6b85]">
                        <span
                          className="rounded-full px-1.5 py-0.5"
                          style={{
                            background: `${catColor}15`,
                            color: catColor,
                          }}
                        >
                          {NOTIFICATION_CATEGORY_LABELS[n.category] ?? n.category}
                        </span>
                        {timeAgo && <span>{timeAgo}</span>}
                      </div>
                    </div>
                  </div>
                </motion.button>
              );
            })}
        </div>
      </motion.div>
    </div>
  );
}

function formatTimeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso).getTime();
  const now = Date.now();
  const diff = now - d;
  const mins = Math.floor(diff / 60_000);
  const hrs = Math.floor(diff / 3_600_000);
  const days = Math.floor(diff / 86_400_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (hrs < 24) return `${hrs}h ago`;
  return `${days}d ago`;
}
