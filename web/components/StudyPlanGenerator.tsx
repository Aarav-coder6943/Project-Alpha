"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { apiPost } from "@/lib/api";
import {
  KNOWLEDGE_LEVELS,
  KNOWLEDGE_LEVEL_LABELS,
  KNOWLEDGE_LEVEL_COLORS,
  type StudyPlanResponse,
  type ProjectAlphaNode,
} from "@/lib/types";

interface Props {
  projectId: string | null;
  sourceNodes: ProjectAlphaNode[];
  open: boolean;
  onClose: () => void;
  onDone: (res: StudyPlanResponse) => void;
}

export default function StudyPlanGenerator({
  projectId,
  sourceNodes,
  open,
  onClose,
  onDone,
}: Props) {
  const [examDate, setExamDate] = useState("");
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [knowledge, setKnowledge] = useState<string>("beginner");
  const [text, setText] = useState("");
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [subjects, setSubjects] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"form" | "sources">("form");

  if (!open) return null;

  // Minimum date is today
  const today = new Date().toISOString().split("T")[0];

  const toggleSource = (id: string) => {
    setSelectedSources((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGenerate = async () => {
    if (!projectId) return;
    if (!examDate) {
      setError("Please select an exam date.");
      return;
    }
    if (!text.trim() && selectedSources.length === 0) {
      setError("Add study material (text or select source nodes).");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const subjectList = subjects
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiPost<StudyPlanResponse>("/api/study/plan/generate", {
        project_id: projectId,
        exam_date: examDate,
        available_hours_per_day: hoursPerDay,
        source_node_ids: selectedSources,
        text: text.trim(),
        current_knowledge: knowledge,
        subjects: subjectList.length > 0 ? subjectList : undefined,
      });
      onDone(res);
      // Reset form
      setExamDate("");
      setText("");
      setSelectedSources([]);
      setSubjects("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setLoading(false);
    }
  };

  // Calculate days until exam for preview
  const daysUntil = examDate
    ? Math.max(0, Math.ceil((new Date(examDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;
  const totalHours = daysUntil * hoursPerDay;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="glass-strong w-full max-w-lg rounded-2xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-bold text-white">Study Plan Generator</h2>
            <p className="text-[11px] text-[#8b8ba3]">
              Generate a structured plan for your exam
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b8ba3] hover:text-white"
          >
            âœ•
          </button>
        </div>

        {/* Tab toggle */}
        <div className="mb-4 flex gap-1 rounded-lg bg-white/[0.04] p-0.5">
          <button
            onClick={() => setView("form")}
            className={`flex-1 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors ${
              view === "form"
                ? "bg-white/[0.08] text-white"
                : "text-[#8b8ba3] hover:text-white"
            }`}
          >
            Plan Details
          </button>
          <button
            onClick={() => setView("sources")}
            className={`flex-1 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors ${
              view === "sources"
                ? "bg-white/[0.08] text-white"
                : "text-[#8b8ba3] hover:text-white"
            }`}
          >
            Source Material ({sourceNodes.length})
          </button>
        </div>

        {view === "form" ? (
          <div className="space-y-4">
            {/* Exam date */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8b8ba3]">
                Exam Date *
              </label>
              <input
                type="date"
                className="input text-[12px]"
                min={today}
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
              />
            </div>

            {/* Hours per day */}
            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#8b8ba3]">
                <span>Available Hours per Day</span>
                <span className="text-[#7c6cf0]">{hoursPerDay}h/day</span>
              </label>
              <input
                type="range"
                min="0.5"
                max="8"
                step="0.5"
                value={hoursPerDay}
                onChange={(e) => setHoursPerDay(parseFloat(e.target.value))}
                className="w-full accent-[#7c6cf0]"
              />
              <div className="flex justify-between text-[9px] text-[#6b6b85]">
                <span>0.5h</span>
                <span>4h</span>
                <span>8h</span>
              </div>
            </div>

            {/* Knowledge level */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8b8ba3]">
                Current Knowledge Level
              </label>
              <div className="flex gap-2">
                {KNOWLEDGE_LEVELS.map((level) => (
                  <button
                    key={level}
                    onClick={() => setKnowledge(level)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-[12px] font-medium transition-all ${
                      knowledge === level
                        ? "border-transparent"
                        : "border-white/[0.06] bg-white/[0.02] text-[#8b8ba3] hover:border-white/[0.12]"
                    }`}
                    style={
                      knowledge === level
                        ? {
                            backgroundColor: `${KNOWLEDGE_LEVEL_COLORS[level]}20`,
                            color: KNOWLEDGE_LEVEL_COLORS[level],
                            borderColor: `${KNOWLEDGE_LEVEL_COLORS[level]}40`,
                          }
                        : undefined
                    }
                  >
                    {KNOWLEDGE_LEVEL_LABELS[level]}
                  </button>
                ))}
              </div>
            </div>

            {/* Study material */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8b8ba3]">
                Study Material / Syllabus
              </label>
              <textarea
                className="input min-h-[100px] resize-none text-[12px]"
                placeholder="Paste your syllabus, topics to cover, or notes about what you need to study..."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>

            {/* Optional subjects */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8b8ba3]">
                Subjects (optional, comma-separated)
              </label>
              <input
                className="input text-[12px]"
                placeholder="e.g. Physics, Chemistry, Math"
                value={subjects}
                onChange={(e) => setSubjects(e.target.value)}
              />
            </div>

            {/* Time preview */}
            {examDate && (
              <div className="rounded-xl border border-[#7c6cf0]/20 bg-[#7c6cf0]/5 p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-[#8b8ba3]">Days until exam</span>
                  <span className="font-bold text-[#7c6cf0]">{daysUntil}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[12px]">
                  <span className="text-[#8b8ba3]">Total study hours</span>
                  <span className="font-bold text-[#a78bfa]">{totalHours.toFixed(0)}h</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="max-h-[250px] space-y-1.5 overflow-y-auto">
            {sourceNodes.length === 0 ? (
              <div className="py-4 text-center text-[12px] text-[#8b8ba3]">
                No source material nodes in this project yet.
                <br />
                Add Document, Research, or Topic cards first, or paste material in the form.
              </div>
            ) : (
              sourceNodes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => toggleSource(n.id)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left transition-all ${
                    selectedSources.includes(n.id)
                      ? "border-[#7c6cf0]/60 bg-[#7c6cf0]/10"
                      : "border-white/[0.05] bg-white/[0.02] hover:border-white/[0.12]"
                  }`}
                >
                  <div
                    className={`flex h-4 w-4 items-center justify-center rounded border ${
                      selectedSources.includes(n.id)
                        ? "border-[#7c6cf0] bg-[#7c6cf0]"
                        : "border-white/20"
                    }`}
                  >
                    {selectedSources.includes(n.id) && (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3}>
                        <path d="M5 12l5 5L20 7" />
                      </svg>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium text-[#e8e8f0]">
                      {n.title}
                    </div>
                    <div className="text-[10px] text-[#8b8ba3]">{n.node_type}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-[12px] text-red-400">
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn"
            onClick={handleGenerate}
            disabled={loading || !examDate || (!text.trim() && selectedSources.length === 0)}
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Generating Plan...
              </span>
            ) : (
              "Generate Study Plan"
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

