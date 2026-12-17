"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiPost } from "@/lib/api";
import type {
  BrainDumpAnswer,
  BrainDumpResponse,
  ClarifyQuestion,
  ClarifyResponse,
} from "@/lib/types";
import VoiceCapture from "./VoiceCapture";

type InputMethod = "text" | "voice";
type VoicePhase = "idle" | "capturing" | "editing";
type Phase = "input" | "clarify";

interface Props {
  projectId: string | null;
  initialText?: string;
  open: boolean;
  onClose: () => void;
  onDone: (res: BrainDumpResponse) => void;
}

const EXAMPLES = [
  "I want to make a Raspberry Pi music player. I want physical buttons, Bluetooth, a touchscreen, maybe a custom case, and I don't know which Raspberry Pi I should use.",
  "I want to build a Raspberry Pi iPod using Android. Need touchscreen, battery, CAD case, music app.",
  "Launch a newsletter about indie game dev. Need content calendar, landing page, 10 interviews, sponsors.",
  "Plan a 5-day road trip across California with a budget of $2000. Need route, hotels, activities, car rental.",
];

const PLAN_LABELS: Record<string, string> = {
  goal: "Goal",
  research: "Research",
  requirements: "Requirements",
  tasks: "Tasks",
  milestones: "Milestones",
  risks: "Risks",
  unknowns: "Unknowns",
  next_action: "Next action",
};

