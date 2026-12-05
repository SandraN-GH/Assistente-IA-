import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckSquare,
  FileAudio2,
  FileCheck2,
  MessageSquareText,
  Plus,
  SendHorizontal,
  Wallet,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import {
  AUDIO_SOURCE_LABELS,
  CALENDAR_CATEGORY_LABELS,
  REVIEW_STATUS_LABELS,
  formatCentsBRL,
  formatLongDatePtBR,
  formatShortDatePtBR,
  getTimeGreeting,
  getTodayYMD,
} from '../../utils/formatters';
import { EmptyState } from '../common/EmptyState';

export function DashboardView() {
  const {
    settings,
    metrics,
    events,
    tasks,
    setActiveSection,
    setActiveMeetingId,
    openNewMeetingModule,
    sendAssistantPrompt,
  } = usePersonalAI();

  const [quickPrompt, setQuickPrompt] = useState('');

  const todayDateLabel = formatLongDatePtBR();
  const greeting = getTimeGreeting();
  const todayYmd = getTodayYMD();

  const upcomingEvents = events
    .filter((ev) => ev.date >= todayYmd && ev.status !== 'cancelado' && ev.status !== 'concluido')
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))
    .slice(0, 4);

  const pendingTasksList = tasks.filter((t) => t.status !== 'concluida').slice(0, 5);
  const recentMeetings = metrics.recentMeetings.slice(0, 4);
  const upcomingMeetings = metrics.upcomingMeetingsFromCalendar.slice(0, 4);

  const handleAssistantSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim()) return;
    sendAssistantPrompt(quickPrompt);
    setQuickPrompt('');
    setActiveSection('assistant');
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Meeting CTA */}
      <section className="flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium text-blue-400">{todayDateLabel}</p>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-50 text-balance">
            {greeting}, {settings.userName || 'Usuário'}
          </h2>
          <p className="text-sm text-slate-400">
            Visão integrada de produtividade, finanças multimodais e reuniões.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => openNewMeetingModule()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nova reunião</span>
          </button>
        </div>
      </section>

      {/* Assistant Prompt Field */}
      <section aria-label="Conversar com o assistente">
        <form
          onSubmit={handleAssistantSubmit}
          className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0D111A] p-4 sm:flex-row sm:items-center"
        >
          <div className="flex flex-1 items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300 border border-violet-500/20">
              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
            </div>
            <input
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="Converse com o assistente sobre sua agenda, finanças ou reuniões..."
              aria-label="Mensagem para o Assistente IA"
              className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('assistant')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#131926] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[#192234] hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <span>Abrir chat</span>
            </button>
            <button
              type="submit"
              disabled={!quickPrompt.trim()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <span>Enviar</span>
              <SendHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>

      {/* Primary KPI Strip (calculated from real persisted state) */}
      <section aria-label="Indicadores principais" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveSection('calendar')}
          className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0D111A] p-5 text-left transition-colors hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Próximos compromissos</span>
            <CalendarDays className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <span className="font-mono-tabular text-2xl font-semibold text-slate-50">
              {metrics.upcomingAppointmentsCount}
            </span>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.upcomingAppointmentsCount === 0
                ? 'Nenhum compromisso agendado'
                : 'Agendados a partir de hoje'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('tasks')}
          className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0D111A] p-5 text-left transition-colors hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Tarefas pendentes</span>
            <CheckSquare className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <span className="font-mono-tabular text-2xl font-semibold text-slate-50">
              {metrics.pendingTasksCount}
            </span>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {metrics.overdueTasksCount > 0
                ? `${metrics.overdueTasksCount} atrasada(s) · `
                : ''}
              {metrics.meetingOriginTasksCount} originadas de reuniões
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('finance')}
          className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0D111A] p-5 text-left transition-colors hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Despesas do mês</span>
            <Wallet className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <span className="font-mono-tabular text-2xl font-semibold text-slate-50">
              {formatCentsBRL(metrics.monthlyExpensesCents)}
            </span>
            <p className="mt-1 text-xs text-slate-500">
              Total acumulado no mês atual
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('meetings')}
          className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0D111A] p-5 text-left transition-colors hover:border-violet-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Atas pendentes de revisão</span>
            <FileCheck2 className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <span className="font-mono-tabular text-2xl font-semibold text-slate-50">
              {metrics.pendingReviewMinutesCount}
            </span>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.pendingReviewMinutesCount === 0
                ? 'Nenhuma ata aguardando revisão'
                : 'Aguardando conferência e aprovação'}
            </p>
          </div>
        </button>
      </section>

      {/* Main 2-Column Operational Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Meetings & Upcoming Calendar Meetings */}
        <section className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-6">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Reuniões recentes e próximas da agenda
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Acompanhamento integrado entre Reuniões e Atas e Minha Agenda
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('meetings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
            >
              <span>Ver módulo</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Upcoming meetings from Agenda */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-300">
                Próximas reuniões da agenda
              </h4>
              <span className="text-xs text-slate-500 tabular-nums">
                {upcomingMeetings.length} registrada(s)
              </span>
            </div>

            {upcomingMeetings.length === 0 ? (
              <div className="rounded-lg border border-white/[0.06] bg-[#090C13] px-4 py-4 text-xs text-slate-400 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <span>Nenhuma reunião futura cadastrada em Minha Agenda.</span>
                <button
                  type="button"
                  onClick={() => setActiveSection('calendar')}
                  className="text-blue-400 hover:text-blue-300 font-medium text-left sm:text-right whitespace-nowrap shrink-0"
                >
                  Agendar compromisso
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#090C13]">
                {upcomingMeetings.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">{ev.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                        {formatShortDatePtBR(ev.date)} · {ev.time || 'Horário livre'}
                        {ev.participants.length > 0
                          ? ` · ${ev.participants.length} participante(s)`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openNewMeetingModule({
                          title: ev.title,
                          participants: ev.participants,
                          calendarEventId: ev.id,
                        })
                      }
                      className="inline-flex min-h-[36px] items-center rounded-md border border-white/[0.08] bg-[#121826] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#192234] whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      Preparar ata
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Recent meetings from Meetings & Minutes */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-300">
                Reuniões recentes
              </h4>
              <span className="text-xs text-slate-500 tabular-nums">
                {metrics.recentMeetings.length} no histórico
              </span>
            </div>

            {recentMeetings.length === 0 ? (
              <EmptyState
                icon={FileAudio2}
                title="Nenhuma reunião registrada"
                description="Cadastre uma nova reunião com pauta, participantes e fonte de áudio para acompanhar o status da ata e gerar tarefas."
                actionLabel="Nova reunião"
                onAction={() => openNewMeetingModule()}
              />
            ) : (
              <ul className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#090C13]">
                {recentMeetings.map((mtg) => (
                  <li key={mtg.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMeetingId(mtg.id);
                        setActiveSection('meetings');
                      }}
                      className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-100">{mtg.title}</p>
                        <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                          {formatShortDatePtBR(mtg.createdAt)} · {AUDIO_SOURCE_LABELS[mtg.audioSource]} ·{' '}
                          {mtg.participants.length} participante(s)
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                          mtg.reviewStatus === 'revisada'
                            ? 'text-emerald-400'
                            : mtg.reviewStatus === 'pendente_revisao'
                            ? 'text-amber-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {REVIEW_STATUS_LABELS[mtg.reviewStatus]}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Right: Upcoming Appointments & Pending Tasks */}
        <section className="lg:col-span-5 space-y-6">
          {/* Upcoming appointments */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4 border-b border-white/[0.06] pb-3.5">
              <h3 className="text-base font-semibold text-slate-100">Próximos compromissos</h3>
              <button
                type="button"
                onClick={() => setActiveSection('calendar')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
              >
                Abrir agenda
              </button>
            </div>

            {upcomingEvents.length === 0 ? (
              <p className="py-4 text-xs leading-relaxed text-slate-400">
                Sua agenda está livre. Adicione compromissos, reuniões ou lembretes em Minha Agenda.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {upcomingEvents.map((ev) => (
                  <li key={ev.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">{ev.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                        {formatShortDatePtBR(ev.date)} · {ev.time || 'Sem horário'}
                      </p>
                    </div>
                    <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                      {CALENDAR_CATEGORY_LABELS[ev.category]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Pending Tasks & Meeting-origin indicator */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4 border-b border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-100">Tarefas pendentes</h3>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {metrics.meetingOriginTasksCount} tarefa(s) vinculada(s) a reuniões
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('tasks')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
              >
                Ver todas
              </button>
            </div>

            {pendingTasksList.length === 0 ? (
              <p className="py-4 text-xs leading-relaxed text-slate-400">
                Nenhuma tarefa pendente no momento. Crie tarefas manualmente ou no Plano de Ação de uma reunião.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {pendingTasksList.map((task) => (
                  <li key={task.id} className="py-3 first:pt-1 last:pb-1">
                    <p className="truncate text-sm font-medium text-slate-100">{task.title}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      <span>Prioridade {task.priority}</span>
                      {task.dueDate ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">{formatShortDatePtBR(task.dueDate)}</span>
                        </>
                      ) : null}
                      {task.originMeetingTitle ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-violet-300">
                            Origem: {task.originMeetingTitle}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
