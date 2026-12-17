"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiPost } from "@/lib/api";
import type { NodeDumpResponse } from "@/lib/types";

interface Props {
  nodeId?: string | null;
  nodeTitle?: string;
  open: boolean;
  onClose: () => void;
  onDone: (summary: string) => void;
}

export default function NodeDumpModal({ nodeId, nodeTitle, open, onClose, onDone }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NodeDumpResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setText("");
      setResult(null);
      setError("");
    }
  }, [open]);

  const submit = async () => {
    if (busy || !nodeId) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<NodeDumpResponse>(`/api/nodes/${nodeId}/dump`, {
        text: text.trim(),
      });
      setResult(res);
      onDone(res.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 14 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
            className="glass-strong h-full sm:h-auto w-full sm:max-w-[560px] sm:rounded-2xl p-5 shadow-2xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#9f4bd6] to-[#6a2fb8]">
                <Spark />
              </div>
              <div>
                <div className="text-[15px] font-bold text-white">Autonomous AI Dump</div>
                <div className="text-[11px] text-[#8b8ba3]">
                  {nodeTitle ? <>Mapping the idea space of <span className="text-[#c084fc]">“{nodeTitle}”</span></> : "Mapping an idea space"}
                </div>
              </div>
              <button className="ml-auto text-[#8b8ba3] hover:text-white" onClick={onClose}>
                ✕
              </button>
            </div>

            <textarea
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Add raw thoughts to map… ideas, constraints, directions, open questions. Leave empty to work from the card alone."
              className="input mt-4 min-h-[120px] resize-y text-[13px] leading-relaxed"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#8b8ba3]">
              The AI autonomously expands this card into 4–10 connected sub-cards (sub-ideas, actions, risks, questions), links them, and remembers the result in card memory.
            </p>

            {error && <div className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}

            {result && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-3 rounded-xl border border-[#c084fc]/25 bg-[#c084fc]/[0.08] p-3"
              >
                <div className="text-[13px] font-semibold text-[#d6b3ff]">{result.summary}</div>
                <div className="mt-1 text-[12px] text-[#c8c8dd]">
                  Mapped into {result.created_nodes} cards · {result.created_edges} connections
                </div>
              </motion.div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button className="btn" onClick={onClose}>
                {result ? "Done" : "Cancel"}
              </button>
              {!result && (
                <button
                  className="btn btn-primary"
                  onClick={submit}
                  disabled={busy}
                  style={{ background: "linear-gradient(135deg,#9b4bd6,#6f2fc4)" }}
                >
                  {busy ? (
                    <>
                      <span className="shimmer h-3 w-3 rounded-full" /> Mapping…
                    </>
                  ) : (
                    <>
                      <Spark /> Map idea space
                    </>
                  )}
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Spark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </svg>
  );
}