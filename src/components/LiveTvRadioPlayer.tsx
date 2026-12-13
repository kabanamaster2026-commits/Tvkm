import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import * as dashjs from 'dashjs';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  SkipBack,
  SkipForward,
  Star,
  RefreshCw,
  Tv,
  Radio,
  Minus,
  Plus,
  ExternalLink,
  Smartphone,
  Search,
} from 'lucide-react';
import { GENERATED_IMAGES } from '../data/defaults';
import { apiFetch } from '../lib/apiClient';
import type { LiveChannel } from '../types/media';

interface LiveTvRadioPlayerProps {
  mode: 'tv' | 'radio';
  channels: LiveChannel[];
  initialChannelId?: string | null;
  onClearInitialChannel?: () => void;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onRemoveBrokenChannel?: (id: string) => void;
  favoriteIds: string[];
  onToggleFavorite: (id: string) => void;
  onAudioFocusClaim?: () => void;
  suspended?: boolean;
  pauseSignalNonce?: number;
}

function hexToBase64Url(hex: string): string {
  const clean = hex.replace(/[^a-fA-F0-9]/g, '');
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const LiveTvRadioPlayer: React.FC<LiveTvRadioPlayerProps> = ({
  mode,
  channels,
  initialChannelId,
  onClearInitialChannel,
  loading,
  error,
  onRefresh,
  onRemoveBrokenChannel,
  favoriteIds,
  onToggleFavorite,
  onAudioFocusClaim,
  suspended = false,
  pauseSignalNonce = 0,
}) => {
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [channelQuery, setChannelQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('Todos');
  const [selectedChannel, setSelectedChannel] = useState<LiveChannel | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({});

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashRef = useRef<dashjs.MediaPlayerClass | null>(null);
  const lastConsumedInitialRef = useRef<string | null>(null);

  const strictChannels = useMemo(
    () => channels.filter((c) => c.mode === mode),
    [channels, mode]
  );

  const channelGroups = useMemo(
    () => ['Todos', ...Array.from(new Set(strictChannels.map((c) => c.group).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt'))],
    [strictChannels]
  );

  const list = useMemo(() => {
    const query = channelQuery.trim().toLocaleLowerCase('pt-PT');
    return strictChannels.filter((channel) => {
      const matchesFavorite = !onlyFavorites || favoriteIds.includes(channel.id);
      const matchesGroup = selectedGroup === 'Todos' || channel.group === selectedGroup;
      const matchesQuery = !query || channel.name.toLocaleLowerCase('pt-PT').includes(query) || channel.group.toLocaleLowerCase('pt-PT').includes(query);
      return matchesFavorite && matchesGroup && matchesQuery;
    });
  }, [strictChannels, onlyFavorites, favoriteIds, selectedGroup, channelQuery]);

  // Apply explicit initialChannelId once without ever snapping back when switching channels
  useEffect(() => {
    if (initialChannelId && initialChannelId !== lastConsumedInitialRef.current) {
      const target = strictChannels.find((c) => c.id === initialChannelId);
      if (target) {
        lastConsumedInitialRef.current = initialChannelId;
        setSelectedChannel(target);
        onClearInitialChannel?.();
        return;
      }
    }
    if (!initialChannelId) {
      lastConsumedInitialRef.current = null;
    }

    setSelectedChannel((prev) => {
      if (prev && prev.mode === mode) {
        const refreshed = strictChannels.find((c) => c.id === prev.id);
        if (refreshed) return refreshed;
      }
      return strictChannels[0] || null;
    });
  }, [mode, strictChannels, initialChannelId, onClearInitialChannel]);

  const cleanupEngines = () => {
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignore
      }
      hlsRef.current = null;
    }
    if (dashRef.current) {
      try {
        dashRef.current.reset();
      } catch {
        // ignore
      }
      dashRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
  };

  // Pause live playback immediately if another audio source (music, video, etc.) claims focus
  useEffect(() => {
    if (pauseSignalNonce > 0) {
      if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
      if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
      setIsPlaying(false);
      setIsBuffering(false);
    }
  }, [pauseSignalNonce]);

  const reportStreamFailure = (message: string) => {
    setIsBuffering(false);
    setIsPlaying(false);
    setStreamError(message);
  };

  useEffect(() => {
    if (suspended) {
      cleanupEngines();
      setIsBuffering(false);
      setIsPlaying(false);
      return;
    }

    if (!selectedChannel || selectedChannel.mode !== mode) return;
    let disposed = false;

    onAudioFocusClaim?.();
    setStreamError(null);
    setIsBuffering(true);
    setIsPlaying(false);
    cleanupEngines();

    const ch = selectedChannel;

    const attemptPlay = async (el: HTMLMediaElement, allowMutedFallback: boolean) => {
      try {
        await el.play();
        if (disposed) return;
        setIsPlaying(true);
        setIsBuffering(false);
        setStreamError(null);
      } catch {
        if (disposed) return;
        if (allowMutedFallback && !el.muted) {
          try {
            el.muted = true;
            setIsMuted(true);
            await el.play();
            if (disposed) return;
            setIsPlaying(true);
            setIsBuffering(false);
            setStreamError(null);
            return;
          } catch {
            // Fall through to paused ready state
          }
        }
        setIsPlaying(false);
        setIsBuffering(false);
      }
    };

    const startPlayback = (
      targetUrl: string,
      targetFormat: 'hls' | 'dash' | 'audio',
      directFallbackUrl?: string
    ) => {
      if (disposed) return;
      cleanupEngines();
      let recoveredNetwork = false;
      let recoveredMedia = false;
      let triedDirectFallback = false;

      const tryDirectOrFail = (failMessage: string) => {
        if (
          !triedDirectFallback &&
          directFallbackUrl &&
          directFallbackUrl !== targetUrl
        ) {
          triedDirectFallback = true;
          startStreamEngine(directFallbackUrl, targetFormat);
          return;
        }
        reportStreamFailure(failMessage);
      };

      const startStreamEngine = (srcUrl: string, fmt: 'hls' | 'dash' | 'audio') => {
        if (disposed) return;
        cleanupEngines();

        if (fmt === 'audio') {
          const audio = audioRef.current;
          if (!audio) return;
          audio.src = srcUrl;
          audio.volume = volume;
          audio.muted = isMuted;

          const onError = () => {
            if (!disposed) {
              tryDirectOrFail(`"${ch.name}" está temporariamente indisponível neste stream.`);
            }
          };
          const onCanPlay = () => {
            if (!disposed) setIsBuffering(false);
          };
          audio.addEventListener('error', onError, { once: true });
          audio.addEventListener('canplay', onCanPlay);

          void attemptPlay(audio, false);
          return;
        }

        if (fmt === 'dash') {
          const video = videoRef.current;
          if (!video) return;
          try {
            const player = dashjs.MediaPlayer().create();
            dashRef.current = player;
            if (ch.clearKey) {
              player.setProtectionData({
                'org.w3.clearkey': {
                  clearkeys: {
                    [hexToBase64Url(ch.clearKey.kid)]: hexToBase64Url(ch.clearKey.key),
                  },
                },
              });
            }
            player.on(dashjs.MediaPlayer.events.ERROR, (evt: unknown) => {
              if (disposed) return;
              const errObj = evt as { error?: { code?: number; message?: string } | string };
              const code = typeof errObj?.error === 'object' ? errObj.error?.code : undefined;
              if (code === undefined || [10, 11, 20, 25, 27, 28, 29, 31, 32, 33, 34, 35].includes(code)) {
                tryDirectOrFail(`A emissão DASH de "${ch.name}" falhou ao carregar.`);
              }
            });
            player.on(dashjs.MediaPlayer.events.PLAYBACK_STARTED, () => {
              if (disposed) return;
              setIsPlaying(true);
              setIsBuffering(false);
              setStreamError(null);
            });
            player.initialize(video, srcUrl, true);
            video.volume = volume;
            video.muted = isMuted;
          } catch {
            if (!disposed) {
              tryDirectOrFail(`Não foi possível iniciar "${ch.name}".`);
            }
          }
          return;
        }

        // HLS (.m3u8)
        const mediaEl = mode === 'radio' ? audioRef.current : videoRef.current;
        if (!mediaEl) return;
        mediaEl.volume = volume;
        mediaEl.muted = isMuted;

        if (Hls.isSupported() && !mediaEl.canPlayType('application/vnd.apple.mpegurl')) {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            backBufferLength: 30,
            maxBufferLength: 24,
            liveSyncDurationCount: 3,
          });
          hlsRef.current = hls;
          hls.loadSource(srcUrl);
          hls.attachMedia(mediaEl);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (disposed) return;
            void attemptPlay(mediaEl, mode === 'tv');
          });
          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (disposed || !data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !recoveredNetwork) {
              recoveredNetwork = true;
              hls.startLoad();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
              recoveredMedia = true;
              hls.recoverMediaError();
              return;
            }
            recoveredNetwork = false;
            recoveredMedia = false;
            tryDirectOrFail(`"${ch.name}" não respondeu neste momento.`);
          });
        } else if (mediaEl.canPlayType('application/vnd.apple.mpegurl')) {
          mediaEl.src = srcUrl;
          void attemptPlay(mediaEl, mode === 'tv');
        } else {
          reportStreamFailure(`Formato HLS não suportado para "${ch.name}".`);
        }
      };

      startStreamEngine(targetUrl, targetFormat);
    };

    const tuneChannel = async () => {
      if (mode === 'tv' && ch.id) {
        try {
          const resp = await apiFetch(`/api/tv/resolve?id=${encodeURIComponent(ch.id)}`);
          if (!disposed && resp.ok) {
            const fresh = (await resp.json()) as {
              playbackUrl?: string;
              streamUrl?: string;
              streamFormat?: 'hls' | 'dash';
            };
            if (fresh.playbackUrl) {
              startPlayback(
                fresh.playbackUrl,
                fresh.streamFormat || ch.streamFormat,
                fresh.streamUrl || ch.streamUrl
              );
              return;
            }
          }
        } catch {
          // Fall back cleanly to existing channel URL
        }
      }
      startPlayback(ch.playbackUrl, ch.streamFormat, ch.streamUrl);
    };

    void tuneChannel();

    return () => {
      disposed = true;
      cleanupEngines();
    };
  }, [selectedChannel?.id, selectedChannel?.playbackUrl, mode, retryToken, suspended]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = isMuted;
    }
    if (audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.muted = isMuted;
    }
  }, [volume, isMuted]);

  const togglePlayPause = () => {
    const el =
      mode === 'radio' || selectedChannel?.streamFormat === 'audio'
        ? audioRef.current
        : videoRef.current;
    if (!el) return;
    if (el.paused) {
      onAudioFocusClaim?.();
      el.play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => setRetryToken((t) => t + 1));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const stepChannel = (delta: number) => {
    if (!list.length || !selectedChannel) return;
    const idx = list.findIndex((c) => c.id === selectedChannel.id);
    const nextIdx = (idx + delta + list.length) % list.length;
    setSelectedChannel(list[nextIdx]);
  };

  const toggleFullscreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      stageRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Channel surfing shortcuts when the TV remote is focused on the video stage.
  // The guide keeps normal spatial D-pad navigation when one of its controls is focused.
  const handleStageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== stageRef.current) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      stepChannel(event.key === 'ArrowUp' ? -1 : 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      setVolume((current) => Math.max(0, Math.min(1, current + (event.key === 'ArrowRight' ? 0.05 : -0.05))));
      setIsMuted(false);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      togglePlayPause();
    }
  };

  return (
    <div className="tvkm-live-page max-w-[1760px] mx-auto px-4 sm:px-6 xl:px-10 py-5 md:py-7 space-y-5 md:space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl xl:text-4xl font-extrabold text-white tracking-tight flex items-center gap-3">
            {mode === 'tv' ? (
              <Tv className="w-7 h-7 text-[#FF3B30]" />
            ) : (
              <Radio className="w-7 h-7 text-[#FF3B30]" />
            )}
            <span>{mode === 'tv' ? 'TV em Direto' : 'Rádio em Direto'}</span>
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {mode === 'tv'
              ? 'Addon TVs de Portugal · Lista oficial de canais em direto'
              : 'Mega Hits em 1.º lugar · Estações em direto'}
          </p>
        </div>

        <div data-tv-row="true" className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            className={`tv-focusable touch-pressable min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 whitespace-nowrap transition-colors ${
              onlyFavorites
                ? 'bg-white text-black border-white'
                : 'bg-white/[0.08] border-white/[0.1] text-zinc-200 hover:text-white'
            }`}
          >
            <Star className="w-4 h-4" />
            <span>Favoritos</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            className="tv-focusable touch-pressable min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-zinc-200 hover:text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar Lista</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-sm text-red-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="tv-focusable min-h-[40px] px-4 py-1.5 rounded-lg bg-white text-black font-semibold text-xs"
          >
            Tentar novamente
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div
            ref={stageRef}
            tabIndex={0}
            role="group"
            aria-label={mode === 'tv' ? 'Leitor de televisão. Setas cima e baixo mudam de canal.' : 'Leitor de rádio. Enter reproduz ou pausa.'}
            onKeyDown={handleStageKeyDown}
            className="tvkm-live-stage relative aspect-video w-full rounded-2xl xl:rounded-3xl overflow-hidden bg-black border border-white/[0.12] shadow-2xl shadow-black/50"
          >
            <video
              ref={videoRef}
              playsInline
              className={`w-full h-full object-contain bg-black ${
                mode === 'radio' ? 'hidden' : 'block'
              }`}
            />
            <audio ref={audioRef} className="hidden" />

            {mode === 'radio' && selectedChannel && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                <img
                  src={GENERATED_IMAGES.yumaAudio}
                  alt="Estúdio de Rádio"
                  className="absolute inset-0 w-full h-full object-cover opacity-35"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/50" />
                <div className="relative z-10 flex flex-col items-center max-w-md space-y-4">
                  <div className="w-28 h-28 md:w-32 md:h-32 rounded-2xl bg-zinc-900/90 border border-white/15 p-3 flex items-center justify-center shadow-2xl">
                    {selectedChannel.logoUrl ? (
                      <img
                        src={selectedChannel.logoUrl}
                        alt={selectedChannel.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Radio className="w-12 h-12 text-[#FF3B30]" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-mono-nums uppercase tracking-widest text-[#FF3B30] font-semibold">
                      Emissão de Rádio em Direto
                    </p>
                    <h2 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                      {selectedChannel.name}
                    </h2>
                  </div>
                </div>
              </div>
            )}

            {isBuffering && !streamError && (
              <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-3 pointer-events-none">
                <div className="w-10 h-10 rounded-full border-2 border-white/20 border-t-[#FF3B30] animate-spin" />
                <p className="text-sm text-zinc-200 font-medium">
                  A sintonizar {selectedChannel?.name}...
                </p>
              </div>
            )}

            {streamError && (
              <div className="absolute inset-0 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-4 z-20">
                <p className="text-sm md:text-base font-semibold text-white max-w-md">
                  {streamError}
                </p>
                <div data-tv-row="true" className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setRetryToken((t) => t + 1)}
                    className="tv-focusable touch-pressable min-h-[44px] px-5 rounded-full bg-white text-black text-sm font-bold flex items-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Tentar Novamente</span>
                  </button>
                  {mode === 'tv' && selectedChannel?.streamUrl && (
                    <>
                      <a
                        href={`intent:${selectedChannel.streamUrl}#Intent;action=android.intent.action.VIEW;type=video/*;end`}
                        className="tv-focusable touch-pressable min-h-[44px] px-4 rounded-full bg-[#FF3B30] text-white text-sm font-bold flex items-center gap-2"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>Leitor Android TV</span>
                      </a>
                      <a
                        href={`vlc://${selectedChannel.streamUrl.replace(/^https?:\/\//i, '')}`}
                        className="tv-focusable touch-pressable min-h-[44px] px-4 rounded-full bg-white/[0.12] text-white text-sm font-semibold flex items-center gap-2"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>VLC</span>
                      </a>
                    </>
                  )}
                  {list.length > 1 && (
                    <button
                      type="button"
                      onClick={() => stepChannel(1)}
                      className="tv-focusable touch-pressable min-h-[44px] px-5 rounded-full bg-white/[0.12] text-white text-sm font-semibold"
                    >
                      {mode === 'tv' ? 'Canal Seguinte' : 'Rádio Seguinte'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Apple TV Style Control Deck */}
          <div className="tvkm-live-controls p-4 rounded-2xl bg-[#141013]/90 backdrop-blur-xl border border-white/[0.1] space-y-3">
            {selectedChannel && (
              <div className="flex items-center justify-between gap-3 px-1">
                <p className="text-sm font-bold text-white truncate">{selectedChannel.name}</p>
                <span className="text-[11px] font-mono-nums text-zinc-400 uppercase shrink-0">
                  {selectedChannel.streamFormat}
                </span>
              </div>
            )}
            <div data-tv-row="true" className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Anterior"
                onClick={() => stepChannel(-1)}
                className="tv-focusable touch-pressable min-h-[48px] min-w-[48px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center gap-2 text-sm font-medium"
              >
                <SkipBack className="w-5 h-5" />
                <span className="hidden sm:inline">Anterior</span>
              </button>

              <button
                type="button"
                aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                onClick={togglePlayPause}
                className="tv-focusable touch-pressable min-h-[48px] px-6 rounded-xl bg-white hover:bg-zinc-200 text-black flex items-center justify-center gap-2 text-sm font-bold"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                <span>{isPlaying ? 'Pausar' : 'Reproduzir'}</span>
              </button>

              <button
                type="button"
                aria-label="Seguinte"
                onClick={() => stepChannel(1)}
                className="tv-focusable touch-pressable min-h-[48px] min-w-[48px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center gap-2 text-sm font-medium"
              >
                <span className="hidden sm:inline">Seguinte</span>
                <SkipForward className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={isMuted ? 'Ativar som' : 'Silenciar'}
                onClick={() => setIsMuted((m) => !m)}
                className="tv-focusable touch-pressable min-h-[48px] min-w-[48px] rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center"
              >
                {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              <button
                type="button"
                aria-label="Diminuir volume"
                onClick={() => {
                  setIsMuted(false);
                  setVolume((v) => Math.max(0, Number((v - 0.1).toFixed(2))));
                }}
                className="tv-focusable touch-pressable min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 flex items-center justify-center"
              >
                <Minus className="w-4 h-4" />
              </button>

              <span className="text-xs font-mono-nums text-zinc-300 w-10 text-center">
                {Math.round((isMuted ? 0 : volume) * 100)}%
              </span>

              <button
                type="button"
                aria-label="Aumentar volume"
                onClick={() => {
                  setIsMuted(false);
                  setVolume((v) => Math.min(1, Number((v + 0.1).toFixed(2))));
                }}
                className="tv-focusable touch-pressable min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>

              {selectedChannel && (
                <button
                  type="button"
                  aria-label="Favorito"
                  onClick={() => onToggleFavorite(selectedChannel.id)}
                  className={`tv-focusable touch-pressable min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center ${
                    favoriteIds.includes(selectedChannel.id)
                      ? 'bg-[#FF3B30]/25 text-[#FF3B30]'
                      : 'bg-white/[0.08] text-zinc-200 hover:text-white'
                  }`}
                >
                  <Star
                    className="w-5 h-5"
                    fill={favoriteIds.includes(selectedChannel.id) ? 'currentColor' : 'none'}
                  />
                </button>
              )}

              {mode === 'tv' && (
                <button
                  type="button"
                  aria-label="Ecrã inteiro"
                  onClick={toggleFullscreen}
                  className="tv-focusable touch-pressable min-h-[48px] min-w-[48px] rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center"
                >
                  <Maximize2 className="w-5 h-5" />
                </button>
              )}
            </div>
            </div>
          </div>
        </div>

        {/* Verified Channel / Radio Guide */}
        <div className="tvkm-live-guide lg:col-span-4 rounded-2xl xl:rounded-3xl bg-[#10141b]/95 backdrop-blur-xl border border-white/[0.1] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white">
              {mode === 'tv' ? 'Canais Ativos' : 'Estações Ativas'}
            </h2>
            <span className="text-xs font-mono-nums text-zinc-400">
              {list.length} {mode === 'tv' ? 'em emissão' : 'estações'}
            </span>
          </div>

          <div className="p-3 border-b border-white/[0.07] space-y-3"><div className="relative"><Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" /><input value={channelQuery} onChange={(event) => setChannelQuery(event.target.value)} placeholder="Pesquisar canal..." aria-label="Pesquisar canal" className="tv-focusable w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500" /></div><div data-tv-row="true" className="flex gap-2 overflow-x-auto no-scrollbar pb-1">{channelGroups.map((group) => <button key={group} type="button" onClick={() => setSelectedGroup(group)} className={"tv-focusable touch-pressable shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold border transition-colors " + (selectedGroup === group ? "bg-[#e50914] text-white border-[#ff3640]" : "bg-white/[0.05] border-white/[0.1] text-zinc-300 hover:text-white")}>{group}</button>)}</div></div><div className="max-h-[min(58vh,620px)] overflow-y-auto sleek-scroll divide-y divide-white/[0.05]">
            {loading && !list.length ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                A verificar quais os canais com sinal ativo...
              </div>
            ) : list.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                Nenhum canal ativo encontrado neste filtro.
              </div>
            ) : (
              list.map((ch, idx) => {
                const active = selectedChannel?.id === ch.id;
                const isFav = favoriteIds.includes(ch.id);
                return (
                  <div
                    key={ch.id}
                    className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                      active ? 'bg-red-500/15 border-l-2 border-red-500' : 'hover:bg-white/[0.05] border-l-2 border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedChannel(ch)}
                      className="tv-focusable touch-pressable flex-1 min-w-0 min-h-[58px] flex items-center gap-3.5 text-left rounded-xl px-1.5"
                    >
                      <span className="w-7 text-xs font-mono-nums text-zinc-500 text-right shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>

                      <div className="w-14 h-10 rounded-xl bg-zinc-900 border border-white/[0.1] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                        {ch.logoUrl && !brokenLogos[ch.id] ? (
                          <img
                            src={ch.logoUrl}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            onError={() => setBrokenLogos((prev) => ({ ...prev, [ch.id]: true }))}
                            className="w-full h-full object-contain"
                          />
                        ) : mode === 'tv' ? (
                          <Tv className="w-4 h-4 text-zinc-500" />
                        ) : (
                          <Radio className="w-4 h-4 text-zinc-500" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                        <p className="text-xs text-zinc-400 truncate font-mono-nums">
                          {ch.group}
                          {' · '}
                          {ch.streamFormat.toUpperCase()}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-label={`Favoritar ${ch.name}`}
                      onClick={() => onToggleFavorite(ch.id)}
                      className={`tv-focusable touch-pressable min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 ${
                        isFav ? 'text-[#FF3B30]' : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      <Star className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
