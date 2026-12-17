"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useVoiceInput } from "@/lib/voice";

interface Props {
  onUse: (text: string) => void;
  onEdit: (text: string) => void;
  onCancel: () => void;
}

export default function VoiceCapture({ onUse, onEdit, onCancel }: Props) {
  const voice = useVoiceInput();
  const [phase, setPhase] = useState<"ready" | "recording" | "done">("ready");

  const transcript = voice.finalText || voice.liveText;

  const handleStart = async () => {
    voice.reset();
    await voice.startRecording();
    setPhase("recording");
  };

  const handleStop = async () => {
    await voice.stopRecording();
    setPhase("done");
  };

  const words = transcript.trim()
    ? transcript.trim().split(/\s+/).length
    : 0;

  return (
    <div className="flex flex-col items-center gap-4 py-4">
      <AnimatePresence mode="wait">
        {phase === "ready" && (
          <motion.div
            key="ready"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="flex flex-col items-center gap-3"
          >
            <div className="text-[12px] text-[#8b8ba3]">
              Click to start recording. Speak naturally.
            </div>
            <button
              onClick={handleStart}
              className="group relative flex h-16 w-16 items-center justify-center rounded-full bg-[#7c6cf0]/20 transition-all hover:bg-[#7c6cf0]/30"
            >
              <MicIcon className="h-6 w-6 text-[#7c6cf0] transition-transform group-hover:scale-110" />
            </button>
            <div className="text-[10px] text-[#6b6b85]">
              Your voice is transcribed locally in the browser
            </div>
          </motion.div>
        )}

        {phase === "recording" && (
          <motion.div
            key="recording"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="flex flex-col items-center gap-3"
          >
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />
              <span className="text-[12px] font-medium text-red-300">Recording</span>
            </div>
            <button
              onClick={handleStop}
              className="group relative flex h-16 w-16 items-center justify-center rounded-full bg-red-500/20 transition-all hover:bg-red-500/30"
            >
              <StopIcon className="h-6 w-6 text-red-400 transition-transform group-hover:scale-110" />
            </button>
            {voice.liveText && (
              <div className="max-h-[120px] w-full overflow-y-auto rounded-xl bg-white/[0.04] px-3 py-2 text-[13px] leading-relaxed text-[#c8c8dd]">
                {voice.liveText}
                <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-[#7c6cf0]" />
              </div>
            )}
          </motion.div>
        )}

        {phase === "done" && (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="flex flex-col items-center gap-3"
          >
            {transcript.trim() ? (
              <>
                <div className="max-h-[150px] w-full overflow-y-auto rounded-xl bg-white/[0.04] px-3 py-2 text-[13px] leading-relaxed text-[#c8c8dd]">
                  {transcript}
                </div>
                <div className="text-[10px] text-[#6b6b85]">
                  {words} word{words === 1 ? "" : "s"} transcribed
                </div>
                <div className="flex gap-2">
                  <button className="btn" onClick={onCancel}>
                    Cancel
                  </button>
                  <button className="btn" onClick={() => onEdit(transcript)}>
                    Edit
                  </button>
                  <button className="btn btn-primary" onClick={() => onUse(transcript)}>
                    Use this
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center">
                <div className="text-[12px] text-[#8b8ba3]">
                  No speech detected. Try again.
                </div>
                <div className="mt-2 flex justify-center gap-2">
                  <button className="btn" onClick={onCancel}>
                    Cancel
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      voice.reset();
                      setPhase("ready");
                    }}
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {voice.error && (
        <div className="w-full rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
          {voice.error}
        </div>
      )}

      {phase === "ready" && (
        <button className="text-[11px] text-[#6b6b85] hover:text-[#8b8ba3]" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  );
}

function StopIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}
