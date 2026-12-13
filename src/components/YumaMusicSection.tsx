import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Music2,
  ArrowLeft,
  ChevronDown,
  Mic2,
  Disc3,
  ListMusic,
  UserRound,
  Minus,
  Plus,
} from 'lucide-react';
import { GENERATED_IMAGES } from '../data/defaults';
import { apiFetch } from '../lib/apiClient';
import type {
  LyricsPayload,
  MusicAlbum,
  MusicArtist,
  MusicPlaylist,
  MusicTrack,
} from '../types/media';

export interface MusicPlayerController {
  queue: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  setVolume: (v: number) => void;
  streamEngine: string;
  playError: string | null;
  lyrics: LyricsPayload | null;
  loadingLyrics: boolean;
  nowPlayingOpen: boolean;
  setNowPlayingOpen: (v: boolean) => void;
  playTrack: (track: MusicTrack, sourceList?: MusicTrack[], openFullscreen?: boolean) => void;
  togglePlayPause: () => void;
  seekTo: (sec: number) => void;
  stepTrack: (delta: number) => void;
}

interface YumaMusicSectionProps {
  editorialPlaylists?: MusicPlaylist[];
  playlists: MusicPlaylist[];
  artists: MusicArtist[];
  albums: MusicAlbum[];
  topTracks: MusicTrack[];
  trendingTracks?: MusicTrack[];
  topGlobalTracks?: MusicTrack[];
  newReleaseTracks?: MusicTrack[];
  loadingDiscover: boolean;
  likedTracks: MusicTrack[];
  likedPlaylists: MusicPlaylist[];
  likedAlbums: MusicAlbum[];
  onToggleLikeTrack: (track: MusicTrack) => void;
  onToggleLikePlaylist: (playlist: MusicPlaylist) => void;
  onToggleLikeAlbum: (album: MusicAlbum) => void;
  player: MusicPlayerController;
  initialBrowse?: {
    kind: 'playlist' | 'artist' | 'album';
    browseId: string;
    title: string;
    subtitle?: string;
    artworkUrl: string;
  } | null;
  onClearInitialBrowse?: () => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const YumaMusicSection: React.FC<YumaMusicSectionProps> = ({
  editorialPlaylists = [],
  playlists,
  artists,
  albums,
  topTracks,
  trendingTracks = [],
  topGlobalTracks = [],
  newReleaseTracks = [],
  loadingDiscover,
  likedTracks,
  likedPlaylists,
  likedAlbums,
  onToggleLikeTrack,
  onToggleLikePlaylist,
  onToggleLikeAlbum,
  player,
  initialBrowse,
  onClearInitialBrowse,
  backHandlerRef,
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<{
    tracks: MusicTrack[];
    playlists: MusicPlaylist[];
    artists: MusicArtist[];
    albums: MusicAlbum[];
  } | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'explore' | 'liked'>('explore');
  const [selectedSection, setSelectedSection] = useState<string>('all');

  const [browsing, setBrowsing] = useState<{
    kind: 'playlist' | 'artist' | 'album';
    browseId: string;
    title: string;
    subtitle?: string;
    artworkUrl: string;
  } | null>(null);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [browseTracks, setBrowseTracks] = useState<MusicTrack[]>([]);
  const [browseAlbums, setBrowseAlbums] = useState<MusicAlbum[]>([]);
  const browseRequestSeqRef = useRef(0);

  const openCollection = async (item: {
    kind: 'playlist' | 'artist' | 'album';
    browseId: string;
    title: string;
    subtitle?: string;
    artworkUrl: string;
  }) => {
    const requestSeq = ++browseRequestSeqRef.current;
    setActiveSubTab('explore');
    setBrowsing(item);
    setBrowseLoading(true);
    setBrowseError(null);
    setBrowseTracks([]);
    setBrowseAlbums([]);
    try {
      const qs = new URLSearchParams({
        artist: item.subtitle || '',
        title: item.title || '',
        fallbackCover: item.artworkUrl || '',
      });
      const resp = await apiFetch(`/api/music/browse/${encodeURIComponent(item.browseId)}?${qs.toString()}`);
      const data = await resp.json();
      if (requestSeq !== browseRequestSeqRef.current) return;
      if (!resp.ok) {
        throw new Error(data.error || 'Falha ao obter faixas desta seleção.');
      }
      const collectionCover = data.resolvedArtwork || item.artworkUrl || GENERATED_IMAGES.yumaAudio;
      if (data.resolvedArtwork && data.resolvedArtwork !== item.artworkUrl) {
        setBrowsing((prev) => (prev && prev.browseId === item.browseId ? { ...prev, artworkUrl: collectionCover } : prev));
      }
      const normalizedTracks: MusicTrack[] = (data.tracks || []).map((t: MusicTrack) => ({
        ...t,
        artworkUrl: t.artworkUrl || collectionCover,
      }));
      const normalizedAlbums: MusicAlbum[] = (data.albums || []).map((a: MusicAlbum) => ({
        ...a,
        artworkUrl: a.artworkUrl || collectionCover,
      }));
      setBrowseTracks(normalizedTracks);
      setBrowseAlbums(normalizedAlbums);
    } catch (err) {
      if (requestSeq === browseRequestSeqRef.current) {
        setBrowseTracks([]);
        setBrowseError((err as Error)?.message || 'Não foi possível carregar faixas de momento.');
      }
    } finally {
      if (requestSeq === browseRequestSeqRef.current) {
        setBrowseLoading(false);
      }
    }
  };

  useEffect(() => {
    if (initialBrowse) {
      openCollection(initialBrowse);
      onClearInitialBrowse?.();
    }
  }, [initialBrowse]);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (browsing) {
        browseRequestSeqRef.current += 1;
        setBrowseLoading(false);
        setBrowsing(null);
        return true;
      }
      if (searchResults) {
        setSearchResults(null);
        setQuery('');
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, browsing, searchResults]);

  const searchSeqRef = useRef(0);

  const runMusicSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) {
      searchSeqRef.current += 1;
      setSearchResults(null);
      setSearching(false);
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setBrowsing(null);
    setActiveSubTab('explore');
    try {
      const resp = await apiFetch(`/api/music/search?q=${encodeURIComponent(q)}`);
      const data = await resp.json();
      if (searchSeqRef.current !== seq) return;
      setSearchResults({
        tracks: data.tracks || [],
        playlists: data.playlists || [],
        artists: data.artists || [],
        albums: data.albums || [],
      });
    } finally {
      if (searchSeqRef.current === seq) {
        setSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      searchSeqRef.current += 1;
      setSearchResults(null);
      setSearching(false);
      return;
    }
    if (q.length < 2) return;
    const timer = window.setTimeout(() => {
      void runMusicSearch(q);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, runMusicSearch]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void runMusicSearch(query);
  };

  const visiblePlaylists = searchResults ? searchResults.playlists : playlists;
  const visibleArtists = searchResults ? searchResults.artists : artists;
  const visibleAlbums = searchResults ? searchResults.albums : albums;
  const visibleTracks = searchResults ? searchResults.tracks : topTracks;

  const totalFavoritesCount = likedTracks.length + likedPlaylists.length + likedAlbums.length;

  const isBrowsingPlaylistLiked =
    browsing?.kind === 'playlist' && likedPlaylists.some((p) => p.browseId === browsing.browseId);
  const isBrowsingAlbumLiked =
    browsing?.kind === 'album' && likedAlbums.some((a) => a.browseId === browsing.browseId);

  return (
    <div className="max-w-[1760px] mx-auto px-4 sm:px-6 xl:px-10 py-5 md:py-7 space-y-7 md:space-y-9 pb-28">
      {/* Apple TV / Spotify & YouTube Music TV Discovery Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-extrabold text-white tracking-tight">
            KM Music
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Descobre música, playlists e artistas. A tua biblioteca acompanha-te em todos os ecrãs.
          </p>
        </div>

        <div data-tv-row="true" className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 rounded-2xl bg-white/[0.07] border border-white/[0.1]">
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('explore');
                setBrowsing(null);
              }}
              className={`tv-focusable touch-pressable min-h-[44px] px-4 rounded-xl text-sm font-semibold transition-colors ${
                activeSubTab === 'explore' && !browsing
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Explorar
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('liked');
                setBrowsing(null);
              }}
              className={`tv-focusable touch-pressable min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors ${
                activeSubTab === 'liked' && !browsing
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Heart className="w-4 h-4" />
              <span>Favoritos ({totalFavoritesCount})</span>
            </button>
          </div>

          {player.currentTrack && (
            <button
              type="button"
              onClick={() => player.setNowPlayingOpen(true)}
              className="tv-focusable touch-pressable min-h-[44px] px-4 rounded-xl bg-white/[0.08] border border-white/[0.12] text-sm font-semibold text-white inline-flex items-center gap-2"
            >
              <Mic2 className="w-4 h-4 text-[#1ED760]" />
              <span>A Tocar Agora · Letra</span>
            </button>
          )}

          <form onSubmit={handleSearch} className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!e.target.value.trim()) setSearchResults(null);
                }}
                placeholder="Pesquisar artistas, playlists ou álbuns..."
                className="tv-focusable w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#101712] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#1ED760]"
              />
            </div>
            <button
              type="submit"
              className="tv-focusable touch-pressable min-h-[44px] px-5 rounded-xl bg-[#1ED760] hover:bg-[#1DB954] text-white font-bold text-sm whitespace-nowrap"
            >
              {searching ? '...' : 'Pesquisar'}
            </button>
          </form>
        </div>
      </div>

      {/* Section / Mood Filter Strip for Android TV */}
      {!browsing && activeSubTab === 'explore' && !searchResults && (
        <div data-tv-row="true" className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1">
          {[
            { id: 'all', label: 'Tudo' },
            { id: 'Destaques', label: 'Destaques' },
            { id: 'Top Global', label: 'Top Global' },
            { id: 'Novidades', label: 'Novidades' },
            { id: 'Pop & Hits', label: 'Pop & Hits' },
            { id: 'Hip-Hop & R&B', label: 'Hip-Hop & R&B' },
            { id: 'Rock', label: 'Rock' },
            { id: 'Dance & Energia', label: 'Dance & Energia' },
            { id: 'Chill & Acoustic', label: 'Chill & Acoustic' },
          ].map((sec) => {
            const active = selectedSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedSection(sec.id)}
                className={`tv-focusable touch-pressable shrink-0 min-h-[44px] px-4 rounded-xl text-sm font-semibold transition-colors border ${
                  active
                    ? 'bg-[#1ED760] text-white border-[#1ED760] shadow-lg'
                    : 'bg-[#101712]/90 text-zinc-300 hover:text-white border-white/[0.1]'
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Drill-down Playlist / Artist / Album View */}
      {browsing ? (
        <div className="space-y-6">
          <button
            type="button"
            data-tv-autofocus="true"
            onClick={() => setBrowsing(null)}
            className="tv-focusable touch-pressable min-h-[46px] px-5 rounded-xl bg-white/[0.1] border border-white/[0.15] text-sm font-semibold text-white inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar às Playlists e Álbuns</span>
          </button>

          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6 p-6 rounded-2xl bg-[#101712]/90 backdrop-blur-xl border border-white/[0.1]">
            <div className="w-36 h-36 md:w-44 md:h-44 rounded-2xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0 shadow-2xl">
              <img
                src={browsing.artworkUrl || GENERATED_IMAGES.yumaAudio}
                alt={browsing.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                }}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-3 min-w-0 flex-1">
              <p className="text-xs font-mono-nums uppercase tracking-widest text-[#1ED760] font-semibold">
                {browsing.kind === 'playlist'
                  ? 'Playlist Internacional'
                  : browsing.kind === 'artist'
                    ? 'Artista'
                    : 'Álbum'}
              </p>
              <h2 className="font-display text-2xl md:text-4xl font-extrabold text-white tracking-tight">
                {browsing.title}
              </h2>
              {browsing.subtitle && (
                <p className="text-sm text-zinc-300">{browsing.subtitle}</p>
              )}

              <div data-tv-row="true" className="flex flex-wrap items-center gap-3 pt-1">
                {browseTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => player.playTrack(browseTracks[0], browseTracks, true)}
                    className="tv-focusable touch-pressable min-h-[48px] px-6 rounded-full bg-white hover:bg-zinc-200 text-black font-bold text-sm inline-flex items-center gap-2"
                  >
                    <Play className="w-4 h-4" fill="currentColor" />
                    <span>Reproduzir Tudo ({browseTracks.length})</span>
                  </button>
                )}

                {browsing.kind === 'playlist' && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleLikePlaylist({
                        id: browsing.browseId,
                        browseId: browsing.browseId,
                        title: browsing.title,
                        subtitle: browsing.subtitle || 'Playlist Global',
                        artworkUrl: browsing.artworkUrl,
                      })
                    }
                    className={`tv-focusable touch-pressable min-h-[48px] px-5 rounded-full border text-sm font-semibold inline-flex items-center gap-2 ${
                      isBrowsingPlaylistLiked
                        ? 'bg-[#1ED760]/20 border-[#1ED760] text-white'
                        : 'bg-white/[0.08] border-white/15 text-zinc-200 hover:text-white'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 ${isBrowsingPlaylistLiked ? 'text-[#1ED760]' : ''}`}
                      fill={isBrowsingPlaylistLiked ? 'currentColor' : 'none'}
                    />
                    <span>
                      {isBrowsingPlaylistLiked ? 'Playlist Favorita' : 'Guardar Playlist'}
                    </span>
                  </button>
                )}

                {browsing.kind === 'album' && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleLikeAlbum({
                        id: browsing.browseId,
                        browseId: browsing.browseId,
                        title: browsing.title,
                        artist: browsing.subtitle || 'Artista',
                        artworkUrl: browsing.artworkUrl,
                      })
                    }
                    className={`tv-focusable touch-pressable min-h-[48px] px-5 rounded-full border text-sm font-semibold inline-flex items-center gap-2 ${
                      isBrowsingAlbumLiked
                        ? 'bg-[#1ED760]/20 border-[#1ED760] text-white'
                        : 'bg-white/[0.08] border-white/15 text-zinc-200 hover:text-white'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 ${isBrowsingAlbumLiked ? 'text-[#1ED760]' : ''}`}
                      fill={isBrowsingAlbumLiked ? 'currentColor' : 'none'}
                    />
                    <span>{isBrowsingAlbumLiked ? 'Álbum Favorito' : 'Guardar Álbum'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {browseLoading ? (
            <div className="py-12 text-center text-sm text-zinc-400">
              A carregar faixas do YouTube Music...
            </div>
          ) : browseTracks.length === 0 && browseAlbums.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#101712]/90 border border-white/[0.1] text-center space-y-4">
              <p className="text-sm md:text-base font-semibold text-white">
                {browseError || 'Não foram encontradas faixas disponíveis nesta lista neste momento.'}
              </p>
              <div data-tv-row="true" className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => openCollection(browsing)}
                  className="tv-focusable touch-pressable min-h-[44px] px-5 rounded-full bg-white text-black font-bold text-sm"
                >
                  Tentar Novamente
                </button>
                <button
                  type="button"
                  onClick={() => setBrowsing(null)}
                  className="tv-focusable touch-pressable min-h-[44px] px-5 rounded-full bg-white/[0.1] text-white font-semibold text-sm"
                >
                  Voltar
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {browsing.kind === 'artist' && browseAlbums.length > 0 && (
                <section className="space-y-3">
                  <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Disc3 className="w-5 h-5 text-[#1ED760]" />
                    <span>Álbuns ({browseAlbums.length})</span>
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
                    {browseAlbums.map((alb) => {
                      const albLiked = likedAlbums.some((a) => a.browseId === alb.browseId);
                      return (
                        <div
                          key={alb.id}
                          className="p-3 rounded-2xl bg-[#101712]/90 border border-white/[0.08] space-y-2.5 flex flex-col justify-between"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              openCollection({
                                kind: 'album',
                                browseId: alb.browseId,
                                title: alb.title,
                                subtitle: alb.artist,
                                artworkUrl: alb.artworkUrl,
                              })
                            }
                            className="tv-focusable touch-pressable text-left space-y-2.5 rounded-xl"
                          >
                            <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                              <img
                                src={alb.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                alt={alb.title}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                }}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-white truncate">{alb.title}</p>
                              <p className="text-xs text-zinc-400 truncate">{alb.artist}</p>
                            </div>
                          </button>

                          <div className="flex justify-end">
                            <button
                              type="button"
                              aria-label={albLiked ? `Remover ${alb.title} dos favoritos` : `Guardar álbum ${alb.title}`}
                              onClick={() => onToggleLikeAlbum(alb)}
                              className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
                                albLiked
                                  ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                  : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                              }`}
                            >
                              <Heart
                                className={`w-4 h-4 ${albLiked ? 'text-[#1ED760]' : ''}`}
                                fill={albLiked ? 'currentColor' : 'none'}
                              />
                              <span>{albLiked ? 'Guardado' : 'Guardar'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {browseTracks.length > 0 && (
                <section className="space-y-3">
                  {browsing.kind === 'artist' && (
                    <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                      <Music2 className="w-5 h-5 text-[#1ED760]" />
                      <span>Músicas ({browseTracks.length})</span>
                    </h3>
                  )}
                  <div className="rounded-2xl bg-[#101712]/90 border border-white/[0.09] divide-y divide-white/[0.05] overflow-hidden">
                    {browseTracks.map((track, idx) => {
                      const active = player.currentTrack?.id === track.id;
                      const liked = likedTracks.some((t) => t.id === track.id);
                      return (
                        <div
                          key={track.id}
                          className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                            active ? 'bg-[#1ED760]/15' : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => player.playTrack(track, browseTracks, true)}
                            className="tv-focusable touch-pressable flex-1 min-w-0 min-h-[52px] flex items-center gap-3.5 text-left rounded-xl px-1.5"
                          >
                            <span className="w-6 text-xs font-mono-nums text-zinc-500 text-right shrink-0">
                              {idx + 1}
                            </span>
                            <img
                              src={track.artworkUrl || browsing.artworkUrl || GENERATED_IMAGES.yumaAudio}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const img = e.currentTarget as HTMLImageElement;
                                const fallback = browsing.artworkUrl || GENERATED_IMAGES.yumaAudio;
                                if (img.src !== fallback) {
                                  img.src = fallback;
                                } else {
                                  img.src = GENERATED_IMAGES.yumaAudio;
                                }
                              }}
                              className="w-12 h-12 rounded-lg object-cover bg-zinc-900 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-sm md:text-base font-semibold truncate ${
                                  active ? 'text-[#1ED760]' : 'text-white'
                                }`}
                              >
                                {track.title}
                              </p>
                              <p className="text-xs md:text-sm text-zinc-400 truncate">
                                {track.artist}
                                {track.album ? ` · ${track.album}` : ''}
                              </p>
                            </div>
                            {track.durationSec > 0 && (
                              <span className="text-xs font-mono-nums text-zinc-400 hidden sm:inline shrink-0">
                                {formatDuration(track.durationSec)}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            aria-label={liked ? `Remover ${track.title} dos favoritos` : `Guardar ${track.title}`}
                            onClick={() => onToggleLikeTrack(track)}
                            className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border shrink-0 ${
                              liked
                                ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                            }`}
                          >
                            <Heart
                              className={`w-4 h-4 ${liked ? 'text-[#1ED760]' : ''}`}
                              fill={liked ? 'currentColor' : 'none'}
                            />
                            <span className="hidden sm:inline">{liked ? 'Guardada' : 'Guardar'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {browsing.kind !== 'artist' && browseAlbums.length > 0 && (
                <section className="space-y-3">
                  <h3 className="font-display text-lg font-bold text-white">Álbuns</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
                    {browseAlbums.map((alb) => {
                      const albLiked = likedAlbums.some((a) => a.browseId === alb.browseId);
                      return (
                        <div
                          key={alb.id}
                          className="p-3 rounded-2xl bg-[#101712]/90 border border-white/[0.09] space-y-2.5 flex flex-col justify-between"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              openCollection({
                                kind: 'album',
                                browseId: alb.browseId,
                                title: alb.title,
                                subtitle: alb.artist,
                                artworkUrl: alb.artworkUrl,
                              })
                            }
                            className="tv-focusable touch-pressable text-left space-y-2.5 rounded-xl"
                          >
                            <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                              <img
                                src={alb.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                alt={alb.title}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                }}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-white truncate">{alb.title}</p>
                              <p className="text-xs text-zinc-400 truncate">{alb.artist}</p>
                            </div>
                          </button>

                          <div className="flex justify-end">
                            <button
                              type="button"
                              aria-label={albLiked ? `Remover álbum ${alb.title}` : `Guardar álbum ${alb.title}`}
                              onClick={() => onToggleLikeAlbum(alb)}
                              className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
                                albLiked
                                  ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                  : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                              }`}
                            >
                              <Heart
                                className={`w-4 h-4 ${albLiked ? 'text-[#1ED760]' : ''}`}
                                fill={albLiked ? 'currentColor' : 'none'}
                              />
                              <span>{albLiked ? 'Guardado' : 'Guardar'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      ) : activeSubTab === 'liked' ? (
        /* Favorites Tab: Playlists + Albums + Tracks */
        <div className="space-y-9">
          {totalFavoritesCount === 0 && (
            <div className="p-10 rounded-2xl bg-[#101712]/90 border border-white/[0.09] text-center text-sm text-zinc-400">
              Ainda não tens músicas, playlists ou álbuns favoritos. Usa o botão Guardar em qualquer item!
            </div>
          )}

          {/* Favorite Playlists */}
          {likedPlaylists.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <ListMusic className="w-5 h-5 text-[#1ED760]" />
                <span>Playlists Favoritas ({likedPlaylists.length})</span>
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {likedPlaylists.map((pl) => (
                  <div
                    key={pl.browseId}
                    className="p-3.5 rounded-2xl bg-[#101712]/90 border border-white/[0.09] space-y-3 flex flex-col justify-between"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        openCollection({
                          kind: 'playlist',
                          browseId: pl.browseId,
                          title: pl.title,
                          subtitle: pl.subtitle,
                          artworkUrl: pl.artworkUrl,
                        })
                      }
                      className="tv-focusable touch-pressable text-left space-y-2.5 rounded-xl"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                        <img
                          src={pl.artworkUrl || GENERATED_IMAGES.yumaAudio}
                          alt={pl.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div>
                        <p className="text-sm md:text-base font-bold text-white truncate">{pl.title}</p>
                        <p className="text-xs text-zinc-400 truncate">{pl.subtitle}</p>
                      </div>
                    </button>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        aria-label={`Remover playlist ${pl.title}`}
                        onClick={() => onToggleLikePlaylist(pl)}
                        className="tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold bg-[#1ED760]/20 border border-[#1ED760]/70 text-white"
                      >
                        <Heart className="w-4 h-4 text-[#1ED760]" fill="currentColor" />
                        <span>Remover</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Favorite Albums */}
          {likedAlbums.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Disc3 className="w-5 h-5 text-[#1ED760]" />
                <span>Álbuns Favoritos ({likedAlbums.length})</span>
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {likedAlbums.map((alb) => (
                  <div
                    key={alb.browseId}
                    className="p-3.5 rounded-2xl bg-[#101712]/90 border border-white/[0.09] space-y-3 flex flex-col justify-between"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        openCollection({
                          kind: 'album',
                          browseId: alb.browseId,
                          title: alb.title,
                          subtitle: alb.artist,
                          artworkUrl: alb.artworkUrl,
                        })
                      }
                      className="tv-focusable touch-pressable text-left space-y-2.5 rounded-xl"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                        <img
                          src={alb.artworkUrl || GENERATED_IMAGES.yumaAudio}
                          alt={alb.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div>
                        <p className="text-sm md:text-base font-bold text-white truncate">{alb.title}</p>
                        <p className="text-xs text-zinc-400 truncate">{alb.artist}</p>
                      </div>
                    </button>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        aria-label={`Remover álbum ${alb.title}`}
                        onClick={() => onToggleLikeAlbum(alb)}
                        className="tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold bg-[#1ED760]/20 border border-[#1ED760]/70 text-white"
                      >
                        <Heart className="w-4 h-4 text-[#1ED760]" fill="currentColor" />
                        <span>Remover</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Favorite Tracks */}
          {likedTracks.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-xl font-bold text-white">
                  Músicas Favoritas ({likedTracks.length})
                </h2>
                <button
                  type="button"
                  onClick={() => player.playTrack(likedTracks[0], likedTracks, true)}
                  className="tv-focusable touch-pressable min-h-[44px] px-5 rounded-full bg-white text-black font-bold text-sm flex items-center gap-2"
                >
                  <Play className="w-4 h-4" fill="currentColor" />
                  <span>Reproduzir Lista</span>
                </button>
              </div>

              <div className="rounded-2xl bg-[#101712]/90 border border-white/[0.09] divide-y divide-white/[0.05] overflow-hidden">
                {likedTracks.map((track, idx) => (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.04]"
                  >
                    <button
                      type="button"
                      onClick={() => player.playTrack(track, likedTracks, true)}
                      className="tv-focusable touch-pressable flex-1 min-w-0 min-h-[52px] flex items-center gap-3.5 text-left rounded-xl px-1.5"
                    >
                      <span className="w-6 text-xs font-mono-nums text-zinc-500 text-right shrink-0">
                        {idx + 1}
                      </span>
                      <img
                        src={track.artworkUrl || GENERATED_IMAGES.yumaAudio}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                        }}
                        className="w-12 h-12 rounded-lg object-cover bg-zinc-900 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm md:text-base font-semibold text-white truncate">{track.title}</p>
                        <p className="text-xs md:text-sm text-zinc-400 truncate">{track.artist}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLikeTrack(track)}
                      className="tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold bg-[#1ED760]/20 border border-[#1ED760]/70 text-white shrink-0"
                    >
                      <Heart className="w-4 h-4 text-[#1ED760]" fill="currentColor" />
                      <span className="hidden sm:inline">Remover</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* Discovery View: Spotify / YouTube Music for Android TV */
        <div className="space-y-9">
          {loadingDiscover && playlists.length === 0 && editorialPlaylists.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-400">
              A carregar destaques globais, Top 100 e novos lançamentos...
            </div>
          ) : (
            (() => {
              const effectiveEditorial =
                editorialPlaylists.length > 0 ? editorialPlaylists : playlists.slice(0, 10);
              const effectiveTrending =
                trendingTracks.length > 0 ? trendingTracks : topTracks.slice(0, 14);
              const effectiveTopGlobal =
                topGlobalTracks.length > 0 ? topGlobalTracks : topTracks.slice(0, 18);

              const isMoodGenreFilter =
                !searchResults &&
                !['all', 'Destaques', 'Top Global', 'Novidades'].includes(selectedSection);

              const sectionFilteredPlaylists = isMoodGenreFilter
                ? visiblePlaylists.filter((pl) => {
                    const tag = (pl.tag || '').toLowerCase();
                    const title = `${pl.title} ${pl.subtitle || ''}`.toLowerCase();
                    const target = selectedSection.toLowerCase();
                    if (tag === target) return true;
                    const firstWord = target.split(' ')[0];
                    return tag.includes(firstWord) || title.includes(firstWord);
                  })
                : visiblePlaylists;

              const displayedPlaylists =
                sectionFilteredPlaylists.length > 0 ? sectionFilteredPlaylists : visiblePlaylists;

              const editorialSection =
                !searchResults &&
                effectiveEditorial.length > 0 &&
                (selectedSection === 'all' || selectedSection === 'Destaques') && (
                  <section key="editorial" className="space-y-4">
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <h2 className="font-display text-2xl md:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
                          <ListMusic className="w-6 h-6 text-[#1ED760]" />
                          <span>Destaques · Spotify &amp; YouTube Music</span>
                        </h2>
                        <p className="text-xs md:text-sm text-zinc-400 mt-1">
                          Playlists editoriais em formato grande para navegação confortável na Android TV
                        </p>
                      </div>
                    </div>

                    <div data-tv-row="true" className="flex items-stretch gap-5 overflow-x-auto no-scrollbar py-2">
                      {effectiveEditorial.map((pl) => {
                        const plLiked = likedPlaylists.some((x) => x.browseId === pl.browseId);
                        return (
                          <div
                            key={`ed-${pl.id}`}
                            className="shrink-0 w-[268px] sm:w-[308px] lg:w-[340px] p-4 rounded-2xl bg-[#101712]/95 border border-white/[0.12] flex flex-col justify-between gap-3"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                openCollection({
                                  kind: 'playlist',
                                  browseId: pl.browseId,
                                  title: pl.title,
                                  subtitle: pl.subtitle,
                                  artworkUrl: pl.artworkUrl,
                                })
                              }
                              className="tv-focusable touch-pressable group text-left space-y-3.5 rounded-xl"
                            >
                              <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 shadow-lg">
                                <img
                                  src={pl.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                  alt={pl.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>
                              <div className="space-y-1">
                                <p className="text-xs font-mono-nums uppercase tracking-wider text-[#1ED760] font-semibold">
                                  {(pl.tag || 'Destaque') + ' · Playlist'}
                                </p>
                                <h3 className="text-base md:text-lg font-bold text-white truncate">
                                  {pl.title}
                                </h3>
                                <p className="text-xs md:text-sm text-zinc-400 truncate">
                                  {pl.subtitle || 'Seleção Global'}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  openCollection({
                                    kind: 'playlist',
                                    browseId: pl.browseId,
                                    title: pl.title,
                                    subtitle: pl.subtitle,
                                    artworkUrl: pl.artworkUrl,
                                  })
                                }
                                className="tv-focusable touch-pressable min-h-[44px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-bold text-white"
                              >
                                Abrir Lista
                              </button>
                              <button
                                type="button"
                                aria-label={plLiked ? `Remover ${pl.title}` : `Guardar playlist ${pl.title}`}
                                onClick={() => onToggleLikePlaylist(pl)}
                                className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
                                  plLiked
                                    ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                    : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`w-4 h-4 ${plLiked ? 'text-[#1ED760]' : ''}`}
                                  fill={plLiked ? 'currentColor' : 'none'}
                                />
                                <span>{plLiked ? 'Guardada' : 'Guardar'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );

              const trendingSection =
                !searchResults &&
                effectiveTrending.length > 0 &&
                (selectedSection === 'all' || selectedSection === 'Destaques') && (
                  <section key="trending" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Music2 className="w-6 h-6 text-[#1ED760]" />
                        <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                          Músicas do Momento
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => player.playTrack(effectiveTrending[0], effectiveTrending, true)}
                        className="tv-focusable touch-pressable min-h-[46px] px-6 rounded-full bg-white text-black font-bold text-sm inline-flex items-center gap-2"
                      >
                        <Play className="w-4 h-4" fill="currentColor" />
                        <span>Reproduzir Tudo</span>
                      </button>
                    </div>

                    <div data-tv-row="true" className="flex items-stretch gap-5 overflow-x-auto no-scrollbar py-2">
                      {effectiveTrending.map((track) => {
                        const active = player.currentTrack?.id === track.id;
                        const liked = likedTracks.some((t) => t.id === track.id);
                        return (
                          <div
                            key={`tr-${track.id}`}
                            className={`shrink-0 w-[210px] md:w-[236px] p-3.5 rounded-2xl border flex flex-col justify-between gap-3 transition-colors ${
                              active
                                ? 'bg-[#1ED760]/15 border-[#1ED760]/60'
                                : 'bg-[#101712]/90 border-white/[0.1]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => player.playTrack(track, effectiveTrending, true)}
                              className="tv-focusable touch-pressable group text-left space-y-3 rounded-xl"
                            >
                              <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900">
                                <img
                                  src={track.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                  alt={track.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>
                              <div className="space-y-0.5">
                                <h3
                                  className={`text-sm md:text-base font-bold truncate ${
                                    active ? 'text-[#1ED760]' : 'text-white'
                                  }`}
                                >
                                  {track.title}
                                </h3>
                                <p className="text-xs md:text-sm text-zinc-400 truncate">{track.artist}</p>
                              </div>
                            </button>

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-xs font-mono-nums text-zinc-500">
                                {track.durationSec > 0 ? formatDuration(track.durationSec) : 'Áudio'}
                              </span>
                              <button
                                type="button"
                                aria-label={liked ? `Remover ${track.title}` : `Guardar ${track.title}`}
                                onClick={() => onToggleLikeTrack(track)}
                                className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
                                  liked
                                    ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                    : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`w-4 h-4 ${liked ? 'text-[#1ED760]' : ''}`}
                                  fill={liked ? 'currentColor' : 'none'}
                                />
                                <span>{liked ? 'Guardada' : 'Guardar'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );

              const topGlobalSection =
                !searchResults &&
                effectiveTopGlobal.length > 0 &&
                (selectedSection === 'all' || selectedSection === 'Top Global') && (
                  <section key="top-global" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
                          <Music2 className="w-6 h-6 text-[#1ED760]" />
                          <span>Top Global · Chart Mundial</span>
                        </h2>
                        <p className="text-xs md:text-sm text-zinc-400 mt-0.5">
                          As faixas mais ouvidas em todo o mundo · Seleção direta com o comando
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => player.playTrack(effectiveTopGlobal[0], effectiveTopGlobal, true)}
                        className="tv-focusable touch-pressable min-h-[46px] px-6 rounded-full bg-white text-black font-bold text-sm inline-flex items-center gap-2"
                      >
                        <Play className="w-4 h-4" fill="currentColor" />
                        <span>Reproduzir Top Global</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {effectiveTopGlobal.slice(0, 15).map((track, idx) => {
                        const active = player.currentTrack?.id === track.id;
                        const liked = likedTracks.some((t) => t.id === track.id);
                        return (
                          <div
                            key={`tg-${track.id}`}
                            className={`flex items-center justify-between gap-2.5 p-3 rounded-2xl border transition-colors ${
                              active
                                ? 'bg-[#1ED760]/15 border-[#1ED760]/60'
                                : 'bg-[#101712]/90 border-white/[0.1] hover:border-white/25'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => player.playTrack(track, effectiveTopGlobal, true)}
                              className="tv-focusable touch-pressable flex-1 min-w-0 min-h-[54px] flex items-center gap-3 text-left rounded-xl px-1.5"
                            >
                              <span
                                className={`w-7 text-sm font-mono-nums font-bold text-right shrink-0 ${
                                  idx < 3 ? 'text-[#1ED760]' : 'text-zinc-500'
                                }`}
                              >
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <img
                                src={track.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                alt={track.title}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                }}
                                className="w-12 h-12 rounded-lg object-cover bg-zinc-900 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm md:text-base font-semibold truncate ${
                                    active ? 'text-[#1ED760]' : 'text-white'
                                  }`}
                                >
                                  {track.title}
                                </p>
                                <p className="text-xs text-zinc-400 truncate">
                                  {track.artist}
                                  {track.durationSec > 0 ? ` · ${formatDuration(track.durationSec)}` : ''}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              aria-label={liked ? `Remover ${track.title}` : `Guardar ${track.title}`}
                              onClick={() => onToggleLikeTrack(track)}
                              className={`tv-focusable touch-pressable min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold border shrink-0 ${
                                liked
                                  ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                  : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                              }`}
                            >
                              <Heart
                                className={`w-4 h-4 ${liked ? 'text-[#1ED760]' : ''}`}
                                fill={liked ? 'currentColor' : 'none'}
                              />
                              <span className="hidden xl:inline">{liked ? 'Guardada' : 'Guardar'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );

              const newReleasesSection =
                !searchResults &&
                newReleaseTracks.length > 0 &&
                (selectedSection === 'all' || selectedSection === 'Novidades') && (
                  <section key="new-releases" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Disc3 className="w-6 h-6 text-[#1ED760]" />
                        <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                          Novos Lançamentos · New Releases
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => player.playTrack(newReleaseTracks[0], newReleaseTracks, true)}
                        className="tv-focusable touch-pressable min-h-[46px] px-6 rounded-full bg-white/[0.12] border border-white/15 text-white font-semibold text-sm inline-flex items-center gap-2"
                      >
                        <Play className="w-4 h-4" fill="currentColor" />
                        <span>Reproduzir Estreias</span>
                      </button>
                    </div>

                    <div data-tv-row="true" className="flex items-stretch gap-5 overflow-x-auto no-scrollbar py-2">
                      {newReleaseTracks.map((track) => {
                        const active = player.currentTrack?.id === track.id;
                        const liked = likedTracks.some((t) => t.id === track.id);
                        return (
                          <div
                            key={`nr-${track.id}`}
                            className={`shrink-0 w-[210px] md:w-[236px] p-3.5 rounded-2xl border flex flex-col justify-between gap-3 transition-colors ${
                              active
                                ? 'bg-[#1ED760]/15 border-[#1ED760]/60'
                                : 'bg-[#101712]/90 border-white/[0.1]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => player.playTrack(track, newReleaseTracks, true)}
                              className="tv-focusable touch-pressable group text-left space-y-3 rounded-xl"
                            >
                              <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900">
                                <img
                                  src={track.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                  alt={track.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-xs font-mono-nums uppercase tracking-wider text-[#1ED760] font-semibold">
                                  Novo Lançamento
                                </p>
                                <h3
                                  className={`text-sm md:text-base font-bold truncate ${
                                    active ? 'text-[#1ED760]' : 'text-white'
                                  }`}
                                >
                                  {track.title}
                                </h3>
                                <p className="text-xs md:text-sm text-zinc-400 truncate">{track.artist}</p>
                              </div>
                            </button>

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-xs font-mono-nums text-zinc-500">
                                {track.durationSec > 0 ? formatDuration(track.durationSec) : 'Single'}
                              </span>
                              <button
                                type="button"
                                aria-label={liked ? `Remover ${track.title}` : `Guardar ${track.title}`}
                                onClick={() => onToggleLikeTrack(track)}
                                className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
                                  liked
                                    ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                    : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`w-4 h-4 ${liked ? 'text-[#1ED760]' : ''}`}
                                  fill={liked ? 'currentColor' : 'none'}
                                />
                                <span>{liked ? 'Guardada' : 'Guardar'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );

              const playlistsSection =
                displayedPlaylists.length > 0 &&
                (searchResults || selectedSection === 'all' || isMoodGenreFilter) && (
                  <section key="playlists" className="space-y-4">
                    <div className="flex items-center gap-2.5">
                      <ListMusic className="w-6 h-6 text-[#1ED760]" />
                      <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                        {searchResults
                          ? 'Playlists Encontradas'
                          : isMoodGenreFilter
                            ? `Playlists · ${selectedSection}`
                            : 'Playlists Internacionais'}
                      </h2>
                    </div>

                    <div
                      data-tv-row={!searchResults && !isMoodGenreFilter ? 'true' : undefined}
                      className={
                        searchResults || isMoodGenreFilter
                          ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5'
                          : 'flex items-stretch gap-5 overflow-x-auto no-scrollbar py-2'
                      }
                    >
                      {displayedPlaylists.slice(0, 16).map((pl) => {
                        const plLiked = likedPlaylists.some((x) => x.browseId === pl.browseId);
                        return (
                          <div
                            key={pl.id}
                            className={`${
                              searchResults || isMoodGenreFilter ? '' : 'shrink-0 w-[216px] md:w-[244px]'
                            } p-4 rounded-2xl bg-[#101712]/90 border border-white/[0.1] flex flex-col justify-between gap-3`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                openCollection({
                                  kind: 'playlist',
                                  browseId: pl.browseId,
                                  title: pl.title,
                                  subtitle: pl.subtitle,
                                  artworkUrl: pl.artworkUrl,
                                })
                              }
                              className="tv-focusable touch-pressable group text-left space-y-3 rounded-xl"
                            >
                              <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900">
                                <img
                                  src={pl.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                  alt={pl.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>
                              <div className="space-y-0.5">
                                {pl.tag && (
                                  <p className="text-[11px] font-mono-nums uppercase tracking-wider text-[#1ED760] font-semibold">
                                    {pl.tag}
                                  </p>
                                )}
                                <h3 className="text-sm md:text-base font-bold text-white truncate">{pl.title}</h3>
                                <p className="text-xs md:text-sm text-zinc-400 truncate">
                                  {pl.subtitle || 'Playlist Global'}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <span className="text-xs font-mono-nums text-zinc-500">Playlist</span>
                              <button
                                type="button"
                                aria-label={plLiked ? `Remover ${pl.title}` : `Guardar playlist ${pl.title}`}
                                onClick={() => onToggleLikePlaylist(pl)}
                                className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
                                  plLiked
                                    ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                    : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`w-4 h-4 ${plLiked ? 'text-[#1ED760]' : ''}`}
                                  fill={plLiked ? 'currentColor' : 'none'}
                                />
                                <span>{plLiked ? 'Guardada' : 'Guardar'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );

              const artistsSection =
                visibleArtists.length > 0 && (searchResults || selectedSection === 'all') && (
                  <section key="artists" className="space-y-4">
                    <div className="flex items-center gap-2.5">
                      <UserRound className="w-6 h-6 text-[#1ED760]" />
                      <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                        {searchResults ? 'Artistas' : 'Artistas Internacionais'}
                      </h2>
                    </div>

                    <div data-tv-row="true" className="flex items-stretch gap-5 overflow-x-auto no-scrollbar py-2">
                      {visibleArtists.map((art) => (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() =>
                            openCollection({
                              kind: 'artist',
                              browseId: art.browseId,
                              title: art.name,
                              subtitle: art.subtitle,
                              artworkUrl: art.artworkUrl,
                            })
                          }
                          className="tv-focusable touch-pressable group shrink-0 w-[178px] md:w-[202px] p-4 rounded-2xl bg-[#101712]/90 hover:bg-[#1C161B] border border-white/[0.1] text-center space-y-3"
                        >
                          <div className="w-32 h-32 md:w-36 md:h-36 mx-auto rounded-full overflow-hidden bg-zinc-900 border border-white/10">
                            <img
                              src={art.artworkUrl || GENERATED_IMAGES.yumaAudio}
                              alt={art.name}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                              }}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                          <div className="space-y-0.5">
                            <h3 className="text-sm md:text-base font-bold text-white truncate">{art.name}</h3>
                            <p className="text-xs text-zinc-400 truncate">Artista</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                );

              const albumsSection =
                visibleAlbums.length > 0 && (searchResults || selectedSection === 'all') && (
                  <section key="albums" className="space-y-4">
                    <div className="flex items-center gap-2.5">
                      <Disc3 className="w-6 h-6 text-[#1ED760]" />
                      <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                        {searchResults ? 'Álbuns do Artista / Encontrados' : 'Álbuns em Destaque'}
                      </h2>
                    </div>

                    <div data-tv-row="true" className="flex items-stretch gap-5 overflow-x-auto no-scrollbar py-2">
                      {visibleAlbums.map((alb) => {
                        const albLiked = likedAlbums.some((x) => x.browseId === alb.browseId);
                        return (
                          <div
                            key={alb.id}
                            className="shrink-0 w-[204px] md:w-[230px] p-3.5 rounded-2xl bg-[#101712]/90 border border-white/[0.1] flex flex-col justify-between gap-3"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                openCollection({
                                  kind: 'album',
                                  browseId: alb.browseId,
                                  title: alb.title,
                                  subtitle: alb.artist,
                                  artworkUrl: alb.artworkUrl,
                                })
                              }
                              className="tv-focusable touch-pressable group text-left space-y-3 rounded-xl"
                            >
                              <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                                <img
                                  src={alb.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                  alt={alb.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>
                              <div>
                                <h3 className="text-sm md:text-base font-bold text-white truncate">{alb.title}</h3>
                                <p className="text-xs md:text-sm text-zinc-400 truncate">{alb.artist}</p>
                              </div>
                            </button>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <span className="text-xs font-mono-nums text-zinc-500">Álbum</span>
                              <button
                                type="button"
                                aria-label={albLiked ? `Remover ${alb.title}` : `Guardar álbum ${alb.title}`}
                                onClick={() => onToggleLikeAlbum(alb)}
                                className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
                                  albLiked
                                    ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                    : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`w-4 h-4 ${albLiked ? 'text-[#1ED760]' : ''}`}
                                  fill={albLiked ? 'currentColor' : 'none'}
                                />
                                <span>{albLiked ? 'Guardado' : 'Guardar'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );

              const tracksSection =
                (searchResults || (effectiveTrending.length === 0 && effectiveTopGlobal.length === 0)) &&
                visibleTracks.length > 0 && (
                  <section key="tracks" className="space-y-4">
                    <div className="flex items-center gap-2.5">
                      <Music2 className="w-6 h-6 text-[#1ED760]" />
                      <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                        {searchResults ? 'Músicas' : 'Êxitos Globais (Áudio Completo)'}
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {visibleTracks.map((track) => {
                        const active = player.currentTrack?.id === track.id;
                        const liked = likedTracks.some((t) => t.id === track.id);
                        return (
                          <div
                            key={track.id}
                            className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition-colors ${
                              active
                                ? 'bg-[#1ED760]/15 border-[#1ED760]/50'
                                : 'bg-[#101712]/90 border-white/[0.09] hover:border-white/25'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => player.playTrack(track, visibleTracks, true)}
                              className="tv-focusable touch-pressable flex-1 min-w-0 min-h-[52px] flex items-center gap-3 text-left rounded-xl px-1"
                            >
                              <img
                                src={track.artworkUrl || GENERATED_IMAGES.yumaAudio}
                                alt={track.title}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                                }}
                                className="w-12 h-12 rounded-lg object-cover bg-zinc-900 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm md:text-base font-semibold truncate ${
                                    active ? 'text-[#1ED760]' : 'text-white'
                                  }`}
                                >
                                  {track.title}
                                </p>
                                <p className="text-xs md:text-sm text-zinc-400 truncate">
                                  {track.artist}
                                  {track.durationSec > 0 ? ` · ${formatDuration(track.durationSec)}` : ''}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              aria-label={liked ? `Remover ${track.title}` : `Guardar ${track.title}`}
                              onClick={() => onToggleLikeTrack(track)}
                              className={`tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold border shrink-0 ${
                                liked
                                  ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                                  : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
                              }`}
                            >
                              <Heart
                                className={`w-4 h-4 ${liked ? 'text-[#1ED760]' : ''}`}
                                fill={liked ? 'currentColor' : 'none'}
                              />
                              <span className="hidden sm:inline">{liked ? 'Guardada' : 'Guardar'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );

              return searchResults ? (
                <>
                  {artistsSection}
                  {albumsSection}
                  {tracksSection}
                  {playlistsSection}
                </>
              ) : (
                <>
                  {editorialSection}
                  {trendingSection}
                  {topGlobalSection}
                  {newReleasesSection}
                  {playlistsSection}
                  {artistsSection}
                  {albumsSection}
                  {tracksSection}
                </>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
};

// Apple TV Frosted Bottom Mini-Bar + Fullscreen Lyrics Modal
export const SpotifyNowPlayingDock: React.FC<{
  player: MusicPlayerController;
  likedTracks: MusicTrack[];
  onToggleLike: (track: MusicTrack) => void;
}> = ({ player, likedTracks, onToggleLike }) => {
  const { currentTrack } = player;
  const activeLyricIndex = useMemo(() => {
    const synced = player.lyrics?.synced || [];
    if (!synced.length) return -1;
    let idx = -1;
    for (let i = 0; i < synced.length; i++) {
      if (synced[i].timeSec <= player.currentTime + 0.3) idx = i;
      else break;
    }
    return idx;
  }, [player.lyrics, player.currentTime]);

  if (!currentTrack) return null;

  const isLiked = likedTracks.some((t) => t.id === currentTrack.id);

  return (
    <>
      <div
        data-tv-row="true"
        className="fixed bottom-0 left-0 right-0 z-40 bg-[#120D10]/92 backdrop-blur-2xl border-t border-white/[0.12] px-4 md:px-8 py-2.5 flex items-center justify-between gap-4"
      >
        <button
          type="button"
          onClick={() => player.setNowPlayingOpen(true)}
          className="tv-focusable touch-pressable flex items-center gap-3 min-w-0 text-left rounded-xl p-1"
        >
          <img
            src={currentTrack.artworkUrl || GENERATED_IMAGES.yumaAudio}
            alt={currentTrack.title}
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
            }}
            className="w-11 h-11 rounded-lg object-cover bg-zinc-900 shrink-0"
          />
          <div className="min-w-0 max-w-[180px] sm:max-w-[260px]">
            <p className="text-sm font-bold text-white truncate">{currentTrack.title}</p>
            <p className="text-xs text-zinc-400 truncate">{currentTrack.artist}</p>
          </div>
        </button>

        <div className="flex-1 max-w-xl hidden sm:flex flex-col items-center gap-1">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Anterior"
              onClick={() => player.stepTrack(-1)}
              className="tv-focusable touch-pressable min-h-[40px] min-w-[40px] rounded-full text-zinc-300 hover:text-white flex items-center justify-center"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label={player.isPlaying ? 'Pausar' : 'Reproduzir'}
              onClick={player.togglePlayPause}
              className="tv-focusable touch-pressable w-10 h-10 rounded-full bg-white text-black flex items-center justify-center"
            >
              {player.isBuffering ? (
                <span className="w-4 h-4 rounded-full border-2 border-zinc-400 border-t-black animate-spin" />
              ) : player.isPlaying ? (
                <Pause className="w-4 h-4" fill="currentColor" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
              )}
            </button>

            <button
              type="button"
              aria-label="Seguinte"
              onClick={() => player.stepTrack(1)}
              className="tv-focusable touch-pressable min-h-[40px] min-w-[40px] rounded-full text-zinc-300 hover:text-white flex items-center justify-center"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          <div className="w-full flex items-center gap-2">
            <span className="text-[11px] font-mono-nums text-zinc-400 w-9 text-right">
              {formatDuration(player.currentTime)}
            </span>
            <input
              type="range"
              aria-label="Progresso da música"
              min={0}
              max={player.duration || currentTrack.durationSec || 200}
              value={player.currentTime}
              onChange={(e) => player.seekTo(Number(e.target.value))}
              className="tv-focusable flex-1 accent-[#1ED760] cursor-pointer h-2.5 rounded-full"
            />
            <span className="text-[11px] font-mono-nums text-zinc-400 w-9">
              {formatDuration(player.duration || currentTrack.durationSec)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={player.togglePlayPause}
            className="sm:hidden tv-focusable touch-pressable w-10 h-10 rounded-full bg-white text-black flex items-center justify-center"
          >
            {player.isPlaying ? (
              <Pause className="w-4 h-4" fill="currentColor" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
            )}
          </button>

          <button
            type="button"
            aria-label={isLiked ? 'Remover faixa atual dos favoritos' : 'Guardar faixa atual'}
            onClick={() => onToggleLike(currentTrack)}
            className={`tv-focusable touch-pressable min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold border ${
              isLiked
                ? 'bg-[#1ED760]/20 border-[#1ED760]/70 text-white'
                : 'bg-white/[0.06] border-white/[0.08] text-zinc-300 hover:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${isLiked ? 'text-[#1ED760]' : ''}`} fill={isLiked ? 'currentColor' : 'none'} />
            <span className="hidden lg:inline">{isLiked ? 'Guardada' : 'Guardar'}</span>
          </button>

          <button
            type="button"
            onClick={() => player.setNowPlayingOpen(true)}
            className="tv-focusable touch-pressable min-h-[44px] px-3.5 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-semibold text-white flex items-center gap-2"
          >
            <Mic2 className="w-4 h-4 text-[#1ED760]" />
            <span className="hidden md:inline">Expandir · Letra</span>
          </button>
        </div>
      </div>

      {player.nowPlayingOpen && (
        <div
          data-tv-modal="true"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 cinema-red-bg animate-slide-up-fullscreen overflow-y-auto sleek-scroll"
        >
          <div className="max-w-6xl mx-auto px-5 md:px-10 py-6 space-y-6">
            <div data-tv-row="true" className="flex items-center justify-between gap-4">
              <div className="text-xs font-mono-nums text-zinc-400">
                {player.streamEngine} · Leitor em Ecrã Inteiro
              </div>
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={() => player.setNowPlayingOpen(false)}
                className="tv-focusable touch-pressable min-h-[48px] px-5 rounded-full bg-white/[0.12] border border-white/20 text-white text-sm font-bold flex items-center gap-2"
              >
                <ChevronDown className="w-5 h-5" />
                <span>Voltar · Mini Player</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-5">
                <div className="aspect-square max-w-sm mx-auto rounded-2xl overflow-hidden bg-zinc-900 border border-white/15 shadow-2xl">
                  <img
                    src={currentTrack.artworkUrl || GENERATED_IMAGES.yumaAudio}
                    alt={currentTrack.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = GENERATED_IMAGES.yumaAudio;
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="text-center lg:text-left space-y-1">
                  <h2 className="font-display text-2xl md:text-3xl font-extrabold text-white">
                    {currentTrack.title}
                  </h2>
                  <p className="text-sm text-zinc-400">
                    {currentTrack.artist}
                    {currentTrack.album ? ` · ${currentTrack.album}` : ''}
                  </p>
                  {player.playError && (
                    <p className="text-xs text-amber-300 pt-1">{player.playError}</p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono-nums text-zinc-400 w-10 text-right">
                      {formatDuration(player.currentTime)}
                    </span>
                    <input
                      type="range"
                      aria-label="Progresso da música em ecrã inteiro"
                      min={0}
                      max={player.duration || currentTrack.durationSec || 200}
                      value={player.currentTime}
                      onChange={(e) => player.seekTo(Number(e.target.value))}
                      className="tv-focusable flex-1 accent-[#1ED760] cursor-pointer h-3 rounded-full"
                    />
                    <span className="text-xs font-mono-nums text-zinc-400 w-10">
                      {formatDuration(player.duration || currentTrack.durationSec)}
                    </span>
                  </div>

                  <div data-tv-row="true" className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => player.stepTrack(-1)}
                        className="tv-focusable touch-pressable min-h-[48px] min-w-[48px] rounded-xl bg-white/[0.08] text-white flex items-center justify-center"
                      >
                        <SkipBack className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={player.togglePlayPause}
                        className="tv-focusable touch-pressable min-h-[52px] px-7 rounded-full bg-white text-black font-bold flex items-center gap-2"
                      >
                        {player.isPlaying ? (
                          <Pause className="w-5 h-5" fill="currentColor" />
                        ) : (
                          <Play className="w-5 h-5" fill="currentColor" />
                        )}
                        <span>{player.isPlaying ? 'Pausar' : 'Reproduzir'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => player.stepTrack(1)}
                        className="tv-focusable touch-pressable min-h-[48px] min-w-[48px] rounded-xl bg-white/[0.08] text-white flex items-center justify-center"
                      >
                        <SkipForward className="w-5 h-5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleLike(currentTrack)}
                      className={`tv-focusable touch-pressable min-h-[48px] px-4 rounded-xl border text-sm font-semibold flex items-center gap-2 ${
                        isLiked
                          ? 'bg-[#1ED760]/20 border-[#1ED760] text-white'
                          : 'bg-white/[0.08] border-white/15 text-zinc-200 hover:text-white'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'text-[#1ED760]' : ''}`} fill={isLiked ? 'currentColor' : 'none'} />
                      <span>{isLiked ? 'Guardada' : 'Guardar'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Baixar volume"
                        onClick={() => player.setVolume(Math.max(0, Number((player.volume - 0.1).toFixed(2))))}
                        className="tv-focusable touch-pressable min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.08] text-white flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-mono-nums text-zinc-300 w-9 text-center">
                        {Math.round(player.volume * 100)}%
                      </span>
                      <button
                        type="button"
                        aria-label="Aumentar volume"
                        onClick={() => player.setVolume(Math.min(1, Number((player.volume + 0.1).toFixed(2))))}
                        className="tv-focusable touch-pressable min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.08] text-white flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 p-6 rounded-2xl bg-[#101712]/90 border border-white/[0.1] h-[440px] md:h-[520px] flex flex-col">
                <div className="flex items-center gap-2 pb-4 border-b border-white/[0.08]">
                  <Mic2 className="w-5 h-5 text-[#1ED760]" />
                  <h3 className="font-display text-lg font-bold text-white">
                    Letra Sincronizada
                  </h3>
                </div>

                <div className="flex-1 overflow-y-auto sleek-scroll py-4 space-y-3">
                  {player.loadingLyrics ? (
                    <p className="text-sm text-zinc-400">A procurar letra sincronizada...</p>
                  ) : player.lyrics?.synced?.length ? (
                    player.lyrics.synced.map((line, i) => {
                      const active = i === activeLyricIndex;
                      return (
                        <button
                          key={`${line.timeSec}-${i}`}
                          type="button"
                          onClick={() => player.seekTo(line.timeSec)}
                          className={`tv-focusable block w-full text-left rounded-lg px-2 py-0.5 transition-colors text-base md:text-xl leading-snug ${
                            active
                              ? 'text-[#1ED760] font-bold'
                              : i < activeLyricIndex
                                ? 'text-zinc-500'
                                : 'text-zinc-300 hover:text-white'
                          }`}
                        >
                          {line.text}
                        </button>
                      );
                    })
                  ) : player.lyrics?.plain ? (
                    <pre className="whitespace-pre-wrap font-sans text-sm md:text-base text-zinc-300 leading-relaxed">
                      {player.lyrics.plain}
                    </pre>
                  ) : (
                    <p className="text-sm text-zinc-500">
                      Letra não disponível para esta faixa.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
