"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Approval, ApprovalApproveResponse } from "@/lib/types";

interface Props {
  open: boolean;
  approvals: Approval[];
  onClose: () => void;
  onApprove: (id: string) => Promise<ApprovalApproveResponse>;
  onReject: (id: string) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
}

const KIND_LABELS: Record<string, string> = {
  coding: "Coding task",
  cleanup_orphans: "Clean up orphans",
  delete_node: "Delete card",
};

const KIND_COLORS: Record<string, string> = {
  coding: "#34d399",
  cleanup_orphans: "#fbbf24",
  delete_node: "#f87171",
};

export default function ApprovalReviewModal({
  open,
  approvals,
  onClose,
  onApprove,
  onReject,
  onDismiss,
}: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [decided, setDecided] = useState<Record<string, ApprovalApproveResponse | { rejected: true }>>({});

  const approve = async (a: Approval) => {
    setBusyId(a.id);
    try {
      const res = await onApprove(a.id);
      setDecided((d) => ({ ...d, [a.id]: res }));
    } catch (e) {
      console.error(e);
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (a: Approval) => {
    setBusyId(a.id);
    try {
      await onReject(a.id);
      setDecided((d) => ({ ...d, [a.id]: { rejected: true } }));
    } catch (e) {
      console.error(e);
    } finally {
      setBusyId(null);
    }
  };

  const dismiss = async (a: Approval) => {
    setBusyId(a.id);
    try {
      await onDismiss(a.id);
      setDecided((d) => ({ ...d, [a.id]: { rejected: true } }));
    } catch (e) {
      console.error(e);
    } finally {
      setBusyId(null);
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
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="glass-strong h-full sm:h-auto max-h-[82vh] sm:max-h-[82vh] w-full sm:max-w-[600px] overflow-y-auto sm:rounded-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldIcon />
                <h2 className="text-[15px] font-semibold text-white">Review — approval workflow</h2>
              </div>
              <button className="text-[#8b8ba3] transition-colors hover:text-white" onClick={onClose}>
                ✕
              </button>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#8b8ba3]">
              AI actions never run silently. Preview what each one proposes, then approve, reject,
              or dismiss it. Nothing executes until you approve.
            </p>

            {approvals.length === 0 && Object.keys(decided).length === 0 && (
              <div className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-8 text-center text-[12px] text-[#8b8ba3]">
                No pending approvals.
              </div>
            )}

            {approvals.length > 0 && (
              <div className="mt-4 space-y-3">
                {approvals.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="chip !py-0.5 text-[9px]"
                          style={{ color: KIND_COLORS[a.kind] ?? "#8b8ba3" }}
                        >
                          {KIND_LABELS[a.kind] ?? a.kind}
                        </span>
                        <span className="text-[12px] font-semibold text-white">{a.title}</span>
                      </div>
                      {busyId === a.id && <span className="shimmer h-3 w-3 rounded-full" />}
                    </div>
                    {a.description && (
                      <p className="mt-1 text-[11px] leading-relaxed text-[#8b8ba3]">{a.description}</p>
                    )}
                    <PreviewBlock a={a} />
                    <div className="mt-2.5 flex gap-1.5">
                      <button
                        className="btn btn-primary !py-1 text-[11px]"
                        disabled={busyId === a.id}
                        onClick={() => approve(a)}
                      >
                        Approve &amp; execute
                      </button>
                      <button
                        className="btn !py-1 text-[11px] !text-[#fca5a5] hover:!border-[#f87171]/50"
                        disabled={busyId === a.id}
                        onClick={() => reject(a)}
                      >
                        Reject
                      </button>
                      <button
                        className="btn ml-auto !py-1 text-[10px] !text-[#8b8ba3]"
                        disabled={busyId === a.id}
                        onClick={() => dismiss(a)}
                        title="Remove from the queue without executing"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {Object.keys(decided).length > 0 && (
              <div className="mt-4 border-t border-white/[0.06] pt-3">
                <div className="pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8b8ba3]">
                  Decided
                </div>
                <div className="space-y-2">
                  {Object.entries(decided).map(([id, d]) => {
                    const executed = "approval" in d;
                    return (
                      <div
                        key={id}
                        className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                          executed
                            ? "border-[#34d399]/25 bg-[#34d399]/[0.06] text-[#c8f7e3]"
                            : "border-[#f87171]/25 bg-[#f87171]/[0.06] text-[#fecaca]"
                        }`}
                      >
                        {executed
                          ? (d.approval.title ?? d.approval.id) + " — executed"
                          : "Approval dismissed/rejected"}
                        {executed && d.result && (
                          <div className="mt-1 whitespace-pre-wrap text-[10px] text-[#8b8ba3]">
                            {typeof d.result.summary === "string"
                              ? d.result.summary
                              : typeof d.result.detail === "string"
                                ? d.result.detail
                                : JSON.stringify(d.result).slice(0, 300)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function PreviewBlock({ a }: { a: Approval }) {
  const p = a.preview ?? {};
  if (a.kind === "coding") {
    return (
      <div className="mt-2 space-y-1.5">
        {typeof p.proposal === "string" && p.proposal && (
          <div className="rounded-lg border border-[#34d399]/20 bg-[#34d399]/[0.04] p-2">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-[#6ee7b7]">
              AI proposal
            </div>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed text-[#d5d5e8]">
              {p.proposal}
            </pre>
          </div>
        )}
        {Array.isArray(p.acceptance_criteria) && (p.acceptance_criteria as string[]).length > 0 && (
          <div className="flex flex-wrap gap-1">
            {(p.acceptance_criteria as string[]).map((c) => (
              <span key={c} className="chip !py-0.5 text-[9px] !text-[#8b8ba3]">{c}</span>
            ))}
          </div>
        )}
        {typeof p.prompt === "string" && p.prompt && (
          <details className="rounded-lg border border-white/[0.06] p-2">
            <summary className="cursor-pointer text-[10px] text-[#8b8ba3]">
              Composed task prompt ({p.prompt.length.toLocaleString()} chars)
            </summary>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[10px] leading-relaxed text-[#8b8ba3]">
              {p.prompt}
            </pre>
          </details>
        )}
      </div>
    );
  }
  if (a.kind === "cleanup_orphans") {
    const orphans = Array.isArray(p.orphans) ? (p.orphans as string[]) : [];
    return (
      <div className="mt-2 rounded-lg border border-[#fbbf24]/20 bg-[#fbbf24]/[0.04] p-2">
        <div className="text-[11px] font-semibold text-[#fde68a]">
          Will remove {Number(p.removed_nodes ?? 0)} orphaned card(s), {Number(p.removed_edges ?? 0)} link(s)
        </div>
        {orphans.length > 0 && (
          <ul className="mt-1 max-h-32 space-y-0.5 overflow-auto text-[10px] text-[#c8c8dd]">
            {orphans.map((o) => (
              <li key={o}>• {o}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if (a.kind === "delete_node") {
    const children = Array.isArray(p.children) ? (p.children as string[]) : [];
    return (
      <div className="mt-2 rounded-lg border border-[#f87171]/20 bg-[#f87171]/[0.04] p-2">
        <div className="text-[11px] font-semibold text-[#fecaca]">
          Delete {typeof p.node === "string" ? p.node : "card"} — {Number(p.would_delete ?? 1)} card(s) total
        </div>
        {children.length > 0 && (
          <ul className="mt-1 max-h-32 space-y-0.5 overflow-auto text-[10px] text-[#c8c8dd]">
            {children.map((c) => (
              <li key={c}>• {c}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-white/[0.03] p-2 text-[10px] text-[#8b8ba3]">
      {JSON.stringify(p, null, 2)}
    </pre>
  );
}

function ShieldIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="text-[#fbbf24]">
      <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}