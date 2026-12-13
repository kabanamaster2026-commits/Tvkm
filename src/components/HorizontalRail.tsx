import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Film } from 'lucide-react';
import type { MediaCatalogItem } from '../types/media';

interface HorizontalRailProps {
  title: string;
  subtitle?: string;
  items: MediaCatalogItem[];
  onSelect: (item: MediaCatalogItem) => void;
  variant?: 'poster' | 'backdrop';
}

export const MediaCardImage: React.FC<{
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}> = ({ src, alt, fallbackTitle, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-black flex flex-col items-center justify-center p-4 text-center ${className}`}
      >
        <Film className="w-7 h-7 text-zinc-500 mb-2" />
        <span className="text-xs font-medium text-zinc-300 line-clamp-2">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};

export const HorizontalRail: React.FC<HorizontalRailProps> = ({
  title,
  subtitle,
  items,
  onSelect,
  variant = 'poster',
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!items.length) return null;

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const offset = Math.round(el.clientWidth * 0.72) * (direction === 'left' ? -1 : 1);
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  return (
    <section className="tvkm-rail space-y-3">
      <div className="flex items-end justify-between gap-4 px-4 sm:px-6 xl:px-10">
        <div className="min-w-0">
          <h2 className="font-display text-lg md:text-2xl font-bold text-white tracking-tight truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs md:text-sm text-zinc-400 mt-0.5 truncate">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-label={`Deslizar ${title} para a esquerda`}
            onClick={() => scrollByAmount('left')}
            className="tv-focusable touch-pressable w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.1] flex items-center justify-center text-white transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label={`Deslizar ${title} para a direita`}
            onClick={() => scrollByAmount('right')}
            className="tv-focusable touch-pressable w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.1] flex items-center justify-center text-white transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        data-tv-row="true"
        className="flex items-stretch gap-4 xl:gap-5 overflow-x-auto no-scrollbar px-4 sm:px-6 xl:px-10 py-3 snap-x snap-mandatory snap-x snap-mandatory"
      >
        {items.map((item) => (
          <button
            key={`${item.type}-${item.id}-${item.sourceAddon || 'c'}`}
            type="button"
            onClick={() => onSelect(item)}
            className={`tv-focusable touch-pressable group snap-start shrink-0 text-left rounded-2xl bg-[#111318]/95 border border-white/[0.1] hover:border-white/30 overflow-hidden transition-transform duration-200 shadow-lg shadow-black/40 ${
              variant === 'backdrop'
                ? 'w-[280px] md:w-[320px] xl:w-[350px]'
                : 'w-[168px] md:w-[200px] xl:w-[216px]'
            }`}
          >
            <div
              className={`relative w-full overflow-hidden bg-zinc-900 ${
                variant === 'backdrop' ? 'aspect-video' : 'aspect-[2/3]'
              }`}
            >
              <MediaCardImage
                src={
                  variant === 'backdrop'
                    ? item.background || item.poster
                    : item.poster || item.background || ''
                }
                alt={item.name}
                fallbackTitle={item.name}
                className="group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#141418] via-[#141418]/60 to-transparent pointer-events-none" />
            </div>

            <div className="p-3.5 md:p-4 space-y-1">
              <h3 className="text-sm font-semibold text-white truncate">{item.name}</h3>
              <p className="text-xs text-zinc-400 truncate font-mono-nums">
                {[
                  item.releaseInfo?.slice(0, 4),
                  item.imdbRating ? `${item.imdbRating} ★` : null,
                  item.type === 'series' ? 'Série' : 'Filme',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};
