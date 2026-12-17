import type { VoiceInputProvider, VoiceCapability, Transcription } from "../types";

type SpeechRecognitionType = typeof window extends { SpeechRecognition: infer T }
  ? T
  : typeof window extends { webkitSpeechRecognition: infer T }
    ? T
    : never;

interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  length: number;
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: Event & { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionInstance;
}

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  const w = window as unknown as Record<string, unknown>;
  if (typeof w.SpeechRecognition === "function") return w.SpeechRecognition as SpeechRecognitionConstructor;
  if (typeof w.webkitSpeechRecognition === "function") return w.webkitSpeechRecognition as SpeechRecognitionConstructor;
  return null;
}

type RecorderState = "idle" | "recording" | "stopped";

export class WebSpeechSTTProvider implements VoiceInputProvider {
  readonly name = "web-speech-stt";
  readonly capabilities: VoiceCapability[] = ["record", "transcribe", "streaming"];

  private recognition: SpeechRecognitionInstance | null = null;
  private state: RecorderState = "idle";
  private permissionGranted = false;

  private liveText = "";
  private finalText = "";
  private resolveRecording: (() => void) | null = null;
  private onLiveTranscript: ((text: string) => void) | null = null;
  private onFinalTranscript: ((text: string) => void) | null = null;

  async requestPermission(): Promise<boolean> {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      console.warn("Web Speech API not supported in this browser");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      this.permissionGranted = true;
      return true;
    } catch {
      this.permissionGranted = false;
      return false;
    }
  }

  hasPermission(): boolean {
    return this.permissionGranted;
  }

  async startRecording(): Promise<void> {
    if (this.state === "recording") return;

    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) throw new Error("Web Speech API not supported in this browser");

    this.recognition = new Ctor();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.lang = "en-US";

    this.liveText = "";
    this.finalText = "";

    this.recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          final += result[0].transcript;
        } else {
          interim += result[0].transcript;
        }
      }
      if (final) this.finalText += final;
      this.liveText = this.finalText + interim;
      this.onLiveTranscript?.(this.liveText);
    };

    this.recognition.onerror = () => {
      this.state = "idle";
    };

    this.recognition.onend = () => {
      if (this.state === "recording") {
        this.state = "stopped";
        this.onFinalTranscript?.(this.finalText || this.liveText);
        this.resolveRecording?.();
      }
    };

    this.recognition.start();
    this.state = "recording";
  }

  async stopRecording(): Promise<Blob> {
    if (this.state !== "recording" || !this.recognition) {
      throw new Error("Not recording");
    }

    return new Promise<Blob>((resolve) => {
      this.resolveRecording = () => {
        const text = this.finalText || this.liveText;
        resolve(new Blob([text], { type: "text/plain" }));
      };
      this.recognition!.stop();
    });
  }

  isRecording(): boolean {
    return this.state === "recording";
  }

  getLiveText(): string {
    return this.liveText;
  }

  setLiveTranscriptCallback(cb: (text: string) => void): void {
    this.onLiveTranscript = cb;
  }

  setFinalTranscriptCallback(cb: (text: string) => void): void {
    this.onFinalTranscript = cb;
  }

  async transcribe(audio: Blob): Promise<Transcription> {
    if (audio.type === "text/plain") {
      const text = await audio.text();
      return { text, confidence: 1, isFinal: true };
    }
    throw new Error(
      "WebSpeechSTTProvider cannot transcribe raw audio blobs. Record live instead."
    );
  }

  dispose(): void {
    this.recognition?.abort();
    this.recognition = null;
    this.state = "idle";
    this.liveText = "";
    this.finalText = "";
    this.onLiveTranscript = null;
    this.onFinalTranscript = null;
    this.resolveRecording = null;
  }
}
