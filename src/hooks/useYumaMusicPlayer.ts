import { useCallback, useEffect, useRef, useState } from 'react';
import type { LyricsPayload, MusicTrack } from '../types/media';
import { apiFetch } from '../lib/apiClient';

interface YtPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YtPlayerInstance }) => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: () => void;
          };
        }
      ) => YtPlayerInstance;
      PlayerState: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existingCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      existingCallback?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

export function useYumaMusicPlayer(options?: { onAudioFocusClaim?: () => void }) {
  const onAudioFocusClaim = options?.onAudioFocusClaim;
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [streamEngine, setStreamEngine] = useState('YouTube Music · Yuma');
  const [playError, setPlayError] = useState<string | null>(null);
  const [lyrics, setLyrics] = useState<LyricsPayload | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YtPlayerInstance | null>(null);
  const activeEngineRef = useRef<'audio' | 'youtube' | null>(null);
  const queueRef = useRef<MusicTrack[]>([]);
  const currentTrackRef = useRef<MusicTrack | null>(null);
  const playSessionRef = useRef(0);
  const stoppedRef = useRef(false);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  const stopEngines = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // ignore
      }
    }
  }, []);

  // Strict audio preemption: stops/pauses any loaded OR in-flight buffering music track immediately
  const stopAll = useCallback(() => {
    playSessionRef.current += 1;
    stoppedRef.current = true;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {
        // ignore
      }
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // ignore
      }
    }
    setIsPlaying(false);
    setIsBuffering(false);
  }, []);

  const playTrackRef = useRef<(track: MusicTrack, list?: MusicTrack[], openFullscreen?: boolean) => void>(() => {});

  const startYouTubePlayer = useCallback(
    async (videoId: string, sessionId: number) => {
      await loadYouTubeIframeApi();
      if (playSessionRef.current !== sessionId || stoppedRef.current) return;
      if (!ytHostRef.current || !window.YT?.Player) {
        setIsBuffering(false);
        setPlayError('Leitor YouTube Music indisponível.');
        return;
      }

      activeEngineRef.current = 'youtube';

      if (ytPlayerRef.current) {
        ytPlayerRef.current.setVolume(Math.round(volume * 100));
        ytPlayerRef.current.loadVideoById(videoId);
        return;
      }

      const mount = document.createElement('div');
      ytHostRef.current.innerHTML = '';
      ytHostRef.current.appendChild(mount);

      ytPlayerRef.current = new window.YT.Player(mount, {
        height: '200',
        width: '200',
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady: (e) => {
            if (stoppedRef.current) {
              e.target.pauseVideo();
              return;
            }
            e.target.setVolume(Math.round(volume * 100));
            e.target.playVideo();
          },
          onStateChange: (e) => {
            if (!window.YT) return;
            const st = e.data;
            if (st === window.YT.PlayerState.PLAYING) {
              if (stoppedRef.current) {
                ytPlayerRef.current?.pauseVideo();
                return;
              }
              setIsPlaying(true);
              setIsBuffering(false);
              setPlayError(null);
              const d = ytPlayerRef.current?.getDuration() || 0;
              if (d > 0) setDuration(d);
            } else if (st === window.YT.PlayerState.PAUSED) {
              setIsPlaying(false);
              setIsBuffering(false);
            } else if (st === window.YT.PlayerState.BUFFERING) {
              if (!stoppedRef.current) setIsBuffering(true);
            } else if (st === window.YT.PlayerState.ENDED) {
              setIsPlaying(false);
              const q = queueRef.current;
              const cur = currentTrackRef.current;
              if (q.length && cur) {
                const idx = q.findIndex((t) => t.id === cur.id);
                const next = q[(idx + 1) % q.length];
                if (next && next.id !== cur.id) {
                  playTrackRef.current(next, q);
                }
              }
            }
          },
          onError: () => {
            setIsBuffering(false);
            setPlayError('Esta faixa bloqueou a reprodução incorporada.');
          },
        },
      });
    },
    [volume]
  );

  const playTrack = useCallback(
    async (track: MusicTrack, sourceList?: MusicTrack[], openFullscreen = false) => {
      onAudioFocusClaim?.();
      playSessionRef.current += 1;
      const sessionId = playSessionRef.current;
      stoppedRef.current = false;

      if (openFullscreen) {
        setNowPlayingOpen(true);
      }

      if (sourceList && sourceList.length > 0) {
        setQueue(sourceList);
      } else {
        setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      }

      stopEngines();
      setCurrentTrack(track);
      setPlayError(null);
      setIsBuffering(true);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);
      setLyrics(null);
      setLoadingLyrics(true);

      // Fetch LRCLIB synced lyrics in parallel
      const lrcParams = new URLSearchParams({
        title: track.title,
        artist: track.artist,
        album: track.album || '',
        duration: String(track.durationSec || 0),
      });
      apiFetch(`/api/music/lyrics?${lrcParams.toString()}`)
        .then((r) => r.json())
        .then((data: LyricsPayload) => {
          if (playSessionRef.current === sessionId && !stoppedRef.current) {
            setLyrics(data);
          }
        })
        .catch(() => {
          if (playSessionRef.current === sessionId && !stoppedRef.current) {
            setLyrics({ found: false, synced: [], plain: '' });
          }
        })
        .finally(() => {
          if (playSessionRef.current === sessionId && !stoppedRef.current) {
            setLoadingLyrics(false);
          }
        });

      try {
        const sParams = new URLSearchParams({
          videoId: track.videoId,
          title: track.title,
          artist: track.artist,
        });
        const resp = await apiFetch(`/api/music/stream?${sParams.toString()}`);
        if (playSessionRef.current !== sessionId || stoppedRef.current) return;
        const data = await resp.json();
        if (playSessionRef.current !== sessionId || stoppedRef.current) return;
        if (!resp.ok) {
          throw new Error(data.error || 'Falha ao obter faixa.');
        }

        setStreamEngine(data.engine || 'YouTube Music · Yuma');

        // Prefer Innertube direct audio stream if returned cleanly
        if (data.streamUrl && audioRef.current) {
          activeEngineRef.current = 'audio';
          const audio = audioRef.current;
          audio.src = data.streamUrl;
          audio.volume = volume;
          try {
            await audio.play();
            if (playSessionRef.current !== sessionId || stoppedRef.current) {
              audio.pause();
              return;
            }
            setIsPlaying(true);
            setIsBuffering(false);
            return;
          } catch {
            if (playSessionRef.current !== sessionId || stoppedRef.current) return;
            // Fallback seamlessly to full-song YouTube Player
          }
        }

        const vid = data.youtubeVideoId || track.videoId;
        await startYouTubePlayer(vid, sessionId);
      } catch (err) {
        if (playSessionRef.current !== sessionId || stoppedRef.current) return;
        setIsBuffering(false);
        setPlayError((err as Error).message || 'Não foi possível reproduzir esta música.');
      }
    },
    [stopEngines, volume, startYouTubePlayer, onAudioFocusClaim]
  );

  useEffect(() => {
    playTrackRef.current = playTrack;
  }, [playTrack]);

  // Poll YouTube Player progress while active
  useEffect(() => {
    const id = window.setInterval(() => {
      if (activeEngineRef.current === 'youtube' && ytPlayerRef.current && isPlaying) {
        const t = ytPlayerRef.current.getCurrentTime?.() || 0;
        const d = ytPlayerRef.current.getDuration?.() || 0;
        if (Number.isFinite(t)) setCurrentTime(t);
        if (Number.isFinite(d) && d > 0) setDuration(d);
      }
    }, 350);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
    if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(volume * 100));
      } catch {
        // ignore
      }
    }
  }, [volume]);

  const togglePlayPause = useCallback(() => {
    if (activeEngineRef.current === 'audio' && audioRef.current && audioRef.current.src) {
      if (audioRef.current.paused) {
        onAudioFocusClaim?.();
        stoppedRef.current = false;
        audioRef.current
          .play()
          .then(() => {
            if (stoppedRef.current) {
              audioRef.current?.pause();
              return;
            }
            setIsPlaying(true);
          })
          .catch(() => {
            if (currentTrackRef.current) {
              playTrackRef.current(currentTrackRef.current, queueRef.current);
            }
          });
      } else {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      return;
    }
    if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
      if (isPlaying) {
        ytPlayerRef.current.pauseVideo();
        setIsPlaying(false);
      } else {
        onAudioFocusClaim?.();
        stoppedRef.current = false;
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
      }
      return;
    }
    if (currentTrackRef.current) {
      playTrackRef.current(currentTrackRef.current, queueRef.current);
    }
  }, [isPlaying, onAudioFocusClaim]);

  const seekTo = useCallback((sec: number) => {
    setCurrentTime(sec);
    if (activeEngineRef.current === 'audio' && audioRef.current) {
      audioRef.current.currentTime = sec;
    } else if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.seekTo(sec, true);
    }
  }, []);

  const stepTrack = useCallback(
    (delta: number) => {
      if (!queue.length || !currentTrack) return;
      const idx = queue.findIndex((t) => t.id === currentTrack.id);
      const nextIdx = (idx + delta + queue.length) % queue.length;
      playTrack(queue[nextIdx], queue, false);
    },
    [queue, currentTrack, playTrack]
  );

  const handleAudioError = useCallback(() => {
    if (stoppedRef.current || activeEngineRef.current !== 'audio') return;
    const cur = currentTrackRef.current;
    if (cur?.videoId) {
      setIsBuffering(true);
      setPlayError(null);
      void startYouTubePlayer(cur.videoId, playSessionRef.current);
      return;
    }
    setIsPlaying(false);
    setIsBuffering(false);
    setPlayError('Não foi possível reproduzir o áudio desta faixa.');
  }, [startYouTubePlayer]);

  return {
    audioRef,
    ytHostRef,
    queue,
    currentTrack,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    setVolume,
    streamEngine,
    playError,
    lyrics,
    loadingLyrics,
    nowPlayingOpen,
    setNowPlayingOpen,
    playTrack,
    togglePlayPause,
    seekTo,
    stepTrack,
    stopAll,
    handleAudioError,
    setCurrentTime,
    setDuration,
    setIsPlaying,
  };
}
