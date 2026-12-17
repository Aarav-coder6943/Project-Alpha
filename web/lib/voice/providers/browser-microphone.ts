import type { VoiceInputProvider, VoiceCapability, Transcription } from "../types";

type RecorderState = "idle" | "recording" | "stopped";

export class BrowserMicrophoneProvider implements VoiceInputProvider {
  readonly name = "browser-microphone";
  readonly capabilities: VoiceCapability[] = ["record"];

  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private state: RecorderState = "idle";
  private permissionGranted = false;

  async requestPermission(): Promise<boolean> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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

    if (!this.stream) {
      const ok = await this.requestPermission();
      if (!ok) throw new Error("Microphone permission denied");
    }

    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream!, {
      mimeType: this.pickMimeType(),
    });

    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };

    this.recorder.start();
    this.state = "recording";
  }

  async stopRecording(): Promise<Blob> {
    if (this.state !== "recording" || !this.recorder) {
      throw new Error("Not recording");
    }

    return new Promise<Blob>((resolve, reject) => {
      this.recorder!.onstop = () => {
        const blob = new Blob(this.chunks, {
          type: this.recorder?.mimeType ?? "audio/webm",
        });
        this.state = "stopped";
        resolve(blob);
      };
      this.recorder!.onerror = (e) => {
        this.state = "idle";
        reject(e);
      };
      this.recorder!.stop();
    });
  }

  isRecording(): boolean {
    return this.state === "recording";
  }

  async transcribe(_audio: Blob): Promise<Transcription> {
    throw new Error(
      "BrowserMicrophoneProvider does not support transcription. Use WebSpeechSTTProvider."
    );
  }

  dispose(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
    this.state = "idle";
  }

  private pickMimeType(): string {
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
    if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
    if (MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")) return "audio/ogg;codecs=opus";
    return "audio/wav";
  }
}
