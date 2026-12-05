import { TranscriptionEngineId } from '../../types/app';
import { formatStopwatch, TRANSCRIPTION_ENGINES } from '../../utils/formatters';
import {
  BatchTranscriptionResult,
  ITranscriptionProvider,
  LiveProviderErrorEvent,
  TranscriptionCommunicationMode,
  TranscriptionProviderCallbacks,
} from './ITranscriptionProvider';

function buildSegmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `seg_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Default provider backed by Gemini Live API (gemini-3.5-transcribe-live) over WebSocket
 * through the backend server (keeping GEMINI_API_KEY strictly on the server) plus
 * explicit non-live batch fallback when streaming is unavailable.
 */
export class GeminiLiveTranscriptionProvider implements ITranscriptionProvider {
  readonly id: TranscriptionEngineId = 'gemini_free';
  readonly name = 'Google Gemini — Cota Gratuita';
  readonly communicationMode: TranscriptionCommunicationMode = 'websocket_live';
  readonly supportsLiveStreaming = true;

  private ws: WebSocket | null = null;
  private callbacks: TranscriptionProviderCallbacks = {};
  private isPaused = false;
  private isEnding = false;
  private intentionalClose = false;
  private latestRelativeSeconds = 0;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private readonly maxReconnectAttempts = 2;

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/meetings/transcribe?engineId=gemini_free`;
  }

  async startLiveSession(callbacks: TranscriptionProviderCallbacks): Promise<void> {
    this.dispose();
    this.callbacks = callbacks;
    this.isPaused = false;
    this.isEnding = false;
    this.intentionalClose = false;
    this.reconnectAttempts = 0;
    this.latestRelativeSeconds = 0;
    await this.openSocket(false);
  }

  private openSocket(isReconnect: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      const connectTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          const msg =
            'Tempo esgotado ao conectar ao serviço de transcrição ao vivo via WebSocket.';
          this.callbacks.onError?.({
            code: 'WS_TIMEOUT',
            message: msg,
            liveUnavailable: true,
            canReconnect: false,
          });
          reject(new Error(msg));
        }
      }, 12000);

      ws.onopen = () => {
        // Wait for server 'ready' event confirming liveAi.live.connect succeeded
      };

      ws.onmessage = (event) => {
        let msg: {
          type?: string;
          model?: string;
          text?: string;
          speakerLabel?: string;
          relativeSeconds?: number;
          code?: string;
          message?: string;
          liveUnavailable?: boolean;
          quotaExceeded?: boolean;
        };

        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          window.clearTimeout(connectTimeout);
          this.reconnectAttempts = 0;
          if (isReconnect) {
            this.callbacks.onGap?.(
              'Conexão restabelecida após interrupção temporária',
              this.latestRelativeSeconds
            );
          }
          this.callbacks.onOpen?.({ model: msg.model || 'gemini-3.5-transcribe-live' });
          if (!settled) {
            settled = true;
            resolve();
          }
          return;
        }

        if (msg.type === 'interim' && typeof msg.text === 'string') {
          const relSec =
            typeof msg.relativeSeconds === 'number'
              ? msg.relativeSeconds
              : this.latestRelativeSeconds;
          this.callbacks.onInterimResult?.({
            text: msg.text,
            relativeSeconds: relSec,
          });
          return;
        }

        if (msg.type === 'final' && typeof msg.text === 'string' && msg.text.trim()) {
          const relSec =
            typeof msg.relativeSeconds === 'number'
              ? msg.relativeSeconds
              : this.latestRelativeSeconds;
          // Never auto-assign participant names unless explicit diarization label exists
          const speakerLabel =
            typeof msg.speakerLabel === 'string' && msg.speakerLabel.trim()
              ? msg.speakerLabel.trim()
              : 'Falante não identificado';
          this.callbacks.onFinalResult?.({
            id: buildSegmentId(),
            text: msg.text.trim(),
            speakerLabel,
            relativeSeconds: relSec,
            relativeTimeLabel: formatStopwatch(relSec),
          });
          return;
        }

        if (msg.type === 'error') {
          window.clearTimeout(connectTimeout);
          const errorInfo: LiveProviderErrorEvent = {
            code: msg.code || 'LIVE_ERROR',
            message:
              msg.message ||
              'Erro no serviço de transcrição ao vivo do Google Gemini.',
            liveUnavailable: Boolean(msg.liveUnavailable),
            quotaExceeded: Boolean(msg.quotaExceeded),
            canReconnect:
              !msg.liveUnavailable &&
              !msg.quotaExceeded &&
              msg.code !== 'API_KEY_MISSING' &&
              msg.code !== 'AUTH_ERROR',
          };
          this.callbacks.onError?.(errorInfo);
          if (!settled) {
            settled = true;
            reject(new Error(errorInfo.message));
          }
          return;
        }

        if (msg.type === 'ended') {
          this.intentionalClose = true;
          ws.close(1000, 'Session ended');
        }
      };

      ws.onerror = () => {
        window.clearTimeout(connectTimeout);
        if (!settled) {
          settled = true;
          const errMsg =
            'Não foi possível estabelecer conexão WebSocket com o servidor de transcrição.';
          this.callbacks.onError?.({
            code: 'WS_CONNECTION_ERROR',
            message: errMsg,
            liveUnavailable: true,
          });
          reject(new Error(errMsg));
        }
      };

      ws.onclose = (ev) => {
        window.clearTimeout(connectTimeout);
        const unexpected = !this.intentionalClose && !this.isEnding;
        this.ws = null;

        if (!settled) {
          settled = true;
          reject(
            new Error(ev.reason || 'Conexão WebSocket encerrada antes da inicialização.')
          );
          return;
        }

        if (unexpected && this.reconnectAttempts < this.maxReconnectAttempts) {
          this.reconnectAttempts += 1;
          const attempt = this.reconnectAttempts;
          this.callbacks.onGap?.(
            `Conexão perdida — tentando reconexão (${attempt}/${this.maxReconnectAttempts})`,
            this.latestRelativeSeconds
          );
          this.clearReconnectTimer();
          this.reconnectTimer = window.setTimeout(() => {
            void this.openSocket(true).catch(() => {
              this.callbacks.onClose?.({
                unexpected: true,
                reason:
                  'Não foi possível reconectar à transcrição ao vivo. Use o modo não ao vivo se necessário.',
              });
            });
          }, 1200 * attempt);
          return;
        }

        this.callbacks.onClose?.({
          unexpected,
          reason: ev.reason || undefined,
        });
      };
    });
  }

  sendPcmAudioChunk(pcmBase64: string, relativeSeconds: number): void {
    this.latestRelativeSeconds = relativeSeconds;
    if (this.isPaused || this.isEnding) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.ws.send(
      JSON.stringify({
        type: 'audio',
        audio: pcmBase64,
        relativeSeconds,
      })
    );
  }

  pauseSession(): void {
    this.isPaused = true;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'pause' }));
    }
  }

  resumeSession(): void {
    this.isPaused = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'resume' }));
    }
  }

  async endLiveSession(): Promise<void> {
    this.isEnding = true;
    this.clearReconnectTimer();

    const activeWs = this.ws;
    if (!activeWs) {
      this.intentionalClose = true;
      return;
    }

    if (activeWs.readyState === WebSocket.OPEN) {
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          this.intentionalClose = true;
          try {
            activeWs.close(1000, 'Ended by user');
          } catch {
            // ignore
          }
          resolve();
        };

        const timer = window.setTimeout(finish, 2500);
        const origOnMessage = activeWs.onmessage;
        activeWs.onmessage = (ev) => {
          origOnMessage?.call(activeWs, ev);
          try {
            const parsed = JSON.parse(String(ev.data)) as { type?: string };
            if (parsed.type === 'ended') {
              window.clearTimeout(timer);
              finish();
            }
          } catch {
            // ignore
          }
        };

        activeWs.send(JSON.stringify({ type: 'end' }));
      });
    } else {
      this.intentionalClose = true;
      try {
        activeWs.close();
      } catch {
        // ignore
      }
    }
    this.ws = null;
  }

  async transcribeBatchAudio(
    audioBase64: string,
    mimeType: string
  ): Promise<BatchTranscriptionResult> {
    const response = await fetch('/api/meetings/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType,
        engineId: this.id,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      transcriptionText?: string;
      model?: string;
      message?: string;
    };

    if (!response.ok || !data.transcriptionText) {
      throw new Error(
        data.message ||
          'Não foi possível transcrever o áudio no modo não ao vivo.'
      );
    }

    return {
      transcriptionText: data.transcriptionText.trim(),
      model: data.model || 'gemini-4-hydrogen',
    };
  }

  dispose(): void {
    this.intentionalClose = true;
    this.isEnding = true;
    this.clearReconnectTimer();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Disposed');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}

/**
 * Unconfigured external/local providers: preserve their communication protocol metadata
 * and fail transparently without auto-switching providers or simulating transcription.
 */
export class ExternalTranscriptionProvider implements ITranscriptionProvider {
  readonly id: TranscriptionEngineId;
  readonly name: string;
  readonly communicationMode: TranscriptionCommunicationMode;
  readonly supportsLiveStreaming: boolean;

  constructor(engineId: TranscriptionEngineId) {
    const meta =
      TRANSCRIPTION_ENGINES.find((e) => e.id === engineId) ??
      TRANSCRIPTION_ENGINES[1];
    this.id = meta.id;
    this.name = meta.name;
    this.communicationMode = meta.communicationMode ?? 'http_async';
    this.supportsLiveStreaming = Boolean(meta.supportsLive);
  }

  private getNotConfiguredMessage(): string {
    return `O provedor "${this.name}" (${this.communicationMode}) não está configurado no servidor. Selecione "Google Gemini — Cota Gratuita" em Configurações > IA e Transcrição ou configure as credenciais deste serviço no servidor.`;
  }

  async startLiveSession(callbacks: TranscriptionProviderCallbacks): Promise<void> {
    const message = this.getNotConfiguredMessage();
    callbacks.onError?.({
      code: 'PROVIDER_NOT_CONFIGURED',
      message,
      liveUnavailable: true,
      canReconnect: false,
    });
    throw new Error(message);
  }

  sendPcmAudioChunk(): void {
    // No-op: unconfigured external provider does not capture/stream
  }

  pauseSession(): void {
    // No-op
  }

  resumeSession(): void {
    // No-op
  }

  async endLiveSession(): Promise<void> {
    // No-op
  }

  async transcribeBatchAudio(
    audioBase64: string,
    mimeType: string
  ): Promise<BatchTranscriptionResult> {
    const response = await fetch('/api/meetings/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType,
        engineId: this.id,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      transcriptionText?: string;
      model?: string;
      message?: string;
    };

    if (!response.ok || !data.transcriptionText) {
      throw new Error(data.message || this.getNotConfiguredMessage());
    }

    return {
      transcriptionText: data.transcriptionText.trim(),
      model: data.model || this.name,
    };
  }

  dispose(): void {
    // No-op
  }
}

export function createTranscriptionProvider(
  engineId: TranscriptionEngineId
): ITranscriptionProvider {
  if (engineId === 'gemini_free') {
    return new GeminiLiveTranscriptionProvider();
  }
  return new ExternalTranscriptionProvider(engineId);
}
