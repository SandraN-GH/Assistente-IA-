import {
  CalendarEvent,
  ExpenseCategory,
  FinanceEntry,
  Meeting,
  MemoryCategory,
  MemoryNote,
  TaskItem,
} from '../types/app';
import { normalizeForSearch } from './memoryRag';

export function findDuplicateCalendarEvent(
  events: CalendarEvent[],
  candidate: { title: string; date: string; time: string },
  ignoreId?: string
): CalendarEvent | undefined {
  const normTitle = normalizeForSearch(candidate.title);
  return events.find(
    (ev) =>
      ev.id !== ignoreId &&
      ev.status !== 'cancelado' &&
      ev.date === candidate.date &&
      ev.time === candidate.time &&
      normalizeForSearch(ev.title) === normTitle
  );
}

export function findDuplicateTask(
  tasks: TaskItem[],
  candidate: { title: string; dueDate?: string; originMeetingId?: string },
  ignoreId?: string
): TaskItem | undefined {
  const normTitle = normalizeForSearch(candidate.title);
  return tasks.find(
    (t) =>
      t.id !== ignoreId &&
      t.status !== 'concluida' &&
      normalizeForSearch(t.title) === normTitle &&
      (t.dueDate ?? '') === (candidate.dueDate ?? '') &&
      (t.originMeetingId ?? '') === (candidate.originMeetingId ?? '')
  );
}

export function findDuplicateFinanceEntry(
  entries: FinanceEntry[],
  candidate: {
    description: string;
    establishment: string;
    amountCents: number;
    date: string;
    category: ExpenseCategory;
  },
  ignoreId?: string
): FinanceEntry | undefined {
  const normDesc = normalizeForSearch(candidate.description);
  const normEstab = normalizeForSearch(candidate.establishment || 'Não informado');
  return entries.find(
    (e) =>
      e.id !== ignoreId &&
      e.amountCents === candidate.amountCents &&
      e.date === candidate.date &&
      e.category === candidate.category &&
      normalizeForSearch(e.description) === normDesc &&
      normalizeForSearch(e.establishment || 'Não informado') === normEstab
  );
}

export function findDuplicateMemory(
  memories: MemoryNote[],
  candidate: { title: string; content: string; category: MemoryCategory },
  ignoreId?: string
): MemoryNote | undefined {
  const normTitle = normalizeForSearch(candidate.title);
  const normContent = normalizeForSearch(candidate.content);
  return memories.find(
    (m) =>
      m.id !== ignoreId &&
      ((normalizeForSearch(m.title) === normTitle &&
        normalizeForSearch(m.content) === normContent) ||
        (m.category === candidate.category &&
          normalizeForSearch(m.content) === normContent))
  );
}

export function findDuplicateMeeting(
  meetings: Meeting[],
  candidate: { title: string; calendarEventId?: string },
  ignoreId?: string
): Meeting | undefined {
  const normTitle = normalizeForSearch(candidate.title);
  return meetings.find((m) => {
    if (m.id === ignoreId) return false;
    if (candidate.calendarEventId && m.calendarEventId === candidate.calendarEventId) {
      return true;
    }
    return normalizeForSearch(m.title) === normTitle;
  });
}
