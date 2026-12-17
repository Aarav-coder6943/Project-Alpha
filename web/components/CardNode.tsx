"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { motion } from "framer-motion";
import { NODE_TYPE_COLORS, PRIORITY_COLORS, PRIORITY_LABELS, STATUS_COLORS, STATUS_LABELS, AGENT_LABELS, KNOWLEDGE_COLORS, KNOWLEDGE_LABELS, type ProjectAlphaNode } from "@/lib/types";

export type QuickAction = "dump" | "expand" | "duplicate" | "delete";

export type CardNodeData = {
  node: ProjectAlphaNode;
  onQuickAction?: (action: QuickAction, id: string) => void;
  arrive?: boolean;
  arriveIndex?: number;
};
export type CardFlowNode = Node<CardNodeData, "card">;

export default function CardNode({ data, selected }: NodeProps<CardFlowNode>) {
  const n = data.node;
  const typeColor = NODE_TYPE_COLORS[n.node_type] ?? "#8b8ba3";
  const status = n.effective_status ?? n.status;
  const statusColor = STATUS_COLORS[status] ?? "#6b6b85";
  const meta = n.meta ?? {};
  const blocked = status === "blocked";
  const isAI = n.node_type === "AI Dump" || meta.ai_dump === true;
  const priority = typeof meta.priority === "string" ? meta.priority : "none";
  const tags = Array.isArray(meta.tags) ? (meta.tags as string[]) : [];
  const arriving = data.arrive === true;
  const arriveDelay = (data.arriveIndex ?? 0) * 0.07;
  const knowledge =
    typeof meta.knowledge === "string" && KNOWLEDGE_COLORS[meta.knowledge] ? meta.knowledge : null;
  const hasAttachments =
    (Array.isArray(meta.files) && meta.files.length > 0) ||
    (Array.isArray(meta.images) && meta.images.length > 0) ||
    (Array.isArray(meta.links) && meta.links.length > 0);
  const attachmentCount =
    (Array.isArray(meta.files) ? meta.files.length : 0) +
    (Array.isArray(meta.images) ? meta.images.length : 0) +
    (Array.isArray(meta.links) ? meta.links.length : 0);

  return (
    <motion.div
      initial={arriving ? { opacity: 0, scale: 0.6, y: 36, filter: "blur(8px)" } : { opacity: 0, scale: 0.85 }}
      animate={arriving ? { opacity: 1, scale: 1, y: 0, filter: "blur(0px)" } : { opacity: 1, scale: 1 }}
      transition={
        arriving
          ? { type: "spring", stiffness: 220, damping: 24, delay: arriveDelay }
          : { type: "spring", stiffness: 260, damping: 22 }
      }
      whileHover={{ scale: 1.02 }}
      onClick={(e) => e.stopPropagation()}
      className={`group relative glass rounded-xl w-[210px] sm:w-[248px] transition-all duration-150 ${
        blocked ? "shadow-[0_0_0_1px_rgba(248,113,113,0.45),0_8px_30px_rgba(248,113,113,0.15)]" : ""
      } ${selected ? "shadow-[0_0_0_1.5px_rgba(124,108,240,0.9),0_10px_40px_rgba(124,108,240,0.25)]" : "shadow-[0_6px_24px_rgba(0,0,0,0.4)] hover:shadow-[0_8px_30px_rgba(0,0,0,0.55)]"}`}
      style={{ borderTop: `2px solid ${typeColor}` }}
    >
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />

      {arriving && (
        <motion.div
          className="pointer-events-none absolute -inset-1.5 z-0 rounded-xl"
          initial={{ opacity: 0.85 }}
          animate={{ opacity: 0 }}
          transition={{ delay: arriveDelay + 0.45, duration: 1.1, ease: "easeOut" }}
          style={{ boxShadow: "0 0 34px 5px rgba(124,108,240,0.4)" }}
        />
      )}

      {/* hover quick actions */}
      {data.onQuickAction && (
        <div
          className="absolute -top-3 right-2 z-10 flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#14141d]/95 opacity-0 shadow-xl transition-opacity duration-100 group-hover:opacity-100 sm:group-hover:opacity-100"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <QuickBtn label="AI Dump (autonomous)" onClick={() => data.onQuickAction?.("dump", n.id)}>
            <Spark />
          </QuickBtn>
          <QuickBtn label="Expand into a plan" onClick={() => data.onQuickAction?.("expand", n.id)}>
            <Branch />
          </QuickBtn>
          <QuickBtn label="Duplicate" onClick={() => data.onQuickAction?.("duplicate", n.id)}>
            <Copy />
          </QuickBtn>
          <QuickBtn label="Delete" danger onClick={() => data.onQuickAction?.("delete", n.id)}>
            <Trash />
          </QuickBtn>
        </div>
      )}

      <div className="px-3 pt-2.5 pb-2">
        <div className="flex items-center gap-2">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-md"
            style={{ background: `${typeColor}22`, color: typeColor }}
          >
            <span className="block" style={{ height: 13, width: 13 }}>
              <TypeGlyph type={n.node_type} />
            </span>
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: typeColor }}>
            {n.node_type}
          </span>
          {isAI && (
            <span
              className="rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
              style={{ background: "rgba(192,132,252,0.18)", color: "#c084fc" }}
            >
              AI
            </span>
          )}
          {n.is_actionable === true && (
            <span
              className="rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
              style={{ background: "rgba(52,211,153,0.18)", color: "#34d399" }}
            >
              Actionable
            </span>
          )}
          {meta.next_action === true && (
            <span
              className="rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
              style={{ background: "rgba(232,121,249,0.18)", color: "#e879f9" }}
            >
              Next
            </span>
          )}
          <span className="ml-auto flex items-center gap-1">
            <span
              className={`h-2 w-2 rounded-full ${status === "in_progress" ? "pulse-dot" : ""}`}
              style={{ background: statusColor }}
            />
            <span className="text-[10px] font-medium" style={{ color: statusColor }}>
              {STATUS_LABELS[status] ?? status}
            </span>
          </span>
        </div>

        <div className="mt-1.5 text-[13px] font-semibold leading-snug text-[#eaeaf2] line-clamp-2 min-h-[32px]">
          {n.title}
        </div>

        {n.description && (
          <div className="mt-0.5 text-[11px] leading-snug text-[#8b8ba3] line-clamp-2 min-h-[28px]">
            {n.description}
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-2">
          {isAI && (
            <span className="chip !border-[#c084fc]/30 !bg-[#c084fc]/10 !text-[#d6b3ff]">
              <Spark /> Autonomous
            </span>
          )}
          {knowledge && (
            <span
              className="chip !border-transparent !text-[9px] font-bold uppercase tracking-wide"
              style={{ color: KNOWLEDGE_COLORS[knowledge], background: `${KNOWLEDGE_COLORS[knowledge]}1a` }}
            >
              {KNOWLEDGE_LABELS[knowledge]}
            </span>
          )}
          {priority !== "none" && (
            <span className="chip !border-transparent" style={{ color: PRIORITY_COLORS[priority], background: `${PRIORITY_COLORS[priority]}1a` }}>
              <Flag /> {PRIORITY_LABELS[priority] ?? priority}
            </span>
          )}
          {meta.time_hours != null && (
            <span className="chip">
              <Clock /> {meta.time_hours}h
            </span>
          )}
          {meta.cost_usd != null && meta.cost_usd > 0 && (
            <span className="chip">
              <Dollar /> ${meta.cost_usd}
            </span>
          )}
          {meta.agent && (
            <span className="chip">
              <Bot /> {AGENT_LABELS[meta.agent]?.split(" ")[0]}
            </span>
          )}
          {tags.length > 0 && (
            <span className="chip !text-[#9c9cb8]">
              {tags.slice(0, 3).join(" Â· ")}
              {tags.length > 3 ? ` +${tags.length - 3}` : ""}
            </span>
          )}
          {blocked && <span className="chip !border-red-400/40 !bg-red-500/15 !text-red-300">Blocked</span>}
          {hasAttachments && (
            <span className="chip !border-[#7c9bf5]/30 !bg-[#7c9bf5]/10 !text-[#7c9bf5]">
              ðŸ“Ž {attachmentCount}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function QuickBtn({
  children,
  label,
  danger,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: (e: React.MouseEvent) => void;
}) {
  return (
    <button
      title={label}
      onClick={onClick}
      className={`flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-md text-[#b9b9cf] transition-colors hover:bg-white/10 hover:text-white ${
        danger ? "hover:!text-red-400" : ""
      }`}
    >
      {children}
    </button>
  );
}

function TypeGlyph({ type }: { type: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-full w-full">
      {glyphPaths[type] ?? glyphPaths.Task}
    </svg>
  );
}

const glyphPaths: Record<string, React.ReactNode> = {
  Task: <path d="M4 6.5 6.5 9 11 4" />,
  Project: <path d="M3 8a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
  Goal: <path d="M12 3v3M12 8v3M5 12h3M8 12h3" />,
  Milestone: <path d="M4 20V8l8-4 8 4v12M4 20h16M10 20v-6h4v6" />,
  Resource: <ellipse cx="12" cy="5" rx="8" ry="3" />,
  Idea: <path d="M9 17a4 4 0 0 0 6 0" />,
  Research: <circle cx="10.5" cy="10.5" r="4.5" />,
  Question: <circle cx="12" cy="12" r="8" />,
  Decision: <path d="M5 7c4-2 8-2 13 1M5 17c4-2 8-2 13 1" />,
  Image: <path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />,
  Document: <path d="M6 3h7l5 5v13H6z" />,
  Code: <path d="m8 8-4 4 4 4M16 8l4 4-4 4" />,
  Website: <circle cx="12" cy="12" r="8" />,
  "AI Dump": <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8z" />,
  Requirement: <path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 8v4M12 16h.01" />,
};
function Flag() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 21V4M5 4c4-2 7 2 11 0v9c-4 2-7-2-11 0" />
    </svg>
  );
}
function Clock() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
function Dollar() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M12 3v18M16 6.5c-1-.7-2-1-3-1-2.5 0-4 1.5-4 3.5s1.5 3 4 3.5 4 1.5 4 3.5-1.5 3.5-4 3.5c-1 0-2-.3-3-1" />
    </svg>
  );
}
function Bot() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="8" width="14" height="10" rx="2" />
      <path d="M12 8V5M9 12h.01M15 12h.01M9 15h6" />
    </svg>
  );
}
function Spark() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8z" />
    </svg>
  );
}
function Branch() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3v12M6 15a3 3 0 1 0 6 0V5M12 5a3 3 0 1 0 6 0v6M6 3a3 3 0 1 0 6 0" />
    </svg>
  );
}
function Copy() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}
function Trash() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
    </svg>
  );
}
