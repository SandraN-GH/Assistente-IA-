import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import { MemoryCategory, MemoryNote } from '../../types/app';
import {
  MEMORY_CATEGORIES,
  MEMORY_CATEGORY_LABELS,
  formatShortDatePtBR,
  parseKeywordsInput,
} from '../../utils/formatters';
import { findDuplicateMemory } from '../../utils/duplicates';
import { detectSensitivePersonalInfo, searchMemoriesRAG } from '../../utils/memoryRag';
import { EmptyState } from '../common/EmptyState';

export function MemoryView() {
  const {
    memories,
    createMemoryNote,
    updateMemoryNote,
    deleteMemoryNote,
    clearAllMemories,
  } = usePersonalAI();

  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState<'todas' | MemoryCategory>('todas');

  // Create / Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('preferencias');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [content, setContent] = useState('');
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Confirmation states
  const [sensitiveWarningReasons, setSensitiveWarningReasons] = useState<string[] | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const displayedEntries = useMemo(() => {
    const trimmed = search.trim();
    if (trimmed) {
      const hits = searchMemoriesRAG(memories, trimmed, {
        category: filterCat === 'todas' ? undefined : filterCat,
        limit: 100,
      });
      return hits.map((h) => ({
        note: h.note,
        score: h.score,
        matchedTerms: h.matchedTerms,
      }));
    }

    return memories
      .filter((m) => (filterCat === 'todas' ? true : m.category === filterCat))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((note) => ({
        note,
        score: null as number | null,
        matchedTerms: [] as string[],
      }));
  }, [memories, search, filterCat]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('preferencias');
    setKeywordsInput('');
    setContent('');
    setFormError(null);
    setSensitiveWarningReasons(null);
  };

  const handleStartEdit = (note: MemoryNote) => {
    setEditingId(note.id);
    setTitle(note.title);
    setCategory(note.category);
    setKeywordsInput(note.keywords.join(', '));
    setContent(note.content);
    setFormError(null);
    setFormFeedback(null);
    setSensitiveWarningReasons(null);
    setConfirmDeleteId(null);
  };

  const executePersist = () => {
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    const keywords = parseKeywordsInput(keywordsInput);

    if (editingId) {
      updateMemoryNote(editingId, {
        title: cleanTitle,
        category,
        keywords,
        content: cleanContent,
      });
      setFormFeedback(`Memória ${editingId} atualizada com sucesso.`);
      resetForm();
    } else {
      const created = createMemoryNote({
        title: cleanTitle,
        category,
        keywords,
        content: cleanContent,
      });
      setFormFeedback(`Informação salva na Memória Pessoal (${created.id}).`);
      resetForm();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormFeedback(null);

    if (!title.trim() || !content.trim()) {
      setFormError('Preencha o título e o conteúdo da memória.');
      return;
    }

    const duplicate = findDuplicateMemory(
      memories,
      { title: title.trim(), content: content.trim(), category },
      editingId ?? undefined
    );
    if (duplicate) {
      setFormError(
        `Registro duplicado evitado: "${duplicate.title}" já existe na Memória Pessoal (${duplicate.id}).`
      );
      return;
    }

    const sensitivity = detectSensitivePersonalInfo(
      `${title} ${content} ${keywordsInput}`
    );

    if (sensitivity.isSensitive && !sensitiveWarningReasons) {
      setSensitiveWarningReasons(sensitivity.reasons);
      return;
    }

    executePersist();
  };

  return (
    <div className="space-y-6">
      {/* RAG & Privacy Notice */}
      <section className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0D111A] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <BrainCircuit className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
          <div className="text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-slate-100">
              Base de conhecimento pessoal com recuperação RAG:
            </span>{' '}
            ao fazer perguntas ao Assistente IA, apenas os registros relacionados por busca textual e palavras-chave são recuperados como dados de apoio.
          </div>
        </div>
        <span className="font-mono-tabular text-xs text-slate-400 whitespace-nowrap shrink-0">
          {memories.length} registro(s) na base
        </span>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Form: Create / Edit */}
        <section className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {editingId ? 'Editar memória pessoal' : 'Nova memória pessoal'}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {editingId
                  ? `Atualizando registro ${editingId}.`
                  : 'Registre preferências, objetivos, estudos, trabalho e anotações pessoais.'}
              </p>
            </div>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                aria-label="Cancelar edição"
                className="rounded-lg border border-white/[0.08] bg-[#121826] p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-950/25 px-3 py-2.5 text-xs text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{formError}</span>
            </div>
          ) : null}

          {formFeedback ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2.5 text-xs text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{formFeedback}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="mem-title" className="block text-xs font-medium text-slate-300">
                Título *
              </label>
              <input
                id="mem-title"
                type="text"
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setSensitiveWarningReasons(null);
                }}
                placeholder="Ex: Horário preferido para estudar"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mem-cat" className="block text-xs font-medium text-slate-300">
                Categoria *
              </label>
              <select
                id="mem-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {MEMORY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {MEMORY_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mem-keywords" className="block text-xs font-medium text-slate-300">
                Palavras-chave
              </label>
              <input
                id="mem-keywords"
                type="text"
                value={keywordsInput}
                onChange={(e) => {
                  setKeywordsInput(e.target.value);
                  setSensitiveWarningReasons(null);
                }}
                placeholder="Ex: python, estudos, noite, carreira"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Separe por vírgula para melhorar a precisão da busca RAG.
              </p>
            </div>

            <div>
              <label htmlFor="mem-content" className="block text-xs font-medium text-slate-300">
                Conteúdo *
              </label>
              <textarea
                id="mem-content"
                rows={4}
                required
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setSensitiveWarningReasons(null);
                }}
                placeholder="Descreva a informação que o assistente deve lembrar..."
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* Sensitive Info Confirmation Prompt */}
            {sensitiveWarningReasons ? (
              <div
                role="alert"
                className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-3.5 text-xs text-amber-100 space-y-3"
              >
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="space-y-1">
                    <p className="font-semibold">Informação pessoal sensível detectada</p>
                    <p className="leading-relaxed text-amber-200/90">
                      Identificamos possível conteúdo sensível ({sensitiveWarningReasons.join(', ')}). Deseja confirmar o armazenamento local deste registro?
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSensitiveWarningReasons(null)}
                    className="rounded-md border border-white/[0.1] bg-[#121826] px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={executePersist}
                    className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500"
                  >
                    Confirmar armazenamento
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {editingId ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Salvar alterações</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Salvar na memória</span>
                    </>
                  )}
                </button>

                {editingId ? (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#121826] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Cancelar
                  </button>
                ) : null}
              </div>
            )}
          </form>
        </section>

        {/* Knowledge Base List + RAG Search + Clear All */}
        <section className="lg:col-span-8 rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/[0.06] pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Base de memória pessoal</h2>
              <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                {search.trim()
                  ? `${displayedEntries.length} registro(s) relevante(s) encontrado(s) para "${search.trim()}"`
                  : `${displayedEntries.length} registro(s) armazenado(s) localmente`}
              </p>
            </div>

            {memories.length > 0 && !confirmClearAll ? (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-950/20 px-3 py-1.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-950/40 self-start sm:self-center whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apagar tudo</span>
              </button>
            ) : null}
          </div>

          {/* Clear All Confirmation Banner */}
          {confirmClearAll ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border border-red-500/40 bg-red-950/25 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-xs text-red-200">
                Confirmar exclusão permanente de todas as {memories.length} informação(ões) armazenadas na Memória Pessoal?
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="rounded-lg border border-white/[0.1] bg-[#121826] px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAllMemories();
                    resetForm();
                    setConfirmClearAll(false);
                    setFormFeedback('Todas as informações da Memória Pessoal foram apagadas.');
                  }}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
                >
                  Confirmar exclusão total
                </button>
              </div>
            </div>
          ) : null}

          {/* Search + Category Filter */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar por título, conteúdo, palavras-chave ou ID..."
                aria-label="Pesquisar na Memória Pessoal"
                className="w-full rounded-lg border border-white/[0.1] bg-[#080B12] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <select
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value as 'todas' | MemoryCategory)}
              aria-label="Filtrar categoria"
              className="rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="todas">Todas as categorias</option>
              {MEMORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {MEMORY_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          {displayedEntries.length === 0 ? (
            <EmptyState
              icon={BrainCircuit}
              title={
                memories.length === 0
                  ? 'Memória pessoal vazia'
                  : 'Nenhum registro relacionado encontrado'
              }
              description={
                memories.length === 0
                  ? 'Adicione preferências, metas, estudos, notas de trabalho ou anotações pessoais para o Assistente IA consultar via RAG.'
                  : 'Tente outros termos de busca ou altere o filtro de categoria.'
              }
            />
          ) : (
            <ul className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#090C13]">
              {displayedEntries.map(({ note, score, matchedTerms }) => {
                const isConfirming = confirmDeleteId === note.id;
                return (
                  <li
                    key={note.id}
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-100">{note.title}</p>
                        <span className="font-mono-tabular text-[11px] text-slate-500">
                          {note.id}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-line">
                        {note.content}
                      </p>

                      {note.keywords.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <Tag className="h-3 w-3 text-slate-500 shrink-0" aria-hidden="true" />
                          {note.keywords.map((kw) => (
                            <span
                              key={kw}
                              className="rounded border border-white/[0.08] bg-[#121826] px-2 py-0.5 text-[11px] text-slate-300"
                            >
                              {kw}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <p className="pt-1 text-[11px] text-slate-500 tabular-nums">
                        <span className="text-blue-300/90 font-medium">
                          {MEMORY_CATEGORY_LABELS[note.category]}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>Criado em {formatShortDatePtBR(note.createdAt)}</span>
                        {score !== null && matchedTerms.length > 0 ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-violet-300">
                              Correspondência: {matchedTerms.slice(0, 4).join(', ')}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-white/[0.1] bg-[#121826] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteMemoryNote(note.id);
                              if (editingId === note.id) resetForm();
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-md bg-red-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-red-500"
                          >
                            Confirmar exclusão
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(note)}
                            aria-label={`Editar memória ${note.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-[#121826] text-slate-400 transition-colors hover:border-blue-500/40 hover:text-blue-300"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(note.id)}
                            aria-label={`Excluir memória ${note.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-[#121826] text-slate-400 transition-colors hover:border-red-500/40 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
