import React from 'react';
import {
  BrainCircuit,
  CalendarDays,
  CheckSquare,
  FileAudio2,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import { NavSection } from '../../types/app';

interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'assistant', label: 'Assistente IA', icon: MessageSquareText },
  { id: 'calendar', label: 'Minha Agenda', icon: CalendarDays },
  { id: 'tasks', label: 'Minhas Tarefas', icon: CheckSquare },
  { id: 'finance', label: 'Controle Financeiro', icon: Wallet },
  { id: 'memory', label: 'Memória Pessoal', icon: BrainCircuit },
  { id: 'meetings', label: 'Reuniões e Atas', icon: FileAudio2 },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const { activeSection, setActiveSection, settings, metrics } = usePersonalAI();

  const handleNavigate = (section: NavSection) => {
    setActiveSection(section);
    onCloseMobile();
  };

  const userInitials = settings.userName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PA';

  const getCountHint = (id: NavSection): number | null => {
    if (id === 'tasks' && metrics.pendingTasksCount > 0) return metrics.pendingTasksCount;
    if (id === 'meetings' && metrics.pendingReviewMinutesCount > 0) {
      return metrics.pendingReviewMinutesCount;
    }
    if (id === 'calendar' && metrics.upcomingAppointmentsCount > 0) {
      return metrics.upcomingAppointmentsCount;
    }
    return null;
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0A0D14] border-r border-white/[0.08]">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-md"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-sm"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-4 w-4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3v3" />
              <path d="M12 18v3" />
              <path d="M3 12h3" />
              <path d="M18 12h3" />
              <circle cx="12" cy="12" r="4" />
            </svg>
          </span>
          <span className="text-base font-semibold tracking-tight text-slate-50 whitespace-nowrap">
            Personal AI
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu lateral"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Navegação principal" className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const countHint = getCountHint(item.id);

            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group flex w-full min-h-[42px] items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                    isActive
                      ? 'bg-gradient-to-r from-blue-600/20 to-violet-600/15 text-slate-50 border border-blue-500/30'
                      : 'text-slate-400 border border-transparent hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors ${
                        isActive ? 'text-blue-400' : 'text-slate-500 group-hover:text-slate-300'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {countHint !== null ? (
                    <span className="tabular-nums text-xs text-slate-400 shrink-0">
                      {countHint}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Bottom User Block */}
      <div className="border-t border-white/[0.06] px-4 py-3.5">
        <button
          type="button"
          onClick={() => handleNavigate('settings')}
          className="flex w-full items-center gap-3 rounded-lg p-1.5 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#151C2C] border border-white/[0.08] text-xs font-semibold text-blue-300">
            {userInitials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-slate-200">
              {settings.userName || 'Usuário'}
            </span>
            <span className="block truncate text-xs text-slate-500">
              Armazenamento local
            </span>
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block lg:w-[260px] lg:shrink-0">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[272px] max-w-[85vw] h-full">{navContent}</div>
        </div>
      ) : null}
    </>
  );
}
