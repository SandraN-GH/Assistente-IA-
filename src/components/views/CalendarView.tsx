import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileAudio2,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import {
  CalendarEvent,
  CalendarEventCategory,
  CalendarEventStatus,
} from '../../types/app';
import {
  CALENDAR_CATEGORY_LABELS,
  CALENDAR_STATUS_LABELS,
  formatShortDatePtBR,
  getTodayYMD,
} from '../../utils/formatters';
import { findDuplicateCalendarEvent } from '../../utils/duplicates';
import { EmptyState } from '../common/EmptyState';

type CalendarFilter = 'todos' | 'hoje' | 'proximos' | 'reunioes';
type ViewLayoutMode = 'ambos' | 'calendario' | 'lista';

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function getMonthDaysGrid(year: number, monthIndex: number) {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells: Array<{ ymd: string | null; day: number | null }> = [];

  for (let i = 0; i < startWeekday; i++) {
    cells.push({ ymd: null, day: null });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(monthIndex + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push({ ymd: `${year}-${mm}-${dd}`, day: d });
  }

  while (cells.length % 7 !== 0) {
    cells.push({ ymd: null, day: null });
  }

  return cells;
}

function formatMonthTitlePtBR(year: number, monthIndex: number): string {
  const safe = new Date(Date.UTC(year, monthIndex, 15, 12, 0, 0));
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(safe);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function CalendarView() {
  const {
    events,
    createCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent,
    openNewMeetingModule,
  } = usePersonalAI();

  const today = getTodayYMD();
  const [todayYear, todayMonth] = today.split('-').map(Number);

  const [viewMode, setViewMode] = useState<ViewLayoutMode>('ambos');
  const [cursorYear, setCursorYear] = useState(todayYear);
  const [cursorMonth, setCursorMonth] = useState(todayMonth - 1);
  const [selectedDayYmd, setSelectedDayYmd] = useState<string | null>(null);

  const [filter, setFilter] = useState<CalendarFilter>('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | CalendarEventStatus>('todos');
  const [searchQuery, setSearchQuery] = useState('');

  // Form / Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('09:00');
  const [category, setCategory] = useState<CalendarEventCategory>('compromisso');
  const [status, setStatus] = useState<CalendarEventStatus>('agendado');
  const [participantsText, setParticipantsText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);

  const monthCells = useMemo(
    () => getMonthDaysGrid(cursorYear, cursorMonth),
    [cursorYear, cursorMonth]
  );

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...events].sort((a, b) =>
      `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
    );

    return sorted.filter((ev) => {
      if (selectedDayYmd && ev.date !== selectedDayYmd) return false;
      if (filter === 'hoje' && ev.date !== today) return false;
      if (filter === 'proximos' && ev.date < today) return false;
      if (filter === 'reunioes' && ev.category !== 'reuniao') return false;
      if (statusFilter !== 'todos' && ev.status !== statusFilter) return false;
      if (q) {
        const hay = `${ev.id} ${ev.title} ${ev.description ?? ''} ${
          CALENDAR_CATEGORY_LABELS[ev.category]
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, selectedDayYmd, filter, statusFilter, searchQuery, today]);

  const resetForm = (targetDate?: string) => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setDate(targetDate ?? today);
    setTime('09:00');
    setCategory('compromisso');
    setStatus('agendado');
    setParticipantsText('');
    setFormError(null);
  };

  const handleStartEdit = (ev: CalendarEvent) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setDescription(ev.description ?? '');
    setDate(ev.date);
    setTime(ev.time);
    setCategory(ev.category);
    setStatus(ev.status);
    setParticipantsText(ev.participants.join(', '));
    setConfirmDeleteId(null);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanTitle = title.trim();
    if (!cleanTitle || !date || !time) {
      setFormError('Preencha título, data e horário do compromisso.');
      return;
    }

    const duplicate = findDuplicateCalendarEvent(
      events,
      { title: cleanTitle, date, time },
      editingId ?? undefined
    );
    if (duplicate) {
      setFormError(
        `Compromisso duplicado evitado: "${duplicate.title}" já está agendado para ${formatShortDatePtBR(
          duplicate.date
        )} às ${duplicate.time} (${duplicate.id}).`
      );
      return;
    }

    const participants = participantsText
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    if (editingId) {
      updateCalendarEvent(editingId, {
        title: cleanTitle,
        description: description.trim() || undefined,
        date,
        time,
        category,
        status,
        participants,
      });
      setFormSuccess(`Compromisso ${editingId} atualizado com sucesso.`);
      resetForm(date);
    } else {
      const created = createCalendarEvent({
        title: cleanTitle,
        description: description.trim() || undefined,
        date,
        time,
        category,
        status,
        participants,
      });
      setFormSuccess(`Compromisso agendado (${created.id}).`);
      resetForm(date);
    }
  };

  const handlePrevMonth = () => {
    if (cursorMonth === 0) {
      setCursorYear((y) => y - 1);
      setCursorMonth(11);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (cursorMonth === 11) {
      setCursorYear((y) => y + 1);
      setCursorMonth(0);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setCursorYear(todayYear);
    setCursorMonth(todayMonth - 1);
    setSelectedDayYmd(today);
    setDate(today);
  };

  return (
    <div className="space-y-6">
      {/* View Mode Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0D111A] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Minha Agenda</h2>
          <p className="text-xs text-slate-400 tabular-nums">
            Fuso horário America/Sao_Paulo · {events.length} compromisso(s) cadastrado(s)
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#080B12] p-1 self-start sm:self-auto">
          {(
            [
              { id: 'ambos', label: 'Calendário e Lista', icon: CalendarDays },
              { id: 'calendario', label: 'Calendário', icon: CalendarDays },
              { id: 'lista', label: 'Lista', icon: List },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Create / Edit Event Form */}
        <section className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                {editingId ? 'Editar compromisso' : 'Novo compromisso'}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {editingId
                  ? `Editando registro ${editingId}`
                  : 'Cadastre compromissos ou peça ao Assistente IA em linguagem natural.'}
              </p>
            </div>
            {editingId ? (
              <button
                type="button"
                onClick={() => resetForm()}
                aria-label="Cancelar edição"
                className="rounded-lg border border-white/[0.08] bg-[#131926] p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {formError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-950/25 px-3 py-2.5 text-xs text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{formError}</span>
            </div>
          ) : null}

          {formSuccess ? (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2.5 text-xs text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{formSuccess}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="cal-title" className="block text-xs font-medium text-slate-300">
                Título
              </label>
              <input
                id="cal-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Reunião de alinhamento Q4"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="cal-desc" className="block text-xs font-medium text-slate-300">
                Descrição
              </label>
              <textarea
                id="cal-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detalhes, pauta ou local do compromisso"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-date" className="block text-xs font-medium text-slate-300">
                  Data
                </label>
                <input
                  id="cal-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="cal-time" className="block text-xs font-medium text-slate-300">
                  Horário
                </label>
                <input
                  id="cal-time"
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-cat" className="block text-xs font-medium text-slate-300">
                  Categoria
                </label>
                <select
                  id="cal-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CalendarEventCategory)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {(Object.keys(CALENDAR_CATEGORY_LABELS) as CalendarEventCategory[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {CALENDAR_CATEGORY_LABELS[key]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="cal-status" className="block text-xs font-medium text-slate-300">
                  Status
                </label>
                <select
                  id="cal-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CalendarEventStatus)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {(Object.keys(CALENDAR_STATUS_LABELS) as CalendarEventStatus[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {CALENDAR_STATUS_LABELS[key]}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="cal-participants"
                className="block text-xs font-medium text-slate-300"
              >
                Participantes (opcional, separados por vírgula)
              </label>
              <input
                id="cal-participants"
                type="text"
                value={participantsText}
                onChange={(e) => setParticipantsText(e.target.value)}
                placeholder="Ana, Carlos, Mariana"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{editingId ? 'Salvar alterações' : 'Adicionar à agenda'}</span>
              </button>
              {editingId ? (
                <button
                  type="button"
                  onClick={() => resetForm()}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#131926] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancelar
                </button>
              ) : null}
            </div>
          </form>
        </section>

        {/* Right: Calendar Grid + Appointments List */}
        <div className="lg:col-span-8 space-y-6">
          {/* Monthly Calendar View */}
          {viewMode === 'ambos' || viewMode === 'calendario' ? (
            <section className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    {formatMonthTitlePtBR(cursorYear, cursorMonth)}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {selectedDayYmd
                      ? `Filtrando dia ${formatShortDatePtBR(selectedDayYmd)}`
                      : 'Clique em um dia para filtrar ou agendar'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {selectedDayYmd ? (
                    <button
                      type="button"
                      onClick={() => setSelectedDayYmd(null)}
                      className="rounded-lg border border-white/[0.08] bg-[#131926] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                    >
                      Mostrar mês inteiro
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="rounded-lg border border-white/[0.08] bg-[#131926] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1A2334]"
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Mês anterior"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#131926] text-slate-300 hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Próximo mês"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#131926] text-slate-300 hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS_PT.map((wd) => (
                  <div
                    key={wd}
                    className="py-2 text-[11px] font-medium text-slate-400"
                  >
                    {wd}
                  </div>
                ))}

                {monthCells.map((cell, idx) => {
                  if (!cell.ymd || !cell.day) {
                    return <div key={`empty_${idx}`} className="min-h-[68px] rounded-lg bg-[#080B12]/40" />;
                  }

                  const dayEvents = eventsByDate.get(cell.ymd) ?? [];
                  const isToday = cell.ymd === today;
                  const isSelected = cell.ymd === selectedDayYmd;

                  return (
                    <button
                      key={cell.ymd}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setSelectedDayYmd(null);
                        } else {
                          setSelectedDayYmd(cell.ymd);
                          if (!editingId) setDate(cell.ymd!);
                        }
                      }}
                      className={`flex min-h-[68px] flex-col items-start justify-between rounded-lg border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                        isSelected
                          ? 'border-blue-500 bg-blue-600/15'
                          : isToday
                          ? 'border-violet-500/50 bg-violet-600/10'
                          : 'border-white/[0.06] bg-[#080B12] hover:border-white/[0.18]'
                      }`}
                    >
                      <span
                        className={`font-mono-tabular text-xs font-medium ${
                          isSelected || isToday ? 'text-blue-300' : 'text-slate-300'
                        }`}
                      >
                        {cell.day}
                      </span>

                      {dayEvents.length > 0 ? (
                        <div className="w-full space-y-0.5">
                          {dayEvents.slice(0, 2).map((ev) => (
                            <span
                              key={ev.id}
                              className="block truncate rounded bg-blue-500/15 px-1 py-0.5 text-[10px] text-blue-200"
                            >
                              {ev.time} {ev.title}
                            </span>
                          ))}
                          {dayEvents.length > 2 ? (
                            <span className="block text-[10px] text-slate-400 tabular-nums">
                              +{dayEvents.length - 2} mais
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Appointments List View */}
          {viewMode === 'ambos' || viewMode === 'lista' ? (
            <section className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
              <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-slate-100">
                      Lista de compromissos
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                      {filteredEvents.length} compromisso(s) exibido(s)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#080B12] p-1 border border-white/[0.06]">
                    {(
                      [
                        { id: 'todos', label: 'Todos' },
                        { id: 'hoje', label: 'Hoje' },
                        { id: 'proximos', label: 'Próximos' },
                        { id: 'reunioes', label: 'Reuniões' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilter(tab.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          filter === tab.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar por título, descrição ou ID..."
                      aria-label="Buscar compromissos"
                      className="w-full rounded-lg border border-white/[0.1] bg-[#080B12] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as 'todos' | CalendarEventStatus)
                    }
                    aria-label="Filtrar por status"
                    className="rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="todos">Todos os status</option>
                    {(Object.keys(CALENDAR_STATUS_LABELS) as CalendarEventStatus[]).map(
                      (st) => (
                        <option key={st} value={st}>
                          {CALENDAR_STATUS_LABELS[st]}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              {filteredEvents.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="Nenhum compromisso encontrado"
                  description="Não há compromissos para o filtro selecionado. Cadastre um compromisso ao lado ou peça ao Assistente IA."
                />
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {filteredEvents.map((ev) => {
                    const isConfirmingDelete = confirmDeleteId === ev.id;
                    return (
                      <li
                        key={ev.id}
                        className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 space-y-1">
                            <p className="truncate text-sm font-medium text-slate-100">
                              {ev.title}
                            </p>
                            {ev.description ? (
                              <p className="text-xs leading-relaxed text-slate-300">
                                {ev.description}
                              </p>
                            ) : null}
                            <p className="text-xs text-slate-400 tabular-nums">
                              <span>{formatShortDatePtBR(ev.date)}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{ev.time}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="text-slate-300">
                                {CALENDAR_CATEGORY_LABELS[ev.category]}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span
                                className={
                                  ev.status === 'concluido'
                                    ? 'text-emerald-400'
                                    : ev.status === 'cancelado'
                                    ? 'text-red-400'
                                    : ev.status === 'em_andamento'
                                    ? 'text-blue-400'
                                    : 'text-amber-300'
                                }
                              >
                                {CALENDAR_STATUS_LABELS[ev.status]}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {ev.id}
                              </span>
                            </p>
                            {ev.participants.length > 0 ? (
                              <p className="text-xs text-slate-500">
                                Participantes: {ev.participants.join(', ')}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <select
                              aria-label={`Alterar status de ${ev.title}`}
                              value={ev.status}
                              onChange={(e) =>
                                updateCalendarEvent(ev.id, {
                                  status: e.target.value as CalendarEventStatus,
                                })
                              }
                              className="h-9 rounded-lg border border-white/[0.08] bg-[#121826] px-2.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                            >
                              {(
                                Object.keys(CALENDAR_STATUS_LABELS) as CalendarEventStatus[]
                              ).map((st) => (
                                <option key={st} value={st}>
                                  {CALENDAR_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>

                            {ev.category === 'reuniao' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openNewMeetingModule({
                                    title: ev.title,
                                    participants: ev.participants,
                                    calendarEventId: ev.id,
                                  })
                                }
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 text-xs font-medium text-violet-200 hover:bg-violet-500/20 whitespace-nowrap shrink-0"
                              >
                                <FileAudio2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Reunião</span>
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => handleStartEdit(ev)}
                              aria-label={`Editar compromisso ${ev.title}`}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121826] text-slate-300 transition-colors hover:border-blue-500/40 hover:text-blue-300"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteId(isConfirmingDelete ? null : ev.id)
                              }
                              aria-label={`Excluir compromisso ${ev.title}`}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121826] text-slate-400 transition-colors hover:border-red-500/40 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {isConfirmingDelete ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-950/20 px-3.5 py-2.5 text-xs text-red-200">
                            <span>Confirmar exclusão do compromisso &ldquo;{ev.title}&rdquo;?</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md border border-white/[0.1] bg-[#121826] px-2.5 py-1 text-xs text-slate-200 hover:bg-[#192234]"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  deleteCalendarEvent(ev.id);
                                  setConfirmDeleteId(null);
                                  if (editingId === ev.id) resetForm();
                                }}
                                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500"
                              >
                                Confirmar exclusão
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
