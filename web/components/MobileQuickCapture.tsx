"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiPost } from "@/lib/api";
import type { BrainDumpResponse, Project } from "@/lib/types";
import { useVoiceInput } from "@/lib/voice";

interface Props {
  projects: Project[];
  currentProjectId: string | null;
  open: boolean;
  onClose: () => void;
  onDone: (res: BrainDumpResponse) => void;
}

type Mode = "task" | "idea" | "voice" | "image" | "reminder";

interface ReminderInfo {
  date: string;
  time: string;
}

function defaultReminder(): ReminderInfo {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return {
    date: d.toISOString().split("T")[0],
    time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
  };
}

export default function MobileQuickCapture({
  projects,
  currentProjectId,
  open,
  onClose,
  onDone,
}: Props) {
  const [mode, setMode] = useState<Mode>("task");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedPid, setSelectedPid] = useState<string | null>(currentProjectId);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>("");
  const [reminder, setReminder] = useState<ReminderInfo>(defaultReminder);
  const [successFlash, setSuccessFlash] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Voice
  const voice = useVoiceInput();
  const { liveText: voiceLive, finalText: voiceFinal } = voice;
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceLiveText, setVoiceLiveText] = useState("");

  useEffect(() => {
    if (open) {
      setMode("task");
      setText("");
      setError("");
      setSelectedPid(currentProjectId);
      setImagePreview(null);
      setImageName("");
      setReminder(defaultReminder());
      setSuccessFlash(false);
      setVoiceActive(false);
      setVoiceLiveText("");
      voice.reset();
      setTimeout(() => textareaRef.current?.focus(), 150);
    }
  }, [open, currentProjectId, voice]);

  // Sync voice live text
  useEffect(() => {
    if (voiceActive) {
      setVoiceLiveText(voiceLive || voiceFinal);
    }
  }, [voiceLive, voiceFinal, voiceActive]);

  const pid = selectedPid || currentProjectId;

  const showSuccess = useCallback(() => {
    setSuccessFlash(true);
    setTimeout(() => {
      setSuccessFlash(false);
      onClose();
    }, 600);
  }, [onClose]);

  // ---- Voice handlers ----
  const startVoice = async () => {
    voice.reset();
    setVoiceActive(true);
    setVoiceLiveText("");
    await voice.startRecording();
  };

  const stopVoice = async () => {
    await voice.stopRecording();
    setVoiceActive(false);
    const transcript = voiceFinal || voiceLive;
    if (transcript.trim()) {
      setText(transcript.trim());
      setMode("task");
    }
  };

  const cancelVoice = () => {
    voice.reset();
    setVoiceActive(false);
    setVoiceLiveText("");
    setMode("task");
  };

  // ---- Image handlers ----
  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setImagePreview(ev.target?.result as string);
      setImageName(file.name);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const clearImage = () => {
    setImagePreview(null);
    setImageName("");
  };

  // ---- Submit handlers ----
  const createTask = async () => {
    if (!text.trim() || busy || !pid) return;
    setBusy(true);
    setError("");
    try {
      await apiPost(`/api/projects/${pid}/nodes`, {
        title: text.trim().slice(0, 120),
        node_type: "Task",
        description: "",
        status: "todo",
        x: 60,
        y: 60,
        meta: mode === "reminder" ? {
          reminder_at: `${reminder.date}T${reminder.time}:00`,
          priority: "medium",
        } : {},
      });
      onDone({
        summary: mode === "reminder"
          ? `Reminder set: ${text.trim().slice(0, 50)}`
          : `Task created: ${text.trim().slice(0, 50)}`,
        created_nodes: 1,
        created_edges: 0,
      });
      showSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const createImageCard = async () => {
    if (!pid) return;
    setBusy(true);
    setError("");
    try {
      const title = text.trim() || imageName || "Image capture";
      await apiPost(`/api/projects/${pid}/nodes`, {
        title: title.slice(0, 120),
        node_type: "Image",
        description: text.trim(),
        status: "todo",
        x: 60,
        y: 60,
        meta: imagePreview ? { images: [imagePreview] } : {},
      });
      onDone({
        summary: `Image captured: ${title.slice(0, 50)}`,
        created_nodes: 1,
        created_edges: 0,
      });
      showSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const createIdea = async () => {
    if (!text.trim() || busy || !pid) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<BrainDumpResponse>("/api/brain-dump", {
        project_id: pid,
        text: text.trim(),
        answers: [],
      });
      onDone(res);
      showSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSend = () => {
    if (mode === "image") return createImageCard();
    if (mode === "idea") return createIdea();
    return createTask();
  };

  const canSend =
    (mode === "image" && (imagePreview || text.trim())) ||
    (mode === "task" && text.trim()) ||
    (mode === "idea" && text.trim()) ||
    (mode === "reminder" && text.trim());

  const sendLabel = mode === "idea" ? "Generate graph" : mode === "reminder" ? "Set reminder" : "Save";

  // ---- Mode definitions ----
  const modes: { id: Mode; icon: React.ReactNode; label: string }[] = [
    { id: "task", icon: <CheckIcon />, label: "Task" },
    { id: "idea", icon: <SparkIcon />, label: "Idea" },
    { id: "voice", icon: <MicIcon />, label: "Voice" },
    { id: "image", icon: <CameraIcon />, label: "Image" },
    { id: "reminder", icon: <BellIcon />, label: "Remind" },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", damping: 30, stiffness: 350 }}
          className="fixed inset-0 z-[115] flex flex-col bg-[#0c0c13]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Success flash */}
          <AnimatePresence>
            {successFlash && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-50 flex items-center justify-center bg-[#0c0c13]"
              >
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex flex-col items-center gap-3"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#34d399]/20">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth={2.5} strokeLinecap="round">
                      <path d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div className="text-[14px] font-semibold text-white">Captured</div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3 safe-top">
            <button className="text-[13px] text-[#8b8ba3] active:text-white" onClick={onClose}>
              Cancel
            </button>
            <div className="text-[13px] font-semibold text-white">Quick Capture</div>
            <div className="w-14" />
          </div>

          {/* Project selector (if multiple projects) */}
          {projects.length > 1 && (
            <div className="flex gap-2 overflow-x-auto border-b border-white/[0.06] px-4 py-2 scrollbar-none">
              {projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPid(p.id)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-all active:scale-95 ${
                    p.id === pid
                      ? "border-[#7c6cf0]/60 bg-[#7c6cf0]/15 text-white"
                      : "border-white/[0.08] bg-white/[0.03] text-[#8b8ba3]"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}

          {/* Text input area */}
          <div className="flex-1 overflow-y-auto px-4 pt-4 pb-2">
            {mode !== "voice" || voiceActive ? (
              <textarea
                ref={textareaRef}
                value={mode === "voice" ? voiceLiveText : text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  mode === "task" ? "What needs to be done?"
                  : mode === "idea" ? "Dump your idea — AI will organize it into a graph..."
                  : mode === "image" ? "Caption for this image (optional)"
                  : mode === "reminder" ? "What to remind yourself about..."
                  : "Speak or type..."
                }
                readOnly={mode === "voice" && voiceActive}
                className="min-h-[100px] w-full resize-none rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-3 text-[15px] leading-relaxed text-white placeholder:text-[#5a5a72] outline-none transition-colors focus:border-[#7c6cf0]/50"
              />
            ) : null}

            {/* Image preview */}
            <AnimatePresence>
              {imagePreview && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3 overflow-hidden"
                >
                  <div className="relative inline-block">
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="max-h-[200px] rounded-xl border border-white/[0.1] object-cover"
                    />
                    <button
                      onClick={clearImage}
                      className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Reminder date/time picker */}
            <AnimatePresence>
              {mode === "reminder" && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3 overflow-hidden"
                >
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8b8ba3] mb-2">
                      Remind me at
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="date"
                        value={reminder.date}
                        onChange={(e) => setReminder((r) => ({ ...r, date: e.target.value }))}
                        className="flex-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-[13px] text-white outline-none focus:border-[#7c6cf0]/50 [color-scheme:dark]"
                      />
                      <input
                        type="time"
                        value={reminder.time}
                        onChange={(e) => setReminder((r) => ({ ...r, time: e.target.value }))}
                        className="w-[110px] rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-[13px] text-white outline-none focus:border-[#7c6cf0]/50 [color-scheme:dark]"
                      />
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      {[
                        { label: "In 1 hour", offset: 1 },
                        { label: "Tomorrow", offset: 24 },
                        { label: "In 3 days", offset: 72 },
                        { label: "Next week", offset: 168 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          onClick={() => {
                            const d = new Date();
                            d.setHours(d.getHours() + preset.offset);
                            setReminder({
                              date: d.toISOString().split("T")[0],
                              time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
                            });
                          }}
                          className="shrink-0 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1 text-[10px] text-[#8b8ba3] transition-colors active:bg-white/[0.08]"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Voice recording panel */}
            <AnimatePresence>
              {mode === "voice" && !voiceActive && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="flex flex-col items-center gap-4 pt-8"
                >
                  <div className="text-[12px] text-[#8b8ba3]">
                    Tap to start speaking
                  </div>
                  <button
                    onClick={startVoice}
                    className="flex h-20 w-20 items-center justify-center rounded-full bg-[#7c6cf0]/20 transition-all active:scale-95 active:bg-[#7c6cf0]/30"
                  >
                    <MicIconLarge />
                  </button>
                  <div className="text-[10px] text-[#6b6b85]">
                    Transcribed locally in browser
                  </div>
                </motion.div>
              )}
              {mode === "voice" && voiceActive && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="flex flex-col items-center gap-4 pt-6"
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />
                    <span className="text-[12px] font-medium text-red-300">Listening...</span>
                  </div>
                  <button
                    onClick={stopVoice}
                    className="flex h-20 w-20 items-center justify-center rounded-full bg-red-500/20 transition-all active:scale-95"
                  >
                    <StopIconLarge />
                  </button>
                  {voiceLiveText && (
                    <div className="max-h-[120px] w-full overflow-y-auto rounded-xl bg-white/[0.04] px-3 py-2 text-[14px] leading-relaxed text-[#c8c8dd]">
                      {voiceLiveText}
                      <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-[#7c6cf0]" />
                    </div>
                  )}
                  <button
                    onClick={cancelVoice}
                    className="text-[11px] text-[#6b6b85] active:text-[#8b8ba3]"
                  >
                    Cancel
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Voice error */}
            {voice.error && (
              <div className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                {voice.error}
              </div>
            )}

            {/* General error */}
            {error && (
              <div className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                {error}
              </div>
            )}
          </div>

          {/* Hidden file inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImagePick}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleImagePick}
          />

          {/* Bottom section: action bar + CTA */}
          <div className="border-t border-white/[0.06] safe-bottom">
            {/* Quick action chips */}
            <div className="flex gap-1.5 px-4 pt-3 pb-2">
              {modes.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    if (m.id === "voice" && !voiceActive) {
                      setMode("voice");
                    } else if (m.id === "image") {
                      setMode("image");
                      // Trigger camera on mobile, file picker on desktop
                      if (/Mobi|Android/i.test(navigator.userAgent)) {
                        cameraInputRef.current?.click();
                      } else {
                        fileInputRef.current?.click();
                      }
                    } else {
                      setMode(m.id);
                    }
                  }}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-[12px] font-medium transition-all active:scale-95 ${
                    mode === m.id
                      ? "border-[#7c6cf0]/60 bg-[#7c6cf0]/15 text-white"
                      : "border-white/[0.08] bg-white/[0.03] text-[#8b8ba3] active:bg-white/[0.06]"
                  }`}
                >
                  {m.icon}
                  {m.label}
                </button>
              ))}
            </div>

            {/* Image action buttons */}
            {mode === "image" && !imagePreview && (
              <div className="flex gap-2 px-4 pb-2">
                <button
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] py-3 text-[13px] text-white active:bg-white/[0.08]"
                >
                  <CameraIcon /> Take photo
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] py-3 text-[13px] text-white active:bg-white/[0.08]"
                >
                  <GalleryIcon /> Gallery
                </button>
              </div>
            )}

            {/* Send button */}
            {mode !== "voice" && (
              <div className="px-4 pb-3">
                <button
                  onClick={handleSend}
                  disabled={!canSend || busy}
                  className="w-full rounded-xl bg-gradient-to-r from-[#7c6cf0] to-[#5b4bd6] py-3.5 text-[14px] font-semibold text-white shadow-[0_4px_14px_rgba(124,108,240,0.4)] transition-all active:scale-[0.98] disabled:opacity-40"
                >
                  {busy ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="shimmer h-3 w-3 rounded-full" /> Saving...
                    </span>
                  ) : (
                    sendLabel
                  )}
                </button>
                {mode === "idea" && (
                  <div className="mt-1.5 text-center text-[10px] text-[#6b6b85]">
                    AI analyzes and creates a connected graph
                  </div>
                )}
                {mode === "reminder" && (
                  <div className="mt-1.5 text-center text-[10px] text-[#6b6b85]">
                    Creates a task with a reminder
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---- Icons ----

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5 13.5 8 18 9.5 13.5 11 12 15.5 10.5 11 6 9.5 10.5 8z" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  );
}

function MicIconLarge() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#7c6cf0" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  );
}

function StopIconLarge() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function GalleryIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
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
