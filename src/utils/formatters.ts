import {
  CalendarEventCategory,
  CalendarEventStatus,
  ExpenseCategory,
  MeetingAudioSource,
  MeetingReviewStatus,
  MemoryCategory,
  PaymentMethod,
  TaskPriority,
  TaskStatus,
  TranscriptionEngineOption,
} from '../types/app';

export const APP_TIMEZONE = 'America/Sao_Paulo';

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'Alimentação',
  'Transporte',
  'Moradia',
  'Lazer',
  'Estudos',
  'Outros',
] as const;

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'Pix',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
  'Transferência / Boleto',
  'Outros',
] as const;

export const MEMORY_CATEGORIES: readonly MemoryCategory[] = [
  'preferencias',
  'objetivos',
  'estudos',
  'trabalho',
  'anotacoes_pessoais',
] as const;

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preferencias: 'Preferências',
  objetivos: 'Objetivos',
  estudos: 'Estudos',
  trabalho: 'Trabalho',
  anotacoes_pessoais: 'Anotações pessoais',
};

export function normalizeMemoryCategory(raw: unknown): MemoryCategory | null {
  if (typeof raw !== 'string') return null;
  const n = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (n === 'preferencias' || n === 'preferencia') return 'preferencias';
  if (n === 'objetivos' || n === 'objetivo' || n === 'metas' || n === 'meta') {
    return 'objetivos';
  }
  if (n === 'estudos' || n === 'estudo') return 'estudos';
  if (n === 'trabalho' || n === 'projeto' || n === 'contato' || n === 'profissional') {
    return 'trabalho';
  }
  if (
    n === 'anotacoes_pessoais' ||
    n === 'anotacoes pessoais' ||
    n === 'anotacao pessoal' ||
    n === 'anotacoes' ||
    n === 'geral' ||
    n === 'financeiro' ||
    n === 'pessoal'
  ) {
    return 'anotacoes_pessoais';
  }
  return null;
}

export function parseKeywordsInput(raw: string | string[]): string[] {
  const list = Array.isArray(raw)
    ? raw
    : raw.split(/[,;\n]/g);

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean) continue;
    const key = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }

  return result;
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function formatCentsBRL(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  return formatCurrencyBRL(safeCents / 100);
}

export function parseMoneyToCents(input: string | number): number | null {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return null;
    return Math.round(input * 100);
  }

  const trimmed = input.trim().replace(/R\$/gi, '').replace(/\s+/g, '');
  if (!trimmed) return null;

  // Handle Brazilian format (1.234,56) vs US/decimal format (1234.56)
  let normalized = trimmed;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  }

  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.round(numeric * 100);
}

export function normalizeExpenseCategory(raw: unknown): ExpenseCategory | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (normalized === 'alimentacao') return 'Alimentação';
  if (normalized === 'transporte') return 'Transporte';
  if (normalized === 'moradia') return 'Moradia';
  if (normalized === 'lazer') return 'Lazer';
  if (normalized === 'estudos') return 'Estudos';
  if (normalized === 'outros') return 'Outros';
  return null;
}

export function normalizePaymentMethod(raw: unknown): PaymentMethod | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (normalized.includes('pix')) return 'Pix';
  if (normalized.includes('credito')) return 'Cartão de Crédito';
  if (normalized.includes('debito')) return 'Cartão de Débito';
  if (normalized.includes('dinheiro') || normalized.includes('especie')) return 'Dinheiro';
  if (
    normalized.includes('transferencia') ||
    normalized.includes('boleto') ||
    normalized.includes('ted') ||
    normalized.includes('doc')
  ) {
    return 'Transferência / Boleto';
  }
  if (normalized === 'outros') return 'Outros';
  return null;
}

