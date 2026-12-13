import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Play,
  Bookmark,
  Check,
  Film,
  Copy,
  Captions,
  Tv,
  Loader2,
} from 'lucide-react';
import { GENERATED_IMAGES } from '../data/defaults';
import type { DebridConfig } from '../data/defaults';
import { rankSubtitlesForStream } from '../utils/subtitleMatch';
import { apiFetch } from '../lib/apiClient';
import type {
  AddonStreamGroup,
  EpisodeItem,
  MediaCatalogItem,
  MediaMetaDetail,
  StreamCandidate,
  StremioAddon,
  SubtitleTrack,
} from '../types/media';
import type { ActiveVideoPlayback } from './VideoPlaybackOverlay';

interface MediaDetailModalProps {
  item: MediaCatalogItem;
  addons: StremioAddon[];
  debrid: DebridConfig;
  inMyList: boolean;
  autoPlayOnReady?: boolean;
  focusManualNonce?: number;
  onToggleMyList: (item: MediaCatalogItem) => void;
  onClose: () => void;
  onStartPlayback: (playback: ActiveVideoPlayback, item: MediaCatalogItem, ep?: EpisodeItem) => void;
}

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
  item,
  addons,
  debrid,
  inMyList,
  autoPlayOnReady = false,
  focusManualNonce = 0,
  onToggleMyList,
  onClose,
  onStartPlayback,
}) => {
  const [detail, setDetail] = useState<MediaMetaDetail | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [selectedEpisode, setSelectedEpisode] = useState<EpisodeItem | null>(null);

  const [streamGroups, setStreamGroups] = useState<AddonStreamGroup[]>([]);
  const [loadingStreams, setLoadingStreams] = useState(false);
  const [streamRefreshNonce, setStreamRefreshNonce] = useState(0);
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [resolvingDebridId, setResolvingDebridId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const autoLaunchPendingRef = useRef<boolean>(autoPlayOnReady);
  const manualSourcesRef = useRef<HTMLDivElement>(null);

  const focusManualSources = (noticeMessage?: string) => {
    if (noticeMessage) setActionNotice(noticeMessage);
    window.setTimeout(() => {
      const container = manualSourcesRef.current;
      if (!container) return;
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const firstFocusable = container.querySelector<HTMLElement>('.tv-focusable:not([disabled])');
      firstFocusable?.focus({ preventScroll: true });
    }, 90);
  };

  useEffect(() => {
    autoLaunchPendingRef.current = autoPlayOnReady;
  }, [item, autoPlayOnReady]);

  useEffect(() => {
    if (focusManualNonce > 0) {
      focusManualSources('Escolhe manualmente outra fonte da lista abaixo.');
    }
  }, [focusManualNonce]);

  // Fetch Cinemeta + TV Portuguesa aggregated metadata (with episode thumbnails)
  useEffect(() => {
    let active = true;
    setLoadingMeta(true);
    setDetail(null);
    setSelectedEpisode(null);

    apiFetch(
      `/api/nuvio/meta?type=${encodeURIComponent(item.type)}&id=${encodeURIComponent(item.imdbId || item.id)}`
    )
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const meta: MediaMetaDetail = data.meta || item;
        setDetail(meta);
        if (meta.seasons && meta.seasons.length > 0) {
          const firstSeason = meta.seasons[0];
          setSelectedSeason(firstSeason);
          const firstEp = (meta.videos || []).find((v) => v.season === firstSeason) || null;
          setSelectedEpisode(firstEp);
        }
      })
      .catch(() => {
        if (active) setDetail(item);
      })
      .finally(() => {
        if (active) setLoadingMeta(false);
      });

    return () => {
      active = false;
    };
  }, [item]);

  const targetStreamId = useMemo(() => {
    const baseId = detail?.imdbId || item.imdbId || item.id;
    if (item.type === 'series' && selectedEpisode) {
      return selectedEpisode.id.includes(':')
        ? selectedEpisode.id
        : `${baseId}:${selectedEpisode.season}:${selectedEpisode.episode}`;
    }
    return baseId;
  }, [detail, item, selectedEpisode]);

  const streamHintFor = (c: StreamCandidate) =>
    `${c.fileName || ''} ${c.title || ''} ${c.name || ''} ${c.quality || ''}`.trim();

  const buildFallbackQueue = (
    candidates: StreamCandidate[],
    exclude: StreamCandidate
  ): ActiveVideoPlayback['fallbackQueue'] => {
    return candidates
      .filter(
        (c) =>
          c !== exclude &&
          ((c.kind === 'direct' && c.playbackUrl) ||
            (c.kind === 'embed' && c.externalUrl) ||
            (c.kind === 'torrent' && c.torrentStreamUrl))
      )
      .slice(0, 15)
      .map((c) => ({
        label: `${c.addonName} (${c.quality})`,
        mode: (c.kind === 'embed' ? 'embed' : 'video') as 'video' | 'embed',
        url:
          (c.kind === 'direct'
            ? c.playbackUrl
            : c.kind === 'embed'
              ? c.externalUrl
              : c.torrentStreamUrl) || '',
        externalUrl: c.kind === 'direct' ? c.url : c.externalUrl || c.magnetUri,
        streamFormat: c.kind === 'direct' ? c.streamFormat : undefined,
        isTorrent: c.kind === 'torrent',
        matchHint: streamHintFor(c),
      }));
  };

  // Fetch direct streams first (Plavio priority), with PT-PT / PT-BR subtitles ranked first.
  useEffect(() => {
    if (!targetStreamId) return;
    if (item.type === 'series' && !selectedEpisode && loadingMeta) return;

    let active = true;
    const enabledStreamAddons = addons.filter(
      (a) => a.enabled && a.resources.includes('stream') && a.types.includes(item.type)
    );

    setLoadingStreams(true);
    setActionNotice(null);

    Promise.all([
      apiFetch('/api/nuvio/streams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: item.type,
          id: targetStreamId,
          addons: enabledStreamAddons.map((a) => ({
            id: a.id,
            name: a.name,
            endpoint: a.endpoint,
          })),
        }),
      }).then((r) => r.json()),
      apiFetch(
        `/api/nuvio/subtitles?type=${encodeURIComponent(item.type)}&id=${encodeURIComponent(targetStreamId)}`
      ).then((r) => r.json()),
    ])
      .then(([streamsData, subsData]) => {
        if (!active) return;
        const rawGroups: AddonStreamGroup[] = streamsData.groups || [];
        const addonOrder = (id: string) =>
          id === 'plavio' ? 0 : id === 'torrentio' ? 1 : id === 'hdhub' ? 2 : id === 'tv-portuguesa' ? 3 : 4;
        const groups = [...rawGroups]
          .sort((a, b) => addonOrder(a.addonId) - addonOrder(b.addonId))
          .map((g) => ({
            ...g,
            streams: (g.streams || [])
              .filter(
                (s) => !/\b(2160p|4k|uhd)\b/i.test(`${s.quality} ${s.name} ${s.title} ${s.fileName || ''}`)
              )
              .sort((a, b) => {
                if (a.kind === 'torrent' && b.kind === 'torrent') {
                  return (b.seeders || 0) - (a.seeders || 0);
                }
                return 0;
              }),
          }));
        const subs: SubtitleTrack[] = subsData.subtitles || [];
        setStreamGroups(groups);
        setSubtitles(subs);

        if (autoLaunchPendingRef.current) {
          autoLaunchPendingRef.current = false;
          const flat = groups.flatMap((g) => g.streams);
          if (flat.length > 0) {
            void launchBestAutomaticStream(flat, subs);
          } else {
            focusManualSources('Nenhuma fonte automática encontrada. Escolhe uma fonte manualmente abaixo.');
          }
        }
      })
      .catch(() => {
        if (active) setStreamGroups([]);
      })
      .finally(() => {
        if (active) setLoadingStreams(false);
      });

    return () => {
      active = false;
    };
  }, [targetStreamId, item.type, addons, selectedEpisode, loadingMeta, streamRefreshNonce]);

  const seasonEpisodes = useMemo(() => {
    if (!detail?.videos) return [];
    return detail.videos.filter((v) => v.season === selectedSeason);
  }, [detail, selectedSeason]);

  const allStreams = useMemo(() => {
    // Prefer playable direct URLs globally, not an embed/torrent from the first addon.
    // Within each playback type, preserve Plavio -> Torrentio -> HDHub -> TV Portuguesa -> custom.
    const addonRank = (id: string) =>
      id === 'plavio' ? 0 : id === 'torrentio' ? 1 : id === 'hdhub' ? 2 : id === 'tv-portuguesa' ? 3 : 4;
    const kindRank = (kind: StreamCandidate['kind']) =>
      kind === 'direct' ? 0 : kind === 'embed' ? 1 : 2;
    const qualityRank = (quality: string) =>
      quality === '1080P' ? 3 : quality === '720P' ? 2 : quality === '480P' ? 1 : 0;
    return streamGroups
      .flatMap((group) => group.streams)
      .sort((a, b) =>
        kindRank(a.kind) - kindRank(b.kind) ||
        addonRank(a.addonId) - addonRank(b.addonId) ||
        (b.seeders || 0) - (a.seeders || 0) ||
        qualityRank(b.quality) - qualityRank(a.quality)
      );
  }, [streamGroups]);

  const ptSubtitleCount = useMemo(
    () => subtitles.filter((s) => s.lang === 'por' || s.lang === 'pob').length,
    [subtitles]
  );

  const launchBestAutomaticStream = async (
    candidates: StreamCandidate[],
    subsList: SubtitleTrack[],
    epOverride?: EpisodeItem | null
  ) => {
    const ep = epOverride !== undefined ? epOverride : selectedEpisode;
    const firstValid = candidates.find(
      (c) =>
        (c.kind === 'torrent' && (c.torrentStreamUrl || c.magnetUri)) ||
        (c.kind === 'direct' && c.playbackUrl) ||
        (c.kind === 'embed' && c.externalUrl)
    );
    if (firstValid) {
      await handlePlayCandidate(firstValid, subsList, ep, candidates);
      return;
    }

    focusManualSources('Nenhuma fonte automática disponível. Escolhe uma fonte manualmente abaixo.');
  };

  const handlePlayCandidate = async (
    candidate: StreamCandidate,
    subsOverride?: SubtitleTrack[],
    epOverride?: EpisodeItem | null,
    poolOverride?: StreamCandidate[]
  ) => {
    setActionNotice(null);
    const hint = streamHintFor(candidate);
    const activeSubs = rankSubtitlesForStream(subsOverride || subtitles, hint);
    const ep = epOverride !== undefined ? epOverride : selectedEpisode;
    const epSubtitle = ep ? `T${ep.season}:E${ep.episode} · ${ep.title}` : detail?.releaseInfo;
    const fallbackQueue = buildFallbackQueue(poolOverride || allStreams, candidate);

    if (candidate.kind === 'direct' && candidate.playbackUrl) {
      onStartPlayback(
        {
          title: detail?.name || item.name,
          subtitle: epSubtitle || undefined,
          mode: 'video',
          url: candidate.playbackUrl,
          externalUrl: candidate.url,
          streamFormat: candidate.streamFormat,
          subtitles: activeSubs,
          matchHint: hint,
          fallbackQueue,
        },
        item,
        ep || undefined
      );
      return;
    }

    if (candidate.kind === 'embed' && candidate.externalUrl) {
      onStartPlayback(
        {
          title: detail?.name || item.name,
          subtitle: epSubtitle || undefined,
          mode: 'embed',
          url: candidate.externalUrl,
          externalUrl: candidate.externalUrl,
          subtitles: activeSubs,
          matchHint: hint,
          fallbackQueue,
        },
        item,
        ep || undefined
      );
      return;
    }

    // Torrentio: Use Debrid if configured, otherwise stream via built-in WebTorrent engine!
    if (candidate.kind === 'torrent') {
      if (candidate.magnetUri && debrid.provider !== 'none' && debrid.token) {
        try {
          setResolvingDebridId(candidate.magnetUri);
          const resp = await apiFetch('/api/nuvio/debrid-resolve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: debrid.provider,
              token: debrid.token,
              magnet: candidate.magnetUri,
            }),
          });
          const data = await resp.json();
          if (resp.ok && data.playbackUrl) {
            onStartPlayback(
              {
                title: detail?.name || item.name,
                subtitle: epSubtitle || undefined,
                mode: 'video',
                url: data.playbackUrl,
                externalUrl: data.directUrl,
                subtitles: activeSubs,
                matchHint: hint,
                fallbackQueue,
              },
              item,
              ep || undefined
            );
            return;
          }
        } catch {
          // Fall through cleanly to built-in WebTorrent stream
        } finally {
          setResolvingDebridId(null);
        }
      }

      if (candidate.torrentStreamUrl) {
        onStartPlayback(
          {
            title: detail?.name || item.name,
            subtitle: epSubtitle || undefined,
            mode: 'video',
            url: candidate.torrentStreamUrl,
            externalUrl: candidate.magnetUri,
            subtitles: activeSubs,
            isTorrent: true,
            matchHint: hint,
            fallbackQueue,
          },
          item,
          ep || undefined
        );
      }
    }
  };

  const handleCopyMagnet = async (magnetUri: string) => {
    try {
      await navigator.clipboard.writeText(magnetUri);
      setCopiedId(magnetUri);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      setActionNotice('Não foi possível copiar o link Magnet.');
    }
  };

  const handleEpisodeClickPlay = (ep: EpisodeItem) => {
    if (selectedEpisode?.id === ep.id) {
      if (allStreams.length > 0) {
        void launchBestAutomaticStream(allStreams, subtitles, ep);
      } else {
        autoLaunchPendingRef.current = true;
      }
      return;
    }
    autoLaunchPendingRef.current = true;
    setSelectedEpisode(ep);
  };

  const handlePlayTrailer = () => {
    const trailer = detail?.trailers?.[0];
    if (!trailer?.source) return;
    onStartPlayback(
      {
        title: `${detail?.name || item.name} — Trailer`,
        mode: 'youtube',
        url: `https://www.youtube-nocookie.com/embed/${trailer.source}?autoplay=1&rel=0`,
        externalUrl: `https://www.youtube.com/watch?v=${trailer.source}`,
      },
      item
    );
  };

  const heroBackdrop =
    detail?.background || item.background || item.poster || GENERATED_IMAGES.heroCinema;

  return (
    <div
      data-tv-modal="true"
      role="dialog"
      aria-modal="true"
      aria-label={detail?.name || item.name}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl overflow-y-auto sleek-scroll"
    >
      <div className="min-h-screen py-6 px-4 md:px-8 flex items-end md:items-start justify-center">
        <div className="w-full max-w-5xl rounded-3xl bg-[#120D10]/95 border border-white/[0.14] overflow-hidden shadow-2xl">
          {/* Apple TV Submenu Hero */}
          <div className="relative h-[300px] md:h-[390px] w-full bg-zinc-950 overflow-hidden">
            <img
              src={heroBackdrop}
              alt={item.name}
              referrerPolicy="no-referrer"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.heroCinema;
              }}
              className="w-full h-full object-cover opacity-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#120D10] via-[#120D10]/55 to-black/30" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#120D10]/95 via-[#120D10]/45 to-transparent" />

            <button
              type="button"
              onClick={onClose}
              aria-label="Voltar"
              className="tv-focusable touch-pressable absolute top-4 right-4 z-20 min-h-[44px] px-4 rounded-full bg-black/75 hover:bg-black border border-white/20 text-white flex items-center justify-center gap-2 text-xs font-semibold"
            >
              <X className="w-4 h-4" />
              <span>Voltar</span>
            </button>

            <div className="absolute inset-x-0 bottom-0 p-6 md:p-8 space-y-3 max-w-3xl">
              <h2 className="font-display text-3xl md:text-4xl font-extrabold text-white tracking-tight text-balance">
                {detail?.name || item.name}
              </h2>

              <p className="text-xs md:text-sm text-zinc-300 font-mono-nums">
                {[
                  detail?.releaseInfo || item.releaseInfo,
                  detail?.runtime,
                  detail?.imdbRating ? `${detail.imdbRating} ★ IMDb` : null,
                  detail?.genres?.slice(0, 3).join(', '),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>

              <div data-tv-row="true" className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={() => {
                    if (loadingStreams && allStreams.length === 0) {
                      autoLaunchPendingRef.current = true;
                      return;
                    }
                    void launchBestAutomaticStream(allStreams, subtitles);
                  }}
                  className="tv-focusable touch-pressable min-h-[48px] px-6 py-2.5 rounded-full bg-white hover:bg-zinc-200 text-black font-bold text-sm flex items-center gap-2 shadow-lg"
                >
                  {loadingStreams && allStreams.length === 0 ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" fill="currentColor" />
                  )}
                  <span>
                    {loadingStreams && allStreams.length === 0
                      ? 'A procurar fontes...'
                      : allStreams[0]
                        ? `Reproduzir (${allStreams[0].addonName} · ${allStreams[0].quality})`
                        : 'Reproduzir'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => focusManualSources()}
                  className="tv-focusable touch-pressable min-h-[48px] px-5 py-2.5 rounded-full bg-white/[0.12] hover:bg-white/[0.2] border border-white/15 text-white font-semibold text-sm flex items-center gap-2"
                >
                  <span>Escolher Manualmente</span>
                </button>

                {detail?.trailers && detail.trailers.length > 0 && (
                  <button
                    type="button"
                    onClick={handlePlayTrailer}
                    className="tv-focusable touch-pressable min-h-[48px] px-5 py-2.5 rounded-full bg-white/[0.12] hover:bg-white/[0.2] border border-white/15 text-white font-semibold text-sm flex items-center gap-2"
                  >
                    <Film className="w-4 h-4" />
                    <span>Trailer</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleMyList(item)}
                  className="tv-focusable touch-pressable min-h-[48px] px-5 py-2.5 rounded-full bg-white/[0.12] hover:bg-white/[0.2] border border-white/15 text-white font-semibold text-sm flex items-center gap-2"
                >
                  {inMyList ? (
                    <Check className="w-4 h-4 text-[#FF3B30]" />
                  ) : (
                    <Bookmark className="w-4 h-4" />
                  )}
                  <span>{inMyList ? 'Nos Favoritos' : 'Favoritos'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8 space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-8 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Sinopse
                </h3>
                <p className="text-sm md:text-[15px] leading-relaxed text-zinc-200">
                  {detail?.description ||
                    (loadingMeta ? 'A carregar detalhes...' : 'Sem sinopse disponível.')}
                </p>
              </div>
              <div className="md:col-span-4 space-y-2 text-xs md:text-sm text-zinc-300">
                {detail?.cast && detail.cast.length > 0 && (
                  <p>
                    <span className="text-zinc-500">Elenco: </span>
                    {detail.cast.slice(0, 4).join(', ')}
                  </p>
                )}
                {detail?.director && detail.director.length > 0 && (
                  <p>
                    <span className="text-zinc-500">Realização: </span>
                    {detail.director.join(', ')}
                  </p>
                )}
                <p className="flex items-center gap-1.5 text-[#FF3B30] pt-1 font-medium">
                  <Captions className="w-4 h-4 shrink-0" />
                  <span>
                    {ptSubtitleCount > 0
                      ? `${ptSubtitleCount} legendas PT-PT/PT-BR automáticas`
                      : subtitles.length > 0
                        ? `${subtitles.length} legendas disponíveis`
                        : 'Legendas PT automáticas ativas'}
                  </span>
                </p>
              </div>
            </div>

            {/* Series Episodes: Clicking anywhere on an episode card starts immediate playback! */}
            {item.type === 'series' && detail?.seasons && detail.seasons.length > 0 && (
              <div className="space-y-4 border-t border-white/[0.08] pt-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">Episódios</h3>
                    <p className="text-xs text-zinc-400">
                      Clica ou prime OK num episódio para reproduzir automaticamente com legendas PT
                    </p>
                  </div>
                  <div data-tv-row="true" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {detail.seasons.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setSelectedSeason(s);
                          const firstEp =
                            (detail.videos || []).find((v) => v.season === s) || null;
                          setSelectedEpisode(firstEp);
                        }}
                        className={`tv-focusable touch-pressable min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
                          selectedSeason === s
                            ? 'bg-white text-black'
                            : 'bg-white/[0.08] text-zinc-300 hover:text-white'
                        }`}
                      >
                        Temporada {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-h-[400px] overflow-y-auto sleek-scroll pr-1">
                  {seasonEpisodes.map((ep) => {
                    const active = selectedEpisode?.id === ep.id;
                    const epThumb =
                      ep.thumbnail ||
                      `https://episodes.metahub.space/${detail.imdbId || item.imdbId}/${ep.season}/${ep.episode}/w780.jpg`;

                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => handleEpisodeClickPlay(ep)}
                        className={`tv-focusable touch-pressable group w-full text-left p-3 rounded-2xl border transition-colors flex items-center gap-3.5 ${
                          active
                            ? 'bg-[#FF3B30]/15 border-[#FF3B30]'
                            : 'bg-white/[0.04] border-white/[0.08] hover:border-white/25 hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="relative w-32 sm:w-36 aspect-video rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                          <img
                            src={epThumb}
                            alt={ep.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = heroBackdrop;
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                            <span className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
                              <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                            </span>
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="font-mono-nums text-[11px] font-bold text-[#FF3B30]">
                            T{ep.season} · E{String(ep.episode).padStart(2, '0')}
                          </p>
                          <p className="text-sm font-semibold text-white truncate">{ep.title}</p>
                          {ep.overview && (
                            <p className="text-xs text-zinc-400 line-clamp-2 mt-1">
                              {ep.overview}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Addon Streams Manual Selection List */}
            <div ref={manualSourcesRef} className="space-y-4 border-t border-white/[0.08] pt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Fontes Manuais (1.º Plavio · 2.º Torrentio · 3.º HDHub · 4.º TV Portuguesa)
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {selectedEpisode
                      ? `Streams para T${selectedEpisode.season}:E${selectedEpisode.episode} — ${selectedEpisode.title}`
                      : 'Caso o botão Reproduzir não encontre automático, escolhe qualquer fonte manualmente abaixo'}
                  </p>
                </div>
                {loadingStreams && (
                  <span className="text-xs text-zinc-400 font-mono-nums">A consultar addons...</span>
                )}
              </div>

              {actionNotice && (
                <div className="p-3.5 rounded-xl bg-[#FF3B30]/15 border border-[#FF3B30]/40 text-xs md:text-sm text-red-100">
                  {actionNotice}
                </div>
              )}

              {!loadingStreams && allStreams.length === 0 ? (
                <div className="p-6 rounded-2xl bg-white/[0.04] border border-white/[0.08] text-center space-y-3">
                  <Tv className="w-7 h-7 text-zinc-500 mx-auto" />
                  <p className="text-sm text-zinc-300">
                    Nenhuma fonte automática encontrada para este título nos addons ativos.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStreamRefreshNonce((n) => n + 1)}
                    className="tv-focusable touch-pressable min-h-[42px] px-5 rounded-full bg-white text-black font-bold text-xs inline-flex items-center gap-2"
                  >
                    <span>Pesquisar Fontes Novamente</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[320px] overflow-y-auto sleek-scroll pr-1">
                  {allStreams.map((stream, idx) => (
                    <div
                      key={`${stream.addonId}-${idx}`}
                      className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] hover:border-white/25 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 text-xs font-mono-nums text-zinc-400">
                          <span className="text-white font-semibold">{stream.addonName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#FF3B30] font-bold">{stream.quality}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {stream.kind === 'direct'
                              ? 'HTTP Direto'
                              : stream.kind === 'embed'
                                ? 'Player Web PT'
                                : `Torrent Stream (${stream.seeders} seeds)`}
                          </span>
                        </div>
                        <p className="text-xs md:text-sm text-zinc-200 line-clamp-2 whitespace-pre-line">
                          {stream.title}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePlayCandidate(stream)}
                          disabled={Boolean(stream.magnetUri && resolvingDebridId === stream.magnetUri)}
                          className="tv-focusable touch-pressable min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold flex items-center gap-2"
                        >
                          <Play className="w-3.5 h-3.5" fill="currentColor" />
                          <span>
                            {stream.magnetUri && resolvingDebridId === stream.magnetUri
                              ? 'A iniciar...'
                              : 'Reproduzir'}
                          </span>
                        </button>

                        {stream.kind === 'torrent' && stream.magnetUri && (
                          <button
                            type="button"
                            aria-label="Copiar link Magnet"
                            onClick={() => handleCopyMagnet(stream.magnetUri!)}
                            className="tv-focusable touch-pressable min-h-[44px] px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-zinc-200 text-xs font-medium flex items-center gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{copiedId === stream.magnetUri ? 'Copiado' : 'Magnet'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
