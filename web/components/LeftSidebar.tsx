"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import NodeIcon from "./icons";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import {
  MEMORY_KIND_COLORS,
  MEMORY_KIND_LABELS,
  TEMPLATES,
  type Memory,
  type Project,
} from "@/lib/types";

type View = "projects" | "memories" | "templates" | "settings";

const MEMORY_KINDS = [
  "note", "fact", "preference", "decision", "learning",
  "technology", "budget", "requirement", "constraint",
  "rejected_alternative", "discovery",
] as const;

interface Props {
  projects: Project[];
  currentProjectId: string | null;
  loading: boolean;
  onSelectProject: (id: string) => void;
  onProjectCreated: () => void;
  onDeleteProject: (id: string, name: string) => void;
  onBrainDumpRequested: (projectId: string, text?: string) => void;
  onCreateProject: (name: string) => Promise<Project>;
}

export default function LeftSidebar({
  projects,
  currentProjectId,
  loading,
  onSelectProject,
  onProjectCreated,
  onDeleteProject,
  onBrainDumpRequested,
  onCreateProject,
}: Props) {
  const [view, setView] = useState<View>("projects");
  const [memories, setMemories] = useState<Memory[]>([]);
  const [memText, setMemText] = useState("");
  const [memKind, setMemKind] = useState<(typeof MEMORY_KINDS)[number]>("note");
  const [health, setHealth] = useState<{ provider: string; model: string; version?: string; keys_configured?: number } | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  const loadMemories = useCallback(() => {
    apiGet<Memory[]>("/api/memories?scope=all").then(setMemories).catch(() => {});
  }, []);

  const loadHealth = useCallback(() => {
    apiGet<{ provider: string; model: string; version?: string; keys_configured?: number }>("/api/health")
      .then(setHealth)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (view === "memories") loadMemories();
  }, [view, loadMemories]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const handleCreate = async () => {
    const name = newName.trim() || "Untitled Project";
    setCreating(true);
    try {
      await onCreateProject(name);
      setNewName("");
      onProjectCreated();
    } finally {
      setCreating(false);
    }
  };

  const handleTemplate = async (t: (typeof TEMPLATES)[number]) => {
    const p = await onCreateProject(t.name);
    onBrainDumpRequested(p.id, t.text);
  };

  const handleAddMemory = async () => {
    if (!memText.trim()) return;
    await apiPost("/api/memories", {
      scope: currentProjectId ? "project" : "global",
      project_id: currentProjectId,
      content: memText.trim(),
      kind: memKind,
    });
    setMemText("");
    loadMemories();
  };

  const handleDeleteMemory = async (id: string) => {
    await apiDelete(`/api/memories/${id}`).catch(console.error);
    loadMemories();
  };

  return (
    <aside className="flex h-full w-full sm:w-[248px] shrink-0 flex-col border-r border-white/[0.06] bg-[#0c0c13]/80 backdrop-blur-xl">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#7c6cf0] to-[#4f3fd1] shadow-[0_4px_14px_rgba(124,108,240,0.4)]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <circle cx="5" cy="6" r="2.2" />
            <circle cx="19" cy="6" r="2.2" />
            <circle cx="12" cy="18" r="2.2" />
            <path d="M6.6 7.4 10.9 16M17.4 7.4 13.1 16M7 6h10" />
          </svg>
        </div>
        <div>
          <div className="text-[15px] font-bold tracking-tight text-white">Project Alpha</div>
          <div className="text-[10px] font-medium uppercase tracking-widest text-[#8b8ba3]">Project OS</div>
        </div>
      </div>

      <nav className="flex gap-1 px-3 pb-2">
        {(
          [
            ["projects", "Projects"],
            ["memories", "AI Memories"],
            ["templates", "Templates"],
          ] as [View, string][]
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-[12px] font-medium transition-colors ${
              view === v ? "bg-white/[0.08] text-white" : "text-[#8b8ba3] hover:bg-white/[0.04] hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {view === "projects" && (
          <>
            <div className="mb-2 flex items-center gap-2 px-1">
              <input className="input flex-1 !py-1.5 text-[12px]" placeholder="New project name…" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleCreate()} />
              <button className="btn !px-2.5" onClick={handleCreate} disabled={creating} title="Create project">
                +
              </button>
            </div>
            <div className="space-y-1.5">
              {loading && projects.length === 0 && (
                <div className="space-y-1.5">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="rounded-xl border border-white/[0.04] p-3">
                      <div className="shimmer h-3 w-3/4 rounded" />
                      <div className="shimmer mt-2 h-1 rounded-full" />
                    </div>
                  ))}
                </div>
              )}
              {projects.map((p) => (
                <div
                  key={p.id}
                  className={`group relative rounded-xl border transition-all ${
                    currentProjectId === p.id
                      ? "border-[#7c6cf0]/60 bg-[#7c6cf0]/10"
                      : "border-white/[0.05] bg-white/[0.02] hover:border-white/[0.12] hover:bg-white/[0.05]"
                  }`}
                >
                  <button
                    onClick={() => onSelectProject(p.id)}
                    className="w-full px-3 py-2 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-[#e8e8f0]">{p.name}</span>
                      <span className="text-[10px] font-medium text-[#8b8ba3]">
                        {p.done_count}/{p.node_count}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.div
                          className="h-full rounded-full"
                          style={{ background: "linear-gradient(90deg,#7c6cf0,#a78bfa)" }}
                          initial={{ width: 0 }}
                          animate={{ width: `${p.progress * 100}%` }}
                          transition={{ duration: 0.6, ease: "easeOut" }}
                        />
                      </div>
                      <span className="shrink-0 text-[9px] text-[#6b6b85]">{timeAgo(p.updated_at)}</span>
                    </div>
                  </button>
                  <button
                    className="absolute right-2 top-2 rounded-md p-1 text-[#6b6b85] opacity-0 transition-opacity hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100"
                    onClick={() => onDeleteProject(p.id, p.name)}
                    title="Delete project"
                  >
                    <TrashIcon />
                  </button>
                </div>
              ))}
              {projects.length === 0 && !loading && (
                <div className="px-1 py-4 text-center text-[12px] text-[#8b8ba3]">
                  No projects yet.
                  <br />
                  Create one to start planning!
                </div>
              )}
            </div>
          </>
        )}

        {view === "memories" && (
          <>
            <div className="mb-2">
              <div className="flex gap-1.5">
                <select
                  className="input !w-[98px] !px-2 !py-1.5 text-[11px]"
                  value={memKind}
                  onChange={(e) => setMemKind(e.target.value as typeof memKind)}
                >
                  {MEMORY_KINDS.map((k) => (
                    <option key={k} value={k} className="bg-[#14141d]">
                      {MEMORY_KIND_LABELS[k] ?? k}
                    </option>
                  ))}
                </select>
                <textarea
                  className="input min-h-[72px] flex-1 resize-none text-[12px]"
                  placeholder={`Remember something… (${
                    currentProjectId ? "this project" : "global memory"
                  })`}
                  value={memText}
                  onChange={(e) => setMemText(e.target.value)}
                />
              </div>
              <button className="btn mt-1.5 w-full" onClick={handleAddMemory}>
                Save to AI memory
              </button>
            </div>
            <div className="space-y-1.5">
              {memories.map((m) => (
                <div key={m.id} className="group relative rounded-xl border border-white/[0.05] bg-white/[0.02] p-2.5">
                  <button
                    className="absolute right-2 top-2 text-[#6b6b85] opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100"
                    onClick={() => handleDeleteMemory(m.id)}
                    title="Forget this memory"
                  >
                    ✕
                  </button>
                  <div className="flex items-center gap-1.5 pb-1">
                    <span className="chip !py-0.5 text-[9px] uppercase tracking-wide" style={{ color: scopeColor(m.scope) }}>
                      {m.scope}
                    </span>
                    <span
                      className="chip !py-0.5 text-[9px] uppercase tracking-wide"
                      style={{ color: MEMORY_KIND_COLORS[m.kind] ?? "#8b8ba3" }}
                      title={MEMORY_KIND_LABELS[m.kind] ?? m.kind}
                    >
                      {MEMORY_KIND_LABELS[m.kind] ?? m.kind}
                    </span>
                    {m.node_id && <span className="chip !py-0.5 !text-[9px] !text-[#f472b6]">● card</span>}
                    {m.scope === "global" && <span className="chip !py-0.5 !text-[9px]">all projects</span>}
                  </div>
                  <p className="text-[12px] leading-snug text-[#c8c8dd]">{m.content}</p>
                </div>
              ))}
              {memories.length === 0 && (
                <div className="px-1 py-4 text-center text-[12px] text-[#8b8ba3]">No memories stored yet.</div>
              )}
            </div>
          </>
        )}

        {view === "templates" && (
          <div className="grid grid-cols-2 gap-1.5">
            {TEMPLATES.map((t) => (
              <button
                key={t.name}
                onClick={() => handleTemplate(t)}
                className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-left transition-all hover:border-[#7c6cf0]/50 hover:bg-[#7c6cf0]/10"
              >
                <div className="text-[12px] font-semibold text-[#e8e8f0]">{t.name}</div>
                <div className="mt-0.5 text-[10px] text-[#8b8ba3]">Create + AI plan</div>
              </button>
            ))}
          </div>
        )}

        {view === "settings" && (
          <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-3 text-[12px]">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-white">AI provider</div>
              <button
                className="text-[10px] text-[#8b8ba3] hover:text-white"
                onClick={loadHealth}
                title="Refresh"
              >
                ↻ refresh
              </button>
            </div>
            <div className="mt-2 space-y-1 text-[#c8c8dd]">
              <div>Provider: <span className="font-medium text-[#a78bfa]">{health?.provider ?? "…"}</span></div>
              <div>Model: <span className="font-medium text-[#a78bfa]">{health?.model ?? "…"}</span></div>
              {health?.keys_configured != null && (
                <div>
                  Gemini keys: <span className="font-medium text-[#a78bfa]">{health.keys_configured}</span>{" "}
                  <span className="text-[#6b6b85]">(auto-rotating)</span>
                </div>
              )}
              {health?.version && <div className="text-[#6b6b85]">Project Alpha v{health.version}</div>}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-[#8b8ba3]">
              Configure <code className="rounded bg-white/[0.06] px-1">server/.env</code> with
              GEMINI_KEYS (comma-separated, auto-rotated on rate limits), or set
              LLM_PROVIDER=ollama for local models.
            </p>
          </div>
        )}
      </div>

      <div className="border-t border-white/[0.06] p-3">
        <button
          onClick={() => setView("settings")}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] text-[#8b8ba3] transition-colors hover:bg-white/[0.04] hover:text-white"
        >
          <NodeIcon type="Prompt" size={14} /> Settings
          <span className="ml-auto chip !py-0.5 !text-[9px]">{health?.provider ?? "…"}</span>
        </button>
      </div>
    </aside>
  );
}

function scopeColor(scope: string) {
  if (scope === "global") return "#fbbf24";
  if (scope === "node") return "#f472b6";
  return "#60a5fa";
}

function timeAgo(iso?: string): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function TrashIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
    </svg>
  );
}