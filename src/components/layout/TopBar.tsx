import React from 'react';
import { Menu, Plus } from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import { NavSection } from '../../types/app';

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  assistant: 'Assistente IA',
  calendar: 'Minha Agenda',
  tasks: 'Minhas Tarefas',
  finance: 'Controle Financeiro',
  memory: 'Memória Pessoal',
  meetings: 'Reuniões e Atas',
  settings: 'Configurações',
};

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export function TopBar({ onOpenMobileMenu }: TopBarProps) {
  const { activeSection, openNewMeetingModule } = usePersonalAI();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-6 border-b border-white/[0.08] bg-[#07090F]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menu lateral"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0F1420] text-slate-300 transition-colors hover:bg-[#161D2E] hover:text-white lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 whitespace-nowrap">Personal AI</span>
          <span className="hidden sm:inline text-slate-600" aria-hidden="true">
            /
          </span>
          <h1 className="truncate font-semibold text-slate-100">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={() => openNewMeetingModule()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-medium text-white transition-opacity duration-150 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Nova reunião</span>
        </button>
      </div>
    </header>
  );
}
