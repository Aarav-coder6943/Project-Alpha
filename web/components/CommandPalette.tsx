"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { apiGet } from "@/lib/api";
import type { ProjectAlphaNode, Project, SearchResults } from "@/lib/types";
import { NODE_TYPE_COLORS, STATUS_LABELS } from "@/lib/types";

export interface CommandAction {
  id: string;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
  category: string;
  action: () => void;
  keywords?: string[];
  disabled?: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  currentProjectId: string | null;
  graphNodes: ProjectAlphaNode[];
  selectedNode: ProjectAlphaNode | null;
  onCreateProject: () => void;
  onOpenBrainDump: () => void;
  onJumpToProject: (id: string) => void;
  onExpandNode: () => void;
  onAskAI: () => void;
  onStartVoiceCapture: () => void;
  onOpenRecent: () => void;
  onCreateTask: () => void;
  onSearchSelect: (id: string) => void;
}

export default function CommandPalette({
  open,
  onClose,
  projects,
  currentProjectId,
  graphNodes,
  selectedNode,
  onCreateProject,
  onOpenBrainDump,
  onJumpToProject,
  onExpandNode,
  onAskAI,
  onStartVoiceCapture,
  onOpenRecent,
  onCreateTask,
  onSearchSelect,
}: Props) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isMac = typeof navigator !== "undefined" && navigator.platform?.includes("Mac");
  const modKey = isMac ? "âŒ˜" : "Ctrl";

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setSearchResults(null);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const runSearch = useCallback((q: string) => {
    if (debounce.current) clearTimeout(debounce.current);
    if (!q.trim()) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    debounce.current = setTimeout(async () => {
      try {
        const res = await apiGet<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`);
        setSearchResults(res);
      } catch {
        setSearchResults(null);
      } finally {
        setSearching(false);
      }
    }, 250);
  }, []);

  const staticCommands: CommandAction[] = useMemo(() => [
    {
      id: "create-project",
      label: "Create project",
      shortcut: `${modKey}+Shift+N`,
      icon: <PlusIcon />,
      category: "Actions",
      action: () => { onCreateProject(); onClose(); },
      keywords: ["new", "project", "add"],
    },
    {
      id: "brain-dump",
      label: "Brain dump",
      shortcut: `${modKey}+Shift+B`,
      icon: <SparkleIcon />,
      category: "Actions",
      action: () => { onOpenBrainDump(); onClose(); },
      keywords: ["idea", "dump", "brainstorm", "capture"],
    },
    {
      id: "create-task",
      label: "Create task",
      shortcut: `${modKey}+Shift+T`,
      icon: <TaskIcon />,
      category: "Actions",
      action: () => { onCreateTask(); onClose(); },
      keywords: ["task", "new", "todo", "add"],
    },
    {
      id: "expand-node",
      label: "Expand node",
      shortcut: `${modKey}+E`,
      icon: <ExpandIcon />,
      category: "Actions",
      action: () => { onExpandNode(); onClose(); },
      keywords: ["expand", "breakdown", "subtask", "decompose"],
      disabled: !selectedNode,
    },
    {
      id: "ask-ai",
      label: "Ask AI",
      shortcut: `${modKey}+Shift+A`,
      icon: <BrainIcon />,
      category: "Actions",
      action: () => { onAskAI(); onClose(); },
      keywords: ["ai", "chat", "ask", "help", "agent"],
    },
    {
      id: "voice-capture",
      label: "Start voice capture",
      shortcut: `${modKey}+Shift+V`,
      icon: <MicIcon />,
      category: "Actions",
      action: () => { onStartVoiceCapture(); onClose(); },
      keywords: ["voice", "mic", "record", "speak", "transcribe"],
    },
    {
      id: "open-recent",
      label: "Open recent project",
      icon: <ClockIcon />,
      category: "Navigation",
      action: () => { onOpenRecent(); onClose(); },
      keywords: ["recent", "history", "last"],
    },
  ], [modKey, selectedNode, onCreateProject, onOpenBrainDump, onCreateTask, onExpandNode, onAskAI, onStartVoiceCapture, onOpenRecent, onClose]);

  const projectCommands: CommandAction[] = useMemo(() =>
    projects.map((p) => ({
      id: `jump-${p.id}`,
      label: p.name,
      icon: <ProjectIcon color={p.color} />,
      category: "Projects",
      action: () => { onJumpToProject(p.id); onClose(); },
      keywords: [p.name.toLowerCase()],
    })),
    [projects, onJumpToProject, onClose]
  );

  const nodeCommands: CommandAction[] = useMemo(() =>
    graphNodes.slice(0, 30).map((n) => ({
      id: `node-${n.id}`,
      label: n.title,
      icon: <NodeDot type={n.node_type} />,
      category: "Cards",
      action: () => { onSearchSelect(n.id); onClose(); },
      keywords: [n.title.toLowerCase(), n.node_type.toLowerCase()],
    })),
    [graphNodes, onSearchSelect, onClose]
  );

  const allCommands = useMemo(() => {
    const searchCmds: CommandAction[] = [];
    if (query.trim() && searchResults) {
      if (searchResults.projects?.length) {
        searchResults.projects.forEach((p) => {
          searchCmds.push({
            id: `search-proj-${p.id}`,
            label: p.name,
            icon: <ProjectIcon color={p.color} />,
            category: "Search â€” Projects",
            action: () => { onJumpToProject(p.id); onClose(); },
          });
        });
      }
      if (searchResults.tasks?.length) {
        searchResults.tasks.forEach((n) => {
          searchCmds.push({
            id: `search-task-${n.id}`,
            label: n.title,
            icon: <NodeDot type="Task" />,
            category: "Search â€” Tasks",
            action: () => { onSearchSelect(n.id); onClose(); },
            keywords: [STATUS_LABELS[n.status] ?? n.status],
          });
        });
      }
      if (searchResults.nodes?.length) {
        searchResults.nodes.forEach((n) => {
          searchCmds.push({
            id: `search-node-${n.id}`,
            label: n.title,
            icon: <NodeDot type={n.node_type} />,
            category: "Search â€” Cards",
            action: () => { onSearchSelect(n.id); onClose(); },
            keywords: [n.node_type.toLowerCase()],
          });
        });
      }
      if (searchResults.memories?.length) {
        searchResults.memories.forEach((m) => {
          searchCmds.push({
            id: `search-mem-${m.id}`,
            label: m.content.slice(0, 60),
            icon: <MemoryIcon />,
            category: "Search â€” Memories",
            action: () => { onClose(); },
            keywords: [m.kind],
          });
        });
      }
      if (searchResults.messages?.length) {
        searchResults.messages.forEach((m) => {
          searchCmds.push({
            id: `search-msg-${m.id}`,
            label: m.content.slice(0, 60),
            icon: <ChatIcon />,
            category: "Search â€” Conversations",
            action: () => { if (m.node_id) onSearchSelect(m.node_id); onClose(); },
            keywords: [m.agent || m.role],
          });
        });
      }
      if (searchResults.attachments?.length) {
        searchResults.attachments.forEach((a) => {
          searchCmds.push({
            id: `search-file-${a.id}`,
            label: a.filename,
            icon: <FileIcon kind={a.kind} />,
            category: "Search â€” Files",
            action: () => { onSearchSelect(a.node_id); onClose(); },
            keywords: [a.kind, a.mime_type],
          });
        });
      }
    }
    return [...searchCmds, ...staticCommands, ...projectCommands, ...nodeCommands];
  }, [query, searchResults, staticCommands, projectCommands, nodeCommands, onSearchSelect, onJumpToProject, onClose]);

  const filtered = useMemo(() => {
    if (!query.trim()) return allCommands;
    const q = query.toLowerCase();
    return allCommands.filter((cmd) => {
      if (cmd.label.toLowerCase().includes(q)) return true;
      if (cmd.keywords?.some((k) => k.includes(q))) return true;
      if (cmd.category.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [allCommands, query]);

  const grouped = useMemo(() => {
    const groups: Record<string, CommandAction[]> = {};
    filtered.forEach((cmd) => {
      if (!groups[cmd.category]) groups[cmd.category] = [];
      groups[cmd.category].push(cmd);
    });
    return groups;
  }, [filtered]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!listRef.current) return;
    const item = listRef.current.children[selectedIndex] as HTMLElement;
    if (item) {
      item.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const cmd = filtered[selectedIndex];
      if (cmd && !("disabled" in cmd && cmd.disabled)) {
        cmd.action();
      }
    } else if (e.key === "Escape") {
      onClose();
    }
  }, [filtered, selectedIndex, onClose]);

  useEffect(() => {
    if (!open) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [open, onClose]);

  let flatIndex = -1;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -20 }}
            transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
            className="fixed left-1/2 top-[20%] z-[201] w-full max-w-[560px] -translate-x-1/2"
          >
            <div className="mx-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#12121c] shadow-2xl shadow-black/50">
              {/* Search input */}
              <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-3">
                <svg className="h-4 w-4 shrink-0 text-[#8b8ba3]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  ref={inputRef}
                  className="flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-[#5a5a72]"
                  placeholder="Type a command or searchâ€¦"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value.trim()) runSearch(e.target.value);
                  }}
                  onKeyDown={handleKeyDown}
                />
                {searching && <span className="shimmer h-3 w-3 rounded-full" />}
                <kbd className="hidden rounded-md border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-[#8b8ba3] sm:inline">
                  esc
                </kbd>
              </div>

              {/* Results */}
              <div ref={listRef} className="max-h-[360px] overflow-y-auto py-2">
                {filtered.length === 0 && (
                  <div className="px-4 py-8 text-center text-[13px] text-[#8b8ba3]">
                    No matching commands
                  </div>
                )}

                {Object.entries(grouped).map(([category, commands]) => (
                  <div key={category}>
                    <div className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#6b6b85]">
                      {category}
                    </div>
                    {commands.map((cmd) => {
                      flatIndex++;
                      const idx = flatIndex;
                      const isSelected = idx === selectedIndex;
                      const isDisabled = cmd.disabled === true;
                      return (
                        <button
                          key={cmd.id}
                          disabled={isDisabled}
                          className={`flex w-full items-center gap-3 px-4 py-2 text-left transition-colors ${
                            isDisabled
                              ? "cursor-not-allowed opacity-40"
                              : isSelected
                                ? "bg-[#7c6cf0]/15"
                                : "hover:bg-white/[0.04]"
                          }`}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => !isDisabled && cmd.action()}
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center text-[#8b8ba3]">
                            {cmd.icon}
                          </span>
                          <span className={`flex-1 truncate text-[13px] ${isSelected ? "text-white" : "text-[#c8c8dd]"}`}>
                            {cmd.label}
                          </span>
                          {cmd.shortcut && (
                            <kbd className="hidden rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-[#8b8ba3] sm:inline">
                              {cmd.shortcut}
                            </kbd>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Footer */}
              <div className="flex items-center gap-4 border-t border-white/[0.06] px-4 py-2 text-[10px] text-[#6b6b85]">
                <span className="flex items-center gap-1">
                  <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1 py-0.5 text-[9px]">â†‘â†“</kbd>
                  navigate
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1 py-0.5 text-[9px]">â†µ</kbd>
                  select
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1 py-0.5 text-[9px]">esc</kbd>
                  close
                </span>
                <span className="ml-auto flex items-center gap-1">
                  <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1 py-0.5 text-[9px]">{modKey}+K</kbd>
                  toggle
                </span>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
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

function TaskIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
    </svg>
  );
}

function ExpandIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5" />
    </svg>
  );
}

function BrainIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a5 5 0 015 5v1a3 3 0 013 3v1a3 3 0 01-3 3h-1l4 4M12 2a5 5 0 00-5 5v1a3 3 0 00-3 3v1a3 3 0 003 3h1l-4 4" />
      <path d="M12 2v20" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </svg>
  );
}

function ProjectIcon({ color }: { color: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color || "#7c6cf0"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
    </svg>
  );
}

function NodeDot({ type }: { type: string }) {
  return (
    <span
      className="block h-2.5 w-2.5 rounded-full"
      style={{ background: NODE_TYPE_COLORS[type] ?? "#8b8ba3" }}
    />
  );
}

function MemoryIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a10 10 0 100 20 10 10 0 000-20z" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
    </svg>
  );
}

function FileIcon({ kind }: { kind: string }) {
  if (kind === "image") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="m21 15-5-5L5 21" />
      </svg>
    );
  }
  if (kind === "pdf") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <path d="M14 2v6h6M9 15h6M9 11h6" />
      </svg>
    );
  }
  if (kind === "link") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}

