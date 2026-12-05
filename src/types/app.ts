export type NavSection =
  | 'dashboard'
  | 'assistant'
  | 'calendar'
  | 'tasks'
  | 'finance'
  | 'memory'
  | 'meetings'
  | 'settings';

export type MeetingAudioSource =
  | 'microfone'
  | 'sistema'
  | 'misto'
  | 'arquivo';

export type MeetingReviewStatus =
  | 'rascunho'
  | 'pendente_revisao'
  | 'revisada';

export type TranscriptionEngineId =
  | 'gemini_free'
  | 'assemblyai'
  | 'groq_whisper_v3'
  | 'groq_whisper_v3_turbo'
  | 'nvidia_nemotron'
  | 'faster_whisper';

export type SettingsTab = 'ia_transcricao' | 'perfil' | 'dados';

export interface SuggestedActionItem {
  id: string;
  title: string;
  owner?: string;
  priority: TaskPriority;
  dueDate?: string;
  status?: TaskStatus;
  sourceSegmentIds?: string[];
  confirmedTaskId?: string;
}

export interface TranscriptionSegment {
  id: string;
  speakerLabel: string;
  text: string;
  relativeSeconds: number;
  relativeTimeLabel: string;
  source: 'ao_vivo' | 'nao_ao_vivo' | 'manual';
  createdAt: string;
}

export interface MinutesDiscussionItem {
  assunto: string;
  classificacao: 'proposta' | 'discussao' | 'decisao';
  resumo: string;
  segmentoIdsReferencia: string[];
}

export interface MinutesDecisionItem {
  decisao: string;
  segmentoIdsReferencia: string[];
}

export interface FormalMinutesData {
  titulo: string;
  data: string | null;
  horarioInicial: string | null;
  horarioFinal: string | null;
  localOuModalidade: string;
  participantes: string[];
  objetivoEPauta: string;
  resumoExecutivo: string;
  discussoesPorAssunto: MinutesDiscussionItem[];
  decisoesTomadas: MinutesDecisionItem[];
  pendenciasProximaReuniao: string[];
  lacunasSinalizadas: string[];
  encerramento: string;
  camposAprovacao: {
    statusRevisao: string;
    aprovadoPor: string | null;
    dataAprovacao: string | null;
  };
}

export interface Meeting {
  id: string;
  title: string;
  agenda: string;
  participants: string[];
  audioSource: MeetingAudioSource;
  reviewStatus: MeetingReviewStatus;
  meetingDate?: string;
  meetingTime?: string;
  meetingEndTime?: string;
  locationOrModality?: string;
  createdAt: string;
  scheduledFor?: string;
  durationSeconds: number;
  segments?: TranscriptionSegment[];
  transcriptionText?: string;
  summaryText?: string;
  minutesText?: string;
  formalMinutes?: FormalMinutesData;
  suggestedActionItems?: SuggestedActionItem[];
  calendarEventId?: string;
  transcriptionMode?: 'ao_vivo' | 'nao_ao_vivo' | 'manual';
  privacyConsentAcceptedAt?: string;
  captureGaps?: string[];
  approvedBy?: string;
  approvedAt?: string;
}

export type TaskPriority = 'baixa' | 'media' | 'alta';
export type TaskStatus = 'pendente' | 'em_andamento' | 'concluida';

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  dueDate?: string; // YYYY-MM-DD
  priority: TaskPriority;
  status: TaskStatus;
  completed: boolean;
  category: string;
  originMeetingId?: string;
  originMeetingTitle?: string;
  createdAt: string;
}

export type CalendarEventCategory =
  | 'compromisso'
  | 'reuniao'
  | 'estudos'
  | 'saude'
  | 'pessoal'
  | 'lembrete';

export type CalendarEventStatus =
  | 'agendado'
  | 'em_andamento'
  | 'concluido'
  | 'cancelado';

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  category: CalendarEventCategory;
  status: CalendarEventStatus;
  participants: string[];
  linkedMeetingId?: string;
  createdAt: string;
}

export type ExpenseCategory =
  | 'Alimentação'
  | 'Transporte'
  | 'Moradia'
  | 'Lazer'
  | 'Estudos'
  | 'Outros';

export type PaymentMethod =
  | 'Pix'
  | 'Cartão de Crédito'
  | 'Cartão de Débito'
  | 'Dinheiro'
  | 'Transferência / Boleto'
  | 'Outros';

export interface FinanceEntry {
  id: string;
  description: string;
  establishment: string;
  amountCents: number;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  paymentMethod: PaymentMethod;
  createdAt: string;
}

export interface ExtractedReceiptData {
  estabelecimento: string | null;
  valorTotal: number | null;
  data: string | null;
  descricao: string | null;
  formaPagamento: PaymentMethod | null;
  categoria: ExpenseCategory | null;
}

export type MemoryCategory =
  | 'preferencias'
  | 'objetivos'
  | 'estudos'
  | 'trabalho'
  | 'anotacoes_pessoais';

export interface MemoryNote {
  id: string;
  title: string;
  content: string;
  category: MemoryCategory;
  keywords: string[];
  createdAt: string;
}

export interface ExecutedToolAction {
  tool: string;
  ok: boolean;
  summary: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  executedActions?: ExecutedToolAction[];
}

export interface AssistantErrorState {
  code?: string;
  message: string;
}

export interface GeminiHealthState {
  checked: boolean;
  configured: boolean;
  model: string;
}

export interface AppSettings {
  userName: string;
  aiEngine: 'gemini_free';
  transcriptionEngine: TranscriptionEngineId;
  defaultAudioSource: MeetingAudioSource;
}

export interface TranscriptionEngineOption {
  id: TranscriptionEngineId;
  name: string;
  provider: string;
  badgeLabel: string;
  description: string;
  communicationMode?: 'websocket_live' | 'http_async' | 'local_http';
  supportsLive?: boolean;
  isDefault?: boolean;
  isOptional?: boolean;
  configured: boolean;
}