export default function BrainDumpModal({ projectId, initialText, open, onClose, onDone }: Props) {
  const [method, setMethod] = useState<InputMethod>("text");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<BrainDumpResponse | null>(null);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<Phase>("input");
  const [questions, setQuestions] = useState<ClarifyQuestion[]>([]);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<BrainDumpAnswer[]>([]);
  const [answerText, setAnswerText] = useState("");
  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle");

  useEffect(() => {
    if (open) {
      setMethod("text");
      setText(initialText ?? "");
      setResult(null);
      setError("");
      setPhase("input");
      setQuestions([]);
      setStep(0);
      setAnswers([]);
      setAnswerText("");
      setVoicePhase("idle");
    }
  }, [open, initialText]);

  const generate = async (finalAnswers: BrainDumpAnswer[]) => {
    if (!projectId || !text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<BrainDumpResponse>("/api/brain-dump", {
        project_id: projectId,
        text: text.trim(),
        answers: finalAnswers,
      });
      setResult(res);
      onDone(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const analyze = async () => {
    if (!projectId || !text.trim() || busy || analyzing) return;
    setAnalyzing(true);
    setError("");
    try {
      const res = await apiPost<ClarifyResponse>("/api/brain-dump/clarify", {
        project_id: projectId,
        text: text.trim(),
      });
      if (res.questions.length === 0) {
        await generate([]);
        return;
      }
      setQuestions(res.questions);
      setStep(0);
      setAnswers([]);
      setAnswerText("");
      setPhase("clarify");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setAnalyzing(false);
    }
  };

  const advance = (ans: string) => {
    const a = ans.trim();
    if (!a) return;
    setAnswers((prev) => [...prev, { question: questions[step].text, answer: a }]);
    setAnswerText("");
    setStep((s) => s + 1);
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const raw = e.clipboardData.getData("text");
    const cleaned = raw
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]+\n/g, "\n")
      .trimEnd();
    if (cleaned === raw) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setText(el.value.slice(0, start) + cleaned + el.value.slice(end));
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = start + cleaned.length;
    });
  };

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const allAnswered = step >= questions.length;

  const handleVoiceUse = (transcript: string) => {
    setText(transcript);
    setVoicePhase("idle");
    setMethod("text");
    analyze();
  };

  const handleVoiceEdit = (transcript: string) => {
    setText(transcript);
    setVoicePhase("editing");
  };

  const handleVoiceCancel = () => {
    setVoicePhase("idle");
  };

  const showVoiceCapture = method === "voice" && voicePhase === "capturing";
  const showVoiceEdit = method === "voice" && voicePhase === "editing";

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
            className="glass-strong h-full sm:h-auto w-full sm:max-w-[600px] sm:rounded-2xl p-5 shadow-2xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#7c6cf0] to-[#4f3fd1]">
                <Sparkle />
              </div>
              <div>
                <div className="text-[15px] font-bold text-white">Brain Dump</div>
                <div className="text-[11px] text-[#8b8ba3]">
                  {phase === "input"
                    ? "Dump messy ideas — type or paste anything, the AI turns it into a living project graph"
                    : "A quick conversation before building the graph"}
                </div>
              </div>
              <button className="ml-auto text-[#8b8ba3] hover:text-white" onClick={onClose}>
                ✕
              </button>
            </div>

            {phase === "input" ? (
              <>
                <div className="mt-4 flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
                  <button
                    onClick={() => { setMethod("text"); setVoicePhase("idle"); }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-semibold transition-colors ${
                      method === "text" ? "bg-[#7c6cf0]/25 text-white" : "text-[#8b8ba3] hover:text-white"
                    }`}
                    title="Type or paste your thoughts"
                  >
                    <TypeIcon /> Type or paste
                  </button>
                  <button
                    onClick={() => { setMethod("voice"); setVoicePhase("capturing"); setText(""); }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-semibold transition-colors ${
                      method === "voice" ? "bg-[#7c6cf0]/25 text-white" : "text-[#8b8ba3] hover:text-white"
                    }`}
                    title="Record voice — transcribed to text"
                  >
                    <MicIcon /> Voice
                  </button>
                </div>

                {method === "text" && (
                  <div className="mt-3">
                    <textarea
                      autoFocus
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onPaste={onPaste}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") analyze();
                      }}
                      placeholder="Dump your thoughts… ideas, requirements, constraints, anything. Paste is welcome."
                      className="input min-h-[150px] resize-y text-[13px] leading-relaxed"
                    />
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#6b6b85]">
                      <span>
                        {words} word{words === 1 ? "" : "s"} · {text.length} characters
                      </span>
                      {text && !busy && !analyzing && (
                        <button
                          className="rounded px-1 text-[#8b8ba3] transition-colors hover:text-white"
                          onClick={() => setText("")}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {showVoiceCapture && (
                  <VoiceCapture
                    onUse={handleVoiceUse}
                    onEdit={handleVoiceEdit}
                    onCancel={handleVoiceCancel}
                  />
                )}

                {showVoiceEdit && (
                  <div className="mt-3">
                    <div className="mb-2 flex items-center gap-2 text-[11px] text-[#8b8ba3]">
                      <MicIcon /> Editing transcript — make changes, then generate
                    </div>
                    <textarea
                      autoFocus
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onPaste={onPaste}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") analyze();
                      }}
                      placeholder="Edit your transcript…"
                      className="input min-h-[150px] resize-y text-[13px] leading-relaxed"
                    />
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#6b6b85]">
                      <span>
                        {words} word{words === 1 ? "" : "s"} · {text.length} characters
                      </span>
                      <button
                        className="rounded px-1 text-[#8b8ba3] transition-colors hover:text-white"
                        onClick={() => { setVoicePhase("capturing"); setText(""); }}
                      >
                        ← Re-record
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {EXAMPLES.map((ex, i) => (
                    <button
                      key={i}
                      className="chip hover:border-[#7c6cf0]/50 hover:text-white"
                      onClick={() => setText(ex)}
                      title={ex}
                    >
                      Example {i + 1}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-2 text-[11px] text-[#8b8ba3]">
                  <span>Project Alpha needs a few details before building the graph</span>
                  <span className="ml-auto chip !py-0.5 !text-[10px]">
                    {allAnswered ? "Done" : `Question ${step + 1} of ${questions.length}`}
                  </span>
                </div>

                <div className="max-h-[220px] space-y-2.5 overflow-y-auto pr-1">
                  {answers.map((a, i) => (
                    <div key={i} className="space-y-1.5">
                      <div className="w-fit max-w-[92%] rounded-2xl rounded-bl-sm bg-white/[0.05] px-3 py-2 text-[12px] text-[#c8c8dd]">
                        {a.question}
                      </div>
                      <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-sm bg-[#7c6cf0]/20 px-3 py-2 text-[12px] text-[#e8e8f0]">
                        {a.answer}
                      </div>
                    </div>
                  ))}

                  {!allAnswered && (
                    <motion.div
                      key={step}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-2"
                    >
                      <div className="w-fit max-w-[92%] rounded-2xl rounded-bl-sm bg-[#7c6cf0]/15 px-3 py-2.5 text-[13px] text-[#e8e8f0]">
                        {questions[step].text}
                      </div>
                      {questions[step].options && questions[step].options.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {questions[step].options!.map((o) => (
                            <button
                              key={o}
                              onClick={() => advance(o)}
                              className="chip hover:border-[#7c6cf0]/60 hover:bg-[#7c6cf0]/15 hover:text-white"
                            >
                              {o}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          value={answerText}
                          onChange={(e) => setAnswerText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") advance(answerText);
                          }}
                          placeholder="Type your answer…"
                          className="input flex-1 text-[13px]"
                          autoFocus
                        />
                        <button
                          className="btn btn-primary"
                          disabled={!answerText.trim()}
                          onClick={() => advance(answerText)}
                        >
                          Next
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {allAnswered && (
                    <div className="rounded-xl border border-[#34d399]/25 bg-[#34d399]/[0.07] px-3 py-2.5 text-[12px] text-[#34d399]">
                      All set — {answers.length} detail{answers.length === 1 ? "" : "s"} captured.
                      Ready to generate your plan.
                    </div>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                {error}
              </div>
            )}

            {result && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-3 rounded-xl border border-[#34d399]/25 bg-[#34d399]/[0.07] p-3"
              >
                <div className="text-[13px] font-semibold text-[#34d399]">{result.summary}</div>
                <div className="mt-1 text-[12px] text-[#c8c8dd]">
                  Created {result.created_nodes} cards · {result.created_edges} dependencies
                </div>
                {Object.entries(result.sections ?? {}).some(([, ids]) => ids.length > 0) && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {Object.entries(result.sections ?? {})
                      .filter(([, ids]) => ids.length > 0)
                      .map(([section, ids]) => (
                        <span key={section} className="chip !py-0.5 !text-[9px] uppercase tracking-wide">
                          {PLAN_LABELS[section] ?? section} ×{ids.length}
                        </span>
                      ))}
                  </div>
                )}
                {result.next_action_title && (
                  <div className="mt-2 rounded-lg border border-[#e879f9]/25 bg-[#e879f9]/[0.07] px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#e879f9]">
                      Suggested next action
                    </div>
                    <div className="mt-0.5 text-[12px] font-medium text-[#e8e8f5]">
                      {result.next_action_title}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              {phase === "input" && !showVoiceCapture && (
                <span className="mr-auto text-[10px] text-[#6b6b85]">Ctrl/⌘ + Enter to generate</span>
              )}
              {phase === "clarify" && (
                <>
                  <button className="btn" onClick={() => setPhase("input")}>
                    ← Edit text
                  </button>
                  <button className="btn" onClick={() => generate([])} disabled={busy}>
                    Skip
                  </button>
                </>
              )}
              <button className="btn" onClick={onClose}>
                {result ? "Done" : "Cancel"}
              </button>
              {!result && phase === "input" && !showVoiceCapture && (
                <button
                  className="btn btn-primary"
                  onClick={analyze}
                  disabled={busy || analyzing || !text.trim()}
                >
                  {analyzing ? (
                    <>
                      <span className="shimmer h-3 w-3 rounded-full" /> Checking for missing details…
                    </>
                  ) : busy ? (
                    <>
                      <span className="shimmer h-3 w-3 rounded-full" /> Analyzing…
                    </>
                  ) : (
                    <>
                      <Sparkle /> Generate graph
                    </>
                  )}
                </button>
              )}
              {!result && phase === "clarify" && (
                <button
                  className="btn btn-primary"
                  onClick={() => generate(answers)}
                  disabled={busy || !allAnswered}
                >
                  {busy ? (
                    <>
                      <span className="shimmer h-3 w-3 rounded-full" /> Analyzing…
                    </>
                  ) : (
                    <>
                      <Sparkle /> Generate graph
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

function TypeIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6.5h16M4 12h10M4 17.5h7" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  );
}

function Sparkle() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </svg>
  );
}
