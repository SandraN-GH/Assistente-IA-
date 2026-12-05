import { Meeting, MemoryCategory, MemoryNote } from '../types/app';
import { MEMORY_CATEGORY_LABELS, REVIEW_STATUS_LABELS } from './formatters';

const PT_STOPWORDS = new Set([
  'a',
  'ao',
  'aos',
  'as',
  'com',
  'como',
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'em',
  'entre',
  'era',
  'essa',
  'esse',
  'esta',
  'este',
  'estou',
  'eu',
  'foi',
  'ha',
  'isso',
  'isto',
  'ja',
  'la',
  'lhe',
  'lhes',
  'mas',
  'me',
  'meu',
  'meus',
  'minha',
  'minhas',
  'na',
  'nao',
  'nas',
  'nem',
  'no',
  'nos',
  'nossa',
  'nosso',
  'o',
  'os',
  'ou',
  'para',
  'pela',
  'pelas',
  'pelo',
  'pelos',
  'por',
  'quais',
  'qual',
  'quando',
  'que',
  'quem',
  'sao',
  'se',
  'sem',
  'ser',
  'seu',
  'seus',
  'sobre',
  'sou',
  'sua',
  'suas',
  'tambem',
  'tem',
  'tenho',
  'ter',
  'um',
  'uma',
  'umas',
  'uns',
  'vai',
  'voce',
  'voces',
]);

// Light semantic synonym groups so natural queries in PT-BR match related stored notes
const SYNONYM_GROUPS: string[][] = [
  ['meta', 'metas', 'objetivo', 'objetivos', 'plano', 'planos', 'sonho'],
  ['profissional', 'profissionais', 'carreira', 'emprego', 'trabalho', 'vaga', 'desenvolvedor', 'dev', 'atuacao'],
  ['estudar', 'estudo', 'estudos', 'estudando', 'aprender', 'aprendendo', 'curso', 'faculdade', 'materia'],
  ['horario', 'horarios', 'hora', 'horas', 'periodo', 'turno', 'noite', 'manha', 'tarde', 'madrugada'],
  ['preferencia', 'preferencias', 'preferido', 'preferida', 'prefiro', 'gosto', 'costumo', 'rotina'],
  ['anotacao', 'anotacoes', 'nota', 'notas', 'lembrete', 'lembrar', 'pessoal', 'pessoais'],
];

export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function tokenizeQuery(text: string): string[] {
  const normalized = normalizeForSearch(text);
  const rawTokens = normalized.split(/[^a-z0-9]+/g).filter(Boolean);
  const tokens: string[] = [];

  for (const tok of rawTokens) {
    if (tok.length < 2) continue;
    if (PT_STOPWORDS.has(tok)) continue;
    tokens.push(tok);
  }

  return Array.from(new Set(tokens));
}

function expandQueryTokens(tokens: string[]): { primary: string[]; expanded: string[] } {
  const expandedSet = new Set<string>();
  for (const tok of tokens) {
    for (const group of SYNONYM_GROUPS) {
      if (group.includes(tok)) {
        for (const synonym of group) {
          if (synonym !== tok) expandedSet.add(synonym);
        }
      }
    }
  }
  // Remove primary tokens from expanded set so we can score primary matches higher
  for (const tok of tokens) {
    expandedSet.delete(tok);
  }
  return {
    primary: tokens,
    expanded: Array.from(expandedSet),
  };
}

export interface MemorySearchHit {
  note: MemoryNote;
  score: number;
  matchedTerms: string[];
}

/**
 * Simplified RAG retriever using textual + keyword + category relevance scoring.
 * Returns ONLY records strictly related to the query (score > 0).
 */
