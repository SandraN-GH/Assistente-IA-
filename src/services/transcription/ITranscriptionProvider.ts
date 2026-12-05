import { TranscriptionEngineId } from '../../types/app';

export type TranscriptionCommunicationMode =
  | 'websocket_live'
  | 'http_async'
  | 'local_http';

export interface LivePartialTranscriptEvent {
  text: string;
  relativeSeconds: number;
}

export interface LiveFinalTranscriptEvent {
  id: string;
  text: string;
  speakerLabel: string;
  relativeSeconds: number;
  relativeTimeLabel: string;
}

export interface LiveProviderErrorEvent {
  code: string;
  message: string;
  liveUnavailable?: boolean;
  quotaExceeded?: boolean;
  canReconnect?: boolean;
}

export interface TranscriptionProviderCallbacks {
  onOpen?: (info: { model: string }) => void;
  onInterimResult?: (event: LivePartialTranscriptEvent) => void;
  onFinalResult?: (event: LiveFinalTranscriptEvent) => void;
  onGap?: (reason: string, relativeSeconds: number) => void;
  onError?: (error: LiveProviderErrorEvent) => void;
  onClose?: (info: { unexpected: boolean; reason?: string }) => void;
}

export interface BatchTranscriptionResult {
  transcriptionText: string;
  model: string;
}

export interface ITranscriptionProvider {
  readonly id: TranscriptionEngineId;
  readonly name: string;
  readonly communicationMode: TranscriptionCommunicationMode;
  readonly supportsLiveStreaming: boolean;
  startLiveSession(callbacks: TranscriptionProviderCallbacks): Promise<void>;
  sendPcmAudioChunk(pcmBase64: string, relativeSeconds: number): void;
  pauseSession(): void;
  resumeSession(): void;
  endLiveSession(): Promise<void>;
  transcribeBatchAudio(
    audioBase64: string,
    mimeType: string
  ): Promise<BatchTranscriptionResult>;
  dispose(): void;
}
