"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiGet } from "@/lib/api";
import {
  NODE_TYPE_COLORS,
  STATUS_COLORS,
  STATUS_LABELS,
  type DashboardData,
  type Memory,
  type NextBestAction,
  type ProjectAlphaNode,
} from "@/lib/types";

interface Props {
  projectId: string | null;
  open: boolean;
  onClose: () => void;
  onNavigate: (id: string) => void;
}

export default function DashboardPanel({ projectId, open, onClose, onNavigate }: Props) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [nextBest, setNextBest] = useState<NextBestAction | null>(null);
  const [nextBestLoading, setNextBestLoading] = useState(false);

  useEffect(() => {
    if (!open || !projectId) return;
    setLoading(true);
    setNextBest(null);
    apiGet<DashboardData>(`/api/projects/${projectId}/dashboard`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));

    // Fetch AI next best action (separate call, can take a moment)
    setNextBestLoading(true);
    apiGet<NextBestAction>(`/api/projects/${projectId}/next-action`)
      .then(setNextBest)
      .catch(() => setNextBest(null))
      .finally(() => setNextBestLoading(false));
  }, [open, projectId]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            className="glass-strong fixed right-0 top-0 sm:top-[54px] bottom-0 z-[95] w-full sm:w-[440px] overflow-y-auto border-l border-white/[0.08]"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.06] bg-[#12121c]/80 px-5 py-3 backdrop-blur-xl">
              <div>
                <div className="text-[15px] font-bold text-white">Project Dashboard</div>
                <div className="text-[11px] text-[#8b8ba3]">Live overview of your project</div>
              </div>
              <button className="btn !px-2.5" onClick={onClose}>
                âœ•
              </button>
            </div>

            {loading && !data && (
              <div className="space-y-4 p-5">
                <div className="shimmer h-28 rounded-2xl" />
                <div className="shimmer h-20 rounded-2xl" />
                <div className="shimmer h-20 rounded-2xl" />
                <div className="shimmer h-20 rounded-2xl" />
              </div>
            )}

            {data && (
              <div className="space-y-4 p-5">
                {/* ===== HERO: What should I do next? ===== */}
                <NextActionHero
                  data={data}
                  aiNext={nextBest}
                  aiLoading={nextBestLoading}
                  onNavigate={onNavigate}
                  onClose={onClose}
                />

                {/* ===== Progress ===== */}
                <ProgressCard data={data} />

                {/* ===== Goals ===== */}
                {data.goals.length > 0 && (
                  <GoalSection goals={data.goals} onNavigate={onNavigate} />
                )}

                {/* ===== Upcoming tasks ===== */}
                {data.upcoming.length > 0 && (
                  <Section
                    title="Upcoming tasks"
                    color="#60a5fa"
                    count={data.upcoming.length}
                  >
                    {data.upcoming.map((n) => (
                      <TaskRow key={n.id} node={n} onNavigate={onNavigate} />
                    ))}
                  </Section>
                )}

                {/* ===== Blocked tasks ===== */}
                {data.blocked.length > 0 && (
                  <Section
                    title="Blocked tasks"
                    color={STATUS_COLORS.blocked}
                    count={data.blocked.length}
                  >
                    {data.blocked.map((n) => (
                      <TaskRow key={n.id} node={n} onNavigate={onNavigate} showBlocker />
                    ))}
                  </Section>
                )}

                {/* ===== Milestones ===== */}
                {data.milestones.length > 0 && (
                  <Section
                    title="Milestones"
                    color={NODE_TYPE_COLORS.Milestone}
                    count={data.milestones.length}
                  >
                    {data.milestones.map((n) => (
                      <TaskRow key={n.id} node={n} onNavigate={onNavigate} />
                    ))}
                  </Section>
                )}

                {/* ===== Recent decisions ===== */}
                {data.decisions.length > 0 && (
                  <DecisionSection decisions={data.decisions} />
                )}

                {/* ===== AI suggestions ===== */}
                {data.suggestions.length > 0 && (
                  <div className="rounded-2xl border border-[#fbbf24]/25 bg-[#fbbf24]/[0.06] p-4">
                    <div className="flex items-center gap-2">
                      <SparkleIcon />
                      <div className="text-[10px] font-bold uppercase tracking-widest text-[#fbbf24]">
                        AI suggestions
                      </div>
                    </div>
                    <ul className="mt-2.5 space-y-2">
                      {data.suggestions.map((s, i) => (
                        <li key={i} className="text-[12px] leading-relaxed text-[#d5d5e8]">
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* ===== Recent completed ===== */}
                {data.recent_completed.length > 0 && (
                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
                    <div className="flex items-center gap-2">
                      <CheckCircleIcon />
                      <div className="text-[10px] font-bold uppercase tracking-widest text-[#34d399]">
                        Recently completed
                      </div>
                    </div>
                    <ul className="mt-2.5 space-y-1.5">
                      {data.recent_completed.map((r) => (
                        <li key={r.id} className="flex items-center gap-2 text-[12px] text-[#c8c8dd]">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34d399]" />
                          {r.title}
                          <span className="ml-auto shrink-0 text-[10px] text-[#6b6b85]">
                            {r.node_type}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* ===== Type breakdown ===== */}
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#8b8ba3]">
                    Card types
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {Object.entries(data.by_type)
                      .sort(([, a], [, b]) => b - a)
                      .map(([t, c]) => (
                        <span key={t} className="chip">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: NODE_TYPE_COLORS[t] ?? "#8b8ba3" }}
                          />
                          {t} Ã—{c}
                        </span>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/* ===== Hero: "What should I do next?" ===== */
function NextActionHero({
  data,
  aiNext,
  aiLoading,
  onNavigate,
  onClose,
}: {
  data: DashboardData;
  aiNext: NextBestAction | null;
  aiLoading: boolean;
  onNavigate: (id: string) => void;
  onClose: () => void;
}) {
  // AI has a recommendation
  if (aiNext && aiNext.node_id) {
    // Find the full node data from dashboard
    const fullNode = [...data.ready, ...data.in_progress, ...data.upcoming].find(
      (n) => n.id === aiNext.node_id
    );

    return (
      <button
        onClick={() => {
          onNavigate(aiNext.node_id);
          onClose();
        }}
        className="w-full rounded-2xl border border-[#7c6cf0]/50 bg-gradient-to-br from-[#7c6cf0]/20 via-[#7c6cf0]/10 to-transparent p-5 text-left transition-all hover:border-[#7c6cf0] hover:shadow-[0_0_40px_rgba(124,108,240,0.25)]"
      >
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#a78bfa]">
          <TargetIcon />
          What should I do next?
        </div>

        <div className="mt-3 flex items-start gap-3">
          <span
            className="mt-0.5 h-3 w-3 shrink-0 rounded-full"
            style={{ background: fullNode ? (NODE_TYPE_COLORS[fullNode.node_type] ?? "#8b8ba3") : "#7c6cf0" }}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold leading-snug text-white">{aiNext.title}</div>
            {fullNode?.description && (
              <div className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[#c8c8dd]">
                {fullNode.description}
              </div>
            )}
          </div>
        </div>

        <div className="mt-3 rounded-xl bg-white/[0.04] px-3 py-2 text-[12px] leading-relaxed text-[#d5d5e8]">
          {aiNext.reason}
        </div>

        {fullNode && (
          <div className="mt-3 flex items-center gap-3 text-[11px] text-[#8b8ba3]">
            <span className="chip !py-0.5">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: STATUS_COLORS[fullNode.effective_status ?? fullNode.status] ?? "#8b8ba3" }}
              />
              {STATUS_LABELS[fullNode.effective_status ?? fullNode.status] ?? fullNode.status}
            </span>
            <span>{fullNode.node_type}</span>
          </div>
        )}

        <div className="mt-3 text-[11px] font-medium text-[#a78bfa]">
          Click to open this card â†’
        </div>
      </button>
    );
  }

  // AI is loading
  if (aiLoading) {
    return (
      <div className="rounded-2xl border border-[#7c6cf0]/30 bg-gradient-to-br from-[#7c6cf0]/10 to-transparent p-5">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#a78bfa]">
          <TargetIcon />
          What should I do next?
        </div>
        <div className="mt-3 flex items-center gap-3">
          <span className="shimmer h-4 w-4 rounded-full" />
          <div className="space-y-1.5">
            <div className="shimmer h-3.5 w-48 rounded" />
            <div className="shimmer h-3 w-64 rounded" />
          </div>
        </div>
      </div>
    );
  }

  // AI returned no recommendation or errored â€” fall back to basic next_action
  if (data.next_action) {
    const n = data.next_action;
    const eff = n.effective_status ?? n.status;
    const blockedCount = data.blocked.length;
    const readyCount = data.ready.length;

    return (
      <button
        onClick={() => {
          onNavigate(n.id);
          onClose();
        }}
        className="w-full rounded-2xl border border-[#7c6cf0]/50 bg-gradient-to-br from-[#7c6cf0]/20 via-[#7c6cf0]/10 to-transparent p-5 text-left transition-all hover:border-[#7c6cf0] hover:shadow-[0_0_40px_rgba(124,108,240,0.25)]"
      >
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#a78bfa]">
          <TargetIcon />
          What should I do next?
        </div>

        <div className="mt-3 flex items-start gap-3">
          <span
            className="mt-0.5 h-3 w-3 shrink-0 rounded-full"
            style={{ background: NODE_TYPE_COLORS[n.node_type] ?? "#8b8ba3" }}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold leading-snug text-white">{n.title}</div>
            {n.description && (
              <div className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[#c8c8dd]">
                {n.description}
              </div>
            )}
          </div>
        </div>

        <div className="mt-3 flex items-center gap-3 text-[11px] text-[#8b8ba3]">
          <span className="chip !py-0.5">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: STATUS_COLORS[eff] ?? "#8b8ba3" }}
            />
            {STATUS_LABELS[eff] ?? eff}
          </span>
          <span>{n.node_type}</span>
          {readyCount > 1 && <span>{readyCount - 1} more ready</span>}
          {blockedCount > 0 && (
            <span className="text-[#f87171]">{blockedCount} blocked</span>
          )}
        </div>

        <div className="mt-3 text-[11px] font-medium text-[#a78bfa]">
          Click to open this card â†’
        </div>
      </button>
    );
  }

  // Nothing at all
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#7c6cf0]/10 to-transparent p-5">
      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#a78bfa]">
        <TargetIcon />
        What should I do next?
      </div>
      <div className="mt-3 text-[13px] text-[#8b8ba3]">
        {data.total === 0
          ? "No cards yet â€” start with a Brain Dump."
          : data.done === data.total
            ? "All done! Great work."
            : "No ready tasks â€” unblock something or add new cards."}
      </div>
    </div>
  );
}

/* ===== Progress ===== */
function ProgressCard({ data }: { data: DashboardData }) {
  const pct = Math.round(data.progress * 100);
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-[#8b8ba3]">
            Progress
          </div>
          <div className="mt-1 text-[28px] font-bold text-white">{pct}%</div>
        </div>
        <div className="text-right text-[11px] text-[#8b8ba3]">
          {data.done}/{data.total} done
        </div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-[#7c6cf0] to-[#34d399]"
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      </div>
    </div>
  );
}

/* ===== Goals ===== */
function GoalSection({
  goals,
  onNavigate,
}: {
  goals: ProjectAlphaNode[];
  onNavigate: (id: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-[#8b5cf6]/25 bg-[#8b5cf6]/[0.06] p-4">
      <div className="flex items-center gap-2">
        <GoalIcon />
        <div className="text-[10px] font-bold uppercase tracking-widest text-[#8b5cf6]">
          Goals ({goals.length})
        </div>
      </div>
      <ul className="mt-2.5 space-y-2">
        {goals.map((g) => (
          <li key={g.id}>
            <button
              onClick={() => onNavigate(g.id)}
              className="w-full text-left"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: STATUS_COLORS[g.status] ?? "#8b8ba3" }}
                />
                <span className="text-[13px] font-medium text-white">{g.title}</span>
              </div>
              {g.description && (
                <div className="ml-4 mt-0.5 line-clamp-1 text-[11px] text-[#8b8ba3]">
                  {g.description}
                </div>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ===== Decisions ===== */
function DecisionSection({
  decisions,
}: {
  decisions: (ProjectAlphaNode | Memory)[];
}) {
  return (
    <div className="rounded-2xl border border-[#a78bfa]/25 bg-[#a78bfa]/[0.06] p-4">
      <div className="flex items-center gap-2">
        <DecisionIcon />
        <div className="text-[10px] font-bold uppercase tracking-widest text-[#a78bfa]">
          Recent decisions
        </div>
      </div>
      <ul className="mt-2.5 space-y-2">
        {decisions.map((d) => {
          const isNode = "node_type" in d;
          const text = isNode ? (d as ProjectAlphaNode).title : (d as Memory).content;
          const kind = isNode ? "Decision" : (d as Memory).kind;
          return (
            <li key={d.id} className="text-[12px] leading-relaxed text-[#d5d5e8]">
              <span className="mr-1.5 inline-block rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-medium uppercase text-[#a78bfa]">
                {kind}
              </span>
              {text.length > 100 ? text.slice(0, 100) + "â€¦" : text}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ===== Generic section ===== */
function Section({
  title,
  color,
  count,
  children,
}: {
  title: string;
  color: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
        <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color }}>
          {title} ({count})
        </div>
      </div>
      <ul className="mt-2.5 space-y-1.5">{children}</ul>
    </div>
  );
}

/* ===== Task row ===== */
function TaskRow({
  node,
  onNavigate,
  showBlocker,
}: {
  node: ProjectAlphaNode;
  onNavigate: (id: string) => void;
  showBlocker?: boolean;
}) {
  const eff = node.effective_status ?? node.status;
  return (
    <li>
      <button
        onClick={() => onNavigate(node.id)}
        className="w-full text-left transition-colors hover:bg-white/[0.03] -mx-2 px-2 py-1 rounded-lg"
      >
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: NODE_TYPE_COLORS[node.node_type] ?? "#8b8ba3" }}
          />
          <span className="flex-1 truncate text-[12px] text-[#d5d5e8]">{node.title}</span>
          <span className="shrink-0 text-[10px] text-[#6b6b85]">{node.node_type}</span>
        </div>
        {showBlocker && eff === "blocked" && (
          <div className="ml-4 mt-0.5 text-[10px] text-[#f87171]">Blocked by dependency</div>
        )}
      </button>
    </li>
  );
}

/* ===== Icons ===== */
function TargetIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

function GoalIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

function DecisionIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
    </svg>
  );
}

function SparkleIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </svg>
  );
}

function CheckCircleIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
      <path d="M22 4L12 14.01l-3-3" />
    </svg>
  );
}

