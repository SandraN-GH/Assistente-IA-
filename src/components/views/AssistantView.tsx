import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  RefreshCw,
  SendHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import { formatTimePtBR } from '../../utils/formatters';
import { EmptyState } from '../common/EmptyState';
import { MarkdownMessage } from '../common/MarkdownMessage';

const SUGGESTED_QUESTIONS: Array<{ title: string; prompt: string }> = [
  {
    title: 'Salvar memória de estudo',
    prompt: 'Lembre-se de que estou estudando Python.',
  },
  {
    title: 'Consultar metas profissionais',
    prompt: 'Quais são minhas metas profissionais?',
  },
  {
    title: 'Consultar atas de reuniões',
    prompt: 'Quais decisões e pendências estão registradas nas minhas reuniões?',
  },
  {
    title: 'Registrar despesa de hoje',
    prompt: 'Gastei R$ 35,00 com alimentação hoje.',
  },
  {
    title: 'Consultar gastos do mês',
    prompt: 'Quanto gastei este mês?',
  },
  {
    title: 'Agendar reunião',
    prompt: 'Agende uma reunião amanhã às 14h.',
  },
];

export function AssistantView() {
  const {
    messages,
    assistantLoading,
    assistantError,
    clearAssistantError,
    geminiHealth,
    sendAssistantPrompt,
    retryLastAssistantPrompt,
    startNewConversation,
    meetings,
    tasks,
    events,
    financeEntries,
    memories,
    setActiveSection,
    setSettingsTab,
  } = usePersonalAI();

  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, assistantLoading, assistantError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || assistantLoading) return;
    const text = input;
    setInput('');
    await sendAssistantPrompt(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!input.trim() || assistantLoading) return;
      const text = input;
      setInput('');
      void sendAssistantPrompt(text);
    }
  };

  const handleSuggestionClick = async (prompt: string) => {
    if (assistantLoading) return;
    setInput('');
    await sendAssistantPrompt(prompt);
  };

  const registeredItemsCount =
    meetings.length + tasks.length + events.length + financeEntries.length + memories.length;

  return (
    <div className="flex flex-col gap-5">
      {/* Top Backend & Context Info Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0D111A] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
          <div className="text-xs leading-relaxed text-slate-300 min-w-0">
            <span className="font-semibold text-slate-100">
              Google Gemini — Cota Gratuita ({geminiHealth.model})
            </span>
            <span className="text-slate-500" aria-hidden="true">
              {' '}
              ·{' '}
            </span>
            <span className="tabular-nums text-slate-400">
              America/Sao_Paulo · {registeredItemsCount} registro(s) sincronizados
            </span>
            {geminiHealth.checked && !geminiHealth.configured ? (
              <span className="block mt-0.5 text-amber-300">
                Chave GEMINI_API_KEY não detectada no servidor. Configure em Settings &gt; Secrets para habilitar as respostas.
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSettingsTab('ia_transcricao');
            setActiveSection('settings');
          }}
          className="inline-flex min-h-[36px] items-center rounded-lg border border-white/[0.1] bg-[#131926] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#192234] whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          Configurações de IA
        </button>
      </div>

      {/* Main Chat Surface */}
      <section className="flex min-h-[580px] max-h-[calc(100vh-210px)] flex-col rounded-xl border border-white/[0.08] bg-[#0D111A]">
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-100">Assistente IA</h2>
            <p className="text-xs text-slate-400">
              Comandos em linguagem natural integrados à Agenda, Tarefas, Finanças, Memória Pessoal e Reuniões/Atas
            </p>
          </div>

          <button
            type="button"
            onClick={startNewConversation}
            disabled={assistantLoading || (messages.length === 0 && !assistantError)}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-white/[0.1] bg-[#131926] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1A2334] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
            <span>Nova conversa</span>
          </button>
        </div>

        {/* Messages History */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {messages.length === 0 && !assistantLoading ? (
            <div className="space-y-6 py-2">
              <EmptyState
                icon={MessageSquareText}
                title="Como posso ajudar hoje?"
                description="Peça para agendar compromissos, criar ou concluir tarefas, consultar pendências atrasadas, finanças ou reuniões cadastradas."
              />

              <div className="space-y-2.5">
                <p className="text-xs font-medium text-slate-400 text-center">
                  Sugestões de comandos
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SUGGESTED_QUESTIONS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void handleSuggestionClick(item.prompt)}
                      disabled={assistantLoading}
                      className="rounded-xl border border-white/[0.08] bg-[#080B12] p-3.5 text-left transition-colors hover:border-blue-500/40 hover:bg-[#101624] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    >
                      <span className="block text-xs font-semibold text-slate-100">
                        {item.title}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-slate-400">
                        {item.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-3xl rounded-xl px-4 py-3.5 ${
                        isUser
                          ? 'bg-gradient-to-br from-blue-600 to-violet-600 text-white'
                          : 'border border-white/[0.08] bg-[#121826] text-slate-100'
                      }`}
                    >
                      {!isUser && msg.executedActions && msg.executedActions.length > 0 ? (
                        <div className="mb-3 space-y-1 border-b border-white/[0.08] pb-2.5">
                          {msg.executedActions.map((act, idx) => (
                            <p
                              key={`${msg.id}_act_${idx}`}
                              className={`flex items-center gap-1.5 text-[11px] ${
                                act.ok ? 'text-emerald-300' : 'text-amber-300'
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{act.summary}</span>
                            </p>
                          ))}
                        </div>
                      ) : null}

                      {isUser ? (
                        <p className="whitespace-pre-line text-sm leading-relaxed">
                          {msg.content}
                        </p>
                      ) : (
                        <MarkdownMessage content={msg.content} />
                      )}

                      <div
                        className={`mt-2 flex items-center gap-2 text-[11px] tabular-nums ${
                          isUser ? 'text-blue-100/80 justify-end' : 'text-slate-500'
                        }`}
                      >
                        <span>{isUser ? 'Você' : 'Personal AI'}</span>
                        {!isUser && msg.model ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{msg.model}</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span>{formatTimePtBR(msg.timestamp)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Processing indicator */}
              {assistantLoading ? (
                <div className="flex justify-start" aria-live="polite">
                  <div className="inline-flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#121826] px-4 py-3 text-xs text-slate-300">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-400" aria-hidden="true" />
                    <span>Personal AI está processando sua solicitação...</span>
                  </div>
                </div>
              ) : null}

              {/* API Error & Rate-limit Banner */}
              {assistantError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/35 bg-red-950/25 p-4 text-xs text-red-200 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="font-semibold text-red-100">
                          Não foi possível concluir a resposta
                        </p>
                        <p className="leading-relaxed text-red-200/90">
                          {assistantError.message}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={clearAssistantError}
                      aria-label="Fechar aviso de erro"
                      className="rounded p-1 text-red-300 hover:bg-red-500/20 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() => void retryLastAssistantPrompt()}
                      disabled={assistantLoading}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-400/30 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-500/25 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tentar novamente</span>
                    </button>
                  </div>
                </div>
              ) : null}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Quick Suggestions Strip when conversation is active */}
        {messages.length > 0 ? (
          <div className="flex items-center gap-2 overflow-x-auto border-t border-white/[0.06] bg-[#0A0E16] px-4 py-2.5">
            <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
              Sugestões:
            </span>
            {SUGGESTED_QUESTIONS.map((item) => (
              <button
                key={item.title}
                type="button"
                disabled={assistantLoading}
                onClick={() => void handleSuggestionClick(item.prompt)}
                className="rounded-md border border-white/[0.08] bg-[#121826] px-2.5 py-1 text-[11px] text-slate-300 transition-colors hover:border-blue-500/40 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {item.title}
              </button>
            ))}
          </div>
        ) : null}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-white/[0.06] bg-[#090C13] p-4 rounded-b-xl"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={assistantLoading}
              placeholder="Ex: Agende uma reunião amanhã às 14h ou Crie uma tarefa para estudar JavaScript..."
              aria-label="Campo de mensagem para o Assistente IA"
              className="flex-1 resize-none rounded-lg border border-white/[0.1] bg-[#0D111A] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
            />

            <button
              type="submit"
              disabled={!input.trim() || assistantLoading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-xs font-medium text-white transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              {assistantLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Processando...</span>
                </>
              ) : (
                <>
                  <span>Enviar</span>
                  <SendHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
