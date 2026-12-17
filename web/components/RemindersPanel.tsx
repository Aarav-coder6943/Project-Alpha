"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import {
  RECURRENCE_OPTIONS,
  RECURRENCE_LABELS,
  RECURRENCE_COLORS,
  NODE_TYPE_COLORS,
  type ProjectAlphaNode,
  type Project,
  type Reminder,
} from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  currentProjectId: string | null;
  graphNodes: ProjectAlphaNode[];
  onNavigate: (id: string) => void;
}

export default function RemindersPanel({
  open,
  onClose,
  projects,
  currentProjectId,
  graphNodes,
  onNavigate,
}: Props) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [remindAt, setRemindAt] = useState("");
  const [recurrence, setRecurrence] = useState<string>("none");
  const [selectedProjectId, setSelectedProjectId] = useState<string>(currentProjectId ?? "");
  const [selectedNodeId, setSelectedNodeId] = useState<string>("");
  const [filter, setFilter] = useState<"all" | "active" | "completed">("all");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const loadReminders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedProjectId) params.set("project_id", selectedProjectId);
      if (filter === "active") params.set("active_only", "true");
      const qs = params.toString();
      const data = await apiGet<Reminder[]>(`/api/reminders${qs ? `?${qs}` : ""}`);
      setReminders(data);
    } catch {
      setReminders([]);
    } finally {
      setLoading(false);
    }
  }, [selectedProjectId, filter]);

  useEffect(() => {
    if (open) loadReminders();
  }, [open, loadReminders]);

  useEffect(() => {
    if (currentProjectId) setSelectedProjectId(currentProjectId);
  }, [currentProjectId]);

  const createReminder = async () => {
    if (!title.trim() || !remindAt || !selectedProjectId) return;
    setCreating(true);
    try {
      await apiPost<Reminder>("/api/reminders", {
        project_id: selectedProjectId,
        node_id: selectedNodeId || null,
        title: title.trim(),
        message: message.trim(),
        remind_at: new Date(remindAt).toISOString(),
        recurrence,
      });
      setTitle("");
      setMessage("");
      setRemindAt("");
      setRecurrence("none");
      setSelectedNodeId("");
      showToast("Reminder created");
      loadReminders();
    } catch (e) {
      showToast(`Error: ${e instanceof Error ? e.message : "failed"}`);
    } finally {
      setCreating(false);
    }
  };

  const completeReminder = async (id: string) => {
    try {
      await apiPost(`/api/reminders/${id}/complete`);
      loadReminders();
    } catch (e) {
      showToast(`Error: ${e instanceof Error ? e.message : "failed"}`);
    }
  };

  const dismissReminder = async (id: string) => {
    try {
      await apiPost(`/api/reminders/${id}/dismiss`);
      loadReminders();
    } catch (e) {
      showToast(`Error: ${e instanceof Error ? e.message : "failed"}`);
    }
  };

  const deleteReminder = async (id: string) => {
    try {
      await apiDelete(`/api/reminders/${id}`);
      loadReminders();
    } catch (e) {
      showToast(`Error: ${e instanceof Error ? e.message : "failed"}`);
    }
  };

  const filteredReminders = reminders.filter((r) => {
    if (filter === "active") return r.is_active;
    if (filter === "completed") return !r.is_active;
    return true;
  });

  const projectNodes = graphNodes.filter((n) => n.project_id === selectedProjectId);

  const formatTime = (iso: string | null | undefined) => {
    if (!iso) return "";
    const d = new Date(iso);
    const now = new Date();
    const diff = d.getTime() - now.getTime();
    const mins = Math.round(diff / 60000);
    const hrs = Math.round(diff / 3600000);
    const days = Math.round(diff / 86400000);

    if (diff < 0) {
      if (mins > -60) return `${Math.abs(mins)}m ago`;
      if (hrs > -24) return `${Math.abs(hrs)}h ago`;
      return `${Math.abs(days)}d ago`;
    }
    if (mins < 60) return `in ${mins}m`;
    if (hrs < 24) return `in ${hrs}h`;
    return `in ${days}d`;
  };

  if (!open) return null;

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
            <div className="text-[15px] font-bold text-white">Reminders</div>
            <div className="text-[11px] text-[#8b8ba3]">Intelligent reminders linked to your projects</div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b8ba3] hover:text-white"
          >
            âœ•
          </button>
        </div>

        {/* Create form */}
        <div className="border-b border-white/[0.06] p-4 space-y-3">
          <input
            className="input text-[13px]"
            placeholder="Reminder title (e.g. Study electrostatics)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className="input min-h-[48px] resize-y text-[12px]"
            placeholder="Optional message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="flex gap-2">
            <input
              type="datetime-local"
              className="input flex-1 text-[12px]"
              value={remindAt}
              onChange={(e) => setRemindAt(e.target.value)}
            />
            <select
              className="input w-[100px] text-[12px]"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value)}
            >
              {RECURRENCE_OPTIONS.map((r) => (
                <option key={r} value={r} className="bg-[#14141d]">
                  {RECURRENCE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <select
              className="input flex-1 text-[12px]"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              <option value="" className="bg-[#14141d]">Select project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#14141d]">
                  {p.name}
                </option>
              ))}
            </select>
            <select
              className="input flex-1 text-[12px]"
              value={selectedNodeId}
              onChange={(e) => setSelectedNodeId(e.target.value)}
            >
              <option value="" className="bg-[#14141d]">Link to node (optional)</option>
              {projectNodes.map((n) => (
                <option key={n.id} value={n.id} className="bg-[#14141d]">
                  {n.title}
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn btn-primary w-full"
            onClick={createReminder}
            disabled={creating || !title.trim() || !remindAt || !selectedProjectId}
          >
            {creating ? "Creating..." : "Create reminder"}
          </button>
        </div>

        {/* Filters */}
        <div className="flex gap-1 border-b border-white/[0.06] px-4 py-2">
          {(["all", "active", "completed"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors ${
                filter === f
                  ? "bg-[#7c6cf0]/25 text-white"
                  : "text-[#8b8ba3] hover:text-white"
              }`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>

        {/* Reminder list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading && (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="shimmer h-20 rounded-xl" />
              ))}
            </div>
          )}

          {!loading && filteredReminders.length === 0 && (
            <div className="flex flex-col items-center gap-3 pt-16 text-center">
              <div className="text-2xl">â°</div>
              <div className="text-[13px] text-[#8b8ba3]">
                {filter === "completed"
                  ? "No completed reminders"
                  : filter === "active"
                    ? "No active reminders"
                    : "No reminders yet"}
              </div>
            </div>
          )}

          {!loading &&
            filteredReminders.map((r) => {
              const project = projects.find((p) => p.id === r.project_id);
              const node = r.node_id ? graphNodes.find((n) => n.id === r.node_id) : null;

              return (
                <motion.div
                  key={r.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`rounded-xl border p-3 transition-colors ${
                    r.is_active
                      ? "border-white/[0.06] bg-white/[0.02]"
                      : "border-white/[0.04] bg-white/[0.01] opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-white truncate">
                        {r.title}
                      </div>
                      {r.message && (
                        <div className="mt-0.5 text-[11px] text-[#8b8ba3] line-clamp-2">
                          {r.message}
                        </div>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px]">
                        {r.remind_at && (
                          <span className="font-medium text-[#8b8ba3]">
                            {formatTime(r.remind_at)}
                          </span>
                        )}
                        {r.recurrence !== "none" && (
                          <span
                            className="rounded-full px-2 py-0.5 font-medium"
                            style={{
                              background: `${RECURRENCE_COLORS[r.recurrence]}15`,
                              color: RECURRENCE_COLORS[r.recurrence],
                            }}
                          >
                            {RECURRENCE_LABELS[r.recurrence]}
                          </span>
                        )}
                        {project && (
                          <span className="text-[#8b8ba3]">{project.name}</span>
                        )}
                        {node && (
                          <button
                            onClick={() => onNavigate(node.id)}
                            className="flex items-center gap-1 text-[#7c9bf5] hover:underline"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: NODE_TYPE_COLORS[node.node_type] ?? "#8b8ba3" }}
                            />
                            {node.title}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      {r.is_active && (
                        <button
                          onClick={() => completeReminder(r.id)}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[#34d399] hover:bg-[#34d399]/15"
                          title="Complete"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        </button>
                      )}
                      {r.is_active && (
                        <button
                          onClick={() => dismissReminder(r.id)}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[#8b8ba3] hover:bg-white/[0.06]"
                          title="Dismiss"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                            <path d="M18 6 6 18M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                      <button
                        onClick={() => deleteReminder(r.id)}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[#f87171] opacity-0 transition-opacity hover:bg-[#f87171]/15 group-hover:opacity-100"
                        title="Delete"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                          <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
        </div>

        {toast && (
          <div className="absolute bottom-20 left-1/2 z-[120] -translate-x-1/2">
            <div className="glass-strong rounded-xl px-4 py-2.5 text-[13px] font-medium text-white shadow-2xl">
              {toast}
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

