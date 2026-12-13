import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import * as dashjs from 'dashjs';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize2,
  Captions,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  Smartphone,
} from 'lucide-react';
import { rankSubtitlesForStream } from '../utils/subtitleMatch';
import type { SubtitleTrack } from '../types/media';

export interface ActiveVideoPlayback {
  title: string;
  subtitle?: string;
  mode: 'video' | 'youtube' | 'embed';
  url: string;
  externalUrl?: string;
  streamFormat?: 'mp4' | 'hls' | 'dash';
  subtitles?: SubtitleTrack[];
  isTorrent?: boolean;
  matchHint?: string;
  fallbackQueue?: Array<{
    label: string;
    mode: 'video' | 'embed';
    url: string;
    externalUrl?: string;
    streamFormat?: 'mp4' | 'hls' | 'dash';
    isTorrent?: boolean;
    matchHint?: string;
  }>;
}

interface VideoPlaybackOverlayProps {
  playback: ActiveVideoPlayback;
  onClose: () => void;
  onChooseManualSource?: () => void;
}

const BUFFERING_FAILOVER_TIMEOUT_MS = 15000;

export const VideoPlaybackOverlay: React.FC<VideoPlaybackOverlayProps> = ({
  playback,
  onClose,
  onChooseManualSource,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const bufferingTimerRef = useRef<number | null>(null);

  const [activeStream, setActiveStream] = useState<{
    mode: 'video' | 'youtube' | 'embed';
    url: string;
    externalUrl?: string;
    streamFormat?: 'mp4' | 'hls' | 'dash';
    isTorrent?: boolean;
    matchHint?: string;
  }>({
    mode: playback.mode,
    url: playback.url,
    externalUrl: playback.externalUrl,
    streamFormat: playback.streamFormat,
    isTorrent: playback.isTorrent,
    matchHint: playback.matchHint,
  });

  const [fallbackIdx, setFallbackIdx] = useState(0);
  const fallbackIdxRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(playback.mode === 'video');
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showExternalMenu, setShowExternalMenu] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeCueLines, setActiveCueLines] = useState<string[]>([]);

  const rankedSubtitles = useMemo(() => {
    const subs = playback.subtitles || [];
    if (!subs.length) return [];
    return rankSubtitlesForStream(subs, activeStream.matchHint);
  }, [playback.subtitles, activeStream.matchHint]);

  const [selectedSubIdx, setSelectedSubIdx] = useState<number>(
    () => (rankedSubtitles.length > 0 ? 0 : -1)
  );
  const [showSubMenu, setShowSubMenu] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = volume;
  }, [volume, activeStream]);

  const absolutePlayableUrl = useMemo(() => {
    if (!activeStream.url) return '';
    if (activeStream.url.startsWith('http://') || activeStream.url.startsWith('https://')) {
      return activeStream.url;
    }
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${activeStream.url}`;
    }
    return activeStream.url;
  }, [activeStream.url]);

  const vlcUrl = useMemo(() => {
    if (!absolutePlayableUrl) return '';
    return `vlc://${absolutePlayableUrl.replace(/^https?:\/\//i, '')}`;
  }, [absolutePlayableUrl]);

  const androidIntentUrl = useMemo(() => {
    if (!absolutePlayableUrl) return '';
    return `intent:${absolutePlayableUrl}#Intent;action=android.intent.action.VIEW;type=video/*;end`;
  }, [absolutePlayableUrl]);

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const handleSourceError = useCallback(
    (message: string) => {
      if (bufferingTimerRef.current !== null) {
        window.clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = null;
      }
      const queue = playback.fallbackQueue || [];
      const currentIdx = fallbackIdxRef.current;
      if (currentIdx < queue.length) {
        const next = queue[currentIdx];
        const nextIdx = currentIdx + 1;
        fallbackIdxRef.current = nextIdx;
        setFallbackIdx(nextIdx);
        setIsBuffering(next.mode === 'video');
        setVideoError(null);
        setActiveCueLines([]);
        setActiveStream({
          mode: next.mode,
          url: next.url,
          externalUrl: next.externalUrl,
          streamFormat: next.streamFormat,
          isTorrent: next.isTorrent,
          matchHint: next.matchHint,
        });
        return;
      }
      setIsBuffering(false);
      setControlsVisible(true);
      setVideoError(message);
    },
    [playback.fallbackQueue]
  );

  // Auto-hide controls smoothly during active fullscreen video playback
  useEffect(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (
      activeStream.mode === 'video' &&
      controlsVisible &&
      isPlaying &&
      !isBuffering &&
      !showSubMenu &&
      !showExternalMenu &&
      !videoError
    ) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3600);
    }
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [
    activeStream.mode,
    controlsVisible,
    isPlaying,
    isBuffering,
    showSubMenu,
    showExternalMenu,
    videoError,
  ]);

  // Strict 15-second buffering watchdog: automatically switches to the next stream source if stuck
  useEffect(() => {
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }

    if (activeStream.mode === 'video' && isBuffering && !videoError) {
      bufferingTimerRef.current = window.setTimeout(() => {
        handleSourceError(
          'A fonte excedeu 15 segundos em carregamento e não há outra fonte automática disponível.'
        );
      }, BUFFERING_FAILOVER_TIMEOUT_MS);
    }

    return () => {
      if (bufferingTimerRef.current !== null) {
        window.clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = null;
      }
    };
  }, [activeStream, isBuffering, videoError, handleSourceError]);

  useEffect(() => {
    fallbackIdxRef.current = 0;
    setFallbackIdx(0);
    setActiveStream({
      mode: playback.mode,
      url: playback.url,
      externalUrl: playback.externalUrl,
      streamFormat: playback.streamFormat,
      isTorrent: playback.isTorrent,
      matchHint: playback.matchHint,
    });
    setVideoError(null);
    setActiveCueLines([]);
    setControlsVisible(true);
    setIsBuffering(playback.mode === 'video');
  }, [playback]);

  useEffect(() => {
    setSelectedSubIdx(rankedSubtitles.length > 0 ? 0 : -1);
  }, [rankedSubtitles]);

  useEffect(() => {
    if (activeStream.mode !== 'video') return;
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    let dash: dashjs.MediaPlayerClass | null = null;
    let disposed = false;
    let recoveredNetwork = false;
    let recoveredMedia = false;

    setVideoError(null);
    setIsBuffering(true);
    video.pause();
    video.removeAttribute('src');
    video.load();

    const tryPlay = () => {
      video
        .play()
        .then(() => {
          if (!disposed) {
            setIsPlaying(true);
          }
        })
        .catch((err: unknown) => {
          if (disposed) return;
          const name = err instanceof DOMException ? err.name : '';
          if (name === 'NotAllowedError') {
            setIsPlaying(false);
            setIsBuffering(false);
            setControlsVisible(true);
          }
        });
    };

    const lowerUrl = activeStream.url.toLowerCase();
    const isDash = activeStream.streamFormat === 'dash' || lowerUrl.includes('.mpd');
    const isHls = activeStream.streamFormat === 'hls' || lowerUrl.includes('.m3u8');

    if (isDash) {
      try {
        dash = dashjs.MediaPlayer().create();
        dash.on(dashjs.MediaPlayer.events.ERROR, (evt: unknown) => {
          if (disposed) return;
          const errObj = evt as { error?: { code?: number } | string };
          const code = typeof errObj?.error === 'object' ? errObj.error?.code : undefined;
          if (code === undefined || [10, 11, 20, 25, 27, 28, 29, 31, 32, 33, 34, 35].includes(code)) {
            handleSourceError('Este stream DASH falhou ao carregar. A tentar outra fonte...');
          }
        });
        dash.on(dashjs.MediaPlayer.events.PLAYBACK_STARTED, () => {
          if (disposed) return;
          setIsPlaying(true);
          setIsBuffering(false);
        });
        dash.initialize(video, activeStream.url, true);
      } catch {
        if (!disposed) {
          handleSourceError('Erro ao iniciar reprodução DASH.');
        }
      }
    } else if (isHls && Hls.isSupported() && !video.canPlayType('application/vnd.apple.mpegurl')) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30,
      });
      hls.loadSource(activeStream.url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!disposed) tryPlay();
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal || disposed) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !recoveredNetwork) {
          recoveredNetwork = true;
          hls?.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
          recoveredMedia = true;
          hls?.recoverMediaError();
          return;
        }
        handleSourceError('Erro ao reproduzir stream HLS.');
      });
    } else {
      video.src = activeStream.url;
      video.load();
      tryPlay();
    }

    return () => {
      disposed = true;
      hls?.destroy();
      try {
        dash?.reset();
      } catch {
        // ignore
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [activeStream, handleSourceError]);

  // Parse and render active WebVTT cues in an elevated Apple TV+ subtitle overlay (never clipped at very bottom)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const cleanCueText = (raw: string) =>
      raw
        .replace(/\{\\[^}]+\}/g, '')
        .replace(/<[^>]+>/g, '')
        .trim();

    const readActiveCues = () => {
      const tracks = video.textTracks;
      if (selectedSubIdx < 0 || selectedSubIdx >= tracks.length) {
        setActiveCueLines([]);
        return;
      }
      const track = tracks[selectedSubIdx];
      if (!track) {
        setActiveCueLines([]);
        return;
      }
      const cues = track.activeCues;
      const lines: string[] = [];
      if (cues && cues.length > 0) {
        for (let i = 0; i < cues.length; i++) {
          const cue = cues[i] as VTTCue;
          const clean = cleanCueText(String(cue.text || ''));
          if (clean) lines.push(clean);
        }
      } else if (track.cues && track.cues.length > 0) {
        const now = video.currentTime;
        for (let i = 0; i < track.cues.length; i++) {
          const cue = track.cues[i] as VTTCue;
          if (now >= cue.startTime && now <= cue.endTime) {
            const clean = cleanCueText(String(cue.text || ''));
            if (clean) lines.push(clean);
          }
        }
      }
      setActiveCueLines(lines);
    };

    const syncTracks = () => {
      const tracks = video.textTracks;
      for (let i = 0; i < tracks.length; i++) {
        // Keep 'hidden' so browser loads & parses cues into activeCues without drawing low-bottom native captions
        tracks[i].mode = i === selectedSubIdx ? 'hidden' : 'disabled';
      }
      readActiveCues();
    };

    syncTracks();
    const timer = window.setTimeout(syncTracks, 350);
    const tracksList = video.textTracks;
    const selectedTrack = selectedSubIdx >= 0 ? tracksList[selectedSubIdx] : undefined;
    selectedTrack?.addEventListener('cuechange', readActiveCues);
    video.addEventListener('timeupdate', readActiveCues);

    return () => {
      window.clearTimeout(timer);
      selectedTrack?.removeEventListener('cuechange', readActiveCues);
      video.removeEventListener('timeupdate', readActiveCues);
    };
  }, [selectedSubIdx, rankedSubtitles, activeStream]);

  const togglePlay = () => {
    wakeControls();
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const seekBy = (delta: number) => {
    wakeControls();
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + delta));
  };

  // Android TV remote shortcuts work when the video surface itself has focus.
  // When a button/menu is focused, arrows remain available for spatial navigation.
  const handlePlayerKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    wakeControls();
    const target = event.target as HTMLElement;
    const onVideoSurface = target === containerRef.current || target === videoRef.current;
    if (!onVideoSurface) return;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      seekBy(event.key === 'ArrowLeft' ? -10 : 10);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      setVolume((current) => Math.max(0, Math.min(1, current + (event.key === 'ArrowUp' ? 0.05 : -0.05))));
      setIsMuted(false);
      if (videoRef.current) videoRef.current.muted = false;
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      togglePlay();
    }
  };

  const formatTime = (sec: number) => {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  };

  const toggleFullscreen = () => {
    wakeControls();
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleCopyStreamUrl = async () => {
    if (!absolutePlayableUrl) return;
    try {
      await navigator.clipboard.writeText(absolutePlayableUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // ignore
    }
  };

  const showOsd =
    activeStream.mode !== 'video' ||
    controlsVisible ||
    isBuffering ||
    Boolean(videoError) ||
    showSubMenu ||
    showExternalMenu;

  return (
    <div
      ref={containerRef}
      data-tv-modal="true"
      role="dialog"
      aria-modal="true"
      aria-label={playback.title}
      onMouseMove={wakeControls}
      onTouchStart={wakeControls}
      onKeyDown={handlePlayerKeyDown}
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between select-none"
    >
      {/* Top Bar */}
      <div
        className={`relative z-20 px-5 md:px-8 py-4 bg-gradient-to-b from-black/90 to-transparent flex flex-wrap items-center justify-between gap-4 transition-opacity duration-300 ${
          showOsd ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="min-w-0">
          <h2 className="font-display text-lg md:text-2xl font-bold text-white truncate">
            {playback.title}
          </h2>
          {playback.subtitle && (
            <p className="text-xs md:text-sm text-zinc-300 truncate">{playback.subtitle}</p>
          )}
        </div>

        <div data-tv-row="true" className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(playback.fallbackQueue?.length || 0) > fallbackIdx && (
            <button
              type="button"
              onClick={() => handleSourceError('A mudar de fonte...')}
              className="tv-focusable touch-pressable min-h-[44px] px-3.5 py-2 rounded-full bg-white/[0.1] border border-white/15 text-xs md:text-sm font-medium text-white flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Trocar Fonte</span>
            </button>
          )}

          {activeStream.mode === 'video' && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  wakeControls();
                  setShowExternalMenu((v) => !v);
                }}
                className="tv-focusable touch-pressable min-h-[44px] px-3.5 py-2 rounded-full bg-white/[0.1] border border-white/15 text-xs md:text-sm font-medium text-white flex items-center gap-2"
              >
                <Smartphone className="w-4 h-4 text-[#FF3B30]" />
                <span>Leitor Externo</span>
              </button>

              {showExternalMenu && (
                <div className="absolute right-0 top-12 w-64 rounded-2xl bg-[#16161C]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-2 z-30 space-y-1">
                  <a
                    href={androidIntentUrl}
                    className="tv-focusable flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-white hover:bg-white/10"
                  >
                    <span>Abrir no Leitor Android TV</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#FF3B30]" />
                  </a>
                  <a
                    href={vlcUrl}
                    className="tv-focusable flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-white hover:bg-white/10"
                  >
                    <span>Abrir no VLC (TV / Tablet)</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#FF3B30]" />
                  </a>
                  {activeStream.externalUrl && activeStream.externalUrl.startsWith('magnet:') && (
                    <a
                      href={activeStream.externalUrl}
                      className="tv-focusable flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-white hover:bg-white/10"
                    >
                      <span>Abrir App Externa</span>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyStreamUrl}
                    className="tv-focusable w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-200 hover:bg-white/10"
                  >
                    <span>{copiedUrl ? 'URL Copiado' : 'Copiar Endereço do Vídeo'}</span>
                    {copiedUrl ? (
                      <Check className="w-3.5 h-3.5 text-[#FF3B30]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {activeStream.externalUrl && activeStream.mode !== 'video' && (
            <a
              href={activeStream.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tv-focusable touch-pressable min-h-[44px] px-3.5 py-2 rounded-full bg-white/[0.1] border border-white/15 text-xs md:text-sm font-medium text-white flex items-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Abrir Origem</span>
            </a>
          )}

          <button
            type="button"
            data-tv-autofocus={activeStream.mode !== 'video' ? 'true' : undefined}
            onClick={onClose}
            aria-label="Voltar"
            className="tv-focusable touch-pressable min-h-[44px] px-4 rounded-full bg-white/[0.12] border border-white/20 text-white flex items-center justify-center gap-2 text-sm font-semibold"
          >
            <X className="w-4 h-4" />
            <span>Voltar</span>
          </button>
        </div>
      </div>

      {/* Main Fullscreen Cinema Viewport */}
      <div
        onClick={() => {
          if (showSubMenu || showExternalMenu) {
            setShowSubMenu(false);
            setShowExternalMenu(false);
            wakeControls();
            return;
          }
          if (activeStream.mode === 'video') {
            if (!controlsVisible) wakeControls();
            else togglePlay();
          }
        }}
        className="absolute inset-0 flex items-center justify-center bg-black"
      >
        {activeStream.mode === 'video' ? (
          <>
            <video
              ref={videoRef}
              playsInline
              onTimeUpdate={(e) => {
                setCurrentTime(e.currentTarget.currentTime);
                if (!e.currentTarget.paused && e.currentTarget.readyState >= 3) {
                  setIsBuffering(false);
                }
              }}
              onLoadedMetadata={(e) => {
                setDuration(e.currentTarget.duration);
                setIsBuffering(false);
              }}
              onCanPlay={() => setIsBuffering(false)}
              onWaiting={() => setIsBuffering(true)}
              onPlaying={() => {
                setIsBuffering(false);
                setIsPlaying(true);
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() =>
                handleSourceError(
                  'Este vídeo usa um formato não suportado diretamente pelo browser. Podes abrir no VLC / Leitor Android TV.'
                )
              }
              className="w-full h-full object-contain"
            >
              {rankedSubtitles.map((sub, idx) => (
                <track
                  key={sub.id}
                  kind="subtitles"
                  src={sub.vttUrl}
                  srcLang={sub.lang}
                  label={`${sub.langLabel} — ${sub.fileName}`}
                  default={idx === selectedSubIdx}
                />
              ))}
            </video>

            {/* Large 65" TV Subtitle Overlay — transparent background with sharp dark outline in cinema lower-third safe zone */}
            {selectedSubIdx >= 0 && activeCueLines.length > 0 && !videoError && (
              <div
                className={`pointer-events-none absolute inset-x-0 px-6 md:px-14 flex flex-col items-center text-center z-20 transition-all duration-200 ${
                  showOsd ? 'bottom-32 sm:bottom-36 md:bottom-40' : 'bottom-12 sm:bottom-14 md:bottom-16'
                }`}
              >
                <p className="max-w-5xl font-sans text-2xl sm:text-3xl md:text-4xl lg:text-[46px] xl:text-[52px] font-bold text-white leading-[1.2] tracking-tight whitespace-pre-line subtitle-outline-text">
                  {activeCueLines.join('\n')}
                </p>
              </div>
            )}

            {/* Pure Buffering Spinner Only (no phrases) */}
            {isBuffering && !videoError && (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center pointer-events-none">
                <div
                  aria-label="A carregar"
                  className="w-14 h-14 rounded-full border-[3px] border-white/15 border-t-[#FF3B30] animate-spin shadow-lg"
                />
              </div>
            )}

            {videoError && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center p-6 text-center gap-4 z-30"
              >
                <p className="text-base font-semibold text-white max-w-md">{videoError}</p>
                <div data-tv-row="true" className="flex flex-wrap items-center justify-center gap-3">
                  <a
                    href={androidIntentUrl}
                    className="tv-focusable min-h-[44px] px-5 py-2.5 rounded-full bg-white text-black text-sm font-bold flex items-center gap-2"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Abrir no Leitor Android TV / Tablet</span>
                  </a>
                  <a
                    href={vlcUrl}
                    className="tv-focusable min-h-[44px] px-5 py-2.5 rounded-full bg-[#FF3B30] text-white text-sm font-bold flex items-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Abrir no VLC</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => (onChooseManualSource ? onChooseManualSource() : onClose())}
                    className="tv-focusable min-h-[44px] px-5 py-2.5 rounded-full bg-white/[0.12] text-white text-sm font-semibold"
                  >
                    Escolher Outra Fonte
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <iframe
            src={activeStream.url}
            title={playback.title}
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0 bg-black"
          />
        )}
      </div>

      {/* Apple TV Frosted Floating Controls */}
      {activeStream.mode === 'video' && (
        <div
          className={`relative z-20 px-5 md:px-8 py-4 bg-gradient-to-t from-black/95 via-black/75 to-transparent space-y-3 transition-opacity duration-300 ${
            showOsd ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono-nums text-zinc-300 w-14 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Posição do vídeo"
              min={0}
              max={duration || 100}
              value={currentTime}
              onChange={(e) => {
                wakeControls();
                const t = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = t;
                setCurrentTime(t);
              }}
              className="tv-focusable flex-1 accent-[#FF3B30] cursor-pointer h-3 rounded-full"
            />
            <span className="text-xs font-mono-nums text-zinc-400 w-14">
              {formatTime(duration)}
            </span>
          </div>

          <div data-tv-row="true" className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => seekBy(-10)}
                className="tv-focusable touch-pressable min-h-[48px] px-4 rounded-full bg-white/[0.1] border border-white/15 text-white flex items-center gap-1.5 text-sm font-medium"
              >
                <RotateCcw className="w-4 h-4" />
                <span>-10s</span>
              </button>

              <button
                type="button"
                data-tv-autofocus="true"
                onClick={togglePlay}
                className="tv-focusable touch-pressable min-h-[48px] px-6 rounded-full bg-white text-black flex items-center gap-2 text-sm font-bold"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                <span>{isPlaying ? 'Pausar' : 'Reproduzir'}</span>
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                className="tv-focusable touch-pressable min-h-[48px] px-4 rounded-full bg-white/[0.1] border border-white/15 text-white flex items-center gap-1.5 text-sm font-medium"
              >
                <span>+10s</span>
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            <div className="relative flex items-center gap-2.5">
              <div className="flex items-center gap-2 rounded-full bg-white/[0.08] border border-white/10 px-3 min-h-[48px]">
                <button
                  type="button"
                  aria-label={isMuted ? 'Ativar som' : 'Silenciar'}
                  onClick={() => {
                    wakeControls();
                    if (videoRef.current) videoRef.current.muted = !isMuted;
                    setIsMuted((m) => !m);
                  }}
                  className="tv-focusable touch-pressable min-h-[44px] min-w-[36px] text-white flex items-center justify-center"
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(event) => {
                    const nextVolume = Number(event.target.value);
                    setVolume(nextVolume);
                    setIsMuted(nextVolume === 0);
                    if (videoRef.current) videoRef.current.muted = nextVolume === 0;
                    wakeControls();
                  }}
                  className="tv-focusable w-20 md:w-28 accent-[#FF3B30] cursor-pointer"
                />
              </div>

              {rankedSubtitles.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      wakeControls();
                      setShowSubMenu((v) => !v);
                    }}
                    className="tv-focusable touch-pressable min-h-[48px] px-4 rounded-full bg-white/[0.1] border border-white/15 text-white flex items-center gap-2 text-sm font-medium"
                  >
                    <Captions className="w-5 h-5 text-[#FF3B30]" />
                    <span>
                      {selectedSubIdx >= 0
                        ? rankedSubtitles[selectedSubIdx]?.langLabel
                        : 'Sem Legendas'}
                    </span>
                  </button>

                  {showSubMenu && (
                    <div className="absolute right-0 bottom-14 w-80 max-h-64 overflow-y-auto sleek-scroll rounded-2xl bg-[#16161C]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-30">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSubIdx(-1);
                          setShowSubMenu(false);
                        }}
                        className={`tv-focusable w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium ${
                          selectedSubIdx === -1
                            ? 'bg-white text-black font-bold'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        Desativar legendas
                      </button>
                      {rankedSubtitles.map((sub, idx) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubIdx(idx);
                            setShowSubMenu(false);
                          }}
                          className={`tv-focusable w-full text-left px-3 py-2.5 rounded-xl text-xs truncate ${
                            selectedSubIdx === idx
                              ? 'bg-white text-black font-bold'
                              : 'text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          {idx === 0 && (sub.matchScore || 0) >= 1000 ? 'Melhor · ' : ''}
                          {sub.langLabel} · {sub.fileName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                aria-label="Ecrã inteiro"
                onClick={toggleFullscreen}
                className="tv-focusable touch-pressable min-h-[48px] min-w-[48px] rounded-full bg-white/[0.1] border border-white/15 text-white flex items-center justify-center"
              >
                <Maximize2 className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
