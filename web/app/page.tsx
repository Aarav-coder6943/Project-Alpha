"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import type { Approval, ApprovalApproveResponse, ExpandResponse, GraphData, ProjectAlphaNode, Project, BrainDumpResponse, StudyGenerateResponse, StudyPlanResponse } from "@/lib/types";
import { NotificationProvider, useNotifications } from "@/lib/notifications";
import LeftSidebar from "@/components/LeftSidebar";
import TopBar from "@/components/TopBar";
import CanvasView, { type BrainDumpAnimation } from "@/components/CanvasView";
import RightSidebar from "@/components/RightSidebar";
import BrainDumpModal from "@/components/BrainDumpModal";
import NodeDumpModal from "@/components/NodeDumpModal";
import DashboardPanel from "@/components/DashboardPanel";
import RemindersPanel from "@/components/RemindersPanel";
import NotificationCenter from "@/components/NotificationCenter";
import ApprovalReviewModal from "@/components/ApprovalReviewModal";
import StudyMaterialUpload from "@/components/StudyMaterialUpload";
import StudyPanel from "@/components/StudyPanel";
import StudyPlanGenerator from "@/components/StudyPlanGenerator";
import StudyPlanPanel from "@/components/StudyPlanPanel";
import MobileNav, { type MobileTab } from "@/components/MobileNav";
import MobileQuickCapture from "@/components/MobileQuickCapture";
import MobileToday from "@/components/MobileToday";
import CommandPalette from "@/components/CommandPalette";
import SettingsModal from "@/components/SettingsModal";

function useIsMobile() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    setMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return mobile;
}

export default function ProjectAlphaAppWrapper() {
  return (
    <NotificationProvider>
      <ProjectAlphaApp />
    </NotificationProvider>
  );
}

