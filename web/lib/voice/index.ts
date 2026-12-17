"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VoiceCapability, VoiceInputProvider } from "./types";
import { BrowserMicrophoneProvider } from "./providers/browser-microphone";
import { WebSpeechSTTProvider } from "./providers/web-speech-stt";

export type { VoiceCapability, VoiceInputProvider, Transcription } from "./types";

export type VoiceProviderName = "browser-microphone" | "web-speech-stt";

export function createVoiceProvider(name: VoiceProviderName): VoiceInputProvider {
  switch (name) {
    case "web-speech-stt":
      return new WebSpeechSTTProvider();
    case "browser-microphone":
      return new BrowserMicrophoneProvider();
  }
}

export function createBestProvider(): VoiceInputProvider {
  if (typeof window !== "undefined") {
    const w = window as unknown as Record<string, unknown>;
    if (typeof w.SpeechRecognition === "function" || typeof w.webkitSpeechRecognition === "function") {
      return new WebSpeechSTTProvider();
    }
  }
  return new BrowserMicrophoneProvider();
}

export interface UseVoiceInput {
  provider: VoiceInputProvider | null;
  isRecording: boolean;
  isTranscribing: boolean;
  liveText: string;
  finalText: string;
  error: string | null;
  capabilities: VoiceCapability[];
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  reset: () => void;
}

export function useVoiceInput(providerName?: VoiceProviderName): UseVoiceInput {
  const providerRef = useRef<VoiceInputProvider | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [liveText, setLiveText] = useState("");
  const [finalText, setFinalText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<VoiceCapability[]>([]);

  useEffect(() => {
    const p = providerName
      ? createVoiceProvider(providerName)
      : createBestProvider();
    providerRef.current = p;
    setCapabilities(p.capabilities);
    return () => p.dispose();
  }, [providerName]);

  const startRecording = useCallback(async () => {
    const p = providerRef.current;
    if (!p) return;
    setError(null);
    setLiveText("");
    setFinalText("");

    try {
      if (p instanceof WebSpeechSTTProvider) {
        p.setLiveTranscriptCallback(setLiveText);
        p.setFinalTranscriptCallback(setFinalText);
      }
      await p.startRecording();
      setIsRecording(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start recording");
    }
  }, []);

  const stopRecording = useCallback(async () => {
    const p = providerRef.current;
    if (!p || !p.isRecording()) return;
    setIsTranscribing(true);
    try {
      await p.stopRecording();
      setIsRecording(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to stop recording");
      setIsRecording(false);
    } finally {
      setIsTranscribing(false);
    }
  }, []);

  const reset = useCallback(() => {
    setLiveText("");
    setFinalText("");
    setError(null);
    setIsRecording(false);
    setIsTranscribing(false);
  }, []);

  return {
    provider: providerRef.current,
    isRecording,
    isTranscribing,
    liveText,
    finalText,
    error,
    capabilities,
    startRecording,
    stopRecording,
    reset,
  };
}
