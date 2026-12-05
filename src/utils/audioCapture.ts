import { MeetingAudioSource } from '../types/app';

const PCM_WORKLET_CODE = `
class Pcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._paused = false;
    this._ratio = sampleRate / 16000;
    this._srcBuffer = [];
    this._srcPos = 0;
    this._pcmChunk = [];
    this._chunkSamples = 1600;
    this.port.onmessage = (event) => {
      if (event.data && typeof event.data.paused === 'boolean') {
        this._paused = event.data.paused;
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) return true;

    const channelCount = input.length;
    const frameLength = input[0].length;
    let sumSq = 0;

    for (let i = 0; i < frameLength; i++) {
      let mono = 0;
      for (let c = 0; c < channelCount; c++) {
        mono += input[c][i] || 0;
      }
      mono /= channelCount;
      sumSq += mono * mono;

      if (!this._paused) {
        this._srcBuffer.push(mono);
      }
    }

    const rms = Math.sqrt(sumSq / Math.max(1, frameLength));
    this.port.postMessage({ type: 'level', rms });

    if (this._paused) {
      this._srcBuffer.length = 0;
      this._srcPos = 0;
      this._pcmChunk.length = 0;
      return true;
    }

    while (this._srcPos + 1 < this._srcBuffer.length) {
      const idx = Math.floor(this._srcPos);
      const frac = this._srcPos - idx;
      const s0 = this._srcBuffer[idx];
      const s1 = this._srcBuffer[idx + 1];
      const sample = s0 + (s1 - s0) * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      const int16 =
        clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
      this._pcmChunk.push(int16);
      this._srcPos += this._ratio;

      if (this._pcmChunk.length >= this._chunkSamples) {
        const out = new Int16Array(this._pcmChunk);
        this._pcmChunk.length = 0;
        this.port.postMessage({ type: 'pcm', buffer: out.buffer }, [out.buffer]);
      }
    }

    const consumed = Math.floor(this._srcPos);
    if (consumed > 0) {
      this._srcBuffer.splice(0, consumed);
      this._srcPos -= consumed;
    }

    return true;
  }
}
registerProcessor('pcm16-capture-processor', Pcm16CaptureProcessor);
`;

export function int16BufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export function isRunningInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface AudioCaptureController {
  setPaused: (paused: boolean) => void;
  stop: () => void;
  sampleRate: number;
  usedWorklet: boolean;
}

export interface StartAudioCaptureOptions {
  source: Exclude<MeetingAudioSource, 'arquivo'>;
  onPcmChunk: (pcmBase64: string) => void;
  onLevel: (percent: number) => void;
  onTrackEnded: (reason: string) => void;
}

export class AudioCaptureError extends Error {
  readonly code:
    | 'UNSUPPORTED'
    | 'PERMISSION_DENIED'
    | 'NO_DISPLAY_AUDIO'
    | 'DEVICE_NOT_FOUND'
    | 'CAPTURE_FAILED';

  constructor(
    code: AudioCaptureError['code'],
    message: string
  ) {
    super(message);
    this.code = code;
  }
}

function normalizeRmsToPercent(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0.0005) return 0;
  const db = 20 * Math.log10(rms);
  const clamped = Math.max(-55, Math.min(-4, db));
  return Math.round(((clamped + 55) / 51) * 100);
}

