import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Database,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import { MeetingAudioSource, SettingsTab } from '../../types/app';
import { AUDIO_SOURCE_LABELS, TRANSCRIPTION_ENGINES } from '../../utils/formatters';

export function SettingsView() {
  const {
    settings,
    updateSettings,
    settingsTab,
    setSettingsTab,
    meetings,
    tasks,
    events,
    financeEntries,
    memories,
    geminiHealth,
    resetAllLocalData,
  } = usePersonalAI();

  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-6">
      {/* Settings Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0D111A] p-1.5 w-fit">
        {(
          [
            { id: 'ia_transcricao', label: 'IA e Transcrição', icon: Cpu },
            { id: 'perfil', label: 'Perfil e Preferências', icon: UserCog },
            { id: 'dados', label: 'Dados Locais', icon: Database },
          ] as { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSettingsTab(tab.id)}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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

      {/* Tab 1: IA e Transcrição */}
      {settingsTab === 'ia_transcricao' ? (
        <div className="space-y-6">
          {/* Security & Backend Architecture Note */}
          <div className="flex items-start gap-3 rounded-xl border border-blue-500/25 bg-blue-950/20 px-5 py-4">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
            <div className="text-xs leading-relaxed text-slate-300">
              <span className="font-semibold text-slate-100">
                Credenciais gerenciadas exclusivamente no servidor.
              </span>{' '}
              Nenhuma chave de API é solicitada ou armazenada no navegador. Todas as chamadas ao Google Gemini para chat, leitura de comprovantes, transcrição de reuniões e minutas passam exclusivamente pelo servidor.
            </div>
          </div>

          {/* Primary AI Engine */}
          <section className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-4">
            <div className="border-b border-white/[0.06] pb-4">
              <h2 className="text-base font-semibold text-slate-100">
                Assistente e Processamento Multimodal
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Motor principal utilizado para o Assistente IA, análise financeira multimodal, resumos e geração de atas.
              </p>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-blue-500/50 bg-blue-600/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
                  <span className="text-sm font-semibold text-slate-100">
                    Google Gemini — Cota Gratuita
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Selecionado por padrão para operar o Assistente IA ({geminiHealth.model}) via servidor seguro.
                </p>
              </div>
              {geminiHealth.checked ? (
                geminiHealth.configured ? (
                  <span className="text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
                    Assistente IA conectado ao servidor
                  </span>
                ) : (
                  <span className="text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
                    Chave GEMINI_API_KEY pendente no servidor
                  </span>
                )
              ) : (
                <span className="text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">
                  Verificando servidor...
                </span>
              )}
            </div>
          </section>

          {/* Transcription Engines */}
          <section className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
            <div className="border-b border-white/[0.06] pb-4">
              <h2 className="text-base font-semibold text-slate-100">
                Motor de Transcrição de Áudio (Reuniões e Atas)
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Google Gemini — Cota Gratuita é o motor padrão integrado e ativo. Provedores externos permanecem listados para expansão futura quando suas credenciais forem configuradas no servidor.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2" role="radiogroup" aria-label="Motor de transcrição">
              {TRANSCRIPTION_ENGINES.map((engine) => {
                const isSelected = settings.transcriptionEngine === engine.id;
                const isEngineConfigured =
                  engine.id === 'gemini_free' ? geminiHealth.configured : false;
                return (
                  <button
                    key={engine.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => updateSettings({ transcriptionEngine: engine.id })}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      isSelected
                        ? 'border-blue-500/60 bg-blue-600/12'
                        : 'border-white/[0.08] bg-[#080B12] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-100">
                          {engine.name}
                        </span>
                        <span
                          className={`h-4 w-4 shrink-0 rounded-full border flex items-center justify-center mt-0.5 ${
                            isSelected ? 'border-blue-400 bg-blue-500' : 'border-slate-600'
                          }`}
                        >
                          {isSelected ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          ) : null}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-400">
                        {engine.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
                      <span className="text-slate-400">
                        {engine.provider} · {engine.badgeLabel}
                      </span>
                      {engine.id === 'gemini_free' ? (
                        isEngineConfigured ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 whitespace-nowrap shrink-0">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            <span>Ativo no servidor</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-300 whitespace-nowrap shrink-0">
                            <AlertCircle className="h-3 w-3" aria-hidden="true" />
                            <span>Chave pendente</span>
                          </span>
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-300 whitespace-nowrap shrink-0">
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          <span>Não configurado</span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}

      {/* Tab 2: Perfil e Preferências */}
      {settingsTab === 'perfil' ? (
        <section className="max-w-2xl rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
          <div className="border-b border-white/[0.06] pb-4">
            <h2 className="text-base font-semibold text-slate-100">Perfil e preferências</h2>
            <p className="mt-1 text-xs text-slate-400">
              Personalize a saudação do Dashboard e o padrão de entrada de áudio nas reuniões.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="pref-username" className="block text-xs font-medium text-slate-300">
                Nome de exibição
              </label>
              <input
                id="pref-username"
                type="text"
                value={settings.userName}
                onChange={(e) => updateSettings({ userName: e.target.value })}
                placeholder="Seu nome"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="pref-audio" className="block text-xs font-medium text-slate-300">
                Fonte de áudio padrão para novas reuniões
              </label>
              <select
                id="pref-audio"
                value={settings.defaultAudioSource}
                onChange={(e) =>
                  updateSettings({
                    defaultAudioSource: e.target.value as MeetingAudioSource,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {(Object.keys(AUDIO_SOURCE_LABELS) as MeetingAudioSource[]).map((key) => (
                  <option key={key} value={key}>
                    {AUDIO_SOURCE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
      ) : null}

      {/* Tab 3: Dados Locais */}
      {settingsTab === 'dados' ? (
        <section className="max-w-2xl rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
          <div className="border-b border-white/[0.06] pb-4">
            <h2 className="text-base font-semibold text-slate-100">Armazenamento local</h2>
            <p className="mt-1 text-xs text-slate-400">
              Neste protótipo, todos os registros são persistidos localmente no navegador sem exigir banco de dados externo.
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-white/[0.06] bg-[#080B12] p-3.5">
              <dt className="text-xs text-slate-400">Reuniões</dt>
              <dd className="mt-1 font-mono-tabular text-lg font-semibold text-slate-100">
                {meetings.length}
              </dd>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#080B12] p-3.5">
              <dt className="text-xs text-slate-400">Tarefas</dt>
              <dd className="mt-1 font-mono-tabular text-lg font-semibold text-slate-100">
                {tasks.length}
              </dd>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#080B12] p-3.5">
              <dt className="text-xs text-slate-400">Compromissos</dt>
              <dd className="mt-1 font-mono-tabular text-lg font-semibold text-slate-100">
                {events.length}
              </dd>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#080B12] p-3.5">
              <dt className="text-xs text-slate-400">Lançamentos</dt>
              <dd className="mt-1 font-mono-tabular text-lg font-semibold text-slate-100">
                {financeEntries.length}
              </dd>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#080B12] p-3.5">
              <dt className="text-xs text-slate-400">Memórias</dt>
              <dd className="mt-1 font-mono-tabular text-lg font-semibold text-slate-100">
                {memories.length}
              </dd>
            </div>
          </dl>

          <div className="border-t border-white/[0.06] pt-4">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-red-500/40 bg-red-950/20 px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-950/40"
              >
                Limpar todos os dados locais
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-500/40 bg-red-950/20 p-4">
                <p className="text-xs text-red-200 flex-1 min-w-[200px]">
                  Confirmar exclusão permanente de todos os registros salvos localmente neste navegador?
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-white/[0.1] bg-[#121826] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#192234]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetAllLocalData();
                      setConfirmReset(false);
                    }}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
                  >
                    Confirmar limpeza
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
