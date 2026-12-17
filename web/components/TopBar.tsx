"use client";

import { useEffect, useState } from "react";
import type { ProjectAlphaNode, Project } from "@/lib/types";

interface Props {
  project: Project | null;
  selectedNode: ProjectAlphaNode | null;
  onRename: (name: string) => void;
  onExpandPlan: () => void;
  onOpenBrainDump: () => void;
  onOpenDashboard: () => void;
  onOpenReview: () => void;
  onOpenReminders: () => void;
  onOpenNotifications: () => void;
  onOpenStudy: () => void;
  onOpenSettings: () => void;
  onOpenCommandPalette: () => void;
  approvalCount: number;
  notificationCount: number;
  onCleanup: () => void;
  onSelectNode: (id: string | null) => void;
  providerLabel?: string;
  leftOpen: boolean;
  rightOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
}

export default function TopBar({
  project,
  selectedNode,
  onRename,
  onExpandPlan,
  onOpenBrainDump,
  onOpenDashboard,
  onOpenReview,
  onOpenReminders,
  onOpenNotifications,
  onOpenStudy,
  onOpenSettings,
  onOpenCommandPalette,
  approvalCount,
  notificationCount,
  onCleanup,
  onSelectNode,
  providerLabel,
  leftOpen,
  rightOpen,
  onToggleLeft,
  onToggleRight,
}: Props) {
  const [name, setName] = useState(project?.name ?? "");

  useEffect(() => {
    setName(project?.name ?? "");
  }, [project?.id, project?.name]);

  return (
    <header className="flex h-[54px] shrink-0 items-center gap-3 border-b border-white/[0.06] bg-[#0c0c13]/70 px-3 sm:px-4 backdrop-blur-xl">
      <button
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8b8ba3] transition-colors hover:bg-white/[0.06] hover:text-white"
        onClick={onToggleLeft}
        title={leftOpen ? "Hide project panel" : "Show project panel"}
      >
        <PanelLeftIcon active={leftOpen} />
      </button>
      <button
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8b8ba3] transition-colors hover:bg-white/[0.06] hover:text-white"
        onClick={onToggleRight}
        title={rightOpen ? "Hide card panel" : "Show card panel"}
      >
        <PanelRightIcon active={rightOpen} />
      </button>

      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== project?.name && onRename(name.trim())}
        className="hidden w-[220px] truncate rounded-lg border border-transparent bg-transparent px-2 py-1 text-[15px] font-semibold text-white outline-none transition-colors hover:border-white/10 focus:border-[#7c6cf0]/50 focus:bg-white/[0.03] sm:block"
        placeholder="Project nameâ€¦"
        disabled={!project}
      />

      {project && (
        <span className="chip hidden md:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" />
          {project.done_count}/{project.node_count} Â· {Math.round(project.progress * 100)}%
        </span>
      )}

      <div className="ml-auto">
        <button
          onClick={onOpenCommandPalette}
          className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-[13px] text-[#8b8ba3] transition-colors hover:border-white/[0.15] hover:bg-white/[0.08] hover:text-white"
        >
          <SearchIcon />
          <span className="hidden sm:inline">Searchâ€¦</span>
          <kbd className="hidden rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-[#6b6b85] sm:inline">
            âŒ˜K
          </kbd>
        </button>
      </div>

      {providerLabel && providerLabel !== "mock" && (
        <span className="chip hidden lg:inline-flex">{providerLabel}</span>
      )}

      <button
        className="btn relative hidden md:inline-flex"
        onClick={onOpenReview}
        title="Review pending AI actions â€” nothing executes without your approval"
      >
        <ShieldIcon />
        Review
        {approvalCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#fbbf24] px-1 text-[9px] font-bold text-black">
            {approvalCount > 99 ? "99+" : approvalCount}
          </span>
        )}
      </button>

      <button className="btn hidden md:inline-flex" onClick={onOpenDashboard} title="AI Dashboard">
        <GaugeIcon /> Dashboard
      </button>

      <button className="btn hidden md:inline-flex" onClick={onOpenReminders} title="Reminders">
        <BellIcon /> Reminders
      </button>

      <button
        className="btn relative hidden md:inline-flex"
        onClick={onOpenNotifications}
        title="Notifications"
      >
        <NotificationBellIcon />
        {notificationCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f87171] px-1 text-[9px] font-bold text-white">
            {notificationCount > 99 ? "99+" : notificationCount}
          </span>
        )}
      </button>

      <button className="btn hidden lg:inline-flex" onClick={onCleanup} title="Auto-arrange all cards by dependency">
        <BroomIcon /> Clean up
      </button>

      <button
        className="btn hidden md:inline-flex"
        onClick={onExpandPlan}
        disabled={!selectedNode}
        title={selectedNode ? `Expand plan for "${selectedNode.title}"` : "Select a card to expand"}
        style={!selectedNode ? { opacity: 0.4, cursor: "not-allowed" } : {}}
      >
        <LayersIcon /> Expand Plan
      </button>

      <button className="btn hidden md:inline-flex" onClick={onOpenStudy} title="Study mode â€” generate flashcards, questions, and study guides">
        <BookIcon /> Study
      </button>

      <button className="btn hidden md:inline-flex" onClick={onOpenSettings} title="Settings — API keys (BYOK)">
        Settings
      </button>

      <button className="btn btn-primary" onClick={onOpenBrainDump} title="Type or paste ideas â†’ AI graph">
        <SparkleIcon /> Brain Dump
      </button>
    </header>
  );
}

function SearchIcon() {
  return (
    <svg className="text-[#8b8ba3]" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}
function PanelLeftIcon({ active }: { active: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      {active && <path d="M9 9h6M9 13h6" />}
    </svg>
  );
}
function PanelRightIcon({ active }: { active: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4v16" />
      {active && <path d="M9 9h6M9 13h6" />}
    </svg>
  );
}
function ShieldIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function SparkleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </svg>
  );
}
function LayersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5" />
    </svg>
  );
}
function GaugeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19a9 9 0 1 1 16 0M12 12l3-4" />
    </svg>
  );
}
function BellIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
function NotificationBellIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
function BroomIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 19l-6-6 8-8c.4-.4 1-.4 1.4 0l3 3a1 1 0 0 1 0 1.4l-8 8zM7 13l-2 2-1 5z" />
    </svg>
  );
}
function BookIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
    </svg>
  );
}

