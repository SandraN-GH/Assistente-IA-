import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  CheckSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import { TaskItem, TaskPriority, TaskStatus } from '../../types/app';
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  formatShortDatePtBR,
  getTodayYMD,
} from '../../utils/formatters';
import { findDuplicateTask } from '../../utils/duplicates';
import { EmptyState } from '../common/EmptyState';

type TaskFilter =
  | 'todas'
  | 'pendentes'
  | 'em_andamento'
  | 'concluidas'
  | 'atrasadas'
  | 'reunioes';

export function TasksView() {
  const { tasks, meetings, createTask, updateTask, toggleTask, deleteTask } =
    usePersonalAI();

  const today = getTodayYMD();

  const [filter, setFilter] = useState<TaskFilter>('todas');
  const [priorityFilter, setPriorityFilter] = useState<'todas' | TaskPriority>('todas');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('media');
  const [status, setStatus] = useState<TaskStatus>('pendente');
  const [dueDate, setDueDate] = useState('');
  const [category, setCategory] = useState('Produtividade');
  const [originMeetingId, setOriginMeetingId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      const isOverdue = Boolean(
        t.status !== 'concluida' && t.dueDate && t.dueDate < today
      );

      if (filter === 'pendentes' && t.status !== 'pendente') return false;
      if (filter === 'em_andamento' && t.status !== 'em_andamento') return false;
      if (filter === 'concluidas' && t.status !== 'concluida') return false;
      if (filter === 'atrasadas' && !isOverdue) return false;
      if (filter === 'reunioes' && !t.originMeetingId) return false;
      if (priorityFilter !== 'todas' && t.priority !== priorityFilter) return false;

      if (q) {
        const hay = `${t.id} ${t.title} ${t.description ?? ''} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, filter, priorityFilter, searchQuery, today]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setPriority('media');
    setStatus('pendente');
    setDueDate('');
    setCategory('Produtividade');
    setOriginMeetingId('');
    setFormError(null);
  };

  const handleStartEdit = (task: TaskItem) => {
    setEditingId(task.id);
    setTitle(task.title);
    setDescription(task.description ?? '');
    setPriority(task.priority);
    setStatus(task.status);
    setDueDate(task.dueDate ?? '');
    setCategory(task.category);
    setOriginMeetingId(task.originMeetingId ?? '');
    setConfirmDeleteId(null);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Informe o título da tarefa.');
      return;
    }

    const linkedMeeting = meetings.find((m) => m.id === originMeetingId);

    if (status !== 'concluida') {
      const duplicate = findDuplicateTask(
        tasks,
        {
          title: cleanTitle,
          dueDate: dueDate || undefined,
          originMeetingId: linkedMeeting?.id,
        },
        editingId ?? undefined
      );
      if (duplicate) {
        setFormError(
          `Tarefa duplicada evitada: "${duplicate.title}" já está cadastrada (${duplicate.id}).`
        );
        return;
      }
    }

    if (editingId) {
      updateTask(editingId, {
        title: cleanTitle,
        description: description.trim() || undefined,
        priority,
        status,
        dueDate: dueDate || undefined,
        category,
        originMeetingId: linkedMeeting?.id,
        originMeetingTitle: linkedMeeting?.title,
      });
      setFormSuccess(`Tarefa ${editingId} atualizada com sucesso.`);
      resetForm();
    } else {
      const created = createTask({
        title: cleanTitle,
        description: description.trim() || undefined,
        priority,
        status,
        dueDate: dueDate || undefined,
        category,
        originMeetingId: linkedMeeting?.id,
        originMeetingTitle: linkedMeeting?.title,
      });
      setFormSuccess(`Tarefa criada (${created.id}).`);
      resetForm();
    }
  };

  const overdueCount = tasks.filter(
    (t) => t.status !== 'concluida' && Boolean(t.dueDate && t.dueDate < today)
  ).length;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Create / Edit Task Form */}
      <section className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {editingId ? 'Editar tarefa' : 'Nova tarefa'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {editingId
                ? `Editando tarefa ${editingId}`
                : 'Cadastre tarefas ou peça ao Assistente IA para criar e concluir ações.'}
            </p>
          </div>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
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
            <label htmlFor="task-title" className="block text-xs font-medium text-slate-300">
              Título
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Estudar JavaScript assíncrono"
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-desc" className="block text-xs font-medium text-slate-300">
              Descrição (opcional)
            </label>
            <textarea
              id="task-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Critérios de entrega ou anotações"
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-slate-300">
                Prioridade
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="baixa">Baixa</option>
                <option value="media">Média</option>
                <option value="alta">Alta</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-status" className="block text-xs font-medium text-slate-300">
                Status
              </label>
              <select
                id="task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="pendente">Pendente</option>
                <option value="em_andamento">Em andamento</option>
                <option value="concluida">Concluída</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-due" className="block text-xs font-medium text-slate-300">
                Data limite (opcional)
              </label>
              <input
                id="task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="task-cat" className="block text-xs font-medium text-slate-300">
                Categoria
              </label>
              <input
                id="task-cat"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Estudos, Trabalho..."
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="task-meeting" className="block text-xs font-medium text-slate-300">
              Vincular a uma reunião (opcional)
            </label>
            <select
              id="task-meeting"
              value={originMeetingId}
              onChange={(e) => setOriginMeetingId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="">Sem vínculo de reunião</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{editingId ? 'Salvar alterações' : 'Criar tarefa'}</span>
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#131926] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
              >
                Cancelar
              </button>
            ) : null}
          </div>
        </form>
      </section>

      {/* Tasks List */}
      <section className="lg:col-span-8 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Minhas Tarefas</h2>
              <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                {tasks.filter((t) => t.status !== 'concluida').length} aberta(s) ·{' '}
                {overdueCount} atrasada(s) ·{' '}
                {tasks.filter((t) => Boolean(t.originMeetingId)).length} originada(s) de reuniões
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#080B12] p-1 border border-white/[0.06]">
              {(
                [
                  { id: 'todas', label: 'Todas' },
                  { id: 'pendentes', label: 'Pendentes' },
                  { id: 'em_andamento', label: 'Em andamento' },
                  { id: 'concluidas', label: 'Concluídas' },
                  { id: 'atrasadas', label: 'Atrasadas' },
                  { id: 'reunioes', label: 'De reuniões' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
                placeholder="Buscar tarefas por título, descrição ou ID..."
                aria-label="Buscar tarefas"
                className="w-full rounded-lg border border-white/[0.1] bg-[#080B12] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as 'todas' | TaskPriority)
              }
              aria-label="Filtrar por prioridade"
              className="rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="todas">Todas prioridades</option>
              <option value="alta">Prioridade Alta</option>
              <option value="media">Prioridade Média</option>
              <option value="baixa">Prioridade Baixa</option>
            </select>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title="Nenhuma tarefa nesta visualização"
            description="Adicione tarefas ao lado, crie ações no Plano de Ação das reuniões ou peça ao Assistente IA."
          />
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {filteredTasks.map((task) => {
              const isOverdue = Boolean(
                task.status !== 'concluida' && task.dueDate && task.dueDate < today
              );
              const isConfirmingDelete = confirmDeleteId === task.id;

              return (
                <li
                  key={task.id}
                  className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleTask(task.id)}
                        aria-label={
                          task.status === 'concluida'
                            ? `Reabrir ${task.title}`
                            : `Concluir ${task.title}`
                        }
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                          task.status === 'concluida'
                            ? 'border-blue-500 bg-blue-600 text-white'
                            : 'border-white/[0.2] bg-[#080B12] hover:border-blue-400'
                        }`}
                      >
                        {task.status === 'concluida' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : null}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <p
                          className={`text-sm font-medium ${
                            task.status === 'concluida'
                              ? 'line-through text-slate-500'
                              : 'text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>

                        {task.description ? (
                          <p className="text-xs leading-relaxed text-slate-300">
                            {task.description}
                          </p>
                        ) : null}

                        <p className="text-xs text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span
                            className={
                              task.status === 'concluida'
                                ? 'text-emerald-400 font-medium'
                                : task.status === 'em_andamento'
                                ? 'text-blue-400 font-medium'
                                : 'text-slate-300'
                            }
                          >
                            {TASK_STATUS_LABELS[task.status]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              task.priority === 'alta'
                                ? 'text-amber-400'
                                : task.priority === 'media'
                                ? 'text-blue-300'
                                : 'text-slate-400'
                            }
                          >
                            Prioridade {TASK_PRIORITY_LABELS[task.priority]}
                          </span>
                          {task.dueDate ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`inline-flex items-center gap-1 tabular-nums ${
                                  isOverdue ? 'text-red-400 font-medium' : ''
                                }`}
                              >
                                {isOverdue ? (
                                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                ) : null}
                                {isOverdue ? 'Atrasada: ' : 'Prazo: '}
                                {formatShortDatePtBR(task.dueDate)}
                              </span>
                            </>
                          ) : null}
                          <span aria-hidden="true">·</span>
                          <span>{task.category}</span>
                          {task.originMeetingTitle ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-violet-300">
                                Origem: {task.originMeetingTitle}
                              </span>
                            </>
                          ) : null}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {task.id}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`Alterar status da tarefa ${task.title}`}
                        value={task.status}
                        onChange={(e) =>
                          updateTask(task.id, {
                            status: e.target.value as TaskStatus,
                          })
                        }
                        className="h-9 rounded-lg border border-white/[0.08] bg-[#121826] px-2.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="pendente">Pendente</option>
                        <option value="em_andamento">Em andamento</option>
                        <option value="concluida">Concluída</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleStartEdit(task)}
                        aria-label={`Editar tarefa ${task.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121826] text-slate-300 transition-colors hover:border-blue-500/40 hover:text-blue-300"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId(isConfirmingDelete ? null : task.id)
                        }
                        aria-label={`Excluir tarefa ${task.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121826] text-slate-400 transition-colors hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isConfirmingDelete ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-950/20 px-3.5 py-2.5 text-xs text-red-200">
                      <span>Confirmar exclusão da tarefa &ldquo;{task.title}&rdquo;?</span>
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
                            deleteTask(task.id);
                            setConfirmDeleteId(null);
                            if (editingId === task.id) resetForm();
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
    </div>
  );
}
