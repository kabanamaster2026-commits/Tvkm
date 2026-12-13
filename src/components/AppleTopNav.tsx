import React from 'react';
import {
  Home, Film, Clapperboard, Tv, Radio, Music2, Puzzle, Search, Bookmark, Sparkles,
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
  { id: 'tv', label: 'TV em direto', icon: Tv },
  { id: 'radio', label: 'Rádio', icon: Radio },
  { id: 'music', label: 'Música', icon: Music2 },
  { id: 'extensions', label: 'Fontes', icon: Puzzle },
];

export const AppleTopNav: React.FC<AppleTopNavProps> = ({
  activeTab, onChangeTab, onOpenSearch, showMyListOnly, onToggleMyList, myListCount,
}) => (
  <header data-tv-group="topnav" className="tvkm-topbar sticky top-0 z-40">
    <div className="tvkm-topbar-inner">
      <button
        type="button"
        onClick={() => onChangeTab('home')}
        className="tvkm-brand tv-focusable"
        aria-label="TVKM — Início"
      >
        <span className="tvkm-brand-mark"><Sparkles className="w-6 h-6" strokeWidth={2.5} /></span>
        <span className="tvkm-brand-copy"><strong>TVKM</strong><small>ENTRETENIMENTO</small></span>
      </button>

      <nav data-tv-row="true" aria-label="Navegação principal" className="tvkm-nav">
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
              className={`tvkm-nav-item tv-focusable ${isActive ? 'is-active' : ''}`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="tvkm-actions" data-tv-row="true">
        <button type="button" onClick={onOpenSearch} aria-label="Pesquisar" className="tvkm-icon-button tv-focusable">
          <Search className="w-[19px] h-[19px]" /><span>Pesquisar</span>
        </button>
        <button
          type="button"
          data-tv-active={showMyListOnly ? 'true' : undefined}
          onClick={onToggleMyList}
          aria-label="A minha lista"
          className={`tvkm-icon-button tv-focusable ${showMyListOnly ? 'is-active' : ''}`}
        >
          <Bookmark className="w-[19px] h-[19px]" />
          <span>A minha lista</span>
          {myListCount > 0 && <b className="tvkm-count">{myListCount}</b>}
        </button>
      </div>
    </div>
  </header>
);