function ProjectAlphaApp() {
  const { unreadCount } = useNotifications();
  const isMobile = useIsMobile();
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [graph, setGraph] = useState<GraphData>({ nodes: [], edges: [] });
  const [graphError, setGraphError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(() => typeof window === "undefined" || window.innerWidth >= 1024);
  const [brainDumpOpen, setBrainDumpOpen] = useState(false);
  const [brainDumpText, setBrainDumpText] = useState<string | undefined>();
  const [brainDumpAnim, setBrainDumpAnim] = useState<BrainDumpAnimation | null>(null);
  const [dumpNodeId, setDumpNodeId] = useState<string | null>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [provider, setProvider] = useState<string>("â€¦");
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [studyUploadOpen, setStudyUploadOpen] = useState(false);
  const [studyPanelOpen, setStudyPanelOpen] = useState(false);
  const [studyPlanGeneratorOpen, setStudyPlanGeneratorOpen] = useState(false);
  const [studyPlanPanelOpen, setStudyPlanPanelOpen] = useState(false);
  const [viewReadyKey, setViewReadyKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // Mobile-specific state
  const [mobileTab, setMobileTab] = useState<MobileTab>("today");
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const ps = await apiGet<Project[]>("/api/projects");
      setProjects(ps);
    } catch (e) {
      showToast(`Backend unreachable at ${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"} â€” start it with the README instructions.`);
      console.error(e);
    } finally {
      setProjectsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    refreshProjects();
    apiGet<{ provider: string; model: string }>("/api/health")
      .then((h) => setProvider(h.provider === "mock" ? "mock" : `${h.provider}:${h.model}`))
      .catch(() => setProvider("mock"));
  }, [refreshProjects]);

  const loadGraph = useCallback(async (id: string) => {
    setLoading(true);
    setGraphError(null);
    try {
      const g = await apiGet<GraphData>(`/api/projects/${id}/graph`);
      setGraph(g);
    } catch (e) {
      setGraph({ nodes: [], edges: [] });
      setGraphError(e instanceof Error ? e.message : "Failed to load project graph.");
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  const selectProject = useCallback(
    async (id: string) => {
      setProjectId(id);
      setSelectedId(null);
      setDashboardOpen(false);
      try {
        const p = await apiGet<Project>(`/api/projects/${id}`);
        setProject(p);
      } catch {
        /* ignore */
      }
      loadGraph(id);
      setViewReadyKey((k) => k + 1);
    },
    [loadGraph]
  );

  const createProject = useCallback(async (name: string): Promise<Project> => {
    const p = await apiPost<Project>("/api/projects", { name, description: "" });
    await refreshProjects();
    setProjectId(p.id);
    setProject(p);
    setGraph({ nodes: [], edges: [] });
    return p;
  }, [refreshProjects]);

  const handleBrainDumpDone = useCallback((res: BrainDumpResponse) => {
    setBrainDumpOpen(false);
    setBrainDumpText(undefined);
    showToast(res.summary);
    setBrainDumpAnim({ key: Date.now(), nodes: res.nodes ?? [], edges: res.edges ?? [] });
  }, [showToast]);

  const handleBrainDumpConsumed = useCallback(() => {
    setBrainDumpAnim(null);
    if (projectId) {
      loadGraph(projectId);
      setViewReadyKey((k) => k + 1);
      refreshProjects();
      apiGet<Project>(`/api/projects/${projectId}`).then(setProject).catch(() => {});
    }
  }, [projectId, loadGraph, refreshProjects]);

  const selectedNode = selectedId ? graph.nodes.find((n) => n.id === selectedId) ?? null : null;

  const handleNodeUpdated = useCallback((updated: ProjectAlphaNode) => {
    setGraph((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === updated.id ? updated : n)) }));
  }, []);

  const handleGraphChanged = useCallback(() => {
    if (projectId) {
      loadGraph(projectId);
      refreshProjects();
      apiGet<Project>(`/api/projects/${projectId}`).then(setProject).catch(() => {});
    }
  }, [projectId, loadGraph, refreshProjects]);

  const refreshApprovals = useCallback(() => {
    apiGet<Approval[]>("/api/approvals?status=pending")
      .then(setApprovals)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshApprovals();
    const t = setInterval(refreshApprovals, 5000);
    return () => clearInterval(t);
  }, [refreshApprovals, projectId]);

  const approveApproval = useCallback(
    async (id: string): Promise<ApprovalApproveResponse> => {
      const res = await apiPost<ApprovalApproveResponse>(`/api/approvals/${id}/approve`);
      refreshApprovals();
      handleGraphChanged();
      const r = res.result ?? {};
      showToast(
        (typeof r.detail === "string"
          ? r.detail
          : typeof r.summary === "string"
            ? r.summary
            : "Approved and executed")
      );
      return res;
    },
    [refreshApprovals, handleGraphChanged, showToast]
  );

  const rejectApproval = useCallback(
    async (id: string) => {
      await apiPost(`/api/approvals/${id}/reject`);
      refreshApprovals();
      showToast("Approval rejected â€” nothing executed.");
    },
    [refreshApprovals, showToast]
  );

  const dismissApproval = useCallback(
    async (id: string) => {
      await apiDelete(`/api/approvals/${id}`);
      refreshApprovals();
    },
    [refreshApprovals]
  );

  const handleExpandPlan = useCallback(async () => {
    if (!selectedNode) return;
    setLoading(true);
    try {
      const res = await apiPost<ExpandResponse>(`/api/nodes/${selectedNode.id}/expand`);
      showToast(`Expanded into ${res.created_nodes} sub-cards`);
      handleGraphChanged();
      setViewReadyKey((k) => k + 1);
    } catch (e) {
      showToast(`Expand failed: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setLoading(false);
    }
  }, [selectedNode, handleGraphChanged, showToast]);

  const handleDumpDone = useCallback(
    (summary: string) => {
      showToast(summary);
      handleGraphChanged();
      setViewReadyKey((k) => k + 1);
      setDumpNodeId(null);
    },
    [handleGraphChanged, showToast]
  );

  const handleStudyDone = useCallback(
    (res: StudyGenerateResponse) => {
      setStudyUploadOpen(false);
      showToast(res.summary);
      handleGraphChanged();
      setViewReadyKey((k) => k + 1);
      setStudyPanelOpen(true);
    },
    [handleGraphChanged, showToast]
  );

  const handleStudyPlanDone = useCallback(
    (res: StudyPlanResponse) => {
      setStudyPlanGeneratorOpen(false);
      showToast(res.summary);
      handleGraphChanged();
      setViewReadyKey((k) => k + 1);
      setStudyPlanPanelOpen(true);
    },
    [handleGraphChanged, showToast]
  );

  const duplicateSelected = useCallback(async () => {
    if (!selectedNode || !projectId) return;
    try {
      const created = await apiPost<ProjectAlphaNode>(`/api/projects/${projectId}/nodes`, {
        title: `${selectedNode.title} (copy)`,
        node_type: selectedNode.node_type,
        description: selectedNode.description,
        status: selectedNode.status,
        x: selectedNode.x + 280,
        y: selectedNode.y + 40,
        meta: { ...selectedNode.meta },
      });
      setSelectedId(created.id);
      handleGraphChanged();
      showToast("Card duplicated");
    } catch (e) {
      showToast(`Duplicate failed: ${e instanceof Error ? e.message : "error"}`);
    }
  }, [selectedNode, projectId, handleGraphChanged, showToast]);

  const cleanupRequested = useCallback(() => {
    setViewReadyKey((k) => k + 1);
  }, []);

  const handleMobileNavigateToCard = useCallback(
    (id: string) => {
      setSelectedId(id);
      setMobileTab("canvas");
      if (isMobile) setMobileRightOpen(true);
    },
    [isMobile]
  );

  const handleQuickCaptureDone = useCallback(
    (res: BrainDumpResponse) => {
      setQuickCaptureOpen(false);
      showToast(res.summary);
      setBrainDumpAnim({ key: Date.now(), nodes: res.nodes ?? [], edges: res.edges ?? [] });
      if (projectId) {
        loadGraph(projectId);
        setViewReadyKey((k) => k + 1);
        refreshProjects();
        apiGet<Project>(`/api/projects/${projectId}`).then(setProject).catch(() => {});
      }
    },
    [projectId, loadGraph, refreshProjects, showToast]
  );

  const handleMobileTabChange = useCallback((tab: MobileTab) => {
    setMobileTab(tab);
  }, []);

  const handleDeleteProject = useCallback(
    (id: string, name: string) => {
      if (!window.confirm(`Delete project â€œ${name}â€ and all of its cards, chats, and memories? This cannot be undone.`)) return;
      apiDelete(`/api/projects/${id}`)
        .then(() => {
          refreshProjects();
          showToast(`Project â€œ${name}â€ deleted`);
          if (projectId === id) {
            setProjectId(null);
            setProject(null);
            setGraph({ nodes: [], edges: [] });
            setSelectedId(null);
          }
        })
        .catch((e) => showToast(`Delete failed: ${e instanceof Error ? e.message : "error"}`));
    },
    [projectId, refreshProjects, showToast]
  );

  const handleRename = useCallback((name: string) => {
    if (!projectId) return;
    apiPatch(`/api/projects/${projectId}`, { name })
      .then(() => {
        refreshProjects();
        setProject((p) => (p ? { ...p, name } : p));
      })
      .catch(() => {});
  }, [projectId, refreshProjects]);

  // Canvas keyboard shortcuts: âŒ˜K command palette, âŒ˜D duplicate, âŒ˜E expand, Esc deselect.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (e.key === "Escape") {
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        setSelectedId(null);
        return;
      }
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateSelected();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "e") {
        e.preventDefault();
        handleExpandPlan();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode, handleExpandPlan, projectId, commandPaletteOpen]);

  return (
    <div className="flex h-full flex-col">
      {isMobile ? (
        /* ===== MOBILE LAYOUT ===== */
        <>
          {/* Mobile content area */}
          <div className="flex min-h-0 flex-1 flex-col">
            {mobileTab === "today" && (
              <MobileToday
                projects={projects}
                currentProjectId={projectId}
                onSelectProject={selectProject}
                onNavigateToCard={handleMobileNavigateToCard}
                onOpenBrainDump={() => { setBrainDumpText(undefined); setBrainDumpOpen(true); }}
                onOpenProjects={() => setMobileTab("projects")}
              />
            )}

            {mobileTab === "reminders" && (
              <div className="flex flex-1 flex-col bg-[#0c0c13]">
                <RemindersPanel
                  open={true}
                  onClose={() => setMobileTab("canvas")}
                  projects={projects}
                  currentProjectId={projectId}
                  graphNodes={graph.nodes}
                  onNavigate={handleMobileNavigateToCard}
                />
              </div>
            )}

            {mobileTab === "canvas" && (
              <>
                {/* Mobile canvas header */}
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#0c0c13]/80 px-3 backdrop-blur-xl">
                  <button
                    onClick={() => setMobileRightOpen(true)}
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] text-[#8b8ba3]"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                      <path d="M4 6.5h16M4 12h10M4 17.5h7" />
                    </svg>
                    {project?.name ?? "Canvas"}
                  </button>
                  {selectedNode && (
                    <button
                      onClick={() => setMobileRightOpen(true)}
                      className="text-[11px] text-[#7c6cf0]"
                    >
                      Edit
                    </button>
                  )}
                </div>
                <main className="relative min-w-0 flex-1 bg-[radial-gradient(ellipse_at_top,rgba(124,108,240,0.05),transparent_60%)]">
                  <CanvasView
                    projectId={projectId}
                    graph={graph}
                    selectedId={selectedId}
                    onSelect={(id) => {
                      setSelectedId(id);
                      if (id) setMobileRightOpen(true);
                    }}
                    onGraphChanged={handleGraphChanged}
                    loading={loading}
                    graphError={graphError}
                    onRetry={() => projectId && loadGraph(projectId)}
                    viewReadyKey={viewReadyKey}
                    onOpenDump={setDumpNodeId}
                    onOpenReview={() => setReviewOpen(true)}
                    brainDump={brainDumpAnim}
                    onBrainDumpConsumed={handleBrainDumpConsumed}
                  />
                </main>
              </>
            )}

            {mobileTab === "brain" && (
              <div className="flex flex-1 flex-col bg-[#0c0c13]">
                <div className="safe-top border-b border-white/[0.06] px-4 pb-3 pt-4">
                  <div className="text-[18px] font-bold text-white">Brain Dump</div>
                  <div className="text-[11px] text-[#8b8ba3]">Capture ideas and let AI organize them</div>
                </div>
                <div className="flex-1 overflow-y-auto px-4 py-6">
                  <BrainDumpModal
                    projectId={projectId}
                    initialText={brainDumpText}
                    open={true}
                    onClose={() => setMobileTab("canvas")}
                    onDone={(res) => {
                      handleBrainDumpDone(res);
                      setMobileTab("canvas");
                    }}
                  />
                </div>
              </div>
            )}

            {mobileTab === "projects" && (
              <div className="flex flex-1 flex-col bg-[#0c0c13]">
                <LeftSidebar
                  projects={projects}
                  currentProjectId={projectId}
                  loading={projectsLoading}
                  onSelectProject={(id) => { selectProject(id); setMobileTab("today"); }}
                  onProjectCreated={refreshProjects}
                  onDeleteProject={handleDeleteProject}
                  onBrainDumpRequested={(pid, text) => {
                    setProjectId(pid);
                    setBrainDumpText(text);
                    setBrainDumpOpen(true);
                  }}
                  onCreateProject={createProject}
                />
              </div>
            )}
          </div>

          {/* Mobile right sidebar overlay */}
          {mobileRightOpen && selectedNode && (
            <div className="fixed inset-0 z-[105]">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/55"
                onClick={() => setMobileRightOpen(false)}
              />
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", stiffness: 320, damping: 34 }}
                className="absolute inset-y-0 right-0 w-full max-w-[360px] bg-[#0c0c13] shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                  <div className="text-[13px] font-semibold text-white truncate">{selectedNode.title}</div>
                  <button
                    onClick={() => setMobileRightOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8b8ba3] hover:text-white"
                  >
                    âœ•
                  </button>
                </div>
                <div className="h-[calc(100%-52px)] overflow-y-auto">
                  <RightSidebar
                    node={selectedNode}
                    projectId={projectId}
                    provider={provider}
                    graph={graph}
                    onNodeUpdated={handleNodeUpdated}
                    onGraphChanged={handleGraphChanged}
                    onExpandPlan={handleExpandPlan}
                    onNavigate={(id) => { setSelectedId(id); }}
                    onAIDump={(id) => setDumpNodeId(id)}
                    onOpenReview={() => setReviewOpen(true)}
                  />
                </div>
              </motion.div>
            </div>
          )}

          {/* Mobile bottom nav */}
          <MobileNav
            active={mobileTab}
            onChange={handleMobileTabChange}
            onQuickCapture={() => setQuickCaptureOpen(true)}
            approvalCount={approvals.length}
          />

          {/* Mobile quick capture */}
          <MobileQuickCapture
            projects={projects}
            currentProjectId={projectId}
            open={quickCaptureOpen}
            onClose={() => setQuickCaptureOpen(false)}
            onDone={handleQuickCaptureDone}
          />
        </>
      ) : (
        /* ===== DESKTOP LAYOUT ===== */
        <>
          <TopBar
            project={project}
            selectedNode={selectedNode}
            onRename={handleRename}
            onExpandPlan={handleExpandPlan}
            onOpenBrainDump={() => {
              setBrainDumpText(undefined);
              setBrainDumpOpen(true);
            }}
            onOpenDashboard={() => setDashboardOpen(true)}
            onOpenReview={() => setReviewOpen(true)}
            onOpenReminders={() => setRemindersOpen(true)}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onOpenStudy={() => setStudyUploadOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            approvalCount={approvals.length}
            notificationCount={unreadCount}
            onCleanup={cleanupRequested}
            onSelectNode={(id) => setSelectedId(id)}
            providerLabel={provider}
            leftOpen={leftOpen}
            rightOpen={rightOpen}
            onToggleLeft={() => setLeftOpen((v) => !v)}
            onToggleRight={() => setRightOpen((v) => !v)}
          />

          <div className="flex min-h-0 flex-1">
            {leftOpen && (
              <LeftSidebar
                projects={projects}
                currentProjectId={projectId}
                loading={projectsLoading}
                onSelectProject={selectProject}
                onProjectCreated={refreshProjects}
                onDeleteProject={handleDeleteProject}
                onBrainDumpRequested={(pid, text) => {
                  setProjectId(pid);
                  setBrainDumpText(text);
                  setBrainDumpOpen(true);
                }}
                onCreateProject={createProject}
              />
            )}

            <main className="relative min-w-0 flex-1 bg-[radial-gradient(ellipse_at_top,rgba(124,108,240,0.05),transparent_60%)]">
              <CanvasView
                projectId={projectId}
                graph={graph}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onGraphChanged={handleGraphChanged}
                loading={loading}
                graphError={graphError}
                onRetry={() => projectId && loadGraph(projectId)}
                viewReadyKey={viewReadyKey}
                onOpenDump={setDumpNodeId}
                onOpenReview={() => setReviewOpen(true)}
                brainDump={brainDumpAnim}
                onBrainDumpConsumed={handleBrainDumpConsumed}
              />
            </main>

            {rightOpen && (
              <RightSidebar
                node={selectedNode}
                projectId={projectId}
                provider={provider}
                graph={graph}
                onNodeUpdated={handleNodeUpdated}
                onGraphChanged={handleGraphChanged}
                onExpandPlan={handleExpandPlan}
                onNavigate={setSelectedId}
                onAIDump={(id) => setDumpNodeId(id)}
                onOpenReview={() => setReviewOpen(true)}
              />
            )}
          </div>
        </>
      )}

      {/* Command Palette */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        projects={projects}
        currentProjectId={projectId}
        graphNodes={graph.nodes}
        selectedNode={selectedNode}
        onCreateProject={() => setCommandPaletteOpen(false)}
        onOpenBrainDump={() => { setCommandPaletteOpen(false); setBrainDumpText(undefined); setBrainDumpOpen(true); }}
        onJumpToProject={(id) => { setCommandPaletteOpen(false); selectProject(id); }}
        onExpandNode={handleExpandPlan}
        onAskAI={() => {
          setCommandPaletteOpen(false);
          if (selectedNode) {
            if (isMobile) setMobileRightOpen(true);
          } else if (projectId) {
            if (isMobile) setMobileTab("canvas");
          }
        }}
        onStartVoiceCapture={() => {
          setCommandPaletteOpen(false);
          if (isMobile) {
            setQuickCaptureOpen(true);
          } else {
            setBrainDumpText(undefined);
            setBrainDumpOpen(true);
          }
        }}
        onOpenRecent={() => {
          setCommandPaletteOpen(false);
          if (projects.length > 0) {
            const sorted = [...projects].sort((a, b) =>
              (b.updated_at ?? "").localeCompare(a.updated_at ?? "")
            );
            if (sorted[0]) selectProject(sorted[0].id);
          }
        }}
        onCreateTask={async () => {
          setCommandPaletteOpen(false);
          if (!projectId) return;
          try {
            const created = await apiPost<ProjectAlphaNode>(`/api/projects/${projectId}/nodes`, {
              title: "New task",
              node_type: "Task",
              description: "",
              status: "todo",
              x: 200 + Math.random() * 200,
              y: 200 + Math.random() * 200,
              meta: {},
            });
            setSelectedId(created.id);
            handleGraphChanged();
            setViewReadyKey((k) => k + 1);
            showToast("Task created");
          } catch (e) {
            showToast(`Create task failed: ${e instanceof Error ? e.message : "error"}`);
          }
        }}
        onSearchSelect={(id) => {
          setCommandPaletteOpen(false);
          setSelectedId(id);
          if (isMobile) setMobileRightOpen(true);
        }}
      />

      {/* Modals - shared between mobile and desktop */}
      <NodeDumpModal
        nodeId={dumpNodeId}
        nodeTitle={dumpNodeId ? (graph.nodes.find((n) => n.id === dumpNodeId)?.title ?? undefined) : undefined}
        open={Boolean(dumpNodeId)}
        onClose={() => setDumpNodeId(null)}
        onDone={handleDumpDone}
      />

      {/* BrainDumpModal only on desktop (mobile uses inline version) */}
      {!isMobile && (
        <BrainDumpModal
          projectId={projectId}
          initialText={brainDumpText}
          open={brainDumpOpen}
          onClose={() => setBrainDumpOpen(false)}
          onDone={handleBrainDumpDone}
        />
      )}

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <DashboardPanel
        projectId={projectId}
        open={dashboardOpen}
        onClose={() => setDashboardOpen(false)}
        onNavigate={setSelectedId}
      />

      <RemindersPanel
        open={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        projects={projects}
        currentProjectId={projectId}
        graphNodes={graph.nodes}
        onNavigate={setSelectedId}
      />

      <NotificationCenter
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onNavigate={setSelectedId}
      />

      <ApprovalReviewModal
        open={reviewOpen}
        approvals={approvals}
        onClose={() => setReviewOpen(false)}
        onApprove={approveApproval}
        onReject={rejectApproval}
        onDismiss={dismissApproval}
      />

      <StudyMaterialUpload
        projectId={projectId}
        sourceNodes={graph.nodes.filter((n) =>
          ["SourceMaterial", "Document", "Image", "Website", "Research"].includes(n.node_type)
        )}
        open={studyUploadOpen}
        onClose={() => setStudyUploadOpen(false)}
        onDone={handleStudyDone}
      />

      <StudyPanel
        projectId={projectId}
        nodes={graph.nodes}
        open={studyPanelOpen}
        onClose={() => setStudyPanelOpen(false)}
        onNavigate={setSelectedId}
        onRefresh={handleGraphChanged}
        onOpenPlanGenerator={() => setStudyPlanGeneratorOpen(true)}
        onOpenPlanPanel={() => setStudyPlanPanelOpen(true)}
      />

      <StudyPlanGenerator
        projectId={projectId}
        sourceNodes={graph.nodes.filter((n) =>
          ["SourceMaterial", "Document", "Research", "Topic", "Concept"].includes(n.node_type)
        )}
        open={studyPlanGeneratorOpen}
        onClose={() => setStudyPlanGeneratorOpen(false)}
        onDone={handleStudyPlanDone}
      />

      <StudyPlanPanel
        projectId={projectId}
        nodes={graph.nodes}
        open={studyPlanPanelOpen}
        onClose={() => setStudyPlanPanelOpen(false)}
        onNavigate={setSelectedId}
        onRefresh={handleGraphChanged}
      />

      {toast && (
        <div className="fixed bottom-20 left-1/2 z-[120] -translate-x-1/2 sm:bottom-6">
          <div className="glass-strong rounded-xl px-4 py-2.5 text-[13px] font-medium text-white shadow-2xl">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}
