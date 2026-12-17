"use client";

import { AnimatePresence, motion } from "framer-motion";

export type MobileTab = "today" | "canvas" | "brain" | "projects" | "reminders";

interface Props {
  active: MobileTab;
  onChange: (tab: MobileTab) => void;
  onQuickCapture: () => void;
  approvalCount: number;
}

export default function MobileNav({ active, onChange, onQuickCapture, approvalCount }: Props) {
  return (
    <nav className="mobile-nav safe-bottom">
      <button
        onClick={() => onChange("today")}
        className={`mobile-nav-btn ${active === "today" ? "mobile-nav-active" : ""}`}
      >
        <TodayIcon />
        <span>Today</span>
      </button>
      <button
        onClick={() => onChange("canvas")}
        className={`mobile-nav-btn ${active === "canvas" ? "mobile-nav-active" : ""}`}
      >
        <CanvasIcon />
        <span>Canvas</span>
      </button>
      <div className="relative -mt-5">
        <button
          onClick={onQuickCapture}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#7c6cf0] to-[#5b4bd6] text-white shadow-[0_4px_20px_rgba(124,108,240,0.5)] active:scale-95 transition-transform"
          title="Quick capture"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
      <button
        onClick={() => onChange("reminders")}
        className={`mobile-nav-btn ${active === "reminders" ? "mobile-nav-active" : ""}`}
      >
        <RemindersIcon />
        <span>Reminders</span>
      </button>
      <button
        onClick={() => onChange("projects")}
        className={`mobile-nav-btn ${active === "projects" ? "mobile-nav-active" : ""}`}
      >
        <ProjectsIcon />
        <span>Projects</span>
        <AnimatePresence>
          {approvalCount > 0 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#fbbf24] px-1 text-[8px] font-bold text-black"
            >
              {approvalCount > 9 ? "9+" : approvalCount}
            </motion.span>
          )}
        </AnimatePresence>
      </button>
    </nav>
  );
}

function TodayIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </svg>
  );
}
function CanvasIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M9 10h.01M15 10h.01M9 14c.8.8 2.2 1.2 3 1.2s2.2-.4 3-1.2" />
    </svg>
  );
}
function BrainIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8z" />
      <path d="M18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </svg>
  );
}
function RemindersIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
function ProjectsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
    </svg>
  );
}
