import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  FileAudio2,
  FileCheck2,
  FileText,
  ListChecks,
  Loader2,
  Mic,
  MonitorSpeaker,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  Radio,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import {
  FormalMinutesData,
  MeetingAudioSource,
  MeetingReviewStatus,
  SuggestedActionItem,
  TranscriptionSegment,
} from '../../types/app';
import {
  AUDIO_SOURCE_LABELS,
  REVIEW_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TRANSCRIPTION_ENGINES,
  formatShortDatePtBR,
  formatStopwatch,
  formatTranscriptionSegmentsText,
  getNowTimeHHMM,
  getTodayYMD,
} from '../../utils/formatters';
import {
  findDuplicateCalendarEvent,
  findDuplicateMeeting,
  findDuplicateTask,
} from '../../utils/duplicates';
import {
  AudioCaptureController,
  AudioCaptureError,
  isRunningInsideIframe,
  startAudioPcmCapture,
} from '../../utils/audioCapture';
import {
  compileFormalMinutesToMarkdown,
  computeEndTimeHHMM,
  downloadDocxMinutes,
  downloadMarkdownMinutes,
} from '../../utils/minutesExport';
import { ITranscriptionProvider } from '../../services/transcription/ITranscriptionProvider';
import { createTranscriptionProvider } from '../../services/transcription/providers';
import { EmptyState } from '../common/EmptyState';
import { MarkdownMessage } from '../common/MarkdownMessage';

type MeetingContentTab = 'transcricao' | 'resumo' | 'ata' | 'plano_acao';
type CaptureUiState =
  | 'inativa'
  | 'conectando'
  | 'gravando'
  | 'pausada'
  | 'finalizando'
  | 'transcrevendo_lote'
  | 'encerrada';
type HistoryFilter = 'todas' | MeetingReviewStatus;

const AUDIO_SOURCES: {
  id: MeetingAudioSource;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'microfone',
    label: 'Microfone local',
    hint: 'Captura via getUserMedia (voz direta)',
    icon: Mic,
  },
  {
    id: 'sistema',
    label: 'Áudio de aba autorizada',
    hint: 'Captura via getDisplayMedia (sem vídeo)',
    icon: MonitorSpeaker,
  },
  {
    id: 'misto',
    label: 'Microfone + Áudio de aba',
    hint: 'Web Audio API sem eco ou duplicação',
    icon: FileAudio2,
  },
  {
    id: 'arquivo',
    label: 'Upload de áudio (não ao vivo)',
    hint: 'Processamento posterior de arquivo gravado',
    icon: Upload,
  },
];

const SUPPORTED_AUDIO_UPLOAD_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/ogg',
  'audio/flac',
  'audio/aac',
  'audio/x-m4a',
]);

function generateSegmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `seg_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result.replace(/^data:[^;]+;base64,/, ''));
      } else {
        reject(new Error('Falha ao ler os bytes do arquivo de áudio.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo de áudio selecionado.'));
    reader.readAsDataURL(file);
  });
}

function inferAudioMime(file: File): string {
  const raw = (file.type || '').toLowerCase().split(';')[0].trim();
  if (raw && SUPPORTED_AUDIO_UPLOAD_MIMES.has(raw)) return raw;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.webm')) return 'audio/webm';
  return raw;
}

export function MeetingsView() {
  const {
    meetings,
    tasks,
    events,
    settings,
    geminiHealth,
    activeMeetingId,
    setActiveMeetingId,
    openNewMeetingRequested,
    newMeetingPrefill,
    clearNewMeetingPrefill,
    createMeeting,
    updateMeeting,
    updateMeetingStatus,
    deleteMeeting,
    createTask,
    createCalendarEvent,
    toggleTask,
    setActiveSection,
    setSettingsTab,
  } = usePersonalAI();

  // Form / meeting metadata
  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [meetingDate, setMeetingDate] = useState(getTodayYMD);
  const [meetingTime, setMeetingTime] = useState(getNowTimeHHMM);
  const [meetingEndTime, setMeetingEndTime] = useState('');
  const [locationOrModality, setLocationOrModality] = useState(
    'Online / Chamada de vídeo'
  );
  const [participantInput, setParticipantInput] = useState('');
  const [participants, setParticipants] = useState<string[]>([]);
  const [audioSource, setAudioSource] = useState<MeetingAudioSource>(
    settings.defaultAudioSource
  );
  const [initialStatus, setInitialStatus] = useState<MeetingReviewStatus>('pendente_revisao');

  // Privacy consent before capture
  const [privacyConsentChecked, setPrivacyConsentChecked] = useState(false);

  // Content tabs & editable workspace drafts
  const [activeTab, setActiveTab] = useState<MeetingContentTab>('transcricao');
  const [segments, setSegments] = useState<TranscriptionSegment[]>([]);
  const [interimText, setInterimText] = useState('');
  const [captureGaps, setCaptureGaps] = useState<string[]>([]);
  const [draftTranscription, setDraftTranscription] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftMinutes, setDraftMinutes] = useState('');
  const [previewMinutesMarkdown, setPreviewMinutesMarkdown] = useState(true);
  const [approvedByInput, setApprovedByInput] = useState(settings.userName || '');
  const [exportingDocx, setExportingDocx] = useState(false);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [showPlainTranscriptEditor, setShowPlainTranscriptEditor] = useState(false);

  // Live capture & audio meter state
  const [captureUiState, setCaptureUiState] = useState<CaptureUiState>('inativa');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevelPercent, setAudioLevelPercent] = useState(0);
  const [liveModelActive, setLiveModelActive] = useState<string | null>(null);
  const [showIframeMediaHelp, setShowIframeMediaHelp] = useState(false);
  const [showOfflineUploadFallback, setShowOfflineUploadFallback] = useState(false);
  const [uploadedAudioFile, setUploadedAudioFile] = useState<File | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  // Refs for real-time audio & WebSocket lifecycle
  const captureControllerRef = useRef<AudioCaptureController | null>(null);
  const providerRef = useRef<ITranscriptionProvider | null>(null);
  const timerRef = useRef<number | null>(null);
  const recordingSecondsRef = useRef(0);
  const segmentsRef = useRef<TranscriptionSegment[]>([]);
  segmentsRef.current = segments;
  const captureGapsRef = useRef<string[]>([]);
  captureGapsRef.current = captureGaps;

  // AI & status feedback
  const [generatingMinutes, setGeneratingMinutes] = useState(false);
  const [meetingError, setMeetingError] = useState<string | null>(null);
  const [meetingSuccess, setMeetingSuccess] = useState<string | null>(null);
  const [clearTranscriptConfirm, setClearTranscriptConfirm] = useState(false);

  // History filters & delete confirmation
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('todas');
  const [historySearch, setHistorySearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Action plan selection, manual quick add & optional follow-up calendar scheduling
  const [selectedActionIds, setSelectedActionIds] = useState<string[]>([]);
  const [actionTaskTitle, setActionTaskTitle] = useState('');
  const [followUpDate, setFollowUpDate] = useState(getTodayYMD);
  const [followUpTime, setFollowUpTime] = useState('14:00');

  const selectedMeeting = useMemo(
    () => meetings.find((m) => m.id === activeMeetingId) ?? null,
    [meetings, activeMeetingId]
  );

  const selectedMeetingRef = useRef(selectedMeeting);
  selectedMeetingRef.current = selectedMeeting;

  const activeEngine = useMemo(
    () =>
      TRANSCRIPTION_ENGINES.find((e) => e.id === settings.transcriptionEngine) ??
      TRANSCRIPTION_ENGINES[0],
    [settings.transcriptionEngine]
  );

  const isGeminiConfigured =
    settings.transcriptionEngine === 'gemini_free' && geminiHealth.configured;

  const supportsDisplayCapture =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function';

  const supportsMicCapture =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function';

  const isLiveSessionRunning =
    captureUiState === 'conectando' ||
    captureUiState === 'gravando' ||
    captureUiState === 'pausada' ||
    captureUiState === 'finalizando';

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    timerRef.current = window.setInterval(() => {
      recordingSecondsRef.current += 1;
      setRecordingSeconds(recordingSecondsRef.current);
    }, 1000);
  };

  const cleanupCaptureResources = () => {
    stopTimer();
    captureControllerRef.current?.stop();
    captureControllerRef.current = null;
    providerRef.current?.dispose();
    providerRef.current = null;
    setAudioLevelPercent(0);
    setLiveModelActive(null);
  };

  useEffect(() => {
    return () => {
      cleanupCaptureResources();
    };
  }, []);

  // Reset form when user requests "Nova reunião"
  useEffect(() => {
    if (openNewMeetingRequested > 0) {
      cleanupCaptureResources();
      setTitle(newMeetingPrefill?.title ?? '');
      setAgenda('');
      setMeetingDate(getTodayYMD());
      setMeetingTime(getNowTimeHHMM());
      setMeetingEndTime('');
      setLocationOrModality('Online / Chamada de vídeo');
      setParticipants(newMeetingPrefill?.participants ?? []);
      setAudioSource(settings.defaultAudioSource);
      setInitialStatus('pendente_revisao');
      setSegments([]);
      setInterimText('');
      setCaptureGaps([]);
      setDraftTranscription('');
      setDraftSummary('');
      setDraftMinutes('');
      setApprovedByInput(settings.userName || '');
      setSelectedActionIds([]);
      setCaptureUiState('inativa');
      setRecordingSeconds(0);
      recordingSecondsRef.current = 0;
      setUploadedAudioFile(null);
      setShowOfflineUploadFallback(false);
      setShowIframeMediaHelp(false);
      setMeetingError(null);
      setMeetingSuccess(null);
      setActiveTab('transcricao');
    }
  }, [openNewMeetingRequested, newMeetingPrefill, settings.defaultAudioSource, settings.userName]);

  // Populate workspace when selecting an existing meeting from history
  useEffect(() => {
    if (selectedMeeting) {
      setTitle(selectedMeeting.title);
      setAgenda(selectedMeeting.agenda);
      setMeetingDate(
        selectedMeeting.meetingDate || selectedMeeting.createdAt.slice(0, 10)
      );
      setMeetingTime(selectedMeeting.meetingTime || getNowTimeHHMM());
      setMeetingEndTime(
        selectedMeeting.meetingEndTime ||
          computeEndTimeHHMM(
            selectedMeeting.meetingTime,
            selectedMeeting.durationSeconds ?? 0
          ) ||
          ''
      );
      setLocationOrModality(
        selectedMeeting.locationOrModality || 'Online / Chamada de vídeo'
      );
      setParticipants(selectedMeeting.participants);
      setAudioSource(selectedMeeting.audioSource);
      setSegments(selectedMeeting.segments ?? []);
      setCaptureGaps(selectedMeeting.captureGaps ?? []);
      setInterimText('');
      setDraftTranscription(
        selectedMeeting.transcriptionText ??
          (selectedMeeting.segments && selectedMeeting.segments.length > 0
            ? formatTranscriptionSegmentsText(selectedMeeting.segments)
            : '')
      );
      setDraftSummary(selectedMeeting.summaryText ?? '');
      setDraftMinutes(selectedMeeting.minutesText ?? '');
      setApprovedByInput(selectedMeeting.approvedBy || settings.userName || '');
      setSelectedActionIds(
        (selectedMeeting.suggestedActionItems ?? [])
          .filter((item) => !item.confirmedTaskId)
          .map((item) => item.id)
      );
      if (!isLiveSessionRunning) {
        setRecordingSeconds(selectedMeeting.durationSeconds ?? 0);
        recordingSecondsRef.current = selectedMeeting.durationSeconds ?? 0;
      }
      setConfirmDeleteId(null);
      setEditingSegmentId(null);
      setClearTranscriptConfirm(false);
    }
  }, [selectedMeeting?.id]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return meetings.filter((m) => {
      if (historyFilter !== 'todas' && m.reviewStatus !== historyFilter) return false;
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.agenda.toLowerCase().includes(q) ||
        m.participants.some((p) => p.toLowerCase().includes(q)) ||
        (m.transcriptionText ?? '').toLowerCase().includes(q) ||
        (m.summaryText ?? '').toLowerCase().includes(q) ||
        (m.minutesText ?? '').toLowerCase().includes(q)
      );
    });
  }, [meetings, historyFilter, historySearch]);

  const meetingActionTasks = useMemo(() => {
    if (!selectedMeeting) return [];
    return tasks.filter((t) => t.originMeetingId === selectedMeeting.id);
  }, [tasks, selectedMeeting]);

  const syncSegmentsToStateAndMeeting = (
    nextSegments: TranscriptionSegment[],
    options?: {
      gaps?: string[];
      durationSec?: number;
      mode?: 'ao_vivo' | 'nao_ao_vivo' | 'manual';
      createIfMissing?: boolean;
    }
  ) => {
    const formatted = formatTranscriptionSegmentsText(nextSegments);
    setSegments(nextSegments);
    setDraftTranscription(formatted);

    const existing = selectedMeetingRef.current;
    const nextGaps = options?.gaps ?? captureGapsRef.current;
    const nextDur = options?.durationSec ?? recordingSecondsRef.current;

    if (existing) {
      updateMeeting(existing.id, {
        segments: nextSegments,
        transcriptionText: formatted || undefined,
        durationSeconds: Math.max(existing.durationSeconds ?? 0, nextDur),
        captureGaps: nextGaps.length > 0 ? nextGaps : undefined,
        transcriptionMode: options?.mode ?? existing.transcriptionMode,
      });
    } else if (options?.createIfMissing && (nextSegments.length > 0 || formatted)) {
      const baseTitle =
        title.trim() ||
        `Reunião ${formatShortDatePtBR(meetingDate || getTodayYMD())} ${meetingTime || getNowTimeHHMM()}`;
      const uniqueTitle = findDuplicateMeeting(meetings, { title: baseTitle })
        ? `${baseTitle} (${new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })})`
        : baseTitle;

      setTitle(uniqueTitle);
      createMeeting({
        title: uniqueTitle,
        agenda: agenda.trim(),
        participants,
        audioSource,
        reviewStatus: 'pendente_revisao',
        meetingDate: meetingDate || getTodayYMD(),
        meetingTime: meetingTime || getNowTimeHHMM(),
        durationSeconds: nextDur,
        segments: nextSegments,
        transcriptionText: formatted || undefined,
        captureGaps: nextGaps.length > 0 ? nextGaps : undefined,
        transcriptionMode: options?.mode ?? 'ao_vivo',
        privacyConsentAcceptedAt: privacyConsentChecked
          ? new Date().toISOString()
          : undefined,
        calendarEventId: newMeetingPrefill?.calendarEventId,
      });
      clearNewMeetingPrefill();
    }
  };

  const handleAddParticipant = () => {
    const cleaned = participantInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !participants.includes(s));

    if (cleaned.length > 0) {
      setParticipants((prev) => [...prev, ...cleaned]);
    }
    setParticipantInput('');
  };

  const handleRemoveParticipant = (name: string) => {
    setParticipants((prev) => prev.filter((p) => p !== name));
  };

  const handleSaveMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    setMeetingError(null);
    setMeetingSuccess(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setMeetingError('Informe o título da reunião antes de salvar.');
      return;
    }

    const compiledText =
      draftTranscription.trim() ||
      (segments.length > 0 ? formatTranscriptionSegmentsText(segments) : '');

    if (selectedMeeting) {
      const duplicate = findDuplicateMeeting(
        meetings,
        { title: cleanTitle },
        selectedMeeting.id
      );
      if (duplicate) {
        setMeetingError(
          `Já existe outra reunião cadastrada com o título "${duplicate.title}" (${duplicate.id}).`
        );
        return;
      }

      const computedEnd =
        meetingEndTime.trim() ||
        computeEndTimeHHMM(meetingTime || getNowTimeHHMM(), recordingSeconds) ||
        undefined;

      updateMeeting(selectedMeeting.id, {
        title: cleanTitle,
        agenda: agenda.trim(),
        participants,
        audioSource,
        meetingDate: meetingDate || getTodayYMD(),
        meetingTime: meetingTime || getNowTimeHHMM(),
        meetingEndTime: computedEnd,
        locationOrModality: locationOrModality.trim() || 'Online / Chamada de vídeo',
        durationSeconds: recordingSeconds,
        segments,
        transcriptionText: compiledText || undefined,
        summaryText: draftSummary.trim() || undefined,
        minutesText: draftMinutes.trim() || undefined,
        captureGaps: captureGaps.length > 0 ? captureGaps : undefined,
      });
      setMeetingSuccess('Dados e transcrição da reunião atualizados no histórico.');
      return;
    }

    const duplicate = findDuplicateMeeting(meetings, {
      title: cleanTitle,
      calendarEventId: newMeetingPrefill?.calendarEventId,
    });
    if (duplicate) {
      setMeetingError(
        `Reunião duplicada evitada: "${duplicate.title}" já está registrada no histórico (${duplicate.id}).`
      );
      return;
    }

    const computedEnd =
      meetingEndTime.trim() ||
      computeEndTimeHHMM(meetingTime || getNowTimeHHMM(), recordingSeconds) ||
      undefined;

    const created = createMeeting({
      title: cleanTitle,
      agenda: agenda.trim(),
      participants,
      audioSource,
      reviewStatus: initialStatus,
      meetingDate: meetingDate || getTodayYMD(),
      meetingTime: meetingTime || getNowTimeHHMM(),
      meetingEndTime: computedEnd,
      locationOrModality: locationOrModality.trim() || 'Online / Chamada de vídeo',
      durationSeconds: recordingSeconds,
      segments,
      transcriptionText: compiledText || undefined,
      summaryText: draftSummary.trim() || undefined,
      minutesText: draftMinutes.trim() || undefined,
      captureGaps: captureGaps.length > 0 ? captureGaps : undefined,
      privacyConsentAcceptedAt: privacyConsentChecked
        ? new Date().toISOString()
        : undefined,
      calendarEventId: newMeetingPrefill?.calendarEventId,
    });
    clearNewMeetingPrefill();
    setMeetingSuccess(`Reunião "${created.title}" salva no histórico (${created.id}).`);
  };

  const handleResetToNewDraft = () => {
    cleanupCaptureResources();
    setActiveMeetingId(null);
    clearNewMeetingPrefill();
    setTitle('');
    setAgenda('');
    setMeetingDate(getTodayYMD());
    setMeetingTime(getNowTimeHHMM());
    setMeetingEndTime('');
    setLocationOrModality('Online / Chamada de vídeo');
    setParticipants([]);
    setAudioSource(settings.defaultAudioSource);
    setInitialStatus('pendente_revisao');
    setSegments([]);
    setInterimText('');
    setCaptureGaps([]);
    setDraftTranscription('');
    setDraftSummary('');
    setDraftMinutes('');
    setApprovedByInput(settings.userName || '');
    setSelectedActionIds([]);
    setCaptureUiState('inativa');
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
    setUploadedAudioFile(null);
    setShowOfflineUploadFallback(false);
    setShowIframeMediaHelp(false);
    setMeetingError(null);
    setMeetingSuccess(null);
  };

  const handleStartLiveCapture = async () => {
    setMeetingError(null);
    setMeetingSuccess(null);
    setShowIframeMediaHelp(false);

    if (audioSource === 'arquivo') {
      setShowOfflineUploadFallback(true);
      audioFileInputRef.current?.click();
      return;
    }

    if (!privacyConsentChecked) {
      setMeetingError(
        'Confirme antes o aviso de privacidade declarando que os participantes foram informados e autorizaram a captura de áudio.'
      );
      return;
    }

    if (settings.transcriptionEngine !== 'gemini_free') {
      setMeetingError(
        `O provedor "${activeEngine.name}" (${activeEngine.communicationMode}) não está configurado no servidor. Não alteramos seu provedor automaticamente: selecione "Google Gemini — Cota Gratuita" em Configurações > IA e Transcrição ou configure este provedor.`
      );
      return;
    }

    if (!geminiHealth.configured) {
      setMeetingError(
        'A chave GEMINI_API_KEY não está configurada no servidor. Verifique as configurações antes de iniciar a transcrição.'
      );
      return;
    }

    const provider = createTranscriptionProvider(settings.transcriptionEngine);
    providerRef.current = provider;
    setCaptureUiState('conectando');
    setInterimText('');
    recordingSecondsRef.current = 0;
    setRecordingSeconds(0);

    try {
      await provider.startLiveSession({
        onOpen: ({ model }) => {
          setLiveModelActive(model);
        },
        onInterimResult: ({ text }) => {
          setInterimText(text);
        },
        onFinalResult: (finalSeg) => {
          setInterimText('');
          const seg: TranscriptionSegment = {
            id: finalSeg.id,
            speakerLabel: finalSeg.speakerLabel,
            text: finalSeg.text,
            relativeSeconds: finalSeg.relativeSeconds,
            relativeTimeLabel: finalSeg.relativeTimeLabel,
            source: 'ao_vivo',
            createdAt: new Date().toISOString(),
          };
          const next = [...segmentsRef.current, seg];
          syncSegmentsToStateAndMeeting(next, {
            mode: 'ao_vivo',
            createIfMissing: true,
          });
        },
        onGap: (reason, relSec) => {
          const gapEntry = `[${formatStopwatch(relSec)}] Lacuna na transcrição: ${reason}`;
          const nextGaps = [...captureGapsRef.current, gapEntry];
          setCaptureGaps(nextGaps);
          if (selectedMeetingRef.current) {
            updateMeeting(selectedMeetingRef.current.id, { captureGaps: nextGaps });
          }
        },
        onError: (err) => {
          if (err.liveUnavailable || err.quotaExceeded) {
            setShowOfflineUploadFallback(true);
          }
          setMeetingError(err.message);
        },
        onClose: ({ unexpected, reason }) => {
          if (unexpected) {
            cleanupCaptureResources();
            setCaptureUiState('encerrada');
            const gapLabel = `[${formatStopwatch(
              recordingSecondsRef.current
            )}] Lacuna: conexão encerrada (${reason || 'sem detalhes'}).`;
            const nextGaps = [...captureGapsRef.current, gapLabel];
            setCaptureGaps(nextGaps);
            if (selectedMeetingRef.current) {
              updateMeeting(selectedMeetingRef.current.id, { captureGaps: nextGaps });
            }
            setMeetingError(
              reason ||
                'A conexão ao vivo foi encerrada inesperadamente. Utilize o modo não ao vivo se o streaming estiver indisponível.'
            );
          }
        },
      });

      const controller = await startAudioPcmCapture({
        source: audioSource,
        onPcmChunk: (pcmBase64) => {
          provider.sendPcmAudioChunk(pcmBase64, recordingSecondsRef.current);
        },
        onLevel: (percent) => {
          setAudioLevelPercent(percent);
        },
        onTrackEnded: (reason) => {
          const gapLabel = `[${formatStopwatch(
            recordingSecondsRef.current
          )}] Fonte interrompida: ${reason}`;
          const nextGaps = [...captureGapsRef.current, gapLabel];
          setCaptureGaps(nextGaps);
          void handleEndCapture(reason);
        },
      });

      captureControllerRef.current = controller;
      setCaptureUiState('gravando');
      startTimer();
      setActiveTab('transcricao');
      setMeetingSuccess(
        `Captura ao vivo iniciada (${AUDIO_SOURCE_LABELS[audioSource]} · 16kHz PCM${
          controller.usedWorklet ? ' via AudioWorklet' : ''
        }). Nenhum áudio bruto será salvo.`
      );
    } catch (err) {
      cleanupCaptureResources();
      setCaptureUiState('inativa');
      setInterimText('');

      if (err instanceof AudioCaptureError) {
        if (err.code === 'PERMISSION_DENIED' && isRunningInsideIframe()) {
          setShowIframeMediaHelp(true);
        }
        setShowOfflineUploadFallback(true);
        setMeetingError(err.message);
      } else {
        setShowOfflineUploadFallback(true);
        setMeetingError(
          err instanceof Error
            ? err.message
            : 'Não foi possível iniciar a transcrição ao vivo. Utilize o modo não ao vivo abaixo.'
        );
      }
    }
  };

  const handlePauseCapture = () => {
    if (captureUiState !== 'gravando') return;
    captureControllerRef.current?.setPaused(true);
    providerRef.current?.pauseSession();
    stopTimer();
    setAudioLevelPercent(0);
    setCaptureUiState('pausada');
  };

  const handleResumeCapture = () => {
    if (captureUiState !== 'pausada') return;
    captureControllerRef.current?.setPaused(false);
    providerRef.current?.resumeSession();
    startTimer();
    setCaptureUiState('gravando');
  };

  const handleEndCapture = async (externalReason?: string) => {
    if (!isLiveSessionRunning) return;
    setCaptureUiState('finalizando');
    stopTimer();
    captureControllerRef.current?.stop();
    captureControllerRef.current = null;
    setAudioLevelPercent(0);

    try {
      await providerRef.current?.endLiveSession();
    } catch {
      // ignore close errors during teardown
    }
    providerRef.current?.dispose();
    providerRef.current = null;
    setLiveModelActive(null);
    setInterimText('');
    setCaptureUiState('encerrada');

    const endTimeActual = getNowTimeHHMM();
    setMeetingEndTime(endTimeActual);

    if (selectedMeetingRef.current) {
      updateMeeting(selectedMeetingRef.current.id, {
        meetingEndTime: endTimeActual,
        durationSeconds: Math.max(
          selectedMeetingRef.current.durationSeconds ?? 0,
          recordingSecondsRef.current
        ),
        captureGaps:
          captureGapsRef.current.length > 0 ? captureGapsRef.current : undefined,
      });
    }

    if (externalReason) {
      setMeetingError(`${externalReason} Fluxo finalizado e faixas de mídia liberadas.`);
    } else {
      setMeetingSuccess(
        'Captura encerrada. Resultados finais recebidos, conexões fechadas e faixas de mídia liberadas.'
      );
    }
  };

  const handleAudioFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMeetingError(null);
    setMeetingSuccess(null);

    const mime = inferAudioMime(file);
    if (!SUPPORTED_AUDIO_UPLOAD_MIMES.has(mime)) {
      setMeetingError(
        'Formato de áudio não suportado. Envie arquivos WebM, MP3, WAV, M4A, OGG, FLAC ou AAC.'
      );
      return;
    }

    if (file.size > 12 * 1024 * 1024) {
      setMeetingError('O arquivo de áudio excede o limite de 12 MB.');
      return;
    }

    setUploadedAudioFile(file);
  };

  const handleTranscribeOfflineUpload = async () => {
    if (!uploadedAudioFile) return;

    if (!privacyConsentChecked) {
      setMeetingError(
        'Confirme o aviso de privacidade antes de processar o arquivo de áudio.'
      );
      return;
    }

    if (settings.transcriptionEngine !== 'gemini_free') {
      setMeetingError(
        `O provedor "${activeEngine.name}" não está configurado no servidor. Selecione "Google Gemini — Cota Gratuita" em Configurações > IA e Transcrição.`
      );
      return;
    }

    setCaptureUiState('transcrevendo_lote');
    setMeetingError(null);
    setMeetingSuccess(null);

    const provider = createTranscriptionProvider(settings.transcriptionEngine);

    try {
      const base64 = await fileToBase64(uploadedAudioFile);
      const mime = inferAudioMime(uploadedAudioFile);
      const result = await provider.transcribeBatchAudio(base64, mime);

      const newSeg: TranscriptionSegment = {
        id: generateSegmentId(),
        speakerLabel: 'Falante não identificado',
        text: result.transcriptionText,
        relativeSeconds: recordingSecondsRef.current,
        relativeTimeLabel: formatStopwatch(recordingSecondsRef.current),
        source: 'nao_ao_vivo',
        createdAt: new Date().toISOString(),
      };

      const nextSegments = [...segmentsRef.current, newSeg];
      syncSegmentsToStateAndMeeting(nextSegments, {
        mode: 'nao_ao_vivo',
        durationSec: selectedMeeting?.durationSeconds ?? recordingSecondsRef.current,
        createIfMissing: true,
      });

      setUploadedAudioFile(null);
      setCaptureUiState('encerrada');
      setActiveTab('transcricao');
      setMeetingSuccess(
        `Áudio processado em modo não ao vivo via ${result.model}. O arquivo não foi armazenado.`
      );
    } catch (err) {
      setCaptureUiState('encerrada');
      setMeetingError(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar o arquivo de áudio no modo não ao vivo.'
      );
    } finally {
      provider.dispose();
    }
  };

  const handleUpdateSegment = (
    segId: string,
    patch: Partial<Pick<TranscriptionSegment, 'speakerLabel' | 'text'>>
  ) => {
    const next = segments.map((s) => (s.id === segId ? { ...s, ...patch } : s));
    syncSegmentsToStateAndMeeting(next);
  };

  const handleDeleteSegment = (segId: string) => {
    const next = segments.filter((s) => s.id !== segId);
    syncSegmentsToStateAndMeeting(next);
    if (editingSegmentId === segId) setEditingSegmentId(null);
  };

  const handleAddManualSegment = () => {
    const seg: TranscriptionSegment = {
      id: generateSegmentId(),
      speakerLabel: 'Falante não identificado',
      text: 'Novo trecho transcrito...',
      relativeSeconds: recordingSeconds,
      relativeTimeLabel: formatStopwatch(recordingSeconds),
      source: 'manual',
      createdAt: new Date().toISOString(),
    };
    const next = [...segments, seg];
    syncSegmentsToStateAndMeeting(next);
    setEditingSegmentId(seg.id);
  };

  const handleClearTranscription = () => {
    setSegments([]);
    setInterimText('');
    setCaptureGaps([]);
    setDraftTranscription('');
    setClearTranscriptConfirm(false);
    if (selectedMeeting) {
      updateMeeting(selectedMeeting.id, {
        segments: [],
        transcriptionText: undefined,
        captureGaps: undefined,
      });
    }
    setMeetingSuccess('Transcrição removida desta reunião.');
  };

  const handleSaveTranscriptOnly = () => {
    setMeetingError(null);
    setMeetingSuccess(null);
    const compiled =
      showPlainTranscriptEditor || segments.length === 0
        ? draftTranscription.trim()
        : formatTranscriptionSegmentsText(segments);

    if (!selectedMeeting) {
      setMeetingError('Salve primeiro os detalhes da reunião no formulário ao lado.');
      return;
    }
    updateMeeting(selectedMeeting.id, {
      segments,
      transcriptionText: compiled || undefined,
      captureGaps: captureGaps.length > 0 ? captureGaps : undefined,
    });
    setMeetingSuccess('Segmentos e texto da transcrição salvos.');
  };

  const handleGenerateMinutes = async () => {
    const compiledSegments =
      segments.length > 0 ? formatTranscriptionSegmentsText(segments) : '';
    const textToAnalyze = (draftTranscription.trim() || compiledSegments).trim();
    setMeetingError(null);
    setMeetingSuccess(null);

    if (textToAnalyze.length < 10 && segments.length === 0) {
      setMeetingError(
        'Capture a transcrição ao vivo, envie um áudio no modo não ao vivo ou informe texto suficiente antes de gerar a ata formal da reunião.'
      );
      return;
    }

    const effectiveDate = meetingDate || getTodayYMD();
    const effectiveStartTime = meetingTime || getNowTimeHHMM();
    const effectiveDuration = Math.max(
      recordingSeconds,
      selectedMeeting?.durationSeconds ?? 0
    );
    const effectiveEndTime =
      meetingEndTime.trim() ||
      computeEndTimeHHMM(effectiveStartTime, effectiveDuration) ||
      undefined;
    const effectiveLocation =
      locationOrModality.trim() || 'Online / Chamada de vídeo';

    setGeneratingMinutes(true);
    try {
      const response = await fetch('/api/meetings/generate-minutes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || selectedMeeting?.title || 'Reunião',
          agenda: agenda.trim(),
          participants,
          meetingDate: effectiveDate,
          meetingTime: effectiveStartTime,
          meetingEndTime: effectiveEndTime,
          durationSeconds: effectiveDuration,
          locationOrModality: effectiveLocation,
          captureGaps,
          segments: segments.map((s) => ({
            id: s.id,
            speakerLabel: s.speakerLabel,
            relativeTimeLabel: s.relativeTimeLabel,
            text: s.text,
          })),
          transcriptionText: textToAnalyze,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        summaryText?: string;
        minutesText?: string;
        formalMinutes?: FormalMinutesData;
        suggestedActionItems?: SuggestedActionItem[];
        model?: string;
        message?: string;
      };

      if (!response.ok || !data.minutesText) {
        setMeetingError(
          data.message || 'Não foi possível gerar a ata da reunião com o Gemini.'
        );
        return;
      }

      const summaryText = data.summaryText?.trim() ?? '';
      const minutesText = data.minutesText.trim();
      const formalMinutes = data.formalMinutes;
      const suggestedItems = Array.isArray(data.suggestedActionItems)
        ? data.suggestedActionItems
        : [];

      setDraftSummary(summaryText);
      setDraftMinutes(minutesText);
      if (effectiveEndTime) setMeetingEndTime(effectiveEndTime);
      setSelectedActionIds(suggestedItems.map((it) => it.id));

      if (selectedMeeting) {
        updateMeeting(selectedMeeting.id, {
          meetingDate: effectiveDate,
          meetingTime: effectiveStartTime,
          meetingEndTime: effectiveEndTime,
          locationOrModality: effectiveLocation,
          segments,
          transcriptionText: textToAnalyze,
          summaryText,
          minutesText,
          formalMinutes,
          suggestedActionItems: suggestedItems,
          reviewStatus: 'pendente_revisao',
        });
      } else {
        const cleanTitle =
          title.trim() || `Reunião ${formatShortDatePtBR(effectiveDate)}`;
        setTitle(cleanTitle);
        createMeeting({
          title: cleanTitle,
          agenda: agenda.trim(),
          participants,
          audioSource,
          reviewStatus: 'pendente_revisao',
          meetingDate: effectiveDate,
          meetingTime: effectiveStartTime,
          meetingEndTime: effectiveEndTime,
          locationOrModality: effectiveLocation,
          durationSeconds: effectiveDuration,
          segments,
          transcriptionText: textToAnalyze,
          summaryText,
          minutesText,
          formalMinutes,
          suggestedActionItems: suggestedItems,
          calendarEventId: newMeetingPrefill?.calendarEventId,
        });
        clearNewMeetingPrefill();
      }

      setActiveTab('ata');
      setMeetingSuccess(
        `Ata formal em 8 seções e ${suggestedItems.length} encaminhamento(s) gerados via ${data.model || 'gemini-4-hydrogen'}. Revise antes de aprovar ou enviar tarefas.`
      );
    } catch {
      setMeetingError(
        'Erro de conexão ao gerar a ata da reunião. Verifique o servidor e tente novamente.'
      );
    } finally {
      setGeneratingMinutes(false);
    }
  };

  const handleSaveSummaryAndMinutes = (approveReview: boolean) => {
    setMeetingError(null);
    setMeetingSuccess(null);

    if (!selectedMeeting) {
      setMeetingError('Salve primeiro a reunião no formulário ao lado.');
      return;
    }

    const approver = approvedByInput.trim() || settings.userName || 'Revisor humano';
    const approvalDate = getTodayYMD();

    let updatedFormal = selectedMeeting.formalMinutes;
    let updatedMinutesText = draftMinutes.trim() || undefined;

    if (approveReview && updatedFormal) {
      updatedFormal = {
        ...updatedFormal,
        camposAprovacao: {
          statusRevisao: 'Revisada e Aprovada',
          aprovadoPor: approver,
          dataAprovacao: approvalDate,
        },
      };
      const compiled = compileFormalMinutesToMarkdown(
        updatedFormal,
        selectedMeeting.suggestedActionItems ?? []
      );
      if (previewMinutesMarkdown || !draftMinutes.trim()) {
        updatedMinutesText = compiled;
        setDraftMinutes(compiled);
      }
    }

    updateMeeting(selectedMeeting.id, {
      summaryText: draftSummary.trim() || undefined,
      minutesText: updatedMinutesText,
      formalMinutes: updatedFormal,
      reviewStatus: approveReview ? 'revisada' : selectedMeeting.reviewStatus,
      approvedBy: approveReview ? approver : selectedMeeting.approvedBy,
      approvedAt: approveReview ? approvalDate : selectedMeeting.approvedAt,
    });

    setMeetingSuccess(
      approveReview
        ? `Revisão humana confirmada por "${approver}": ata aprovada e marcada como Revisada.`
        : 'Edições do resumo e da ata salvas.'
    );
  };

  const handleExportMarkdown = () => {
    if (!selectedMeeting) return;
    const content =
      draftMinutes.trim() ||
      (selectedMeeting.formalMinutes
        ? compileFormalMinutesToMarkdown(
            selectedMeeting.formalMinutes,
            selectedMeeting.suggestedActionItems ?? []
          )
        : '');
    if (!content) return;
    downloadMarkdownMinutes(selectedMeeting, content);
    setMeetingSuccess('Ata exportada em Markdown (.md).');
  };

  const handlePrintPdfMinutes = () => {
    setPreviewMinutesMarkdown(true);
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleExportDocx = async () => {
    if (!selectedMeeting) return;
    setExportingDocx(true);
    setMeetingError(null);
    try {
      await downloadDocxMinutes(
        {
          ...selectedMeeting,
          title: title.trim() || selectedMeeting.title,
          locationOrModality:
            locationOrModality.trim() || selectedMeeting.locationOrModality,
          meetingDate: meetingDate || selectedMeeting.meetingDate,
          meetingTime: meetingTime || selectedMeeting.meetingTime,
          meetingEndTime: meetingEndTime || selectedMeeting.meetingEndTime,
        },
        draftMinutes
      );
      setMeetingSuccess('Ata exportada em formato Word (.docx).');
    } catch {
      setMeetingError('Não foi possível gerar o arquivo DOCX da ata.');
    } finally {
      setExportingDocx(false);
    }
  };

  const toggleActionSelection = (actionId: string) => {
    setSelectedActionIds((prev) =>
      prev.includes(actionId) ? prev.filter((id) => id !== actionId) : [...prev, actionId]
    );
  };

  const createTaskFromActionItem = (
    item: SuggestedActionItem,
    currentTasks: typeof tasks
  ): { taskId?: string; createdNew: boolean } => {
    if (item.confirmedTaskId) {
      return { taskId: item.confirmedTaskId, createdNew: false };
    }
    if (!selectedMeeting) return { createdNew: false };

    const duplicate = findDuplicateTask(currentTasks, {
      title: item.title,
      dueDate: item.dueDate,
      originMeetingId: selectedMeeting.id,
    });

    if (duplicate) {
      return { taskId: duplicate.id, createdNew: false };
    }

    const detailParts: string[] = [];
    if (item.owner) detailParts.push(`Responsável citado: ${item.owner}`);
    if (item.sourceSegmentIds && item.sourceSegmentIds.length > 0) {
      detailParts.push(`Segmentos de origem: ${item.sourceSegmentIds.join(', ')}`);
    }

    const created = createTask({
      title: item.title,
      description: detailParts.length > 0 ? detailParts.join(' · ') : undefined,
      priority: item.priority,
      status: item.status ?? 'pendente',
      dueDate: item.dueDate,
      category: 'Reunião',
      originMeetingId: selectedMeeting.id,
      originMeetingTitle: selectedMeeting.title,
    });

    return { taskId: created.id, createdNew: true };
  };

  const handleConfirmSuggestedAction = (item: SuggestedActionItem) => {
    setMeetingError(null);
    setMeetingSuccess(null);

    if (!selectedMeeting) return;
    if (item.confirmedTaskId) {
      setMeetingError('Esta ação já foi confirmada e convertida em tarefa.');
      return;
    }

    const result = createTaskFromActionItem(item, tasks);
    if (!result.taskId) return;

    const updated = (selectedMeeting.suggestedActionItems ?? []).map((s) =>
      s.id === item.id ? { ...s, confirmedTaskId: result.taskId } : s
    );
    updateMeeting(selectedMeeting.id, { suggestedActionItems: updated });
    setSelectedActionIds((prev) => prev.filter((id) => id !== item.id));

    if (!result.createdNew) {
      setMeetingError(
        `Tarefa duplicada evitada: "${item.title}" já está cadastrada em Minhas Tarefas (${result.taskId}).`
      );
    } else {
      setMeetingSuccess(
        `Tarefa aprovada e enviada para Minhas Tarefas: "${item.title}" (${result.taskId}).`
      );
    }
  };

  const handleConfirmSelectedActionsBatch = () => {
    setMeetingError(null);
    setMeetingSuccess(null);
    if (!selectedMeeting) return;

    const itemsToConfirm = (selectedMeeting.suggestedActionItems ?? []).filter(
      (it) => !it.confirmedTaskId && selectedActionIds.includes(it.id)
    );

    if (itemsToConfirm.length === 0) {
      setMeetingError('Selecione ao menos uma ação pendente para enviar a Minhas Tarefas.');
      return;
    }

    let createdCount = 0;
    let duplicateCount = 0;
    const workingTasks = [...tasks];
    const confirmedMap = new Map<string, string>();

    for (const item of itemsToConfirm) {
      const res = createTaskFromActionItem(item, workingTasks);
      if (res.taskId) {
        confirmedMap.set(item.id, res.taskId);
        if (res.createdNew) {
          createdCount += 1;
          workingTasks.push({
            id: res.taskId,
            title: item.title,
            priority: item.priority,
            status: item.status ?? 'pendente',
            completed: false,
            category: 'Reunião',
            dueDate: item.dueDate,
            originMeetingId: selectedMeeting.id,
            createdAt: new Date().toISOString(),
          });
        } else {
          duplicateCount += 1;
        }
      }
    }

    const updatedItems = (selectedMeeting.suggestedActionItems ?? []).map((it) => {
      const matchedId = confirmedMap.get(it.id);
      return matchedId ? { ...it, confirmedTaskId: matchedId } : it;
    });

    updateMeeting(selectedMeeting.id, { suggestedActionItems: updatedItems });
    setSelectedActionIds([]);

    setMeetingSuccess(
      `${createdCount} tarefa(s) confirmada(s) e enviada(s) para Minhas Tarefas${
        duplicateCount > 0 ? ` (${duplicateCount} duplicada(s) vinculada(s))` : ''
      }.`
    );
  };

  const handleScheduleFollowUpMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    setMeetingError(null);
    setMeetingSuccess(null);
    if (!selectedMeeting || !followUpDate || !followUpTime) return;

    const followUpTitle = `Acompanhamento: ${selectedMeeting.title}`;
    const duplicate = findDuplicateCalendarEvent(events, {
      title: followUpTitle,
      date: followUpDate,
      time: followUpTime,
    });

    if (duplicate) {
      setMeetingError(
        `Já existe um acompanhamento agendado para esta data e horário (${duplicate.id}).`
      );
      return;
    }

    const created = createCalendarEvent({
      title: followUpTitle,
      description: `Reunião de acompanhamento referente à ata "${selectedMeeting.title}".`,
      date: followUpDate,
      time: followUpTime,
      category: 'reuniao',
      status: 'agendado',
      participants: selectedMeeting.participants,
      linkedMeetingId: selectedMeeting.id,
    });

    setMeetingSuccess(
      `Acompanhamento agendado em Minha Agenda para ${formatShortDatePtBR(
        created.date
      )} às ${created.time} (${created.id}).`
    );
  };

  const handleAddActionTask = (e: React.FormEvent) => {
    e.preventDefault();
    setMeetingError(null);
    setMeetingSuccess(null);

    if (!selectedMeeting || !actionTaskTitle.trim()) return;

    const cleanTitle = actionTaskTitle.trim();
    const duplicate = findDuplicateTask(tasks, {
      title: cleanTitle,
      originMeetingId: selectedMeeting.id,
    });

    if (duplicate) {
      setMeetingError(
        `Já existe uma tarefa em aberto com este título vinculada a esta reunião ("${duplicate.title}").`
      );
      return;
    }

    const created = createTask({
      title: cleanTitle,
      priority: 'media',
      category: 'Reunião',
      originMeetingId: selectedMeeting.id,
      originMeetingTitle: selectedMeeting.title,
    });
    setActionTaskTitle('');
    setMeetingSuccess(`Tarefa vinculada adicionada a Minhas Tarefas (${created.id}).`);
  };

  const goToTranscriptionSettings = () => {
    setSettingsTab('ia_transcricao');
    setActiveSection('settings');
  };

  const suggestedItems = selectedMeeting?.suggestedActionItems ?? [];
  const audioLevelLabel =
    audioLevelPercent === 0
      ? captureUiState === 'gravando'
        ? 'Silêncio / aguardando voz'
        : 'Inativo'
      : audioLevelPercent < 25
      ? 'Sinal baixo'
      : audioLevelPercent < 75
      ? 'Áudio captado'
      : 'Sinal alto';

  return (
    <div className="space-y-6">
      {/* Top Integration & Provider Bar */}
      <div
        className={`no-print flex flex-col gap-3 rounded-xl border px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
          isGeminiConfigured
            ? 'border-blue-500/25 bg-blue-950/20'
            : 'border-amber-500/30 bg-amber-950/20'
        }`}
      >
        <div className="flex items-start gap-3">
          {isGeminiConfigured ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          )}
          <div className="text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-slate-100">
              Provedor de transcrição (ITranscriptionProvider): {activeEngine.name}
            </span>{' '}
            · Modo:{' '}
            <span className="text-slate-200">
              {activeEngine.id === 'gemini_free'
                ? 'gemini-3.5-transcribe-live via WebSocket (Cota Gratuita) com fallback não ao vivo'
                : `${activeEngine.provider} (não configurado no servidor)`}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={goToTranscriptionSettings}
          className="inline-flex min-h-[36px] items-center rounded-lg border border-white/[0.1] bg-[#101726] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#172136] whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          Configurações &gt; IA e Transcrição
        </button>
      </div>

      {/* Feedback Alerts */}
      {meetingError ? (
        <div
          role="alert"
          className="no-print flex flex-col gap-3 rounded-xl border border-red-500/35 bg-red-950/25 px-4 py-3.5 text-xs text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span className="flex-1 leading-relaxed">{meetingError}</span>
            <button
              type="button"
              onClick={() => setMeetingError(null)}
              aria-label="Fechar aviso"
              className="text-red-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {showIframeMediaHelp || showOfflineUploadFallback ? (
            <div className="flex flex-wrap items-center gap-2 pl-6">
              {showIframeMediaHelp ? (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-400/40 bg-blue-600/20 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-600/30"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Abrir em aba HTTPS própria para autorizar mídia</span>
                </a>
              ) : null}

              {showOfflineUploadFallback ? (
                <button
                  type="button"
                  onClick={() => {
                    setAudioSource('arquivo');
                    setShowOfflineUploadFallback(true);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/[0.15] bg-[#131926] px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#1B2336]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Usar upload de áudio (modo não ao vivo)</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {meetingSuccess ? (
        <div
          role="status"
          className="no-print flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span className="flex-1">{meetingSuccess}</span>
          <button
            type="button"
            onClick={() => setMeetingSuccess(null)}
            aria-label="Fechar notificação"
            className="text-emerald-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Main Responsive Split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Left: Metadados, Data/Horário, Local, Participantes e Fonte de Áudio */}
        <section className="no-print xl:col-span-5 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {selectedMeeting ? 'Detalhes da reunião' : 'Nova reunião'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {selectedMeeting
                  ? `Registro ${selectedMeeting.id} · ${formatShortDatePtBR(
                      selectedMeeting.meetingDate || selectedMeeting.createdAt
                    )}`
                  : 'Título, objetivo, participantes, data e fonte de áudio'}
              </p>
            </div>
            {selectedMeeting ? (
              <button
                type="button"
                onClick={handleResetToNewDraft}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131926] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1A2334] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nova</span>
              </button>
            ) : null}
          </div>

          <form onSubmit={handleSaveMeeting} className="space-y-4">
            <div>
              <label htmlFor="mtg-title" className="block text-xs font-medium text-slate-300">
                Título da reunião *
              </label>
              <input
                id="mtg-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Reunião fictícia de planejamento da aula"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mtg-agenda" className="block text-xs font-medium text-slate-300">
                Objetivo e pauta da reunião
              </label>
              <textarea
                id="mtg-agenda"
                rows={3}
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder="Descreva o objetivo principal e os tópicos esperados..."
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="mtg-date" className="block text-xs font-medium text-slate-300">
                  Data
                </label>
                <input
                  id="mtg-date"
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="mtg-location" className="block text-xs font-medium text-slate-300">
                  Local ou modalidade
                </label>
                <input
                  id="mtg-location"
                  type="text"
                  value={locationOrModality}
                  onChange={(e) => setLocationOrModality(e.target.value)}
                  placeholder="Ex: Online, Google Meet, Sala 3..."
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="mtg-time" className="block text-xs font-medium text-slate-300">
                  Horário inicial
                </label>
                <input
                  id="mtg-time"
                  type="time"
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="mtg-endtime" className="block text-xs font-medium text-slate-300">
                  Horário final
                </label>
                <input
                  id="mtg-endtime"
                  type="time"
                  value={meetingEndTime}
                  onChange={(e) => setMeetingEndTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <span className="block text-xs font-medium text-slate-300">Duração</span>
                <div className="mt-1.5 flex h-[34px] items-center rounded-lg border border-white/[0.08] bg-[#080B12] px-3 font-mono-tabular text-xs text-slate-200">
                  {formatStopwatch(
                    isLiveSessionRunning
                      ? recordingSeconds
                      : selectedMeeting?.durationSeconds ?? recordingSeconds
                  )}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="mtg-participants" className="block text-xs font-medium text-slate-300">
                Participantes (lista informada manualmente)
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="mtg-participants"
                  type="text"
                  value={participantInput}
                  onChange={(e) => setParticipantInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddParticipant();
                    }
                  }}
                  placeholder="Nome fictício + Enter (ou vírgula)"
                  className="flex-1 rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddParticipant}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-white/[0.1] bg-[#131926] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1A2334] whitespace-nowrap shrink-0"
                >
                  Adicionar
                </button>
              </div>

              {participants.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  Nenhum participante informado. Os nomes nunca são atribuídos automaticamente às vozes transcritas.
                </p>
              ) : (
                <ul className="mt-2.5 flex flex-wrap gap-2">
                  {participants.map((person) => (
                    <li
                      key={person}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#131926] px-2.5 py-1 text-xs text-slate-200"
                    >
                      <Users className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      <span>{person}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveParticipant(person)}
                        aria-label={`Remover participante ${person}`}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-300">
                Fonte de áudio
              </span>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {AUDIO_SOURCES.map((src) => {
                  const Icon = src.icon;
                  const isSelected = audioSource === src.id;
                  const incompatibleDisplay =
                    (src.id === 'sistema' || src.id === 'misto') && !supportsDisplayCapture;
                  const incompatibleMic =
                    (src.id === 'microfone' || src.id === 'misto') && !supportsMicCapture;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      disabled={isLiveSessionRunning}
                      onClick={() => {
                        setAudioSource(src.id);
                        if (src.id === 'arquivo') {
                          setShowOfflineUploadFallback(true);
                        }
                      }}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-60 ${
                        isSelected
                          ? 'border-blue-500/60 bg-blue-600/15 text-slate-100'
                          : 'border-white/[0.08] bg-[#080B12] text-slate-400 hover:border-white/[0.15] hover:text-slate-200'
                      }`}
                    >
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isSelected ? 'text-blue-400' : 'text-slate-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium truncate">{src.label}</span>
                        <span className="mt-0.5 block text-[11px] text-slate-500 leading-snug">
                          {incompatibleDisplay || incompatibleMic
                            ? 'Indisponível neste navegador'
                            : src.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {!selectedMeeting ? (
              <div>
                <label htmlFor="mtg-status" className="block text-xs font-medium text-slate-300">
                  Status inicial da ata
                </label>
                <select
                  id="mtg-status"
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as MeetingReviewStatus)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="pendente_revisao">Pendente de revisão</option>
                  <option value="rascunho">Rascunho</option>
                  <option value="revisada">Revisada</option>
                </select>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#080B12] px-4 py-3">
                <div>
                  <span className="block text-xs text-slate-400">Status de revisão da ata</span>
                  <span
                    className={`mt-0.5 block text-sm font-medium ${
                      selectedMeeting.reviewStatus === 'revisada'
                        ? 'text-emerald-400'
                        : selectedMeeting.reviewStatus === 'pendente_revisao'
                        ? 'text-amber-300'
                        : 'text-slate-200'
                    }`}
                  >
                    {REVIEW_STATUS_LABELS[selectedMeeting.reviewStatus]}
                  </span>
                </div>
                <select
                  aria-label="Alterar status de revisão"
                  value={selectedMeeting.reviewStatus}
                  onChange={(e) =>
                    updateMeetingStatus(
                      selectedMeeting.id,
                      e.target.value as MeetingReviewStatus
                    )
                  }
                  className="rounded-lg border border-white/[0.1] bg-[#121826] px-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="rascunho">Rascunho</option>
                  <option value="pendente_revisao">Pendente de revisão</option>
                  <option value="revisada">Revisada</option>
                </select>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              {selectedMeeting ? (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Salvar alterações da reunião</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Salvar reunião no histórico</span>
                </>
              )}
            </button>
          </form>
        </section>

        {/* Right: Privacy Notice, Real-time Capture Controls, Live Level Meter, Live & Final Transcription, Minutes & Tasks */}
        <section className="xl:col-span-7 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
          {/* Mandatory Privacy & Consent Notice Before Capture */}
          <div className="no-print rounded-xl border border-blue-500/25 bg-[#080C15] p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
              <div className="text-xs leading-relaxed text-slate-300">
                <span className="font-semibold text-slate-100">
                  Aviso de Privacidade e Consentimento (Sem gravação em segundo plano)
                </span>
                <p className="mt-1 text-slate-400">
                  A captura só inicia após seu clique explícito. O áudio bruto não é salvo por padrão, nenhuma imagem ou vídeo da tela é transmitido, e durante exercícios em aula utilize apenas dados fictícios.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer select-none pl-0.5">
              <input
                type="checkbox"
                checked={privacyConsentChecked}
                disabled={isLiveSessionRunning}
                onChange={(e) => setPrivacyConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#0D111A] text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs text-slate-200">
                Confirmo que os participantes foram informados e autorizaram a captura e transcrição de áudio para este exercício/reunião.
              </span>
            </label>
          </div>

          {/* Active Capture Indicator, Stopwatch, Audio Level Meter & Controls */}
          <div className="no-print space-y-4 border-b border-white/[0.06] pb-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3" aria-live="polite">
                  <span className="font-mono-tabular text-2xl font-semibold tracking-tight text-slate-50">
                    {formatStopwatch(
                      isLiveSessionRunning
                        ? recordingSeconds
                        : selectedMeeting?.durationSeconds ?? recordingSeconds
                    )}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      captureUiState === 'gravando'
                        ? 'text-red-400'
                        : captureUiState === 'conectando' ||
                          captureUiState === 'finalizando' ||
                          captureUiState === 'transcrevendo_lote'
                        ? 'text-blue-400'
                        : captureUiState === 'pausada'
                        ? 'text-amber-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {captureUiState === 'gravando' ? (
                      <span
                        className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse"
                        aria-hidden="true"
                      />
                    ) : captureUiState === 'conectando' ||
                      captureUiState === 'finalizando' ||
                      captureUiState === 'transcrevendo_lote' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Radio className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    )}
                    <span>
                      {captureUiState === 'inativa'
                        ? 'Captura inativa'
                        : captureUiState === 'conectando'
                        ? 'Conectando WebSocket Gemini Live...'
                        : captureUiState === 'gravando'
                        ? `Captura ativa ao vivo (${liveModelActive || 'gemini-3.5-transcribe-live'})`
                        : captureUiState === 'pausada'
                        ? 'Captura pausada (envio interrompido)'
                        : captureUiState === 'finalizando'
                        ? 'Finalizando fluxo e aguardando segmentos finais...'
                        : captureUiState === 'transcrevendo_lote'
                        ? 'Processando arquivo (modo não ao vivo)...'
                        : 'Sessão encerrada · mídia liberada'}
                    </span>
                  </span>
                </div>

                <p className="text-xs text-slate-400">
                  Fonte: {AUDIO_SOURCE_LABELS[audioSource]} · Motor: {activeEngine.name}
                </p>
              </div>

              {/* Explicit Iniciar, Pausar, Retomar, Encerrar Controls */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={
                    isLiveSessionRunning ||
                    captureUiState === 'transcrevendo_lote' ||
                    audioSource === 'arquivo'
                  }
                  onClick={() => void handleStartLiveCapture()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Iniciar</span>
                </button>

                <button
                  type="button"
                  disabled={captureUiState !== 'gravando'}
                  onClick={handlePauseCapture}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131926] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1B2336] disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pausar</span>
                </button>

                <button
                  type="button"
                  disabled={captureUiState !== 'pausada'}
                  onClick={handleResumeCapture}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-950/30 px-3.5 py-2 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-950/50 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retomar</span>
                </button>

                <button
                  type="button"
                  disabled={!isLiveSessionRunning || captureUiState === 'finalizando'}
                  onClick={() => void handleEndCapture()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131926] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-red-500/40 hover:text-red-300 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Encerrar</span>
                </button>
              </div>
            </div>

            {/* Real Audio Level Meter */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>Nível real de áudio (RMS 16 kHz)</span>
                </span>
                <span className="font-mono-tabular text-slate-300">
                  {audioLevelPercent}% · {audioLevelLabel}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Nível real do áudio captado"
                aria-valuenow={audioLevelPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full overflow-hidden rounded-full bg-[#080B12] border border-white/[0.06]"
              >
                <div
                  className={`h-full transition-all duration-100 ${
                    audioLevelPercent > 80
                      ? 'bg-amber-400'
                      : audioLevelPercent > 0
                      ? 'bg-gradient-to-r from-blue-500 to-violet-500'
                      : 'bg-slate-700'
                  }`}
                  style={{ width: `${audioLevelPercent}%` }}
                />
              </div>
            </div>

            {/* Non-Live Fallback Upload Panel (Explicitly labeled as Modo não ao vivo) */}
            {audioSource === 'arquivo' || showOfflineUploadFallback ? (
              <div className="rounded-lg border border-white/[0.08] bg-[#080B12] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-200">
                      Modo não ao vivo — Upload de áudio para processamento posterior
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Utilize quando o ambiente restringir microfone/aba ou quando o modelo de streaming ao vivo estiver indisponível. O arquivo é descartado após a transcrição.
                    </p>
                  </div>
                  <input
                    ref={audioFileInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac,.aac"
                    onChange={handleAudioFileSelected}
                    className="hidden"
                    aria-label="Selecionar arquivo de áudio no modo não ao vivo"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={captureUiState === 'transcrevendo_lote'}
                      onClick={() => audioFileInputRef.current?.click()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131926] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1B2336] disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Selecionar arquivo</span>
                    </button>
                    {uploadedAudioFile ? (
                      <button
                        type="button"
                        disabled={captureUiState === 'transcrevendo_lote'}
                        onClick={() => void handleTranscribeOfflineUpload()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                      >
                        {captureUiState === 'transcrevendo_lote' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Transcrever não ao vivo ({uploadedAudioFile.name.slice(0, 18)})</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Content Tabs */}
          <div
            role="tablist"
            aria-label="Seções da reunião"
            className="no-print flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.06] bg-[#080B12] p-1"
          >
            {(
              [
                { id: 'transcricao', label: 'Transcrição', icon: FileAudio2 },
                { id: 'resumo', label: 'Resumo', icon: Sparkles },
                { id: 'ata', label: 'Ata', icon: FileText },
                { id: 'plano_acao', label: 'Plano de Ação', icon: ListChecks },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Panels */}
          <div className="min-h-[320px]">
            {activeTab === 'transcricao' ? (
              <div className="space-y-4">
                {/* Temporary Partial Live Results Area */}
                <div className="rounded-lg border border-dashed border-blue-500/35 bg-blue-950/15 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-blue-300">
                      Resultados parciais (área temporária em tempo real)
                    </span>
                    <span className="font-mono-tabular text-slate-400">
                      {isLiveSessionRunning ? formatStopwatch(recordingSeconds) : 'Aguardando'}
                    </span>
                  </div>
                  <p className="text-sm italic leading-relaxed text-slate-200 min-h-[24px]">
                    {interimText
                      ? interimText
                      : captureUiState === 'gravando'
                      ? 'Ouvindo áudio ao vivo... os resultados parciais aparecerão aqui antes da consolidação final.'
                      : 'Nenhum resultado parcial em andamento.'}
                  </p>
                </div>

                {/* Explicit Transcription Gaps Notice (never hide gaps) */}
                {captureGaps.length > 0 ? (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 space-y-1">
                    <p className="text-xs font-semibold text-amber-300">
                      Lacunas registradas durante a captura ({captureGaps.length})
                    </p>
                    <ul className="space-y-0.5 text-[11px] text-amber-200/90 font-mono-tabular">
                      {captureGaps.map((g, i) => (
                        <li key={i}>{g}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* Persisted Final Segments Header & Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200">
                      Segmentos finais persistidos ({segments.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Identificador único, horário relativo da captura e rótulo editável do falante.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPlainTranscriptEditor((v) => !v)}
                      className="rounded-md border border-white/[0.1] bg-[#131926] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#1B2336]"
                    >
                      {showPlainTranscriptEditor ? 'Ver por segmentos' : 'Texto completo / colar'}
                    </button>
                    <button
                      type="button"
                      onClick={handleAddManualSegment}
                      className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#131926] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#1B2336]"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      <span>Segmento manual</span>
                    </button>
                    {(segments.length > 0 || draftTranscription.trim()) && (
                      clearTranscriptConfirm ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setClearTranscriptConfirm(false)}
                            className="rounded-md border border-white/[0.1] bg-[#131926] px-2 py-1 text-[11px] text-slate-300"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={handleClearTranscription}
                            className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-500"
                          >
                            Confirmar limpeza
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setClearTranscriptConfirm(true)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-950/20 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Limpar transcrição</span>
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Segments List or Plain Transcript Textarea */}
                {showPlainTranscriptEditor || (segments.length === 0 && draftTranscription.trim()) ? (
                  <textarea
                    id="mtg-transcript"
                    rows={8}
                    value={draftTranscription}
                    onChange={(e) => setDraftTranscription(e.target.value)}
                    placeholder="Inicie a captura ao vivo, envie um áudio no modo não ao vivo ou cole aqui uma transcrição para gerar resumo e ata..."
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3.5 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                ) : segments.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/[0.1] bg-[#080B12] px-5 py-8 text-center space-y-2">
                    <p className="text-xs text-slate-300 font-medium">
                      Nenhum segmento final transcrito até o momento.
                    </p>
                    <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                      Aceite o aviso de privacidade e clique em Iniciar para transcrever ao vivo, envie um arquivo no modo não ao vivo ou adicione texto manualmente.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#080B12] max-h-[360px] overflow-y-auto">
                    {segments.map((seg) => {
                      const isEditing = editingSegmentId === seg.id;
                      return (
                        <li key={seg.id} className="p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex flex-wrap items-center gap-2 text-slate-400">
                              <span className="font-mono-tabular text-blue-300">
                                [{seg.relativeTimeLabel}]
                              </span>
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={seg.speakerLabel}
                                  onChange={(e) =>
                                    handleUpdateSegment(seg.id, {
                                      speakerLabel: e.target.value,
                                    })
                                  }
                                  aria-label="Editar rótulo do falante"
                                  placeholder="Ex: Falante 1 ou nome manual"
                                  className="rounded border border-white/[0.15] bg-[#121826] px-2 py-0.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                                />
                              ) : (
                                <span className="font-semibold text-slate-200">
                                  {seg.speakerLabel}
                                </span>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>
                                {seg.source === 'ao_vivo'
                                  ? 'Ao vivo'
                                  : seg.source === 'nao_ao_vivo'
                                  ? 'Modo não ao vivo'
                                  : 'Manual'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular text-slate-500">{seg.id}</span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingSegmentId(isEditing ? null : seg.id)
                                }
                                aria-label={
                                  isEditing
                                    ? 'Concluir edição do segmento'
                                    : 'Editar segmento'
                                }
                                className="inline-flex items-center gap-1 rounded border border-white/[0.08] bg-[#121826] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                <span>{isEditing ? 'Concluir' : 'Editar'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSegment(seg.id)}
                                aria-label="Excluir segmento"
                                className="inline-flex items-center rounded border border-white/[0.08] bg-[#121826] p-1 text-slate-400 hover:border-red-500/40 hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                value={seg.text}
                                onChange={(e) =>
                                  handleUpdateSegment(seg.id, { text: e.target.value })
                                }
                                aria-label="Editar texto do segmento"
                                className="w-full rounded-md border border-white/[0.15] bg-[#121826] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                              />
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                                <span>Atalhos de falante:</span>
                                {['Falante não identificado', 'Falante 1', 'Falante 2', ...participants].map(
                                  (labelOption) => (
                                    <button
                                      key={labelOption}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateSegment(seg.id, {
                                          speakerLabel: labelOption,
                                        })
                                      }
                                      className="rounded border border-white/[0.08] bg-[#131926] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                                    >
                                      {labelOption}
                                    </button>
                                  )
                                )}
                              </div>
                            </div>
                          ) : (
                            <p className="text-sm leading-relaxed text-slate-100">
                              {seg.text}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {selectedMeeting ? (
                    <button
                      type="button"
                      onClick={handleSaveTranscriptOnly}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131926] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1A2334]"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Salvar segmentos</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Segmentos finais são vinculados automaticamente ao histórico quando a transcrição recebe conteúdo.
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={
                      generatingMinutes ||
                      (draftTranscription.trim().length < 10 &&
                        formatTranscriptionSegmentsText(segments).length < 10)
                    }
                    onClick={() => void handleGenerateMinutes()}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-45"
                  >
                    {generatingMinutes ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Gerando ata formal com Gemini...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Gerar Ata da Reunião</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : null}

            {activeTab === 'resumo' ? (
              !draftSummary && !selectedMeeting?.summaryText ? (
                <EmptyState
                  icon={Sparkles}
                  title="Resumo executivo ainda não gerado"
                  description="Capture a transcrição ao vivo ou via upload não ao vivo e clique em 'Gerar Ata da Reunião' para o Gemini estruturar os pontos sem inventar fatos."
                  actionLabel="Ir para Transcrição"
                  onAction={() => setActiveTab('transcricao')}
                />
              ) : (
                <div className="space-y-4">
                  <label htmlFor="mtg-summary" className="block text-xs font-medium text-slate-300">
                    Resumo executivo (editável para revisão humana)
                  </label>
                  <textarea
                    id="mtg-summary"
                    rows={8}
                    value={draftSummary}
                    onChange={(e) => setDraftSummary(e.target.value)}
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3.5 py-3 text-sm leading-relaxed text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                  {selectedMeeting ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleGenerateMinutes()}
                        disabled={generatingMinutes}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131926] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1A2334]"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Gerar Ata da Reunião</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveSummaryAndMinutes(false)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Salvar resumo</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            ) : null}

            {activeTab === 'ata' ? (
              !draftMinutes && !selectedMeeting?.minutesText ? (
                <EmptyState
                  icon={FileText}
                  title="Minuta da ata ainda não gerada"
                  description="Após capturar ou inserir a transcrição, clique em 'Gerar Ata da Reunião' para estruturar as 8 seções formais com referências aos segmentos."
                  actionLabel="Gerar Ata da Reunião"
                  onAction={() => {
                    if (
                      draftTranscription.trim().length >= 10 ||
                      formatTranscriptionSegmentsText(segments).length >= 10
                    ) {
                      void handleGenerateMinutes();
                    } else {
                      setActiveTab('transcricao');
                    }
                  }}
                />
              ) : (
                <div className="space-y-4">
                  <div className="no-print flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300">
                      Ata formal da reunião (8 seções · revisão humana obrigatória)
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedMeeting ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleExportMarkdown}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#131926] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#1B2336]"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Exportar .md</span>
                          </button>
                          <button
                            type="button"
                            onClick={handlePrintPdfMinutes}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#131926] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#1B2336]"
                          >
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Imprimir / PDF</span>
                          </button>
                          <button
                            type="button"
                            disabled={exportingDocx}
                            onClick={() => void handleExportDocx()}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-blue-500/35 bg-blue-950/30 px-2.5 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-950/50 disabled:opacity-50"
                          >
                            {exportingDocx ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Exportar .docx</span>
                          </button>
                        </div>
                      ) : null}

                      <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#080B12] p-1">
                        <button
                          type="button"
                          onClick={() => setPreviewMinutesMarkdown(true)}
                          className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                            previewMinutesMarkdown
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Visualizar
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMinutesMarkdown(false)}
                          className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                            !previewMinutesMarkdown
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Editar texto
                        </button>
                      </div>
                    </div>
                  </div>

                  {selectedMeeting?.formalMinutes &&
                  selectedMeeting.formalMinutes.lacunasSinalizadas.length > 0 ? (
                    <div className="no-print rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 space-y-1">
                      <p className="text-xs font-semibold text-amber-300">
                        Lacunas ou trechos incompletos sinalizados na ata
                      </p>
                      <ul className="space-y-0.5 text-[11px] text-amber-200/90">
                        {selectedMeeting.formalMinutes.lacunasSinalizadas.map((g, idx) => (
                          <li key={idx}>• {g}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {previewMinutesMarkdown ? (
                    <div className="print-minutes-only rounded-lg border border-white/[0.08] bg-[#080B12] p-5">
                      <MarkdownMessage content={draftMinutes} />
                    </div>
                  ) : (
                    <textarea
                      aria-label="Editar minuta da ata"
                      rows={14}
                      value={draftMinutes}
                      onChange={(e) => setDraftMinutes(e.target.value)}
                      className="no-print w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3.5 py-3 font-mono text-xs leading-relaxed text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  )}

                  {selectedMeeting ? (
                    <div className="no-print space-y-3 rounded-lg border border-white/[0.08] bg-[#080B12] p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="text-xs space-y-0.5">
                          <div>
                            <span className="text-slate-400">Status atual: </span>
                            <span
                              className={`font-semibold ${
                                selectedMeeting.reviewStatus === 'revisada'
                                  ? 'text-emerald-400'
                                  : selectedMeeting.reviewStatus === 'pendente_revisao'
                                  ? 'text-amber-300'
                                  : 'text-slate-200'
                              }`}
                            >
                              {REVIEW_STATUS_LABELS[selectedMeeting.reviewStatus]}
                            </span>
                          </div>
                          {selectedMeeting.approvedBy ? (
                            <p className="text-[11px] text-slate-400">
                              Aprovada por <span className="text-slate-200">{selectedMeeting.approvedBy}</span>
                              {selectedMeeting.approvedAt
                                ? ` em ${formatShortDatePtBR(selectedMeeting.approvedAt)}`
                                : ''}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={approvedByInput}
                            onChange={(e) => setApprovedByInput(e.target.value)}
                            placeholder="Nome do aprovador..."
                            aria-label="Nome do responsável pela aprovação da ata"
                            className="w-44 rounded-lg border border-white/[0.1] bg-[#131926] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveSummaryAndMinutes(false)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#131926] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1A2334]"
                          >
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Salvar rascunho</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSaveSummaryAndMinutes(true)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                          >
                            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {selectedMeeting.reviewStatus === 'revisada'
                                ? 'Atualizar aprovação'
                                : 'Revisar e Aprovar Ata'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            ) : null}

            {activeTab === 'plano_acao' ? (
              <div className="no-print space-y-5">
                {!selectedMeeting ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="Selecione ou salve uma reunião"
                    description="Para revisar e aprovar encaminhamentos antes de enviá-los a Minhas Tarefas ou agendar acompanhamento, salve ou selecione uma reunião."
                  />
                ) : (
                  <>
                    {suggestedItems.length > 0 ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-semibold text-violet-300">
                              Pré-visualização do Plano de Ação (aprovação humana obrigatória)
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              Confira tarefa, responsável, prazo, status e IDs dos segmentos de evidência antes de criar tarefas.
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {suggestedItems.filter((i) => i.confirmedTaskId).length}/
                              {suggestedItems.length} confirmada(s)
                            </span>
                            {suggestedItems.some((i) => !i.confirmedTaskId) ? (
                              <button
                                type="button"
                                onClick={handleConfirmSelectedActionsBatch}
                                disabled={selectedActionIds.length === 0}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-gradient-to-r from-blue-600 to-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:opacity-95 disabled:opacity-45 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  Aprovar selecionadas ({selectedActionIds.length})
                                </span>
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <ul className="divide-y divide-white/[0.06] rounded-lg border border-violet-500/25 bg-[#080B12]">
                          {suggestedItems.map((item) => {
                            const isConfirmed = Boolean(item.confirmedTaskId);
                            const isChecked = selectedActionIds.includes(item.id);
                            return (
                              <li
                                key={item.id}
                                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="flex items-start gap-3 min-w-0">
                                  {!isConfirmed ? (
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => toggleActionSelection(item.id)}
                                      aria-label={`Selecionar ação ${item.title}`}
                                      className="mt-1 h-4 w-4 rounded border-white/20 bg-[#0D111A] text-blue-600 focus:ring-blue-500 shrink-0"
                                    />
                                  ) : null}
                                  <div className="min-w-0 space-y-1">
                                    <p className="text-sm font-medium text-slate-100">
                                      {item.title}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                                      <span>
                                        Responsável: <strong className="text-slate-200">{item.owner || 'a definir'}</strong>
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>
                                        Prazo:{' '}
                                        <strong className="text-slate-200">
                                          {item.dueDate
                                            ? formatShortDatePtBR(item.dueDate)
                                            : 'a definir'}
                                        </strong>
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>
                                        Status: {TASK_STATUS_LABELS[item.status ?? 'pendente']}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>Prioridade {TASK_PRIORITY_LABELS[item.priority]}</span>
                                      {item.sourceSegmentIds && item.sourceSegmentIds.length > 0 ? (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono-tabular text-blue-300">
                                            Segmentos: {item.sourceSegmentIds.join(', ')}
                                          </span>
                                        </>
                                      ) : null}
                                    </div>
                                  </div>
                                </div>
                                {isConfirmed ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Confirmada ({item.confirmedTaskId})</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmSuggestedAction(item)}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 whitespace-nowrap shrink-0 self-start sm:self-center"
                                  >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Aprovar item</span>
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}

                    {/* Optional Follow-up Calendar Event with Explicit Confirmation */}
                    <form
                      onSubmit={handleScheduleFollowUpMeeting}
                      className="rounded-lg border border-white/[0.08] bg-[#080B12] p-4 space-y-3"
                    >
                      <div className="flex items-center gap-2">
                        <CalendarPlus className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
                        <div>
                          <p className="text-xs font-semibold text-slate-200">
                            Agendar acompanhamento na Minha Agenda (opcional)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Somente cria compromisso após seu clique explícito de confirmação.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label htmlFor="mtg-followup-date" className="block text-[11px] text-slate-400">
                            Data do acompanhamento
                          </label>
                          <input
                            id="mtg-followup-date"
                            type="date"
                            value={followUpDate}
                            onChange={(e) => setFollowUpDate(e.target.value)}
                            className="mt-1 rounded-lg border border-white/[0.1] bg-[#131926] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label htmlFor="mtg-followup-time" className="block text-[11px] text-slate-400">
                            Horário
                          </label>
                          <input
                            id="mtg-followup-time"
                            type="time"
                            value={followUpTime}
                            onChange={(e) => setFollowUpTime(e.target.value)}
                            className="mt-1 rounded-lg border border-white/[0.1] bg-[#131926] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-600/30"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Confirmar agendamento na Agenda</span>
                        </button>
                      </div>
                    </form>

                    <form onSubmit={handleAddActionTask} className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={actionTaskTitle}
                        onChange={(e) => setActionTaskTitle(e.target.value)}
                        placeholder={`Adicionar tarefa manual originada de "${selectedMeeting.title}"...`}
                        aria-label="Nova tarefa do plano de ação"
                        className="flex-1 rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!actionTaskTitle.trim()}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Adicionar ação</span>
                      </button>
                    </form>

                    {meetingActionTasks.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-white/[0.1] bg-[#080B12] px-5 py-7 text-center text-xs text-slate-400">
                        Nenhuma tarefa confirmada para esta reunião ainda. Aprove uma sugestão acima ou adicione uma ação para integrá-la a Minhas Tarefas e ao Dashboard.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-300">
                            Tarefas confirmadas em Minhas Tarefas ({meetingActionTasks.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveSection('tasks')}
                            className="text-blue-400 hover:text-blue-300 font-medium"
                          >
                            Ver em Minhas Tarefas
                          </button>
                        </div>
                        <ul className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#080B12]">
                          {meetingActionTasks.map((t) => (
                            <li
                              key={t.id}
                              className="flex items-center justify-between gap-3 px-4 py-3"
                            >
                              <button
                                type="button"
                                onClick={() => toggleTask(t.id)}
                                className="flex items-center gap-3 text-left min-w-0"
                              >
                                <CheckCircle2
                                  className={`h-4 w-4 shrink-0 ${
                                    t.completed ? 'text-emerald-400' : 'text-slate-500'
                                  }`}
                                />
                                <span
                                  className={`truncate text-sm ${
                                    t.completed ? 'line-through text-slate-500' : 'text-slate-100'
                                  }`}
                                >
                                  {t.title}
                                </span>
                              </button>
                              <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                                {t.completed ? 'Concluída' : 'Pendente'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {/* Bottom Section: Histórico de Reuniões e Atas */}
      <section className="no-print rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/[0.06] pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Histórico de reuniões e atas
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {meetings.length} reunião(ões) registrada(s) ·{' '}
              {meetings.filter((m) => m.reviewStatus === 'pendente_revisao').length} pendente(s) de revisão
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar reunião, segmento ou ata..."
                aria-label="Buscar no histórico de reuniões"
                className="w-full sm:w-60 rounded-lg border border-white/[0.1] bg-[#080B12] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.06] bg-[#080B12] p-1">
              {(
                [
                  { id: 'todas', label: 'Todas' },
                  { id: 'pendente_revisao', label: 'Pendentes' },
                  { id: 'revisada', label: 'Revisadas' },
                  { id: 'rascunho', label: 'Rascunhos' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setHistoryFilter(item.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    historyFilter === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="Nenhuma reunião no histórico"
            description="Cadastre sua primeira reunião ao lado ou inicie uma captura ao vivo para acompanhar transcrições em tempo real, minutas de ata e planos de ação."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 pr-4">Reunião</th>
                  <th className="py-3 px-4">Fonte de áudio</th>
                  <th className="py-3 px-4">Data / Horário</th>
                  <th className="py-3 px-4">Duração</th>
                  <th className="py-3 px-4">Status da ata</th>
                  <th className="py-3 pl-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredHistory.map((m) => {
                  const isCurrent = selectedMeeting?.id === m.id;
                  const isConfirming = confirmDeleteId === m.id;
                  return (
                    <tr
                      key={m.id}
                      className={`transition-colors ${
                        isCurrent ? 'bg-blue-600/10' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <td className="py-3.5 pr-4">
                        <button
                          type="button"
                          onClick={() => setActiveMeetingId(m.id)}
                          className="text-left font-medium text-slate-100 hover:text-blue-300"
                        >
                          {m.title}
                        </button>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {m.participants.length} participante(s)
                          {m.segments && m.segments.length > 0
                            ? ` · ${m.segments.length} segmento(s)`
                            : ''}
                          {m.minutesText ? ' · Ata gerada' : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {AUDIO_SOURCE_LABELS[m.audioSource]}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {formatShortDatePtBR(m.meetingDate || m.createdAt)}
                        {m.meetingTime ? ` · ${m.meetingTime}` : ''}
                      </td>
                      <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-400 whitespace-nowrap">
                        {formatStopwatch(m.durationSeconds)}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            m.reviewStatus === 'revisada'
                              ? 'text-emerald-400'
                              : m.reviewStatus === 'pendente_revisao'
                              ? 'text-amber-400'
                              : 'text-slate-400'
                          }
                        >
                          {REVIEW_STATUS_LABELS[m.reviewStatus]}
                        </span>
                      </td>
                      <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-md border border-white/[0.1] bg-[#121826] px-2 py-1 text-[11px] text-slate-200 hover:text-white"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                deleteMeeting(m.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-500"
                            >
                              Confirmar exclusão
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveMeetingId(m.id)}
                              className="rounded-md border border-white/[0.08] bg-[#121826] px-2.5 py-1 text-xs text-slate-200 hover:bg-[#192234]"
                            >
                              Abrir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(m.id)}
                              aria-label={`Excluir reunião ${m.title}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-[#121826] text-slate-400 hover:border-red-500/40 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