export function searchMemoriesRAG(
  memories: MemoryNote[],
  query: string,
  options?: {
    category?: MemoryCategory;
    limit?: number;
  }
): MemorySearchHit[] {
  const limit = options?.limit ?? 6;
  const categoryFilter = options?.category;

  const trimmedQuery = query.trim();
  const normalizedQuery = normalizeForSearch(trimmedQuery);
  const tokens = tokenizeQuery(trimmedQuery);
  const { primary, expanded } = expandQueryTokens(tokens);

  const hits: MemorySearchHit[] = [];

  for (const note of memories) {
    if (categoryFilter && note.category !== categoryFilter) {
      continue;
    }

    // When a category filter is explicitly specified without a search query, return filtered items
    if (!normalizedQuery) {
      if (categoryFilter) {
        hits.push({ note, score: 1, matchedTerms: [] });
      }
      continue;
    }

    const normId = normalizeForSearch(note.id);
    const normTitle = normalizeForSearch(note.title);
    const normContent = normalizeForSearch(note.content);
    const normCategory = normalizeForSearch(
      `${note.category} ${MEMORY_CATEGORY_LABELS[note.category]}`
    );
    const normKeywords = note.keywords.map((kw) => normalizeForSearch(kw));
    const joinedKeywords = normKeywords.join(' ');

    let score = 0;
    const matchedTerms = new Set<string>();

    // Exact ID match
    if (normId === normalizedQuery) {
      score += 50;
      matchedTerms.add(note.id);
    }

    // Exact phrase match
    if (normalizedQuery.length >= 3) {
      if (normTitle.includes(normalizedQuery)) {
        score += 20;
        matchedTerms.add(trimmedQuery);
      }
      if (normKeywords.some((kw) => kw.includes(normalizedQuery))) {
        score += 18;
        matchedTerms.add(trimmedQuery);
      }
      if (normContent.includes(normalizedQuery)) {
        score += 12;
        matchedTerms.add(trimmedQuery);
      }
    }

    // Primary token scoring
    for (const tok of primary) {
      let tokMatched = false;

      if (normKeywords.some((kw) => kw === tok || kw.split(/\s+/).includes(tok))) {
        score += 12;
        tokMatched = true;
      } else if (joinedKeywords.includes(tok)) {
        score += 7;
        tokMatched = true;
      }

      if (normTitle.includes(tok)) {
        score += 8;
        tokMatched = true;
      }

      if (normCategory.includes(tok)) {
        score += 6;
        tokMatched = true;
      }

      if (normContent.includes(tok)) {
        score += 5;
        tokMatched = true;
      }

      if (tokMatched) {
        matchedTerms.add(tok);
      }
    }

    // Synonym/expanded token scoring (lower weight than direct matches)
    for (const syn of expanded) {
      let synMatched = false;

      if (normKeywords.some((kw) => kw === syn || kw.split(/\s+/).includes(syn))) {
        score += 5;
        synMatched = true;
      } else if (normTitle.includes(syn)) {
        score += 4;
        synMatched = true;
      } else if (normCategory.includes(syn)) {
        score += 4;
        synMatched = true;
      } else if (normContent.includes(syn)) {
        score += 3;
        synMatched = true;
      }

      if (synMatched) {
        matchedTerms.add(syn);
      }
    }

    if (score > 0) {
      hits.push({
        note,
        score,
        matchedTerms: Array.from(matchedTerms),
      });
    }
  }

  return hits
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.note.createdAt.localeCompare(a.note.createdAt);
    })
    .slice(0, limit);
}

export interface SensitiveInfoCheckResult {
  isSensitive: boolean;
  reasons: string[];
}

/**
 * Detects potentially sensitive personal information (PII, credentials, financial IDs, health, address)
 * so the app can request explicit user confirmation before storing it.
 */
export function detectSensitivePersonalInfo(text: string): SensitiveInfoCheckResult {
  const normalized = normalizeForSearch(text);
  const reasons: string[] = [];

  // CPF (000.000.000-00 or 11 consecutive digits near cpf)
  if (
    /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(text) ||
    (/\bcpf\b/.test(normalized) && /\d{9,11}/.test(text.replace(/\D/g, '')))
  ) {
    reasons.push('possível número de CPF');
  } else if (/\b(cpf|rg|cnh|passaporte|titulo de eleitor|pis|pasep)\b/.test(normalized)) {
    reasons.push('documento pessoal (CPF/RG/CNH)');
  }

  // Passwords, PINs, API keys, tokens
  if (
    /\b(senha|senhas|password|pin|codigo de acesso|token|chave de api|api key|secret)\b/.test(
      normalized
    ) ||
    /\b(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,})\b/.test(text)
  ) {
    reasons.push('senha, PIN ou credencial de acesso');
  }

  // Card / Bank account / PIX key details
  if (
    /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text) ||
    /\b(numero do cartao|cartao de credito|cvv|codigo de seguranca|agencia|conta bancaria|conta corrente|chave pix)\b/.test(
      normalized
    )
  ) {
    reasons.push('dados bancários, cartão ou chave Pix');
  }

  // Phone numbers & personal email
  if (/\b(\+?55\s?)?(\(?\d{2}\)?\s?)9?\d{4}[-\s]?\d{4}\b/.test(text)) {
    reasons.push('número de telefone');
  }
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text)) {
    reasons.push('endereço de e-mail');
  }

  // Home address / CEP
  if (
    /\b\d{5}-\d{3}\b/.test(text) ||
    /\b(endereco residencial|meu endereco|moro na|moro em|cep|apartamento|apto)\b/.test(
      normalized
    )
  ) {
    reasons.push('endereço residencial ou CEP');
  }

  // Health / Medical data
  if (
    /\b(doenca|diagnostico|medicamento|remedio|exame medico|laudo|cid|alergia|cirurgia|psiquiatra|terapia)\b/.test(
      normalized
    )
  ) {
    reasons.push('informação médica ou de saúde');
  }

  // Salary / private income
  if (/\b(meu salario|salario e|renda mensal|declaracao de imposto|imposto de renda)\b/.test(normalized)) {
    reasons.push('informação salarial ou fiscal');
  }

  return {
    isSensitive: reasons.length > 0,
    reasons: Array.from(new Set(reasons)),
  };
}

