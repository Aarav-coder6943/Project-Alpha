"use client";

import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { apiGet, apiPost } from "@/lib/api";
import {
  STUDY_SECTION_LABELS,
  STUDY_SECTION_COLORS,
  NODE_TYPE_COLORS,
  type ProjectAlphaNode,
  type StudyProgress,
  type FlashcardReviewResponse,
} from "@/lib/types";

interface Props {
  projectId: string | null;
  nodes: ProjectAlphaNode[];
  open: boolean;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onRefresh: () => void;
  onOpenPlanGenerator: () => void;
  onOpenPlanPanel: () => void;
}

type Tab = "overview" | "flashcards" | "questions" | "guide" | "weak";

export default function StudyPanel({
  projectId,
  nodes,
  open,
  onClose,
  onNavigate,
  onRefresh,
  onOpenPlanGenerator,
  onOpenPlanPanel,
}: Props) {
  const [tab, setTab] = useState<Tab>("overview");
  const [progress, setProgress] = useState<StudyProgress | null>(null);
  const [flashcardIdx, setFlashcardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const studyNodes = nodes.filter((n) =>
    ["Flashcard", "StudyGuide", "RevisionTask", "WeakArea", "SourceMaterial", "Concept", "PracticeQuestion", "Topic"].includes(n.node_type)
  );

  const flashcards = nodes.filter((n) => n.node_type === "Flashcard");
  const questions = nodes.filter((n) => n.node_type === "PracticeQuestion");
  const guides = nodes.filter((n) => n.node_type === "StudyGuide");
  const weakAreas = nodes.filter((n) => n.node_type === "WeakArea");
  const concepts = nodes.filter((n) => n.node_type === "Concept");
  const topics = nodes.filter((n) => n.node_type === "Topic");
  const revisionTasks = nodes.filter((n) => n.node_type === "RevisionTask");

  const loadProgress = useCallback(async () => {
    if (!projectId) return;
    try {
      const p = await apiGet<StudyProgress>(`/api/study/progress/${projectId}`);
      setProgress(p);
    } catch {
      /* ignore */
    }
  }, [projectId]);

  useEffect(() => {
    if (open) loadProgress();
  }, [open, loadProgress]);

  const handleReviewFlashcard = async (quality: number) => {
    if (!flashcards[flashcardIdx]) return;
    setReviewing(true);
    try {
      await apiPost<FlashcardReviewResponse>(
        `/api/study/flashcard/${flashcards[flashcardIdx].id}/review`,
        { quality, time_spent_seconds: 0 }
      );
      setFlipped(false);
      if (flashcardIdx < flashcards.length - 1) {
        setFlashcardIdx((i) => i + 1);
      } else {
        setFlashcardIdx(0);
      }
      loadProgress();
      onRefresh();
    } catch {
      /* ignore */
    } finally {
      setReviewing(false);
    }
  };

  if (!open) return null;

  const currentCard = flashcards[flashcardIdx];
  const mastery = progress?.mastery_percentage ?? 0;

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
        className="glass-strong flex h-[85vh] w-full max-w-3xl flex-col rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-white">Study Mode</h2>
            <p className="text-[11px] text-[#8b8ba3]">
              {studyNodes.length} study materials generated
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn-secondary text-[11px]" onClick={onOpenPlanGenerator}>
              Generate Plan
            </button>
            <button className="btn-secondary text-[11px]" onClick={onOpenPlanPanel}>
              View Plan
            </button>
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b8ba3] hover:text-white"
            >
              âœ•
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-white/[0.06] px-5 py-2">
          {(
            [
              ["overview", "Overview"],
              ["flashcards", `Flashcards (${flashcards.length})`],
              ["questions", `Questions (${questions.length})`],
              ["guide", `Study Guide (${guides.length})`],
              ["weak", `Weak Areas (${weakAreas.length})`],
            ] as [Tab, string][]
          ).map(([t, label]) => (
            <button
              key={t}
              onClick={() => { setTab(t); setFlipped(false); }}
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
                {/* Mastery bar */}
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-white">Overall Mastery</span>
                    <span className="text-[13px] font-bold text-[#a78bfa]">{mastery.toFixed(0)}%</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-[#7c6cf0] to-[#a78bfa]"
                      initial={{ width: 0 }}
                      animate={{ width: `${mastery}%` }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                    />
                  </div>
                </div>

                {/* Stats grid */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: "Flashcards", value: progress?.total_flashcards ?? 0, color: "#f472b6", sub: `${progress?.reviewed_flashcards ?? 0} reviewed` },
                    { label: "Questions", value: progress?.total_questions ?? 0, color: "#60a5fa", sub: "" },
                    { label: "Weak Areas", value: progress?.weak_areas_count ?? 0, color: "#f87171", sub: "" },
                    { label: "Sources", value: progress?.source_materials_count ?? 0, color: "#fbbf24", sub: "" },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
                    >
                      <div className="text-[11px] text-[#8b8ba3]">{s.label}</div>
                      <div className="mt-1 text-[20px] font-bold" style={{ color: s.color }}>
                        {s.value}
                      </div>
                      {s.sub && <div className="text-[10px] text-[#6b6b85]">{s.sub}</div>}
                    </div>
                  ))}
                </div>

                {/* Topics */}
                {topics.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-semibold text-white">Topics</h3>
                    <div className="space-y-1.5">
                      {topics.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => onNavigate(n.id)}
                          className="flex w-full items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left transition-all hover:border-[#8b5cf6]/40 hover:bg-[#8b5cf6]/5"
                        >
                          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: "#8b5cf6" }} />
                          <span className="text-[12px] text-[#e8e8f0]">{n.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Concepts */}
                {concepts.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-semibold text-white">Key Concepts</h3>
                    <div className="space-y-1.5">
                      {concepts.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => onNavigate(n.id)}
                          className="flex w-full items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left transition-all hover:border-[#22d3ee]/40 hover:bg-[#22d3ee]/5"
                        >
                          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: "#22d3ee" }} />
                          <span className="text-[12px] text-[#e8e8f0]">{n.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Revision Tasks */}
                {revisionTasks.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-semibold text-white">Revision Tasks</h3>
                    <div className="space-y-1.5">
                      {revisionTasks.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => onNavigate(n.id)}
                          className="flex w-full items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left transition-all hover:border-[#34d399]/40 hover:bg-[#34d399]/5"
                        >
                          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: "#34d399" }} />
                          <div className="min-w-0 flex-1">
                            <span className="text-[12px] text-[#e8e8f0]">{n.title}</span>
                            {typeof n.meta?.priority === "string" && (
                              <span
                                className="ml-2 rounded px-1.5 py-0.5 text-[9px] font-medium uppercase"
                                style={{
                                  backgroundColor: n.meta.priority === "high" ? "#f8717120" : n.meta.priority === "medium" ? "#fbbf2420" : "#60a5fa20",
                                  color: n.meta.priority === "high" ? "#f87171" : n.meta.priority === "medium" ? "#fbbf24" : "#60a5fa",
                                }}
                              >
                                {String(n.meta.priority)}
                              </span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {tab === "flashcards" && (
              <motion.div
                key="flashcards"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="flex flex-col items-center"
              >
                {flashcards.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#8b8ba3]">
                    No flashcards generated yet.
                  </div>
                ) : (
                  <>
                    <div className="mb-3 text-[12px] text-[#8b8ba3]">
                      Card {flashcardIdx + 1} of {flashcards.length}
                    </div>

                    {/* Flashcard */}
                    <div
                      className="relative mb-4 flex h-[220px] w-full max-w-md cursor-pointer items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 transition-all hover:border-[#f472b6]/30"
                      onClick={() => setFlipped(!flipped)}
                    >
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={flipped ? "back" : "front"}
                          initial={{ rotateY: 90, opacity: 0 }}
                          animate={{ rotateY: 0, opacity: 1 }}
                          exit={{ rotateY: -90, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="text-center"
                        >
                          <div className="mb-2 text-[10px] uppercase tracking-widest text-[#8b8ba3]">
                            {flipped ? "Answer" : "Question"}
                          </div>
                          <div className="text-[14px] leading-relaxed text-[#e8e8f0]">
                            {flipped
                              ? currentCard?.description || String(currentCard?.meta?.flashcard_back || "")
                              : currentCard?.title || String(currentCard?.meta?.flashcard_front || "")}
                          </div>
                        </motion.div>
                      </AnimatePresence>
                      <div className="absolute bottom-2 text-[10px] text-[#6b6b85]">
                        Click to flip
                      </div>
                    </div>

                    {/* Mastery indicator */}
                    {currentCard && (
                      <div className="mb-3 flex items-center gap-2">
                        <span className="text-[11px] text-[#8b8ba3]">Mastery:</span>
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full bg-[#f472b6]"
                            style={{ width: `${Number(currentCard.meta?.mastery_level ?? 0)}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-[#f472b6]">
                          {Number(currentCard.meta?.mastery_level ?? 0)}%
                        </span>
                      </div>
                    )}

                    {/* Review buttons */}
                    {flipped && (
                      <div className="flex gap-2">
                        {[
                          { q: 1, label: "Again", color: "#f87171" },
                          { q: 3, label: "Good", color: "#fbbf24" },
                          { q: 5, label: "Easy", color: "#34d399" },
                        ].map(({ q, label, color }) => (
                          <button
                            key={q}
                            onClick={() => handleReviewFlashcard(q)}
                            disabled={reviewing}
                            className="rounded-lg px-4 py-2 text-[12px] font-medium text-white transition-all hover:opacity-80"
                            style={{ backgroundColor: `${color}30`, color }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Navigation */}
                    <div className="mt-4 flex gap-2">
                      <button
                        className="btn-secondary text-[12px]"
                        onClick={() => { setFlashcardIdx(Math.max(0, flashcardIdx - 1)); setFlipped(false); }}
                        disabled={flashcardIdx === 0}
                      >
                        Previous
                      </button>
                      <button
                        className="btn-secondary text-[12px]"
                        onClick={() => { setFlashcardIdx(Math.min(flashcards.length - 1, flashcardIdx + 1)); setFlipped(false); }}
                        disabled={flashcardIdx >= flashcards.length - 1}
                      >
                        Next
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            )}

            {tab === "questions" && (
              <motion.div
                key="questions"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-2"
              >
                {questions.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#8b8ba3]">
                    No practice questions generated yet.
                  </div>
                ) : (
                  questions.map((q, i) => (
                    <QuestionCard key={q.id} node={q} index={i} onNavigate={onNavigate} />
                  ))
                )}
              </motion.div>
            )}

            {tab === "guide" && (
              <motion.div
                key="guide"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-3"
              >
                {guides.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#8b8ba3]">
                    No study guide generated yet.
                  </div>
                ) : (
                  guides.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => onNavigate(g.id)}
                      className="w-full rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-left transition-all hover:border-[#a78bfa]/40 hover:bg-[#a78bfa]/5"
                    >
                      <div className="mb-1 text-[13px] font-semibold text-[#e8e8f0]">
                        {g.title}
                      </div>
                      <div className="text-[12px] leading-relaxed text-[#8b8ba3] line-clamp-3">
                        {g.description}
                      </div>
                      {Array.isArray(g.meta?.key_points) && g.meta.key_points.length > 0 && (
                        <div className="mt-2">
                          <div className="text-[10px] uppercase tracking-wider text-[#6b6b85]">
                            Key Points
                          </div>
                          <div className="mt-1 space-y-0.5">
                            {(g.meta.key_points as string[]).slice(0, 3).map((kp: string, i: number) => (
                              <div key={i} className="flex items-start gap-1.5 text-[11px] text-[#a78bfa]">
                                <span className="mt-0.5">â€¢</span>
                                <span>{kp}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </button>
                  ))
                )}
              </motion.div>
            )}

            {tab === "weak" && (
              <motion.div
                key="weak"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-2"
              >
                {weakAreas.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#8b8ba3]">
                    No weak areas identified yet.
                  </div>
                ) : (
                  weakAreas.map((w) => (
                    <button
                      key={w.id}
                      onClick={() => onNavigate(w.id)}
                      className="w-full rounded-xl border border-[#f87171]/20 bg-[#f87171]/5 p-4 text-left transition-all hover:border-[#f87171]/40"
                    >
                      <div className="mb-1 text-[13px] font-semibold text-[#e8e8f0]">
                        {w.title}
                      </div>
                      <div className="text-[12px] text-[#8b8ba3]">{w.description}</div>
                      {typeof w.meta?.suggestion === "string" && w.meta.suggestion && (
                        <div className="mt-2 rounded-lg bg-white/[0.04] px-3 py-2 text-[11px] text-[#fbbf24]">
                          {w.meta.suggestion}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
}

function QuestionCard({
  node,
  index,
  onNavigate,
}: {
  node: ProjectAlphaNode;
  index: number;
  onNavigate: (id: string) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const difficulty = String(node.meta?.difficulty ?? "medium");
  const diffColor = difficulty === "hard" ? "#f87171" : difficulty === "medium" ? "#fbbf24" : "#34d399";

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="text-[12px] font-medium text-[#e8e8f0]">
          {index + 1}. {node.title}
        </div>
        <span
          className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium uppercase"
          style={{ backgroundColor: `${diffColor}20`, color: diffColor }}
        >
          {difficulty}
        </span>
      </div>

      {typeof node.meta?.question_topic === "string" && node.meta.question_topic && (
        <div className="mb-2 text-[10px] text-[#8b8ba3]">
          Topic: {node.meta.question_topic}
        </div>
      )}

      <button
        onClick={() => setRevealed(!revealed)}
        className="text-[11px] text-[#7c6cf0] hover:text-[#a78bfa]"
      >
        {revealed ? "Hide answer" : "Reveal answer"}
      </button>

      {revealed && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          className="mt-2 rounded-lg bg-white/[0.04] px-3 py-2 text-[12px] leading-relaxed text-[#c8c8dd]"
        >
          {node.description}
        </motion.div>
      )}

      <button
        onClick={() => onNavigate(node.id)}
        className="mt-2 text-[10px] text-[#6b6b85] hover:text-[#8b8ba3]"
      >
        Open in canvas â†’
      </button>
    </div>
  );
}

