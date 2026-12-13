import React from 'react';
import {
  Home,
  Film,
  Clapperboard,
  Tv,
  Radio,
  Music2,
  Puzzle,
  Search,
  Bookmark,
} from 'lucide-react';
import type { AppTab } from '../types/media';

interface AppleTopNavProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  onOpenSearch: () => void;
  showMyListOnly: boolean;
  onToggleMyList: () => void;
  myListCount: number;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Início', icon: Home },
  { id: 'movies', label: 'Filmes', icon: Film },
  { id: 'series', label: 'Séries', icon: Clapperboard },
  { id: 'tv', label: 'TV', icon: Tv },
  { id: 'radio', label: 'Rádio', icon: Radio },
  { id: 'music', label: 'Música', icon: Music2 },
  { id: 'extensions', label: 'Extensões', icon: Puzzle },
];

export const AppleTopNav: React.FC<AppleTopNavProps> = ({
  activeTab,
  onChangeTab,
  onOpenSearch,
  showMyListOnly,
  onToggleMyList,
  myListCount,
}) => {
  return (
    <header
      data-tv-group="topnav"
      className="sticky top-0 z-40 bg-black/75 backdrop-blur-2xl border-b border-white/[0.08]"
    >
      <div className="max-w-[1600px] mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-2.5 md:py-3 flex flex-nowrap items-center justify-between gap-2 md:gap-3">
        <button
          type="button"
          onClick={() => onChangeTab('home')}
          className="tv-focusable touch-pressable shrink-0 min-h-[44px] px-1.5 sm:px-2.5 rounded-xl flex items-center gap-2.5 text-left"
        >
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#FF3B30] to-[#99111E] text-white flex items-center justify-center font-display font-extrabold text-sm tracking-tight shadow-md">
            KM
          </span>
          <span className="hidden sm:inline font-display font-bold text-lg tracking-tight text-white">
            KM Play
          </span>
        </button>

        <nav
          data-tv-row="true"
          aria-label="Navegação principal"
          className="order-2 min-w-0 flex-1 lg:flex-none w-auto flex items-center justify-center gap-0.5 sm:gap-1 p-1 rounded-2xl bg-white/[0.07] border border-white/[0.1] backdrop-blur-2xl overflow-x-auto no-scrollbar"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id && !showMyListOnly;
            return (
              <button
                key={item.id}
                type="button"
                data-tv-active={isActive ? 'true' : undefined}
                onClick={() => onChangeTab(item.id)}
                aria-label={item.label}
                title={item.label}
                className={`tv-focusable touch-pressable min-h-[42px] min-w-[40px] px-2 sm:px-2.5 lg:px-3.5 rounded-xl text-xs md:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-white text-black shadow-md'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="hidden xl:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div data-tv-row="true" className="order-3 shrink-0 flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Pesquisar"
            title="Pesquisar"
            className="tv-focusable touch-pressable min-h-[44px] min-w-[42px] px-2.5 xl:px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-white text-xs md:text-sm font-medium flex items-center justify-center gap-2"
          >
            <Search className="w-4 h-4 text-[#FF3B30]" />
            <span className="hidden xl:inline">Pesquisar</span>
          </button>

          <button
            type="button"
            data-tv-active={showMyListOnly ? 'true' : undefined}
            onClick={onToggleMyList}
            aria-label="Favoritos e Lista"
            title="Favoritos e Lista"
            className={`tv-focusable touch-pressable min-h-[44px] min-w-[42px] px-2.5 xl:px-3.5 rounded-xl border text-xs md:text-sm font-medium flex items-center justify-center gap-2 ${
              showMyListOnly
                ? 'bg-white text-black border-white'
                : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/[0.1] text-white'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span className="hidden xl:inline">Favoritos</span>
            {myListCount > 0 && (
              <span className="font-mono-nums text-xs opacity-75">{myListCount}</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