export interface MeetingSearchHit {
  meeting: Meeting;
  score: number;
  matchedTerms: string[];
}

/**
 * Simplified RAG retriever over meetings, transcriptions, summaries, and minutes.
 * Returns ONLY records strictly related to the query (score > 0).
 */
export function searchMeetingsRAG(
  meetings: Meeting[],
  query: string,
  options?: {
    reviewStatus?: Meeting['reviewStatus'];
    limit?: number;
  }
): MeetingSearchHit[] {
  const limit = options?.limit ?? 5;
  const statusFilter = options?.reviewStatus;
  const trimmedQuery = query.trim();
  const normalizedQuery = normalizeForSearch(trimmedQuery);
  const tokens = tokenizeQuery(trimmedQuery);

  const hits: MeetingSearchHit[] = [];

  for (const meeting of meetings) {
    if (statusFilter && meeting.reviewStatus !== statusFilter) {
      continue;
    }

    if (!normalizedQuery) {
      hits.push({ meeting, score: 1, matchedTerms: [] });
      continue;
    }

    const normId = normalizeForSearch(meeting.id);
    const normTitle = normalizeForSearch(meeting.title);
    const normAgenda = normalizeForSearch(meeting.agenda);
    const normParticipants = normalizeForSearch(meeting.participants.join(' '));
    const segmentsText = Array.isArray(meeting.segments)
      ? meeting.segments.map((s) => `${s.speakerLabel} ${s.text}`).join(' ')
      : '';
    const normTranscription = normalizeForSearch(
      `${meeting.transcriptionText ?? ''} ${segmentsText}`
    );
    const normSummary = normalizeForSearch(meeting.summaryText ?? '');
    const normMinutes = normalizeForSearch(meeting.minutesText ?? '');
    const normStatus = normalizeForSearch(
      `${meeting.reviewStatus} ${REVIEW_STATUS_LABELS[meeting.reviewStatus]}`
    );

    let score = 0;
    const matchedTerms = new Set<string>();

    if (normId === normalizedQuery) {
      score += 50;
      matchedTerms.add(meeting.id);
    }

    if (normalizedQuery.length >= 3) {
      if (normTitle.includes(normalizedQuery)) {
        score += 20;
        matchedTerms.add(trimmedQuery);
      }
      if (normMinutes.includes(normalizedQuery) || normSummary.includes(normalizedQuery)) {
        score += 14;
        matchedTerms.add(trimmedQuery);
      }
      if (normTranscription.includes(normalizedQuery) || normAgenda.includes(normalizedQuery)) {
        score += 10;
        matchedTerms.add(trimmedQuery);
      }
    }

    for (const tok of tokens) {
      let matched = false;
      if (normTitle.includes(tok)) {
        score += 10;
        matched = true;
      }
      if (normParticipants.includes(tok)) {
        score += 8;
        matched = true;
      }
      if (normMinutes.includes(tok) || normSummary.includes(tok)) {
        score += 7;
        matched = true;
      }
      if (normAgenda.includes(tok)) {
        score += 6;
        matched = true;
      }
      if (normTranscription.includes(tok)) {
        score += 5;
        matched = true;
      }
      if (normStatus.includes(tok)) {
        score += 4;
        matched = true;
      }
      if (matched) matchedTerms.add(tok);
    }

    if (score > 0) {
      hits.push({
        meeting,
        score,
        matchedTerms: Array.from(matchedTerms),
      });
    }
  }

  return hits
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.meeting.createdAt.localeCompare(a.meeting.createdAt);
    })
    .slice(0, limit);
}

