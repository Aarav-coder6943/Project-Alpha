"use client";

import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { apiGet, apiPost } from "@/lib/api";
import {
  NODE_TYPE_COLORS,
  type ProjectAlphaNode,
  type StudyPlanResponse,
  type StudyScheduleResponse,
  type StudyScheduleEntry,
} from "@/lib/types";

interface Props {
  projectId: string | null;
  nodes: ProjectAlphaNode[];
  open: boolean;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onRefresh: () => void;
}

type Tab = "tree" | "schedule" | "overview";

export default function StudyPlanPanel({
  projectId,
  nodes,
  open,
  onClose,
  onNavigate,
  onRefresh,
}: Props) {
  const [tab, setTab] = useState<Tab>("overview");
  const [schedule, setSchedule] = useState<StudyScheduleResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Find plan nodes (goal, milestones, tasks that are ai_generated)
  const planGoal = nodes.find(
    (n) => n.node_type === "Goal" && n.meta?.study_section === "plan_goal"
  );
  const planSubjects = nodes.filter(
    (n) => n.node_type === "Milestone" && n.meta?.study_section === "plan_subject"
  );
  const planTopics = nodes.filter(
    (n) => n.node_type === "Task" && n.meta?.study_section === "plan_topic"
  );
  const planPractice = nodes.filter(
    (n) => n.node_type === "PracticeQuestion" && n.meta?.study_section === "plan_practice"
  );
  const planRevision = nodes.filter(
    (n) => n.node_type === "RevisionTask" && n.meta?.study_section === "plan_revision"
  );

  const loadSchedule = useCallback(async () => {
    if (!projectId) return;
    try {
      const s = await apiGet<StudyScheduleResponse>(`/api/study/plan/schedule/${projectId}`);
      setSchedule(s);
    } catch {
      /* ignore */
    }
  }, [projectId]);

  useEffect(() => {
    if (open) loadSchedule();
  }, [open, loadSchedule]);

  if (!open) return null;

  const examDate = planGoal?.meta?.exam_date as string | undefined;
  const daysUntil = (planGoal?.meta?.days_until_exam as number) ?? 0;
  const totalHours = (planGoal?.meta?.total_study_hours as number) ?? 0;
  const knowledge = (planGoal?.meta?.current_knowledge as string) ?? "unknown";

  const dailySchedule = schedule?.daily_schedule ?? {};
  const sortedDates = Object.keys(dailySchedule).sort();
  const today = new Date().toISOString().split("T")[0];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[108] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="glass-strong flex h-[85vh] w-full max-w-4xl flex-col rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-white">
              {planGoal?.title ?? "Study Plan"}
            </h2>
            <p className="text-[11px] text-[#8b8ba3]">
              {examDate ? `Exam: ${examDate}` : "No plan generated yet"}
              {daysUntil > 0 && ` â€” ${daysUntil} days left`}
              {totalHours > 0 && ` â€” ${totalHours.toFixed(0)} hours total`}
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b8ba3] hover:text-white"
          >
            âœ•
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-white/[0.06] px-5 py-2">
          {(
            [
              ["overview", "Overview"],
              ["tree", "Plan Structure"],
              ["schedule", `Daily Schedule (${sortedDates.length} days)`],
            ] as [Tab, string][]
          ).map(([t, label]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                tab === t
                  ? "bg-white/[0.08] text-white"
                  : "text-[#8b8ba3] hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          <AnimatePresence mode="wait">
            {tab === "overview" && (
              <motion.div
                key="overview"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                {/* Stats grid */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: "Days Left", value: daysUntil, color: daysUntil <= 7 ? "#f87171" : "#34d399" },
                    { label: "Total Hours", value: totalHours.toFixed(0), color: "#7c6cf0" },
                    { label: "Subjects", value: planSubjects.length, color: "#60a5fa" },
                    { label: "Topics", value: planTopics.length, color: "#22d3ee" },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
                    >
                      <div className="text-[11px] text-[#8b8ba3]">{s.label}</div>
                      <div className="mt-1 text-[20px] font-bold" style={{ color: s.color }}>
                        {s.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Knowledge level */}
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <div className="text-[11px] text-[#8b8ba3]">Knowledge Level</div>
                  <div className="mt-1 text-[13px] font-medium capitalize text-[#e8e8f0]">
                    {knowledge}
                  </div>
                </div>

                {/* Subjects */}
                {planSubjects.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-semibold text-white">Subjects</h3>
                    <div className="space-y-1.5">
                      {planSubjects.map((s) => {
                        const weight = ((s.meta?.exam_weight as number) ?? 0) * 100;
                        const hours = (s.meta?.time_hours as number) ?? 0;
                        return (
                          <button
                            key={s.id}
                            onClick={() => onNavigate(s.id)}
                            className="flex w-full items-center justify-between rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left transition-all hover:border-[#60a5fa]/40 hover:bg-[#60a5fa]/5"
                          >
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-2 rounded-full" style={{ backgroundColor: "#60a5fa" }} />
                              <span className="text-[12px] text-[#e8e8f0]">{s.title}</span>
                            </div>
                            <div className="flex items-center gap-3 text-[10px] text-[#8b8ba3]">
                              <span>{weight.toFixed(0)}% weight</span>
                              <span>{hours.toFixed(0)}h</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quick stats */}
                <div className="flex gap-4 text-[12px] text-[#8b8ba3]">
                  <span>{planPractice.length} practice sessions</span>
                  <span>{planRevision.length} revision sessions</span>
                </div>
              </motion.div>
            )}

            {tab === "tree" && (
              <motion.div
                key="tree"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-2"
              >
                {!planGoal ? (
                  <div className="py-10 text-center text-[13px] text-[#8b8ba3]">
                    No study plan generated yet.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {/* Goal node */}
                    <TreeNode
                      node={planGoal}
                      level={0}
                      onNavigate={onNavigate}
                      color="#8b5cf6"
                    />

                    {/* Subjects */}
                    {planSubjects.map((subject) => {
                      const subjectTopics = planTopics.filter(
                        (t) => t.meta?.subject === subject.title
                      );
                      const subjectPractice = planPractice.filter(
                        (p) => p.meta?.subject === subject.title
                      );
                      const subjectRevision = planRevision.filter(
                        (r) => r.meta?.subject === subject.title
                      );

                      return (
                        <div key={subject.id}>
                          <TreeNode
                            node={subject}
                            level={1}
                            onNavigate={onNavigate}
                            color="#60a5fa"
                          />

                          {/* Topics under this subject */}
                          {subjectTopics.map((topic) => (
                            <TreeNode
                              key={topic.id}
                              node={topic}
                              level={2}
                              onNavigate={onNavigate}
                              color="#22d3ee"
                            />
                          ))}

                          {/* Practice under this subject */}
                          {subjectPractice.map((p) => (
                            <TreeNode
                              key={p.id}
                              node={p}
                              level={3}
                              onNavigate={onNavigate}
                              color="#fbbf24"
                            />
                          ))}

                          {/* Revision under this subject */}
                          {subjectRevision.map((r) => (
                            <TreeNode
                              key={r.id}
                              node={r}
                              level={3}
                              onNavigate={onNavigate}
                              color="#34d399"
                            />
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {tab === "schedule" && (
              <motion.div
                key="schedule"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-3"
              >
                {sortedDates.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#8b8ba3]">
                    No daily schedule available.
                  </div>
                ) : (
                  <>
                    {/* Date selector */}
                    <div className="flex flex-wrap gap-1.5">
                      {sortedDates.map((date) => {
                        const isPast = date < today;
                        const isToday = date === today;
                        return (
                          <button
                            key={date}
                            onClick={() => setSelectedDate(selectedDate === date ? null : date)}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                              selectedDate === date
                                ? "bg-[#7c6cf0] text-white"
                                : isToday
                                  ? "border border-[#7c6cf0]/40 bg-[#7c6cf0]/10 text-[#7c6cf0]"
                                  : isPast
                                    ? "bg-white/[0.04] text-[#6b6b85]"
                                    : "bg-white/[0.04] text-[#8b8ba3] hover:bg-white/[0.08]"
                            }`}
                          >
                            {formatDateShort(date)}
                            {isToday && " (Today)"}
                          </button>
                        );
                      })}
                    </div>

                    {/* Schedule for selected date (or all) */}
                    {selectedDate ? (
                      <ScheduleDay
                        date={selectedDate}
                        entries={dailySchedule[selectedDate] || []}
                      />
                    ) : (
                      sortedDates.slice(0, 14).map((date) => (
                        <ScheduleDay
                          key={date}
                          date={date}
                          entries={dailySchedule[date] || []}
                          compact
                        />
                      ))
                    )}
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
}

function TreeNode({
  node,
  level,
  onNavigate,
  color,
}: {
  node: ProjectAlphaNode;
  level: number;
  onNavigate: (id: string) => void;
  color: string;
}) {
  const indent = level * 24;
  const hours = (node.meta?.time_hours as number) ?? 0;
  const status = node.status;

  return (
    <button
      onClick={() => onNavigate(node.id)}
      className="flex w-full items-center gap-2 rounded-lg border border-white/[0.04] bg-white/[0.01] px-3 py-2 text-left transition-all hover:border-white/[0.1] hover:bg-white/[0.03]"
      style={{ paddingLeft: `${12 + indent}px` }}
    >
      {/* Status dot */}
      <div
        className="h-2 w-2 shrink-0 rounded-full"
        style={{
          backgroundColor:
            status === "done" ? "#34d399" : status === "in_progress" ? "#60a5fa" : color,
        }}
      />

      {/* Type badge */}
      <span
        className="shrink-0 rounded px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider"
        style={{ backgroundColor: `${color}20`, color }}
      >
        {node.node_type === "PracticeQuestion"
          ? "Practice"
          : node.node_type === "RevisionTask"
            ? "Revision"
            : node.node_type}
      </span>

      {/* Title */}
      <span className="min-w-0 flex-1 truncate text-[12px] text-[#e8e8f0]">
        {node.title}
      </span>

      {/* Hours */}
      {hours > 0 && (
        <span className="shrink-0 text-[10px] text-[#8b8ba3]">
          {hours.toFixed(1)}h
        </span>
      )}

      {/* Status */}
      {status === "done" && (
        <span className="shrink-0 text-[10px] text-[#34d399]">âœ“</span>
      )}
    </button>
  );
}

function ScheduleDay({
  date,
  entries,
  compact = false,
}: {
  date: string;
  entries: StudyScheduleEntry[];
  compact?: boolean;
}) {
  const today = new Date().toISOString().split("T")[0];
  const isToday = date === today;

  const totalHours = entries.reduce((sum, e) => {
    // Parse hours from message if available
    const match = e.message?.match(/Hours:\s*([\d.]+)/);
    return sum + (match ? parseFloat(match[1]) : 1);
  }, 0);

  return (
    <div
      className={`rounded-xl border p-3 ${
        isToday
          ? "border-[#7c6cf0]/30 bg-[#7c6cf0]/5"
          : "border-white/[0.05] bg-white/[0.02]"
      }`}
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[#e8e8f0]">
            {formatDateLong(date)}
          </span>
          {isToday && (
            <span className="rounded bg-[#7c6cf0]/20 px-1.5 py-0.5 text-[9px] font-medium text-[#7c6cf0]">
              TODAY
            </span>
          )}
        </div>
        <span className="text-[11px] text-[#8b8ba3]">
          {entries.length} tasks Â· {totalHours.toFixed(1)}h
        </span>
      </div>

      {!compact && entries.length > 0 && (
        <div className="space-y-1">
          {entries.map((entry) => {
            const activityMatch = entry.message?.match(/Activity:\s*(\w+)/);
            const activity = activityMatch ? activityMatch[1] : "learn";
            const activityColor =
              activity === "revision"
                ? "#34d399"
                : activity === "practice"
                  ? "#fbbf24"
                  : "#60a5fa";

            return (
              <div
                key={entry.reminder_id}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${
                  entry.completed ? "opacity-50" : ""
                }`}
              >
                <div
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activityColor }}
                />
                <span className="text-[11px] text-[#c8c8dd]">{entry.title}</span>
                <span className="ml-auto text-[10px] text-[#6b6b85]">{entry.time}</span>
                {entry.completed && (
                  <span className="text-[10px] text-[#34d399]">âœ“</span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {compact && entries.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {entries.slice(0, 4).map((entry) => (
            <span
              key={entry.reminder_id}
              className="rounded bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-[#8b8ba3]"
            >
              {entry.title.length > 30 ? entry.title.slice(0, 30) + "..." : entry.title}
            </span>
          ))}
          {entries.length > 4 && (
            <span className="text-[9px] text-[#6b6b85]">+{entries.length - 4} more</span>
          )}
        </div>
      )}
    </div>
  );
}

function formatDateShort(dateStr: string): string {
  try {
    const d = new Date(dateStr + "T00:00:00");
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return dateStr;
  }
}

function formatDateLong(dateStr: string): string {
  try {
    const d = new Date(dateStr + "T00:00:00");
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