export async function startAudioPcmCapture(
  options: StartAudioCaptureOptions
): Promise<AudioCaptureController> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof AudioContext === 'undefined'
  ) {
    throw new AudioCaptureError(
      'UNSUPPORTED',
      'Captura de áudio via Web Audio API não é suportada neste navegador/ambiente.'
    );
  }

  const streamsToStop: MediaStream[] = [];
  let audioCtx: AudioContext | null = null;
  let workletUrl: string | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let scriptNode: ScriptProcessorNode | null = null;
  let paused = false;
  let stopped = false;

  const stopAll = () => {
    if (stopped) return;
    stopped = true;
    try {
      workletNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      scriptNode?.disconnect();
    } catch {
      // ignore
    }
    for (const s of streamsToStop) {
      s.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }
    if (workletUrl) {
      URL.revokeObjectURL(workletUrl);
      workletUrl = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => undefined);
      audioCtx = null;
    }
    options.onLevel(0);
  };

  try {
    let micStream: MediaStream | null = null;
    let displayStream: MediaStream | null = null;

    if (options.source === 'microfone' || options.source === 'misto') {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      streamsToStop.push(micStream);
    }

    if (options.source === 'sistema' || options.source === 'misto') {
      if (typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
        throw new AudioCaptureError(
          'UNSUPPORTED',
          'Captura de áudio de aba via getDisplayMedia não é suportada neste navegador.'
        );
      }

      // Request tab/screen explicitly chosen by user; never capture or send video frames
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        audio: true,
        video: true,
      });
      streamsToStop.push(displayStream);

      // Disable video tracks immediately so no screen images/frames are ever processed or transmitted
      displayStream.getVideoTracks().forEach((vt) => {
        vt.enabled = false;
      });

      const audioTracks = displayStream.getAudioTracks();
      if (audioTracks.length === 0) {
        stopAll();
        throw new AudioCaptureError(
          'NO_DISPLAY_AUDIO',
          'A fonte compartilhada não contém uma faixa de áudio. Marque "Compartilhar áudio da guia" ao selecionar a aba, ou utilize "Microfone local" / "Modo não ao vivo".'
        );
      }
    }

    // Create AudioContext (browsers may match hardware sampleRate; AudioWorklet resamples to 16kHz)
    audioCtx = new AudioContext({ sampleRate: 16000 });
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const mixGain = audioCtx.createGain();
    mixGain.gain.value = 1;

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;

    // Silent sink prevents acoustic feedback/echo when capturing mic + tab audio
    const mutedSink = audioCtx.createGain();
    mutedSink.gain.value = 0;

    if (micStream) {
      const micSource = audioCtx.createMediaStreamSource(micStream);
      const micGain = audioCtx.createGain();
      micGain.gain.value = 1;
      micSource.connect(micGain);
      micGain.connect(mixGain);

      micStream.getAudioTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          if (!stopped) {
            stopAll();
            options.onTrackEnded('A faixa do microfone foi encerrada pelo navegador ou dispositivo.');
          }
        });
      });
    }

    if (displayStream) {
      const displayAudioOnly = new MediaStream(displayStream.getAudioTracks());
      const tabSource = audioCtx.createMediaStreamSource(displayAudioOnly);
      const tabGain = audioCtx.createGain();
      // Slightly attenuate tab audio when combined to avoid clipping/duplication
      tabGain.gain.value = options.source === 'misto' ? 0.85 : 1;
      tabSource.connect(tabGain);
      tabGain.connect(mixGain);

      displayStream.getAudioTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          if (!stopped) {
            stopAll();
            options.onTrackEnded('O compartilhamento do áudio da aba foi encerrado.');
          }
        });
      });
    }

    mixGain.connect(analyser);

    let usedWorklet = false;

    if (audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        const blob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
        workletUrl = URL.createObjectURL(blob);
        await audioCtx.audioWorklet.addModule(workletUrl);

        workletNode = new AudioWorkletNode(audioCtx, 'pcm16-capture-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
        });

        workletNode.port.onmessage = (event) => {
          if (stopped) return;
          const payload = event.data as {
            type?: string;
            rms?: number;
            buffer?: ArrayBuffer;
          };
          if (payload?.type === 'level' && typeof payload.rms === 'number') {
            options.onLevel(paused ? 0 : normalizeRmsToPercent(payload.rms));
          } else if (payload?.type === 'pcm' && payload.buffer instanceof ArrayBuffer) {
            if (!paused) {
              options.onPcmChunk(int16BufferToBase64(payload.buffer));
            }
          }
        };

        mixGain.connect(workletNode);
        workletNode.connect(mutedSink);
        mutedSink.connect(audioCtx.destination);
        usedWorklet = true;
      } catch {
        usedWorklet = false;
      }
    }

    // Fallback compatible ScriptProcessorNode if AudioWorklet is blocked in browser/CSP
    if (!usedWorklet) {
      scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
      const ratio = audioCtx.sampleRate / 16000;
      const srcBuf: number[] = [];
      let srcPos = 0;
      const pcmOut: number[] = [];

      scriptNode.onaudioprocess = (ev) => {
        if (stopped) return;
        const channel = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < channel.length; i++) {
          const s = channel[i];
          sumSq += s * s;
          if (!paused) srcBuf.push(s);
        }
        options.onLevel(
          paused ? 0 : normalizeRmsToPercent(Math.sqrt(sumSq / Math.max(1, channel.length)))
        );

        if (paused) {
          srcBuf.length = 0;
          srcPos = 0;
          pcmOut.length = 0;
          return;
        }

        while (srcPos + 1 < srcBuf.length) {
          const idx = Math.floor(srcPos);
          const frac = srcPos - idx;
          const sample = srcBuf[idx] + (srcBuf[idx + 1] - srcBuf[idx]) * frac;
          const clamped = Math.max(-1, Math.min(1, sample));
          pcmOut.push(
            clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767)
          );
          srcPos += ratio;

          if (pcmOut.length >= 1600) {
            const arr = new Int16Array(pcmOut);
            pcmOut.length = 0;
            options.onPcmChunk(int16BufferToBase64(arr.buffer));
          }
        }
        const consumed = Math.floor(srcPos);
        if (consumed > 0) {
          srcBuf.splice(0, consumed);
          srcPos -= consumed;
        }
      };

      mixGain.connect(scriptNode);
      scriptNode.connect(mutedSink);
      mutedSink.connect(audioCtx.destination);
    }

    return {
      sampleRate: audioCtx.sampleRate,
      usedWorklet,
      setPaused: (nextPaused: boolean) => {
        paused = nextPaused;
        workletNode?.port.postMessage({ paused: nextPaused });
        if (nextPaused) options.onLevel(0);
      },
      stop: stopAll,
    };
  } catch (err) {
    stopAll();
    if (err instanceof AudioCaptureError) {
      throw err;
    }

    const name = err instanceof DOMException ? err.name : '';
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      name === 'NotAllowedError' ||
      name === 'SecurityError' ||
      msg.includes('permission') ||
      msg.includes('denied')
    ) {
      throw new AudioCaptureError(
        'PERMISSION_DENIED',
        isRunningInsideIframe()
          ? 'Permissão de acesso à mídia bloqueada ou negada neste ambiente de preview. Abra a aplicação diretamente em uma aba HTTPS própria e autorize o acesso ao microfone/aba.'
          : 'Permissão de acesso ao microfone/aba negada pelo navegador. Autorize o uso na barra de endereço ou utilize o modo não ao vivo.'
      );
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      throw new AudioCaptureError(
        'DEVICE_NOT_FOUND',
        'Nenhum microfone ou dispositivo de entrada de áudio disponível foi detectado.'
      );
    }
    throw new AudioCaptureError(
      'CAPTURE_FAILED',
      'Não foi possível iniciar a captura de áudio. Verifique os dispositivos conectados ou use o modo não ao vivo.'
    );
  }
}
