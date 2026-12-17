"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { apiGet } from "@/lib/api";
import type { DashboardData, Project } from "@/lib/types";
import { NODE_TYPE_COLORS, STATUS_COLORS, PRIORITY_COLORS, STATUS_LABELS, PRIORITY_LABELS } from "@/lib/types";

interface Props {
  projects: Project[];
  currentProjectId: string | null;
  onSelectProject: (id: string) => void;
  onNavigateToCard: (id: string) => void;
  onOpenBrainDump: () => void;
  onOpenProjects: () => void;
}

export default function MobileToday({
  projects,
  currentProjectId,
  onSelectProject,
  onNavigateToCard,
  onOpenBrainDump,
  onOpenProjects,
}: Props) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const pid = currentProjectId;

  const loadDashboard = useCallback(async () => {
    if (!pid) return;
    setLoading(true);
    try {
      const data = await apiGet<DashboardData>(`/api/projects/${pid}/dashboard`);
      setDashboard(data);
    } catch {
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }, [pid]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const project = projects.find((p) => p.id === pid);

  return (
    <div className="flex h-full flex-col bg-[#0c0c13]">
      {/* Header */}
      <div className="safe-top border-b border-white/[0.06] px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[18px] font-bold text-white">Today</div>
            <div className="text-[11px] text-[#8b8ba3]">
              {project ? project.name : "Select a project"}
            </div>
          </div>
          <button
            onClick={onOpenBrainDump}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7c6cf0] to-[#5b4bd6] px-3 py-2 text-[12px] font-semibold text-white shadow-[0_2px_10px_rgba(124,108,240,0.4)] active:scale-95 transition-transform"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Capture
          </button>
        </div>

        {/* Project pills */}
        {projects.length > 0 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 scrollbar-none">
            {projects.map((p) => (
              <button
                key={p.id}
                onClick={() => onSelectProject(p.id)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-all ${
                  p.id === pid
                    ? "border-[#7c6cf0]/60 bg-[#7c6cf0]/15 text-white"
                    : "border-white/[0.08] bg-white/[0.03] text-[#8b8ba3]"
                }`}
              >
                {p.name}
              </button>
            ))}
            <button
              onClick={onOpenProjects}
              className="shrink-0 rounded-full border border-dashed border-white/[0.12] px-3 py-1 text-[11px] text-[#8b8ba3]"
            >
              + New
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {!pid && (
          <div className="flex flex-col items-center gap-3 pt-16 text-center">
            <div className="text-3xl">✦</div>
            <div className="text-[15px] font-semibold text-white">Welcome to Project Alpha</div>
            <p className="max-w-[260px] text-[12px] leading-relaxed text-[#8b8ba3]">
              Select a project to see today&apos;s priorities, or capture a new idea.
            </p>
            <button
              onClick={onOpenProjects}
              className="mt-2 rounded-xl bg-[#7c6cf0]/20 px-4 py-2 text-[12px] font-medium text-[#a78bfa]"
            >
              Browse projects
            </button>
          </div>
        )}

        {loading && pid && (
          <div className="space-y-3 pt-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="shimmer h-16 rounded-xl" />
            ))}
          </div>
        )}

        {dashboard && pid && (
          <div className="space-y-4">
            {/* Progress card */}
            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8b8ba3]">Progress</div>
                  <div className="mt-1 text-[26px] font-bold text-white">{Math.round(dashboard.progress * 100)}%</div>
                </div>
                <div className="text-right text-[11px] text-[#8b8ba3]">
                  {dashboard.done}/{dashboard.total} done
                </div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#7c6cf0] to-[#34d399]"
                  initial={{ width: 0 }}
                  animate={{ width: `${dashboard.progress * 100}%` }}
                  transition={{ duration: 0.8, ease: "easeOut" }}
                />
              </div>
            </div>

            {/* Suggested next action */}
            {dashboard.next_action && (
              <button
                onClick={() => onNavigateToCard(dashboard.next_action!.id)}
                className="w-full rounded-2xl border border-[#7c6cf0]/40 bg-gradient-to-br from-[#7c6cf0]/15 to-transparent p-4 text-left transition-all active:bg-[#7c6cf0]/20"
              >
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#a78bfa]">Next up</div>
                <div className="mt-1 text-[14px] font-semibold text-white">{dashboard.next_action.title}</div>
                <div className="mt-0.5 text-[11px] text-[#8b8ba3]">Ready to start</div>
              </button>
            )}

            {/* In progress */}
            {dashboard.in_progress.length > 0 && (
              <Section title="In Progress" color={STATUS_COLORS.in_progress}>
                {dashboard.in_progress.slice(0, 8).map((n) => (
                  <CardRow key={n.id} node={n} onClick={() => onNavigateToCard(n.id)} />
                ))}
              </Section>
            )}

            {/* Blocked */}
            {dashboard.blocked.length > 0 && (
              <Section title="Blocked" color={STATUS_COLORS.blocked}>
                {dashboard.blocked.slice(0, 6).map((n) => (
                  <CardRow key={n.id} node={n} onClick={() => onNavigateToCard(n.id)} />
                ))}
              </Section>
            )}

            {/* Ready */}
            {dashboard.ready.length > 0 && (
              <Section title="Ready to do" color={STATUS_COLORS.todo}>
                {dashboard.ready.slice(0, 8).map((n) => (
                  <CardRow key={n.id} node={n} onClick={() => onNavigateToCard(n.id)} />
                ))}
              </Section>
            )}

            {/* Milestones */}
            {dashboard.milestones.length > 0 && (
              <Section title="Milestones" color={NODE_TYPE_COLORS.Milestone}>
                {dashboard.milestones.slice(0, 4).map((n) => (
                  <CardRow key={n.id} node={n} onClick={() => onNavigateToCard(n.id)} />
                ))}
              </Section>
            )}

            {/* Suggestions */}
            {dashboard.suggestions.length > 0 && (
              <div className="rounded-2xl border border-[#fbbf24]/25 bg-[#fbbf24]/[0.06] p-4">
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#fbbf24]">AI Suggestions</div>
                <ul className="mt-2 space-y-1.5">
                  {dashboard.suggestions.map((s, i) => (
                    <li key={i} className="text-[12px] leading-relaxed text-[#d5d5e8]">
                      • {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Recent completed */}
            {dashboard.recent_completed.length > 0 && (
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#34d399]">Recently done</div>
                <ul className="mt-2 space-y-1">
                  {dashboard.recent_completed.map((r) => (
                    <li key={r.id} className="text-[12px] text-[#c8c8dd]">
                      ✓ {r.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {pid && !loading && !dashboard && (
          <div className="flex flex-col items-center gap-3 pt-16 text-center">
            <div className="text-[13px] text-[#8b8ba3]">Couldn&apos;t load dashboard</div>
            <button onClick={loadDashboard} className="text-[12px] text-[#7c6cf0]">
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({
  title,
  color,
  children,
}: {
  title: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 text-[10px] font-bold uppercase tracking-widest" style={{ color }}>
        {title}
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function CardRow({
  node,
  onClick,
}: {
  node: { id: string; title: string; node_type: string; status: string; priority?: string };
  onClick: () => void;
}) {
  const typeColor = NODE_TYPE_COLORS[node.node_type] ?? "#8b8ba3";
  const priority = (node as Record<string, unknown>).priority as string | undefined;
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.02] px-3 py-2.5 text-left transition-colors active:bg-white/[0.06]"
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: typeColor }} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-[#e8e8f0]">{node.title}</div>
        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[#8b8ba3]">
          <span>{node.node_type}</span>
          {priority && priority !== "none" && (
            <span style={{ color: PRIORITY_COLORS[priority] }}>
              {PRIORITY_LABELS[priority]}
            </span>
          )}
        </div>
      </div>
      <span className="text-[10px] font-medium" style={{ color: STATUS_COLORS[node.status] }}>
        {STATUS_LABELS[node.status] ?? node.status}
      </span>
    </button>
  );
}
