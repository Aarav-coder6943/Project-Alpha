"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import NodeIcon from "./icons";
import NodeChat from "./NodeChat";
import AttachmentManager from "./AttachmentManager";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import {
  AGENT_LABELS,
  AGENT_LIST,
  NODE_TYPES,
  NODE_TYPE_COLORS,
  PRIORITIES,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  STATUS_COLORS,
  STATUS_LABELS,
  STATUSES,
  KNOWLEDGE_COLORS,
  KNOWLEDGE_LABELS,
  type AgentInfo,
  type Approval,
  type ApprovalApproveResponse,
  type CodingTaskResult,
  type GraphData,
  type ProjectAlphaEdge,
  type ProjectAlphaNode,
  type TaskDetail,
} from "@/lib/types";

interface Props {
  node: ProjectAlphaNode | null;
  projectId: string | null;
  provider: string;
  graph: GraphData;
  onNodeUpdated: (node: ProjectAlphaNode) => void;
  onGraphChanged: () => void;
  onExpandPlan: () => void;
  onNavigate: (id: string) => void;
  onAIDump: (nodeId: string) => void;
  onOpenReview: () => void;
}

export default function RightSidebar({
  node,
  projectId,
  provider,
  graph,
  onNodeUpdated,
  onGraphChanged,
  onExpandPlan,
  onNavigate,
  onAIDump,
  onOpenReview,
}: Props) {
  const [tab, setTab] = useState<"details" | "chat" | "agent">("details");
  const [busy, setBusy] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [agentInput, setAgentInput] = useState("");
  const [agentReply, setAgentReply] = useState("");
  const [actions, setActions] = useState<{ id: string; label: string }[]>([]);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionReplies, setActionReplies] = useState<Record<string, string>>({});
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeApproval, setCodeApproval] = useState<Approval | null>(null);
  const [codeResult, setCodeResult] = useState<CodingTaskResult | null>(null);
  const [codeError, setCodeError] = useState("");
  const nodeId = node?.id;

  useEffect(() => {
    apiGet<AgentInfo[]>("/api/agents").then(setAgents).catch(() => {});
  }, []);

  useEffect(() => {
    setTab("details");
    setAgentReply("");
    setAgentInput("");
    setCodeApproval(null);
    setCodeResult(null);
    setCodeError("");
    setTagInput("");
    setActions([]);
    setActionReplies({});
    if (!nodeId) return;
    apiGet<{ actions: { id: string; label: string }[] }>(`/api/nodes/${nodeId}/actions`)
      .then((r) => setActions(r.actions))
      .catch(() => {});
  }, [nodeId]);

  if (!node) {
    return (
      <aside className="flex h-full w-full sm:w-[330px] shrink-0 flex-col items-center justify-center border-l border-white/[0.06] bg-[#0c0c13]/70 text-center">
        <NodeIcon type="Goal" size={28} />
        <p className="mt-3 max-w-[200px] text-[13px] leading-relaxed text-[#8b8ba3]">
          Select a card to see its intelligence — context, agent, dependencies, and chat.
        </p>
      </aside>
    );
  }

  const meta = node.meta ?? {};
  const blocked = node.effective_status === "blocked";
  const priority = typeof meta.priority === "string" ? meta.priority : "none";
  const tags = Array.isArray(meta.tags) ? (meta.tags as string[]) : [];
  const task: TaskDetail | null =
    typeof meta.task === "object" && meta.task !== null ? (meta.task as TaskDetail) : null;

  const patch = (body: Record<string, unknown>) => {
    setBusy(true);
    apiPatch<ProjectAlphaNode>(`/api/nodes/${node.id}`, body)
      .then((updated) => {
        onNodeUpdated(updated);
        onGraphChanged();
      })
      .catch((e) => console.error(e))
      .finally(() => setBusy(false));
  };

  const patchMeta = (key: string, value: unknown) => {
    patch({ meta: { [key]: value } });
  };

  const addTag = () => {
    const t = tagInput.trim().replace(/^#/, "").slice(0, 30);
    if (!t || tags.includes(t)) return;
    patchMeta("tags", [...tags, t]);
    setTagInput("");
  };

  const deleteNode = async () => {
    if (!node) return;
    // Destructive: preview, then approve in the review panel. Nothing deleted silently.
    try {
      await apiPost(`/api/approvals`, {
        kind: "delete_node",
        project_id: node.project_id,
        node_id: node.id,
        payload: { node_id: node.id },
      });
      onOpenReview();
    } catch (e) {
      console.error(e);
    }
  };

  const runAgent = async () => {
    const instruction = agentInput.trim() || meta.prompt || "Do the work for this card.";
    setBusy(true);
    setAgentReply("");
    try {
      const res = await apiPost<{ reply: string; agent: string }>(`/api/nodes/${node.id}/agent`, {
        instruction,
      });
      setAgentReply(res.reply);
    } catch (e) {
      setAgentReply(`⚠ ${e instanceof Error ? e.message : "Agent error"}`);
    } finally {
      setBusy(false);
    }
  };

  const runCodingAdapter = async () => {
    setCodeBusy(true);
    setCodeApproval(null);
    setCodeResult(null);
    setCodeError("");
    try {
      const a = await apiPost<Approval>(`/api/nodes/${node.id}/code`, {
        task: agentInput.trim() || "",
      });
      setCodeApproval(a);
    } catch (e) {
      setCodeError(e instanceof Error ? e.message : "Coding adapter failed");
    } finally {
      setCodeBusy(false);
    }
  };

  const approveCoding = async () => {
    if (!codeApproval) return;
    setCodeBusy(true);
    setCodeError("");
    try {
      const res = await apiPost<ApprovalApproveResponse>(`/api/approvals/${codeApproval.id}/approve`);
      setCodeResult(res.result as unknown as CodingTaskResult);
      setCodeApproval(null);
      onGraphChanged();
    } catch (e) {
      if (e instanceof Error && /already/i.test(e.message)) {
        // decided elsewhere (review panel) — pull its record
        try {
          const a = await apiGet<Approval>(`/api/approvals/${codeApproval.id}`);
          if (a.result) setCodeResult(a.result as unknown as CodingTaskResult);
          setCodeApproval(null);
        } catch {
          setCodeApproval(null);
        }
      } else {
        setCodeError(e instanceof Error ? e.message : "Execution failed");
      }
    } finally {
      setCodeBusy(false);
    }
  };

  const rejectCoding = async () => {
    if (!codeApproval) return;
    setCodeBusy(true);
    try {
      await apiPost(`/api/approvals/${codeApproval.id}/reject`);
    } catch (e) {
      console.error(e);
    }
    setCodeApproval(null);
    setCodeBusy(false);
  };

  const runAction = async (a: { id: string; label: string }) => {
    if (actionBusy) return;
    setActionBusy(a.id);
    try {
      const res = await apiPost<{ reply: string }>(`/api/nodes/${node.id}/action`, { action: a.id });
      setActionReplies((prev) => ({ ...prev, [a.id]: res.reply }));
      onGraphChanged();
    } catch (e) {
      setActionReplies((prev) => ({ ...prev, [a.id]: `⚠ ${e instanceof Error ? e.message : "Action failed"}` }));
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <aside className="flex h-full w-full sm:w-[330px] shrink-0 flex-col border-l border-white/[0.06] bg-[#0c0c13]/75 backdrop-blur-xl">
      <div className="border-b border-white/[0.06] px-3 sm:px-4 pb-3 pt-3">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ background: `${NODE_TYPE_COLORS[node.node_type]}22`, color: NODE_TYPE_COLORS[node.node_type] }}
          >
            <NodeIcon type={node.node_type} size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <input
              className="w-full truncate rounded-md border border-transparent bg-transparent text-[14px] font-bold text-white outline-none hover:border-white/10 focus:border-[#7c6cf0]/50"
              defaultValue={node.title}
              onBlur={(e) => e.target.value.trim() && e.target.value !== node.title && patch({ title: e.target.value.trim() })}
            />
            <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: NODE_TYPE_COLORS[node.node_type] }}>
              {node.node_type}
            </div>
          </div>
          <button className="text-[#8b8ba3] hover:text-red-400" onClick={deleteNode} title="Delete card">
            <TrashIcon />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5">
          <select
            className="input !py-1.5 text-[12px]"
            value={node.node_type}
            onChange={(e) => patch({ node_type: e.target.value })}
          >
            {NODE_TYPES.map((t) => (
              <option key={t} value={t} className="bg-[#14141d]">
                {t}
              </option>
            ))}
          </select>
          <select
            className="input !py-1.5 text-[12px]"
            value={node.status}
            onChange={(e) => patch({ status: e.target.value })}
            style={{ color: STATUS_COLORS[node.status] }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s} className="bg-[#14141d]">
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        {blocked && (
          <div className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300">
            ⛔ Auto-blocked: waiting on unfinished dependencies
          </div>
        )}

        <div className="mt-2.5 flex gap-1 rounded-xl bg-white/[0.04] p-1">
          {(
            [
              ["details", "Details"],
              ["chat", "Chat"],
              ["agent", "Agent"],
            ] as const
          ).map(([t, label]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 rounded-lg py-1.5 text-[12px] font-semibold transition-colors ${
                tab === t ? "bg-[#7c6cf0]/25 text-white" : "text-[#8b8ba3] hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          {tab === "details" && (
            <motion.div key="d" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="space-y-4 p-4">
              <Section title="Description">
                <textarea
                  className="input min-h-[72px] resize-y text-[12px] leading-relaxed"
                  defaultValue={node.description}
                  placeholder="What does this card represent?"
                  onBlur={(e) => e.target.value !== node.description && patch({ description: e.target.value })}
                />
              </Section>

              {task ? (
                <div className="rounded-xl border border-[#34d399]/25 bg-[#34d399]/[0.06] p-3">
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#34d399]">
                      Executable task
                    </div>
                    <span className="chip !py-0 !text-[9px] font-bold uppercase tracking-wide !text-[#34d399]">
                      actionable
                    </span>
                  </div>
                  <div className="mt-2 space-y-2.5">
                    <div>
                      <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8b8ba3]">Objective</div>
                      <div className="text-[12px] leading-relaxed text-[#e8e8f0]">{task.objective}</div>
                    </div>
                    {task.required_context && (
                      <div>
                        <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8b8ba3]">Required context</div>
                        <div className="text-[11px] leading-relaxed text-[#c8c8dd]">{task.required_context}</div>
                      </div>
                    )}
                    {task.inputs && task.inputs.length > 0 && (
                      <div>
                        <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8b8ba3]">Inputs</div>
                        <ul className="mt-0.5 space-y-0.5">
                          {task.inputs.map((i, idx) => (
                            <li key={idx} className="text-[11px] text-[#c8c8dd]">• {i}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div>
                      <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8b8ba3]">Expected output</div>
                      <div className="text-[11px] leading-relaxed text-[#c8c8dd]">{task.expected_output}</div>
                    </div>
                    <div>
                      <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8b8ba3]">Completion criteria</div>
                      <ul className="mt-0.5 space-y-0.5">
                        {task.completion_criteria.map((c, idx) => (
                          <li key={idx} className="flex gap-1.5 text-[11px] leading-relaxed text-[#c8c8dd]">
                            <span className="text-[#34d399]">☑</span> {c}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {task.recommended_agent && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[9px] font-semibold uppercase tracking-wider text-[#8b8ba3]">Recommended agent</span>
                        <span className="chip !py-0 !text-[10px] !text-[#a78bfa]">
                          {AGENT_LABELS[task.recommended_agent] ?? task.recommended_agent}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                (node.node_type === "Idea" || node.node_type === "AI Dump") && (
                  <div className="rounded-xl border border-[#fbbf24]/25 bg-[#fbbf24]/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-[#c8c8dd]">
                    <span className="font-semibold text-[#fbbf24]">This is still an idea.</span> It has no executable
                    task spec yet — use <span className="font-semibold text-white">Convert to actionable task</span>{" "}
                    above to turn it into an executable task.
                  </div>
                )
              )}

              <Section title="Priority & tags">
                <div className="flex gap-1.5">
                  <select
                    className="input w-[130px] !py-1.5 text-[12px]"
                    value={priority}
                    onChange={(e) => patchMeta("priority", e.target.value)}
                    style={{ color: PRIORITY_COLORS[priority] }}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p} className="bg-[#14141d]">
                        {PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input flex-1 !py-1.5 text-[12px]"
                    placeholder="Add tag… (Enter)"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                  />
                </div>
                {tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {tags.map((t) => (
                      <span key={t} className="chip group !gap-1 !pr-1.5">
                        #{t}
                        <button
                          className="text-[#6b6b85] transition-colors hover:text-red-400"
                          onClick={() => patchMeta("tags", tags.filter((x) => x !== t))}
                          title="Remove tag"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </Section>

              <Section title="AI actions">
                <div className="flex flex-wrap gap-1.5">
                  {actions.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => runAction(a)}
                      disabled={actionBusy !== null}
                      className="chip transition-colors hover:border-[#7c6cf0]/60 hover:bg-[#7c6cf0]/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {actionBusy === a.id ? <span className="shimmer h-2 w-2 rounded-full" /> : <SparkIcon />}
                      {a.label}
                    </button>
                  ))}
                  {actions.length === 0 && (
                    <span className="text-[11px] text-[#6b6b85]">No AI actions for this card type.</span>
                  )}
                </div>
                {Object.entries(actionReplies).map(([id, reply]) => {
                  const a = actions.find((x) => x.id === id);
                  return (
                    <motion.div
                      key={id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="glass mt-2 whitespace-pre-wrap rounded-xl p-3 text-[12px] leading-relaxed text-[#d5d5e8]"
                    >
                      <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-[#a78bfa]">
                        {a?.label ?? id}
                      </div>
                      {reply}
                    </motion.div>
                  );
                })}
              </Section>

              <Section title="AI estimates">
                <div className="grid grid-cols-2 gap-1.5">
                  <Stat label="Difficulty" value={meta.difficulty ?? "—"} />
                  <Stat label="Est. time" value={meta.time_hours != null ? `${meta.time_hours}h` : "—"} />
                  <Stat label="Est. cost" value={meta.cost_usd != null ? `$${meta.cost_usd}` : "—"} />
                  <Stat
                    label="Risk"
                    value={meta.risk ?? "—"}
                    accent={meta.risk === "high" ? "#f87171" : meta.risk === "medium" ? "#fbbf24" : "#34d399"}
                  />
                  <Stat
                    label="Knowledge"
                    value={typeof meta.knowledge === "string" && KNOWLEDGE_LABELS[meta.knowledge] ? KNOWLEDGE_LABELS[meta.knowledge] : "—"}
                    accent={typeof meta.knowledge === "string" ? KNOWLEDGE_COLORS[meta.knowledge] : undefined}
                  />
                  <Stat label="Confidence" value={meta.confidence != null ? `${Math.round(meta.confidence * 100)}%` : "—"} />
                  <Stat label="Status" value={STATUS_LABELS[node.status] ?? node.status} />
                </div>
              </Section>

              <Section title="Agent">
                <select
                  className="input w-full text-[12px]"
                  value={meta.agent ?? "research"}
                  onChange={(e) => patchMeta("agent", e.target.value)}
                >
                  {AGENT_LIST.map((a) => (
                    <option key={a} value={a} className="bg-[#14141d]">
                      {AGENT_LABELS[a]}
                    </option>
                  ))}
                </select>
                <div className="mt-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11px] leading-relaxed text-[#8b8ba3]">
                  {AGENT_LABELS[meta.agent ?? "research"]} — has full context of this card. Ask it in the Chat tab.
                </div>
              </Section>

              <Section title="Execution prompt">
                <textarea
                  className="input min-h-[54px] resize-y font-mono text-[11px] leading-relaxed"
                  defaultValue={meta.prompt ?? ""}
                  placeholder="e.g. Build an Android music player using Media3…"
                  onBlur={(e) => e.target.value !== (meta.prompt ?? "") && patchMeta("prompt", e.target.value)}
                />
              </Section>

              <Section title="Attachments">
                <AttachmentManager nodeId={node.id} projectId={node.project_id} />
              </Section>

              <Section title="Dependencies & connections">
                <DependencyList edges={graph.edges} nodes={graph.nodes} node={node} onNavigate={onNavigate} />
              </Section>

              <Section title="Notes">
                <textarea
                  className="input min-h-[64px] resize-y text-[12px] leading-relaxed"
                  defaultValue={meta.notes ?? ""}
                  placeholder="Private scratch notes…"
                  onBlur={(e) => e.target.value !== (meta.notes ?? "") && patchMeta("notes", e.target.value)}
                />
              </Section>

              <div className="flex gap-2 pb-2">
                <button className="btn flex-1" onClick={() => onAIDump(node.id)}>
                  <SparkIcon /> AI Dump
                </button>
                <button className="btn flex-1" onClick={onExpandPlan} disabled={busy}>
                  <LayersIcon /> Expand Plan
                </button>
              </div>

              {node.meta?.ai_dump === true && (
                <div className="rounded-xl border border-[#c084fc]/25 bg-[#c084fc]/[0.07] px-3 py-2.5 text-[11px] leading-relaxed text-[#c8c8dd]">
                  <span className="font-semibold text-[#d6b3ff]">Autonomous AI node.</span> Paste raw thoughts into
                  the AI Dump and Project Alpha maps them into a connected idea space around this card.
                </div>
              )}
            </motion.div>
          )}

          {tab === "chat" && (
            <motion.div key="c" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="h-full">
              <NodeChat node={node} projectId={projectId} provider={provider} />
            </motion.div>
          )}

          {tab === "agent" && (
            <motion.div key="a" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="h-full">
              <div className="flex h-full flex-col">
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <div className="text-[12px] font-semibold text-white">Agent library</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#8b8ba3]">
                      Every agent is provider-agnostic — the same agent runs on Gemini, Ollama, or mock. Pick one for this card.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {agents.map((a) => (
                        <button
                          key={a.name}
                          onClick={() => patchMeta("agent", a.name)}
                          className={`chip transition-colors ${
                            (meta.agent ?? "research") === a.name
                              ? "!border-[#7c6cf0]/70 !bg-[#7c6cf0]/25 !text-white"
                              : "hover:border-[#7c6cf0]/60 hover:bg-[#7c6cf0]/15 hover:text-white"
                          }`}
                          title={a.description}
                        >
                          {AGENT_LABELS[a.name] ?? a.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const current = agents.find((a) => a.name === (meta.agent ?? "research"));
                    if (!current) return null;
                    return (
                      <div className="rounded-xl border border-[#7c6cf0]/25 bg-[#7c6cf0]/[0.06] p-3">
                        <div className="text-[11px] font-semibold text-[#a78bfa]">
                          {AGENT_LABELS[current.name] ?? current.name}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#c8c8dd]">{current.description}</p>
                        {current.capabilities.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {current.capabilities.map((c) => (
                              <span key={c} className="chip !py-0 !text-[9px] !text-[#8b8ba3]">{c}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <div className="text-[12px] font-semibold text-white">Execute with agent</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#8b8ba3]">
                      Runs with this card&apos;s full context — project, files, dependencies, previous chats. Uses the execution prompt (or the attached task spec) if you leave this empty.
                    </p>
                  </div>
                  <textarea
                    className="input min-h-[70px] resize-y text-[12px]"
                    placeholder={meta.prompt ?? "e.g. Draft the implementation plan for this card"}
                    value={agentInput}
                    onChange={(e) => setAgentInput(e.target.value)}
                  />
                  <button className="btn btn-primary w-full" onClick={runAgent} disabled={busy}>
                    {busy ? (
                      <>
                        <span className="shimmer h-3 w-3 rounded-full" /> Agent working…
                      </>
                    ) : (
                      "Run agent"
                    )}
                  </button>
                  {agentReply && (
                    <div className="glass whitespace-pre-wrap rounded-2xl p-3 text-[12px] leading-relaxed text-[#d5d5e8]">
                      {agentReply}
                    </div>
                  )}

                  <div className="rounded-xl border border-[#34d399]/25 bg-[#34d399]/[0.05] p-3">
                    <div className="text-[12px] font-semibold text-[#6ee7b7]">Coding adapter</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#8b8ba3]">
                      Project Alpha composes the task — requirements, dependencies, files, acceptance
                      criteria — the AI proposes changes, and you approve before any worker
                      (OpenCode CLI, else the app&apos;s LLM) executes.
                    </p>

                    {codeApproval ? (
                      <div className="mt-2 rounded-xl border border-[#fbbf24]/25 bg-[#fbbf24]/[0.07] p-2.5 text-[11px] leading-relaxed text-[#fde68a]">
                        <div className="font-semibold">Awaiting your approval</div>
                        {typeof codeApproval.preview.proposal === "string" &&
                          codeApproval.preview.proposal && (
                            <div className="mt-1.5 rounded-lg border border-[#fbbf24]/15 bg-black/20 p-2">
                              <div className="text-[9px] font-semibold uppercase tracking-wider text-[#fbbf24]">
                                AI proposal
                              </div>
                              <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap text-[10px] text-[#e8e8f0]">
                                {codeApproval.preview.proposal}
                              </pre>
                            </div>
                          )}
                        {typeof codeApproval.preview.prompt === "string" &&
                          codeApproval.preview.prompt && (
                            <details className="mt-1.5">
                              <summary className="cursor-pointer text-[10px] text-[#8b8ba3]">
                                Composed task prompt
                              </summary>
                              <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap text-[10px] text-[#8b8ba3]">
                                {codeApproval.preview.prompt}
                              </pre>
                            </details>
                          )}
                        <div className="mt-2 flex gap-1.5">
                          <button
                            className="btn btn-primary flex-1 !py-1 text-[11px] !bg-[#10b981]/90 !border-[#10b981] hover:!bg-[#059669]"
                            onClick={approveCoding}
                            disabled={codeBusy}
                          >
                            {codeBusy ? (
                              <>
                                <span className="shimmer h-3 w-3 rounded-full" /> Executing…
                              </>
                            ) : (
                              "Approve & execute"
                            )}
                          </button>
                          <button
                            className="btn !py-1 text-[11px] !text-[#fca5a5] hover:!border-[#f87171]/50"
                            onClick={rejectCoding}
                            disabled={codeBusy}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        className="btn btn-primary mt-2 w-full !bg-[#10b981]/90 !border-[#10b981] hover:!bg-[#059669]"
                        onClick={runCodingAdapter}
                        disabled={codeBusy}
                      >
                        {codeBusy ? (
                          <>
                            <span className="shimmer h-3 w-3 rounded-full" /> Planning…
                          </>
                        ) : (
                          "Plan with coding agent"
                        )}
                      </button>
                    )}

                    {codeError && (
                      <div className="mt-2 rounded-xl border border-[#f87171]/25 bg-[#f87171]/[0.07] p-2.5 text-[11px] text-[#fecaca]">
                        {codeError}
                      </div>
                    )}

                    {codeResult && (
                      <div
                        className={`mt-2 rounded-xl border p-2.5 text-[11px] leading-relaxed ${
                          codeResult.status === "done"
                            ? "border-[#34d399]/25 bg-[#34d399]/[0.07] text-[#c8f7e3]"
                            : codeResult.status === "prompt_ready"
                              ? "border-[#fbbf24]/25 bg-[#fbbf24]/[0.07] text-[#fde68a]"
                              : "border-[#f87171]/25 bg-[#f87171]/[0.07] text-[#fecaca]"
                        }`}
                      >
                        <div className="font-semibold">
                          {codeResult.provider} · {codeResult.status}
                          {codeResult.status === "done" && (
                            <span className="ml-2 text-[10px] text-[#8b8ba3]">task updated</span>
                          )}
                        </div>
                        <div className="mt-1 whitespace-pre-wrap">{codeResult.summary}</div>
                        {codeResult.output && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-[10px] text-[#8b8ba3]">
                              Worker output
                            </summary>
                            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[10px] text-[#8b8ba3]">
                              {codeResult.output}
                            </pre>
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8b8ba3]">{title}</div>
      {children}
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5">
      <div className="text-[9px] font-semibold uppercase tracking-wider text-[#6b6b85]">{label}</div>
      <div className="text-[12px] font-semibold" style={{ color: accent ?? "#e8e8f0" }}>
        {value}
      </div>
    </div>
  );
}

function DependencyList({
  edges,
  nodes,
  node,
  onNavigate,
}: {
  edges: ProjectAlphaEdge[];
  nodes: ProjectAlphaNode[];
  node: ProjectAlphaNode;
  onNavigate: (id: string) => void;
}) {
  const find = (id?: string) => (id ? nodes.find((n) => n.id === id) : undefined);
  const depends = edges
    .filter((e) => e.target_id === node.id && e.relation === "depends_on")
    .map((e) => find(e.source_id))
    .filter((n): n is ProjectAlphaNode => Boolean(n));
  const blockers = edges
    .filter((e) => e.source_id === node.id && e.relation === "depends_on")
    .map((e) => find(e.target_id))
    .filter((n): n is ProjectAlphaNode => Boolean(n));
  const related = edges
    .filter((e) => e.relation === "relates_to" && (e.source_id === node.id || e.target_id === node.id))
    .map((e) => find(e.source_id === node.id ? e.target_id : e.source_id))
    .filter((n): n is ProjectAlphaNode => Boolean(n));
  // connected nodes: parent ("contains" source) and expanded children
  const parent = edges
    .filter((e) => e.target_id === node.id && e.relation === "contains")
    .map((e) => find(e.source_id))
    .filter((n): n is ProjectAlphaNode => Boolean(n));
  const children = edges
    .filter((e) => e.source_id === node.id && e.relation === "contains")
    .map((e) => find(e.target_id))
    .filter((n): n is ProjectAlphaNode => Boolean(n));

  const renderLink = (n: ProjectAlphaNode) => (
    <button
      key={n.id}
      onClick={() => onNavigate(n.id)}
      className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/[0.04]"
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: NODE_TYPE_COLORS[n.node_type] ?? "#8b8ba3" }} />
      <span className="truncate text-[12px] text-[#c8c8dd]">{n.title}</span>
      <span className="ml-auto text-[10px] font-medium" style={{ color: STATUS_COLORS[n.effective_status] ?? "#6b6b85" }}>
        {STATUS_LABELS[n.effective_status] ?? n.status}
      </span>
    </button>
  );

  return (
    <div className="space-y-1">
      {parent.length > 0 && (
        <div>
          <div className="pb-0.5 text-[10px] font-medium text-[#8b8ba3]">Part of</div>
          {parent.map(renderLink)}
        </div>
      )}
      {children.length > 0 && (
        <div>
          <div className="pb-0.5 text-[10px] font-medium text-[#8b8ba3]">Contains</div>
          {children.map(renderLink)}
        </div>
      )}
      {depends.length > 0 && (
        <div>
          <div className="pb-0.5 text-[10px] font-medium text-[#8b8ba3]">This depends on</div>
          {depends.map(renderLink)}
        </div>
      )}
      {blockers.length > 0 && (
        <div>
          <div className="pb-0.5 text-[10px] font-medium text-[#8b8ba3]">Blocks</div>
          {blockers.map(renderLink)}
        </div>
      )}
      {related.length > 0 && (
        <div>
          <div className="pb-0.5 text-[10px] font-medium text-[#8b8ba3]">Related to</div>
          {related.map(renderLink)}
        </div>
      )}
      {parent.length === 0 && children.length === 0 && depends.length === 0 && blockers.length === 0 && related.length === 0 && (
        <div className="text-[11px] text-[#6b6b85]">No connections yet — drag from a card&apos;s dot to link it.</div>
      )}
    </div>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
    </svg>
  );
}
function LayersIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5" />
    </svg>
  );
}
function SparkIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </svg>
  );
}
