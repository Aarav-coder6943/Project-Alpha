"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  MiniMap,
  Controls,
  MarkerType,
  useNodesState,
  useEdgesState,
  addEdge,
  type Connection,
  type Edge,
  type OnConnect,
  type OnConnectEnd,
  type OnConnectStart,
  type NodeMouseHandler,
  type OnNodeDrag,
  type OnReconnect,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import CardNode, { type CardFlowNode, type QuickAction } from "./CardNode";
import ContextMenu, { type MenuSection } from "./ContextMenu";
import { apiDelete, apiPost } from "@/lib/api";
import { computeLayout } from "@/lib/layout";
import { NODE_TYPES, type GraphData, type ProjectAlphaEdge, type ProjectAlphaNode } from "@/lib/types";

const nodeTypes = { card: CardNode };

export type BrainDumpAnimation = {
  key: number;
  nodes: ProjectAlphaNode[];
  edges: ProjectAlphaEdge[];
};

const ROLE_ORDER = ["goal", "research", "requirements", "tasks", "milestones", "risks", "unknowns", "next_action"];

const RELATION_META: Record<string, { color: string; dash: string; arrow: string }> = {
  depends_on: { color: "rgba(190, 182, 255, 0.55)", dash: "1", arrow: "arrow" },
  blocks: { color: "rgba(248, 113, 113, 0.7)", dash: "4 4", arrow: "arrow" },
  relates_to: { color: "rgba(255, 255, 255, 0.22)", dash: "4 4", arrow: "solid" },
  contains: { color: "rgba(139, 139, 163, 0.45)", dash: "4 6", arrow: "solid" },
};

interface Props {
  projectId: string | null;
  graph: GraphData;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onGraphChanged: () => void;
  loading: boolean;
  graphError: string | null;
  onRetry: () => void;
  viewReadyKey: number;
  onOpenDump: (nodeId: string) => void;
  onOpenReview: () => void;
  brainDump?: BrainDumpAnimation | null;
  onBrainDumpConsumed?: () => void;
}

type MenuState = { x: number; y: number; nodeId: string | null } | null;

