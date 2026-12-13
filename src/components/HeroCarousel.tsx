import React, { useEffect, useState } from 'react';
import { Play, Info, Bookmark, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { GENERATED_IMAGES } from '../data/defaults';
import type { MediaCatalogItem } from '../types/media';

interface HeroCarouselProps {
  items: MediaCatalogItem[];
  badgeText: string;
  fallbackTitle: string;
  fallbackDescription: string;
  myList: MediaCatalogItem[];
  onWatchNow: (item: MediaCatalogItem) => void;
  onOpenDetails: (item: MediaCatalogItem) => void;
  onToggleMyList: (item: MediaCatalogItem) => void;
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({
  items,
  badgeText,
  fallbackTitle,
  fallbackDescription,
  myList,
  onWatchNow,
  onOpenDetails,
  onToggleMyList,
}) => {
  const slides = items.slice(0, 8);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (index >= slides.length && slides.length > 0) {
      setIndex(0);
    }
  }, [slides.length, index]);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  const active = slides[index] || null;
  const inList = active ? myList.some((m) => m.id === active.id && m.type === active.type) : false;

  const stepSlide = (delta: number) => {
    if (slides.length <= 1) return;
    setIndex((prev) => (prev + delta + slides.length) % slides.length);
  };

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      className="tvkm-hero relative min-h-[410px] md:min-h-[510px] flex items-end overflow-hidden border-b border-white/[0.08]"
    >
      <img
        key={active?.id || 'hero-fallback'}
        src={active?.background || active?.poster || GENERATED_IMAGES.heroCinema}
        alt={active?.name || 'KM Play'}
        referrerPolicy="no-referrer"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.heroCinema;
        }}
        className="absolute inset-0 w-full h-full object-cover object-center opacity-75 transition-opacity duration-500"
      />
      <div className="tvkm-hero-shade absolute inset-0 bg-gradient-to-t from-[#080507] via-[#080507]/55 to-black/25" />
      <div className="tvkm-hero-shade tvkm-hero-shade-side absolute inset-0 bg-gradient-to-r from-[#080507]/95 via-[#080507]/60 to-transparent" />

      <div className="tvkm-hero-content relative z-10 w-full max-w-[1800px] mx-auto px-5 md:px-10 py-12 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs font-mono-nums uppercase tracking-[0.2em] text-[#FF3B30] font-semibold">
              {badgeText}
            </p>
            {active?.type && (
              <span className="text-[11px] font-mono-nums uppercase px-2.5 py-0.5 rounded-full bg-white/[0.12] border border-white/15 text-zinc-200">
                {active.type === 'series' ? 'Série' : 'Filme'}
              </span>
            )}
            {slides.length > 1 && (
              <span className="text-[11px] font-mono-nums text-zinc-400">
                {index + 1} / {slides.length}
              </span>
            )}
          </div>

          <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-extrabold text-white tracking-tight text-balance">
            {active?.name || fallbackTitle}
          </h1>

          <p className="text-sm md:text-base text-zinc-200 leading-relaxed line-clamp-3 max-w-2xl">
            {active?.description || fallbackDescription}
          </p>

          {active && (
            <p className="text-xs md:text-sm font-mono-nums text-zinc-300">
              {[
                active.releaseInfo?.slice(0, 4),
                active.imdbRating ? `${active.imdbRating} ★ IMDb` : null,
                active.genres?.slice(0, 3).join(', '),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}

          <div data-tv-row="true" className="flex flex-wrap items-center gap-3 pt-1">
            {active && (
              <>
                <button
                  type="button"
                  onClick={() => onWatchNow(active)}
                  className="tv-focusable touch-pressable min-h-[48px] px-7 py-2.5 rounded-full bg-white hover:bg-zinc-200 text-black font-bold text-sm flex items-center gap-2 shadow-xl"
                >
                  <Play className="w-4 h-4" fill="currentColor" />
                  <span>Reproduzir</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDetails(active)}
                  className="tv-focusable touch-pressable min-h-[48px] px-5 py-2.5 rounded-full bg-white/[0.14] hover:bg-white/[0.22] backdrop-blur-xl border border-white/15 text-white font-semibold text-sm flex items-center gap-2"
                >
                  <Info className="w-4 h-4" />
                  <span>Mais Detalhes</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleMyList(active)}
                  className="tv-focusable touch-pressable min-h-[48px] px-5 py-2.5 rounded-full bg-white/[0.14] hover:bg-white/[0.22] backdrop-blur-xl border border-white/15 text-white font-semibold text-sm flex items-center gap-2"
                >
                  {inList ? (
                    <Check className="w-4 h-4 text-[#FF3B30]" />
                  ) : (
                    <Bookmark className="w-4 h-4" />
                  )}
                  <span>Favoritos</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Carousel Remote & Touch Controls */}
        {slides.length > 1 && (
          <div className="flex flex-col items-start md:items-end gap-3 shrink-0">
            <div data-tv-row="true" className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Destaque anterior"
                onClick={() => stepSlide(-1)}
                className="tv-focusable touch-pressable min-h-[44px] min-w-[44px] rounded-full bg-white/[0.14] hover:bg-white/[0.24] backdrop-blur-xl border border-white/15 text-white flex items-center justify-center"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Próximo destaque"
                onClick={() => stepSlide(1)}
                className="tv-focusable touch-pressable min-h-[44px] min-w-[44px] rounded-full bg-white/[0.14] hover:bg-white/[0.24] backdrop-blur-xl border border-white/15 text-white flex items-center justify-center"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div data-tv-row="true" className="flex items-center gap-1.5">
              {slides.map((s, i) => (
                <button
                  key={`${s.type}-${s.id}`}
                  type="button"
                  aria-label={`Ir para destaque ${i + 1}: ${s.name}`}
                  onClick={() => setIndex(i)}
                  className={`tv-focusable touch-pressable h-2.5 rounded-full transition-all ${
                    i === index
                      ? 'w-7 bg-[#FF3B30]'
                      : 'w-2.5 bg-white/35 hover:bg-white/60'
                  }`}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