export function formatLongDatePtBR(date: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    timeZone: APP_TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatShortDatePtBR(isoOrYmd: string): string {
  if (!isoOrYmd) return '—';
  const datePart = isoOrYmd.includes('T') ? isoOrYmd.split('T')[0] : isoOrYmd;
  const [year, month, day] = datePart.split('-').map(Number);
  if (!year || !month || !day) return isoOrYmd;
  const safeDate = new Date(Date.UTC(year, month - 1, day, 15, 0, 0));
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(safeDate);
}

export function formatMonthLabelPtBR(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const safeDate = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    timeZone: APP_TIMEZONE,
    month: 'long',
    year: 'numeric',
  }).format(safeDate);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatTimePtBR(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatStopwatch(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function getTimeGreeting(date: Date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIMEZONE,
    hour: 'numeric',
    hour12: false,
  }).format(date);
  const hour = Number(hourStr);
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function getTodayYMD(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getNowTimeHHMM(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatTranscriptionSegmentsText(
  segments: Array<{
    speakerLabel: string;
    text: string;
    relativeTimeLabel: string;
  }>
): string {
  return segments
    .map((seg) => `[${seg.relativeTimeLabel}] ${seg.speakerLabel}: ${seg.text.trim()}`)
    .join('\n');
}

export function getCurrentMonthPrefix(date: Date = new Date()): string {
  return getTodayYMD(date).slice(0, 7);
}

export function isValidYMD(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTimeHHMM(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export const CALENDAR_CATEGORY_LABELS: Record<CalendarEventCategory, string> = {
  compromisso: 'Compromisso',
  reuniao: 'Reunião',
  estudos: 'Estudos',
  saude: 'Saúde',
  pessoal: 'Pessoal',
  lembrete: 'Lembrete',
};

export const CALENDAR_STATUS_LABELS: Record<CalendarEventStatus, string> = {
  agendado: 'Agendado',
  em_andamento: 'Em andamento',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
};

export const AUDIO_SOURCE_LABELS: Record<MeetingAudioSource, string> = {
  microfone: 'Microfone local',
  sistema: 'Áudio de aba autorizada',
  misto: 'Microfone + Áudio de aba',
  arquivo: 'Arquivo de áudio (modo não ao vivo)',
};

export const REVIEW_STATUS_LABELS: Record<MeetingReviewStatus, string> = {
  rascunho: 'Rascunho',
  pendente_revisao: 'Pendente de revisão',
  revisada: 'Revisada',
};

export const TRANSCRIPTION_ENGINES: TranscriptionEngineOption[] = [
  {
    id: 'gemini_free',
    name: 'Google Gemini — Cota Gratuita',
    provider: 'Google AI (WebSocket Live + Fallback)',
    badgeLabel: 'Padrão · Recomendado',
    description:
      'Integra gemini-3.5-transcribe-live via WebSocket na cota gratuita para transcrição ao vivo, com fallback explícito para upload não ao vivo quando o streaming estiver indisponível.',
    communicationMode: 'websocket_live',
    supportsLive: true,
    isDefault: true,
    configured: false,
  },
  {
    id: 'assemblyai',
    name: 'AssemblyAI',
    provider: 'AssemblyAI (WebSocket Streaming v3)',
    badgeLabel: 'Externo',
    description:
      'Motor especializado em diarização de locutores e transcrição corporativa em tempo real via WebSocket ou API assíncrona.',
    communicationMode: 'websocket_live',
    supportsLive: true,
    configured: false,
  },
  {
    id: 'groq_whisper_v3',
    name: 'Groq Whisper Large V3',
    provider: 'Groq Cloud (HTTP Multipart)',
    badgeLabel: 'Alta precisão',
    description:
      'Inferência acelerada do modelo Whisper Large V3 via HTTP para áudio gravado ou em lotes.',
    communicationMode: 'http_async',
    supportsLive: false,
    configured: false,
  },
  {
    id: 'groq_whisper_v3_turbo',
    name: 'Groq Whisper Large V3 Turbo',
    provider: 'Groq Cloud (HTTP Multipart)',
    badgeLabel: 'Baixa latência',
    description:
      'Variante otimizada via HTTP para velocidade máxima mantendo boa acurácia em português.',
    communicationMode: 'http_async',
    supportsLive: false,
    configured: false,
  },
  {
    id: 'nvidia_nemotron',
    name: 'NVIDIA Nemotron',
    provider: 'NVIDIA NIM (gRPC / WebSocket)',
    badgeLabel: 'Corporativo',
    description:
      'Pipeline de reconhecimento automático de fala corporativo com suporte a vocabulário técnico.',
    communicationMode: 'websocket_live',
    supportsLive: true,
    configured: false,
  },
  {
    id: 'faster_whisper',
    name: 'Faster-Whisper',
    provider: 'Execução Local (HTTP / WebSocket Local)',
    badgeLabel: 'Opcional · Local',
    description:
      'Alternativa local via CTranslate2 para execução privada em máquina própria sem envio externo de áudio.',
    communicationMode: 'local_http',
    supportsLive: false,
    isOptional: true,
    configured: false,
  },
];
