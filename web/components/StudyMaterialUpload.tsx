"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { apiPost } from "@/lib/api";
import {
  STUDY_SECTIONS,
  STUDY_SECTION_LABELS,
  STUDY_SECTION_COLORS,
  type StudyGenerateResponse,
  type ProjectAlphaNode,
} from "@/lib/types";

interface Props {
  projectId: string | null;
  sourceNodes: ProjectAlphaNode[];
  open: boolean;
  onClose: () => void;
  onDone: (res: StudyGenerateResponse) => void;
}

export default function StudyMaterialUpload({
  projectId,
  sourceNodes,
  open,
  onClose,
  onDone,
}: Props) {
  const [text, setText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [sections, setSections] = useState<string[]>([...STUDY_SECTIONS]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"input" | "sources">("input");

  if (!open) return null;

  const toggleSection = (s: string) => {
    setSections((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    );
  };

  const toggleSource = (id: string) => {
    setSelectedSources((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const addLink = () => {
    if (!linkUrl.trim()) return;
    const linkText = `[Link: ${linkTitle || linkUrl}]\n${linkUrl}`;
    setText((prev) => (prev ? `${prev}\n\n${linkText}` : linkText));
    setLinkUrl("");
    setLinkTitle("");
  };

  const handleGenerate = async () => {
    if (!projectId) return;
    if (!text.trim() && selectedSources.length === 0) {
      setError("Add some source material (text, links, or select existing sources).");
      return;
    }
    if (sections.length === 0) {
      setError("Select at least one section to generate.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiPost<StudyGenerateResponse>("/api/study/generate", {
        project_id: projectId,
        source_node_ids: selectedSources,
        text: text.trim(),
        generate: sections,
      });
      onDone(res);
      setText("");
      setSelectedSources([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setLoading(false);
    }
  };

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
            <h2 className="text-[16px] font-bold text-white">Study Material Generator</h2>
            <p className="text-[11px] text-[#8b8ba3]">
              Add source material and generate study resources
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
        <div className="mb-3 flex gap-1 rounded-lg bg-white/[0.04] p-0.5">
          <button
            onClick={() => setView("input")}
            className={`flex-1 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors ${
              view === "input"
                ? "bg-white/[0.08] text-white"
                : "text-[#8b8ba3] hover:text-white"
            }`}
          >
            Add Material
          </button>
          <button
            onClick={() => setView("sources")}
            className={`flex-1 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors ${
              view === "sources"
                ? "bg-white/[0.08] text-white"
                : "text-[#8b8ba3] hover:text-white"
            }`}
          >
            Select Sources ({sourceNodes.length})
          </button>
        </div>

        {view === "input" ? (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8b8ba3]">
                Paste notes, text, or content
              </label>
              <textarea
                className="input min-h-[120px] resize-none text-[12px]"
                placeholder="Paste your lecture notes, textbook content, study material..."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8b8ba3]">
                Add a link
              </label>
              <div className="flex gap-2">
                <input
                  className="input flex-1 text-[12px]"
                  placeholder="Link title (optional)"
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                />
                <input
                  className="input flex-1 text-[12px]"
                  placeholder="https://..."
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addLink()}
                />
                <button className="btn !px-3" onClick={addLink}>
                  +
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-h-[200px] space-y-1.5 overflow-y-auto">
            {sourceNodes.length === 0 ? (
              <div className="py-4 text-center text-[12px] text-[#8b8ba3]">
                No source material nodes in this project yet.
                <br />
                Add Document, Image, Website, or Research cards first.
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

        {/* Section toggles */}
        <div className="mt-4">
          <label className="mb-1.5 block text-[11px] font-medium text-[#8b8ba3]">
            Generate sections
          </label>
          <div className="flex flex-wrap gap-1.5">
            {STUDY_SECTIONS.map((s) => (
              <button
                key={s}
                onClick={() => toggleSection(s)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-all ${
                  sections.includes(s)
                    ? "text-white"
                    : "bg-white/[0.04] text-[#8b8ba3] hover:bg-white/[0.08]"
                }`}
                style={
                  sections.includes(s)
                    ? { backgroundColor: `${STUDY_SECTION_COLORS[s]}30`, color: STUDY_SECTION_COLORS[s] }
                    : undefined
                }
              >
                {STUDY_SECTION_LABELS[s]}
              </button>
            ))}
          </div>
        </div>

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
            disabled={loading || (!text.trim() && selectedSources.length === 0)}
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Generating...
              </span>
            ) : (
              "Generate Study Materials"
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

