export type VoiceCapability =
  | "none"
  | "record"
  | "transcribe"
  | "streaming"
  | "conversation";

export interface Transcription {
  text: string;
  confidence: number;
  isFinal: boolean;
}

export interface VoiceInputProvider {
  readonly name: string;
  readonly capabilities: VoiceCapability[];

  requestPermission(): Promise<boolean>;
  hasPermission(): boolean;

  startRecording(): Promise<void>;
  stopRecording(): Promise<Blob>;
  isRecording(): boolean;

  transcribe(audio: Blob): Promise<Transcription>;

  startStreaming?(): Promise<AsyncIterable<Transcription>>;
  stopStreaming?(): Promise<void>;

  startConversation?(onMessage: (msg: string) => void): Promise<void>;
  stopConversation?(): Promise<void>;

  dispose(): void;
}
