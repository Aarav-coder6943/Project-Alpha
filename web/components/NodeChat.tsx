"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { apiGet, apiPost } from "@/lib/api";
import { AGENT_LABELS, type ChatMessage, type ProjectAlphaNode } from "@/lib/types";

interface Props {
  node: ProjectAlphaNode | null;
  projectId: string | null;
  provider: string;
}

export default function NodeChat({ node, projectId, provider }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const saveMemory = useCallback(
    async (msg: ChatMessage) => {
      try {
        await apiPost("/api/memories", {
          scope: node ? "node" : "project",
          project_id: projectId,
          node_id: node?.id ?? null,
          kind: "learning",
          content: msg.content.slice(0, 4000),
        });
        setSavedId(msg.id);
        setTimeout(() => setSavedId((s) => (s === msg.id ? null : s)), 1800);
      } catch (e) {
        console.error("save memory failed", e);
      }
    },
    [node, projectId]
  );

  useEffect(() => {
    if (node) {
      apiGet<ChatMessage[]>(`/api/nodes/${node.id}/messages`)
        .then(setMessages)
        .catch(() => setMessages([]));
    } else {
      setMessages([]);
    }
    // reload when the selected node changes; node object identity changes on graph refreshes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node?.id]);

  const onSend = useCallback(async () => {
    if (!input.trim() || busy) return;
    const userText = input.trim();
    setInput("");
    setBusy(true);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      project_id: projectId ?? "",
      role: "user",
      content: userText,
      agent: "",
    };
    setMessages((m) => [...m, userMsg]);
    try {
      const res = await apiPost<{ reply: string; agent: string; provider: string; model: string }>(
        node ? `/api/nodes/${node.id}/chat` : `/api/projects/${projectId}/chat`,
        { message: userText, history: messages.map(({ role, content }) => ({ role, content })) }
      );
      setMessages((m) => [
        ...m,
        { id: `a-${Date.now()}`, project_id: projectId ?? "", node_id: node?.id, role: "assistant", content: res.reply, agent: res.agent },
      ]);
    } catch (e) {
      setMessages((m) => [
        ...m,
        { id: `a-${Date.now()}`, project_id: projectId ?? "", node_id: node?.id, role: "assistant", content: `⚠ ${e instanceof Error ? e.message : "Error"}`, agent: "" },
      ]);
    } finally {
      setBusy(false);
    }
    // history snapshot taken at send time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, busy, projectId, node?.id]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const persona = node ? AGENT_LABELS[node.meta.agent ?? "research"] ?? "Project Alpha" : "Project Alpha";
  const scope = node ? `“${node.title}”` : "the whole project";

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-white/[0.06] px-3 py-2 text-[11px] text-[#8b8ba3]">
        {node ? (
          <>
            <span className="font-semibold text-[#a78bfa]">{persona}</span> knows the full context of {scope}
          </>
        ) : (
          <>
            <span className="font-semibold text-[#a78bfa]">Project Assistant</span> knows your entire graph
          </>
        )}
        <span className="ml-2 chip !py-0 !text-[9px]">{provider}</span>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3">
        {messages.map((m) => (
          <motion.div
            key={m.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`max-w-[90%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
              m.role === "user"
                ? "ml-auto rounded-br-sm bg-[#7c6cf0]/20 text-[#e8e8f0]"
                : "glass rounded-bl-sm text-[#d5d5e8]"
            }`}
          >
            {m.role === "user" ? null : (
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[#a78bfa]">
                {AGENT_LABELS[m.agent] ?? "Project Alpha"}
              </div>
            )}
            <div className="whitespace-pre-wrap">{m.content}</div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-[9px] text-[#6b6b85]">{m.role === "user" ? "you" : m.agent}</span>
              {m.role === "assistant" && (
                <button
                  onClick={() => saveMemory(m)}
                  className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium transition-colors ${
                    savedId === m.id
                      ? "border-[#34d399]/40 bg-[#34d399]/15 text-[#34d399]"
                      : "border-white/10 text-[#8b8ba3] hover:border-[#7c6cf0]/40 hover:text-white"
                  }`}
                >
                  {savedId === m.id ? "✓ Saved to memory" : "💾 Remember"}
                </button>
              )}
            </div>
          </motion.div>
        ))}
        {messages.length === 0 && !busy && (
          <div className="px-1 pt-6 text-center text-[12px] text-[#8b8ba3]">
            Ask anything — the agent already knows this card&apos;s context, files, and dependencies.
          </div>
        )}
        {busy && (
          <div className="glass flex items-center gap-2 rounded-2xl px-3 py-2.5 text-[12px] text-[#8b8ba3]">
            <span className="shimmer h-3.5 w-3.5 rounded-full" /> Thinking…
          </div>
        )}
      </div>

      <div className="flex gap-2 border-t border-white/[0.06] p-2.5">
        <input
          className="input text-[13px]"
          placeholder={node ? "Work on this card…" : "Ask anything about the project…"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSend()}
        />
        <button className="btn btn-primary" onClick={onSend} disabled={busy || !input.trim()}>
          Send
        </button>
      </div>
    </div>
  );
}