export default function CanvasView({
  projectId,
  graph,
  selectedId,
  onSelect,
  onGraphChanged,
  loading,
  graphError,
  onRetry,
  viewReadyKey,
  onOpenDump,
  onOpenReview,
  brainDump,
  onBrainDumpConsumed,
}: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<CardFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [menu, setMenu] = useState<MenuState>(null);
  const [menuView, setMenuView] = useState<"root" | "types">("root");
  const [busyAction, setBusyAction] = useState(false);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [arrival, setArrival] = useState<{
    key: number;
    nodes: ProjectAlphaNode[];
    edges: ProjectAlphaEdge[];
    positions: Record<string, { x: number; y: number }>;
    order: Record<string, number>;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<CardFlowNode, Edge> | null>(null);

  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  const flowNodes = useMemo<CardFlowNode[]>(
    () =>
      graph.nodes.map((n) => ({
        id: n.id,
        type: "card",
        position: { x: n.x, y: n.y },
        selected: n.id === selectedId,
        data: {
          node: n,
          onQuickAction: (action: QuickAction, id: string) => handleQuickAction(action, id),
        },
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph.nodes, selectedId]
  );

  const toFlowEdge = useCallback((e: ProjectAlphaEdge): Edge => {
    const meta = RELATION_META[e.relation] ?? RELATION_META.depends_on;
    return {
      id: e.id,
      source: e.source_id,
      target: e.target_id,
      label: e.label || undefined,
      animated: e.relation !== "relates_to",
      style: { stroke: meta.color, strokeWidth: 1.6 },
      markerEnd:
        meta.arrow === "arrow"
          ? { type: MarkerType.ArrowClosed, color: meta.color, width: 16, height: 16 }
          : undefined,
    } as Edge;
  }, []);

  const flowEdges = useMemo(() => graph.edges.map(toFlowEdge), [graph.edges, toFlowEdge]);

  const mergedNodes = useMemo<CardFlowNode[]>(() => {
    if (!arrival) return flowNodes;
    const ids = new Set(flowNodes.map((n) => n.id));
    const extra: CardFlowNode[] = arrival.nodes
      .filter((n) => !ids.has(n.id))
      .map((n) => ({
        id: n.id,
        type: "card",
        position: arrival.positions[n.id] ?? { x: n.x, y: n.y },
        selected: false,
        data: {
          node: n,
          onQuickAction: (action: QuickAction, id: string) => handleQuickAction(action, id),
          arrive: true,
          arriveIndex: arrival.order[n.id] ?? 0,
        },
      }));
    return [...flowNodes, ...extra];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowNodes, arrival]);

  const mergedEdges = useMemo<Edge[]>(() => {
    if (!arrival) return flowEdges;
    const ids = new Set(flowEdges.map((e) => e.id));
    return [...flowEdges, ...arrival.edges.filter((e) => !ids.has(e.id)).map(toFlowEdge)];
  }, [flowEdges, arrival, toFlowEdge]);

  useEffect(() => {
    setNodes(mergedNodes);
    setEdges(mergedEdges);
  }, [mergedNodes, mergedEdges, setNodes, setEdges]);

  // ------------------------------------------------- brain dump arrival

  useEffect(() => {
    if (!brainDump) return;
    if (!projectId || brainDump.nodes.length === 0) {
      onBrainDumpConsumed?.();
      return;
    }
    const { nodes: dn, edges: de } = brainDump;
    const positions = computeLayout(dn, de);
    const existing = graph.nodes;
    if (existing.length > 0) {
      const offsetX = Math.max(...existing.map((n) => n.x)) + 280;
      for (const p of Object.values(positions)) p.x += offsetX;
    }
    const order: Record<string, number> = {};
    [...dn]
      .sort((a, b) => {
        const ra = ROLE_ORDER.indexOf(typeof a.meta.role === "string" ? a.meta.role : "");
        const rb = ROLE_ORDER.indexOf(typeof b.meta.role === "string" ? b.meta.role : "");
        const oa = ra === -1 ? ROLE_ORDER.length : ra;
        const ob = rb === -1 ? ROLE_ORDER.length : rb;
        if (oa !== ob) return oa - ob;
        return dn.indexOf(a) - dn.indexOf(b);
      })
      .forEach((n, i) => {
        order[n.id] = i;
      });
    setArrival({ key: brainDump.key, nodes: dn, edges: de, positions, order });
    apiPost(`/api/projects/${projectId}/layout`, {
      positions: dn.map((n) => ({
        id: n.id,
        x: positions[n.id]?.x ?? n.x,
        y: positions[n.id]?.y ?? n.y,
      })),
    }).catch(() => {});
    const duration = Math.min(dn.length * 70, 1500) + 900;
    const t = setTimeout(() => {
      setArrival(null);
      onBrainDumpConsumed?.();
    }, duration);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brainDump]);

  // ------------------------------------------------- actions

  async function doCreate(type: string, pos?: { x: number; y: number }, patch?: Partial<ProjectAlphaNode>) {
    if (!projectId) return;
    const p = pos ?? { x: 60, y: 60 };
    try {
      const created = await apiPost<ProjectAlphaNode>(`/api/projects/${projectId}/nodes`, {
        title: type === "AI Dump" ? "AI Dump" : `New ${type}`,
        node_type: type,
        description: type === "AI Dump" ? "Autonomous AI node — dump thoughts and let Project Alpha map them." : "",
        x: Math.round(p.x),
        y: Math.round(p.y),
        meta: type === "AI Dump" ? { ai_dump: true, agent: "research" } : {},
        ...patch,
      });
      onSelect(created.id);
      onGraphChanged();
      return created;
    } catch (e) {
      console.error("create node failed", e);
      return null;
    }
  }

  async function doDuplicate(n: ProjectAlphaNode) {
    const created = await doCreate(n.node_type, { x: n.x + 280, y: n.y + 40 }, {
      title: `${n.title} (copy)`,
      description: n.description,
      status: n.status,
      meta: { ...n.meta },
    });
    if (created) onGraphChanged();
  }

  async function doExpand(n: ProjectAlphaNode) {
    setBusyAction(true);
    try {
      const res = await apiPost<{ created_nodes: number }>(`/api/nodes/${n.id}/expand`);
      console.log("expanded", res.created_nodes);
      onGraphChanged();
    } catch (e) {
      console.error(e);
    } finally {
      setBusyAction(false);
    }
  }

  async function doDelete(n: ProjectAlphaNode) {
    if (!projectId) return;
    // Destructive actions go through the approval workflow — preview, then approve.
    try {
      await apiPost(`/api/approvals`, {
        kind: "delete_node",
        project_id: projectId,
        node_id: n.id,
        payload: { node_id: n.id },
      });
      onOpenReview();
    } catch (e) {
      console.error(e);
    }
  }

  async function doCleanup() {
    if (!projectId || graph.nodes.length === 0) return;
    const positions = computeLayout(graph.nodes, graph.edges);
    setNodes((ns) => ns.map((n) => (positions[n.id] ? { ...n, position: positions[n.id] } : n)));
    try {
      await apiPost(`/api/projects/${projectId}/layout`, {
        positions: graph.nodes.map((n) => ({
          id: n.id,
          x: positions[n.id]?.x ?? n.x,
          y: positions[n.id]?.y ?? n.y,
        })),
      });
    } catch (e) {
      console.error("layout save failed", e);
    }
    setTimeout(() => instanceRef.current?.fitView({ padding: 0.25, duration: 500 }), 60);
    onGraphChanged();
  }

  async function doCleanupOrphans() {
    if (!projectId) return;
    // Destructive: lands as a pending approval with a preview of what is removed.
    try {
      await apiPost(`/api/projects/${projectId}/cleanup`);
      onOpenReview();
    } catch (e) {
      console.error(e);
    }
  }

  async function handleQuickAction(action: QuickAction, id: string) {
    const n = nodeById.get(id);
    switch (action) {
      case "dump":
        if (n) onOpenDump(n.id);
        break;
      case "expand":
        if (n) await doExpand(n);
        break;
      case "duplicate":
        if (n) await doDuplicate(n);
        break;
      case "delete":
        if (n) await doDelete(n);
        break;
    }
  }

  // ---------------------------------------------------------------- events

  const onConnect: OnConnect = useCallback(
    (conn: Connection) => {
      if (!projectId || !conn.source || !conn.target) return;
      apiPost(`/api/projects/${projectId}/edges`, {
        source_id: conn.source,
        target_id: conn.target,
        relation: "depends_on",
        label: "",
      })
        .then(() => {
          setEdges((eds) => addEdge({ ...conn, id: `temp-${Date.now()}`, style: {} }, eds));
          onGraphChanged();
        })
        .catch((err) => console.error("connect failed", err));
    },
    [projectId, onGraphChanged, setEdges]
  );

  const onNodeDragStop: OnNodeDrag<CardFlowNode> = useCallback(
    (_, node) => {
      if (!projectId) return;
      apiPost(`/api/projects/${projectId}/layout`, {
        positions: [{ id: node.id, x: Math.round(node.position.x), y: Math.round(node.position.y) }],
      }).catch(() => {});
    },
    [projectId]
  );

  // Dragging an existing edge to a new node: replace it server-side.
  const onReconnect: OnReconnect<Edge> = useCallback(
    (oldEdge, conn) => {
      if (!projectId) return;
      const relation = graph.edges.find((e) => e.id === oldEdge.id)?.relation ?? "depends_on";
      apiDelete(`/api/edges/${oldEdge.id}`)
        .then(() =>
          apiPost(`/api/projects/${projectId}/edges`, {
            source_id: conn.source,
            target_id: conn.target,
            relation,
            label: "",
          })
        )
        .then(() => onGraphChanged())
        .catch((err) => console.error("reconnect failed", err));
    },
    [projectId, graph.edges, onGraphChanged]
  );

  // Persist edge deletions made with the keyboard (Delete/Backspace).
  const onEdgesDelete = useCallback((deleted: Edge[]) => {
    deleted.forEach((e) => apiDelete(`/api/edges/${e.id}`).catch(() => {}));
    setTimeout(onGraphChanged, 150);
  }, [onGraphChanged]);

  const panePos = useCallback((x: number, y: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const base = rect ? { x: x - rect.left, y: y - rect.top } : { x, y };
    return instanceRef.current?.screenToFlowPosition(base) ?? base;
  }, []);

  const onNodeClick: NodeMouseHandler<CardFlowNode> = useCallback(
    (_, node) => onSelect(node.id),
    [onSelect]
  );

  // Botpress-style: dragging from a node's port and dropping on empty canvas
  // creates a new card connected to that node.
  const onConnectStart: OnConnectStart = useCallback((_, params) => {
    setConnectingFrom(params.handleType === "source" ? params.nodeId : null);
  }, []);

  const onConnectEnd: OnConnectEnd = useCallback(
    (event) => {
      if (!connectingFrom || !projectId) return;
      const t = event.target as HTMLElement | null;
      // Dropped on a node/handle -> React Flow's onConnect already made the edge.
      if (t && t.closest(".react-flow__node, .react-flow__handle")) return;
      const me = event as MouseEvent;
      const pos = panePos(me.clientX, me.clientY);
      doCreate("Task", pos).then((created) => {
        if (created && connectingFrom && created.id !== connectingFrom) {
          apiPost(`/api/projects/${projectId}/edges`, {
            source_id: connectingFrom,
            target_id: created.id,
            relation: "depends_on",
            label: "",
          })
            .then(() => onGraphChanged())
            .catch((err) => console.error("connect failed", err));
        }
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [connectingFrom, projectId]
  );

  const openTypeMenuAt = (x: number, y: number) => {
    setMenuView("types");
    setMenu({ x, y, nodeId: null });
  };

  // double-click on empty canvas -> quick add palette (Botpress-like)
  const onPaneDoubleClick = (e: React.MouseEvent) => {
    if (!projectId) return;
    const t = e.target as HTMLElement;
    if (t.closest(".react-flow__node, .react-flow__controls, .react-flow__minimap, button")) return;
    if (!t.closest(".react-flow__pane, .react-flow__background")) return;
    openTypeMenuAt(e.clientX, e.clientY);
  };

  const onPaneClick = useCallback(() => onSelect(null), [onSelect]);

  const openMenu = useCallback((x: number, y: number, nodeId: string | null) => {
    setMenuView("root");
    setMenu({ x, y, nodeId });
  }, []);

  const onPaneContextMenu = useCallback(
    (event: React.MouseEvent | MouseEvent) => {
      event.preventDefault();
      if (!projectId) return;
      onSelect(null);
      openMenu(event.clientX, event.clientY, null);
    },
    [projectId, onSelect, openMenu]
  );

  const onNodeContextMenu: NodeMouseHandler<CardFlowNode> = useCallback(
    (event, node) => {
      event.preventDefault();
      onSelect(node.id);
      openMenu(event.clientX, event.clientY, node.id);
    },
    [onSelect, openMenu]
  );

    // ---------------------------------------------------------------- menu content

  const current = menu?.nodeId ? nodeById.get(menu.nodeId) : null;

  const menuSections = useMemo<MenuSection[]>(() => {
    if (!current) {
      return [
        {
          title: "Add to canvas",
          items: [
            { label: "Add AI Dump node", hint: "autonomous", onClick: () => doCreate("AI Dump", panePos(menu?.x ?? 0, menu?.y ?? 0)) },
            { label: "Add card…", hint: "all types", keepOpen: true, onClick: () => setMenuView("types") },
            { label: "Clean up workspace", onClick: () => doCleanup() },
            { label: "Remove orphaned cards…", hint: "clean leftovers", onClick: () => doCleanupOrphans() },
            { label: "Fit everything", onClick: () => instanceRef.current?.fitView({ padding: 0.2, duration: 500 }) },
          ],
        },
      ];
    }
    return [
      {
        title: current.node_type,
        items: [
          { label: "AI Dump…", hint: "map idea space", onClick: () => onOpenDump(current.id) },
          { label: "Add card…", hint: "all types", keepOpen: true, onClick: () => setMenuView("types") },
          { label: "Expand into a plan", onClick: () => doExpand(current) },
          { label: "Duplicate", onClick: () => doDuplicate(current) },
        ],
      },
      {
        items: [
          { label: "Delete card", danger: true, onClick: () => doDelete(current) },
        ],
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, projectId, menu, nodeById]);

  const typeMenuSections: MenuSection[] = [
    {
      title: "Add a new card",
      items: [
        { label: "← Back", keepOpen: true, onClick: () => setMenuView("root") },
        ...NODE_TYPES.map((t) => ({
          label: t,
          hint: t === "AI Dump" ? "autonomous" : undefined,
          onClick: () => doCreate(t, panePos(menu?.x ?? 0, menu?.y ?? 0), current ? { parent_id: current.id } : {}),
        })),
      ],
    },
  ];

  // fit view when project changes or after brain dump
  useEffect(() => {
    if (viewReadyKey > 0 && instanceRef.current) {
      const t = setTimeout(() => {
        instanceRef.current?.fitView({ padding: 0.25, duration: 600 });
      }, 80);
      return () => clearTimeout(t);
    }
  }, [viewReadyKey, flowNodes.length]);

  return (
    <div ref={containerRef} className="relative h-full w-full" onDoubleClick={onPaneDoubleClick}>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          sections={menuView === "types" ? typeMenuSections : menuSections}
        />
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onInit={(inst) => (instanceRef.current = inst)}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onReconnect={onReconnect}
        onEdgesDelete={onEdgesDelete}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        onNodeClick={onNodeClick}
        onNodeDragStop={onNodeDragStop}
        onPaneClick={onPaneClick}
        onPaneContextMenu={onPaneContextMenu}
        onNodeContextMenu={onNodeContextMenu}
        onMove={() => setMenu(null)}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.25, duration: 400 }}
        minZoom={0.1}
        maxZoom={2.5}
        panOnScroll
        zoomOnScroll
        zoomOnPinch
        zoomOnDoubleClick={false}
        selectionOnDrag={false}
        nodesConnectable={true}
        proOptions={{ hideAttribution: true }}
        colorMode="dark"
        deleteKeyCode={["Backspace", "Delete"]}
        onNodesDelete={(deleted) => {
          deleted.forEach((d) => {
            apiPost(`/api/approvals`, {
              kind: "delete_node",
              project_id: projectId,
              node_id: d.id,
              payload: { node_id: d.id },
            }).catch(() => {});
          });
          if (deleted.length > 0) onOpenReview();
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={28} size={1.6} color="rgba(255,255,255,0.07)" />
        <Controls showInteractive={false} position="bottom-right" />
        <MiniMap
          position="bottom-right"
          nodeColor={() => "#6b5bd8"}
          nodeStrokeColor={() => "rgba(255,255,255,0.25)"}
          maskColor="rgba(9,9,15,0.65)"
          pannable
          zoomable
        />
      </ReactFlow>

      {projectId && (
        <div className="glass-strong absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-2xl p-1 shadow-2xl safe-bottom sm:safe-bottom max-sm:bottom-20 max-sm:gap-0.5 max-sm:rounded-xl max-sm:p-0.5">
          <ToolBarBtn
            label="Add a new card"
            onClick={() => {
              const rect = containerRef.current?.getBoundingClientRect();
              const wx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
              const wy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
              openTypeMenuAt(wx - 100, wy - 40);
            }}
          >
            <Plus /> <span className="max-sm:hidden">Add node</span>
          </ToolBarBtn>
          <div className="mx-1 h-5 w-px bg-white/10 max-sm:mx-0.5 max-sm:h-4" />
          <ToolBarBtn
            label="Autonomous AI node — dump thoughts, Project Alpha maps them"
            onClick={async () => {
              const created = await doCreate("AI Dump", panePos(window.innerWidth / 2, window.innerHeight / 2));
              if (created) onOpenDump(created.id);
            }}
          >
            <Spark /> <span className="max-sm:hidden">AI Dump</span>
          </ToolBarBtn>
          <ToolBarBtn label="Clean up the workspace" onClick={doCleanup} disabled={graph.nodes.length === 0}>
            <Broom /> <span className="max-sm:hidden">Clean up</span>
          </ToolBarBtn>
          <ToolBarBtn label="Fit everything" onClick={() => instanceRef.current?.fitView({ padding: 0.2, duration: 500 })}>
            <Fit /> <span className="max-sm:hidden">Fit</span>
          </ToolBarBtn>
        </div>
      )}

      {loading && (
        <div className="pointer-events-none absolute left-0 top-0 flex h-full w-full items-center justify-center">
          <div className="glass rounded-lg px-4 py-2 text-xs text-[#b9b9cf]">Loading project…</div>
        </div>
      )}
      {graphError && !loading && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="glass-strong max-w-sm rounded-2xl p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v4M12 16h.01" />
              </svg>
            </div>
            <div className="text-[14px] font-semibold text-white">Couldn&apos;t load this project</div>
            <p className="mt-1 break-words text-[12px] leading-relaxed text-[#8b8ba3]">{graphError}</p>
            <button className="btn mt-4" onClick={onRetry}>
              Retry
            </button>
          </div>
        </div>
      )}
      {!projectId && !loading && (
        <div className="absolute inset-0 flex items-center justify-center">
          <EmptyHint />
        </div>
      )}
      {busyAction && (
        <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded-lg glass px-3 py-2 text-xs text-[#b9b9cf]">
          <span className="shimmer h-3 w-3 rounded-full" /> AI is mapping…
        </div>
      )}
    </div>
  );
}

function ToolBarBtn({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium text-[#d5d5e8] transition-colors hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function EmptyHint() {
  return (
    <div className="glass rounded-2xl p-8 text-center max-w-sm">
      <div className="text-3xl mb-2">✦</div>
      <div className="text-lg font-semibold text-white">Create a project</div>
      <p className="mt-1 text-sm text-[#8b8ba3]">
        Start from a template, paste a brain dump, or begin a blank canvas — Project Alpha turns ideas into an intelligent graph.
      </p>
    </div>
  );
}

function Broom() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 19l-6-6 8-8c.4-.4 1-.4 1.4 0l3 3a1 1 0 0 1 0 1.4l-8 8zM7 13l-2 2-1 5z" />
    </svg>
  );
}
function Plus() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
function Spark() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8z" />
    </svg>
  );
}
function Fit() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />
    </svg>
  );
}
