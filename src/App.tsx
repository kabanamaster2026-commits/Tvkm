import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Tv,
  Radio,
  ListMusic,
  ChevronRight,
  Heart,
  Film,
  Clapperboard,
  Music2,
  Disc3,
  Play,
  Trash2,
} from 'lucide-react';
import {
  CINEMETA_ENDPOINT,
  GENERATED_IMAGES,
  STREAMING_CATALOGS_ENDPOINT,
  loadAddons,
  loadDebridConfig,
  loadFavoriteChannels,
  loadLikedAlbums,
  loadLikedPlaylists,
  loadLikedTracks,
  loadMyList,
  loadWatchHistory,
  saveAddons,
  saveDebridConfig,
  saveFavoriteChannels,
  saveLikedAlbums,
  saveLikedPlaylists,
  saveLikedTracks,
  saveMyList,
  saveWatchHistory,
} from './data/defaults';
import type { DebridConfig } from './data/defaults';
import { useTvDpadNavigation } from './hooks/useTvDpadNavigation';
import { useYumaMusicPlayer } from './hooks/useYumaMusicPlayer';
import { AppleTopNav } from './components/AppleTopNav';
import { HeroCarousel } from './components/HeroCarousel';
import { HorizontalRail, MediaCardImage } from './components/HorizontalRail';
import { LiveTvRadioPlayer } from './components/LiveTvRadioPlayer';
import { YumaMusicSection, SpotifyNowPlayingDock } from './components/YumaMusicSection';
import { ExtensionsView } from './components/ExtensionsView';
import { MediaDetailModal } from './components/MediaDetailModal';
import { VideoPlaybackOverlay } from './components/VideoPlaybackOverlay';
import type { ActiveVideoPlayback } from './components/VideoPlaybackOverlay';
import { UnifiedSearchModal } from './components/UnifiedSearchModal';
import { apiFetch } from './lib/apiClient';
import type {
  AppTab,
  EpisodeItem,
  LiveChannel,
  MediaCatalogItem,
  MusicAlbum,
  MusicArtist,
  MusicPlaylist,
  MusicTrack,
  StremioAddon,
  WatchProgressEntry,
} from './types/media';

interface CategoryChip {
  id: string;
  label: string;
  addonUrl: string;
  catalogId: string;
  genre?: string;
}

const MOVIE_CATEGORIES: CategoryChip[] = [
  { id: 'all', label: 'Todos', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top' },
  { id: 'top', label: 'Populares', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top' },
  { id: 'trending', label: 'Em Alta · Estreias', addonUrl: CINEMETA_ENDPOINT, catalogId: 'year' },
  { id: 'imdb', label: 'Melhor Classificados', addonUrl: CINEMETA_ENDPOINT, catalogId: 'imdbRating' },
  { id: 'nfx', label: 'Netflix', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'nfx' },
  { id: 'atp', label: 'Apple TV+', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'atp' },
  { id: 'amp', label: 'Prime Video', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'amp' },
  { id: 'dnp', label: 'Disney+', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'dnp' },
  { id: 'hbm', label: 'HBO Max', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'hbm' },
  { id: 'action', label: 'Ação', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Action' },
  { id: 'thriller', label: 'Suspense & Thriller', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Thriller' },
  { id: 'scifi', label: 'Ficção Científica', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Sci-Fi' },
  { id: 'drama', label: 'Drama', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Drama' },
  { id: 'crime', label: 'Crime & Mistério', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Crime' },
  { id: 'comedy', label: 'Comédia', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Comedy' },
  { id: 'romance', label: 'Romance', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Romance' },
  { id: 'horror', label: 'Terror', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Horror' },
  { id: 'anim', label: 'Animação', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Animation' },
  { id: 'doc', label: 'Documentários', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Documentary' },
];

const SERIES_CATEGORIES: CategoryChip[] = [
  { id: 'all', label: 'Todas', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top' },
  { id: 'top', label: 'Populares', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top' },
  { id: 'trending', label: 'Em Alta · Novos Episódios', addonUrl: CINEMETA_ENDPOINT, catalogId: 'last-videos' },
  { id: 'imdb', label: 'Melhor Classificadas', addonUrl: CINEMETA_ENDPOINT, catalogId: 'imdbRating' },
  { id: 'nfx', label: 'Netflix', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'nfx' },
  { id: 'atp', label: 'Apple TV+', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'atp' },
  { id: 'amp', label: 'Prime Video', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'amp' },
  { id: 'dnp', label: 'Disney+', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'dnp' },
  { id: 'hbm', label: 'HBO Max', addonUrl: STREAMING_CATALOGS_ENDPOINT, catalogId: 'hbm' },
  { id: 'action', label: 'Ação & Aventura', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Action' },
  { id: 'thriller', label: 'Suspense & Thriller', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Thriller' },
  { id: 'scifi', label: 'Ficção Científica', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Sci-Fi' },
  { id: 'drama', label: 'Drama', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Drama' },
  { id: 'crime', label: 'Crime & Mistério', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Crime' },
  { id: 'comedy', label: 'Comédia', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Comedy' },
  { id: 'romance', label: 'Romance', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Romance' },
  { id: 'anim', label: 'Animação', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Animation' },
  { id: 'doc', label: 'Documentários', addonUrl: CINEMETA_ENDPOINT, catalogId: 'top', genre: 'Documentary' },
];

async function fetchCatalog(
  addonUrl: string,
  type: 'movie' | 'series',
  id: string,
  genre?: string
): Promise<MediaCatalogItem[]> {
  const params = new URLSearchParams({ addonUrl, type, id });
  if (genre) params.set('genre', genre);
  const resp = await apiFetch(`/api/nuvio/catalog?${params.toString()}`);
  const data = await resp.json();
  return (data.metas || []) as MediaCatalogItem[];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [showMyListOnly, setShowMyListOnly] = useState(false);
  const [favFilter, setFavFilter] = useState<
    'all' | 'movies' | 'series' | 'tracks' | 'albums' | 'playlists' | 'tv' | 'radio'
  >('all');

  const [addons, setAddons] = useState<StremioAddon[]>(loadAddons);
  const [debrid, setDebrid] = useState<DebridConfig>(loadDebridConfig);
  const [myList, setMyList] = useState<MediaCatalogItem[]>(loadMyList);
  const [watchHistory, setWatchHistory] = useState<WatchProgressEntry[]>(loadWatchHistory);
  const [favoriteChannelIds, setFavoriteChannelIds] = useState<string[]>(loadFavoriteChannels);

  // Music Favorites (Tracks + Playlists + Albums)
  const [likedTracks, setLikedTracks] = useState<MusicTrack[]>(loadLikedTracks);
  const [likedPlaylists, setLikedPlaylists] = useState<MusicPlaylist[]>(loadLikedPlaylists);
  const [likedAlbums, setLikedAlbums] = useState<MusicAlbum[]>(loadLikedAlbums);

  // Live TV & Radio (Strictly verified & separated)
  const [tvChannels, setTvChannels] = useState<LiveChannel[]>([]);
  const [radioStations, setRadioStations] = useState<LiveChannel[]>([]);
  const [brokenChannelIds, setBrokenChannelIds] = useState<string[]>([]);
  const [loadingLive, setLoadingLive] = useState(true);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [selectedLiveChannelId, setSelectedLiveChannelId] = useState<string | null>(null);
  const [livePauseSignalNonce, setLivePauseSignalNonce] = useState(0);

  // Music Discovery (100% YouTube Music International + Spotify/YTM Highlights)
  const [musicEditorialPlaylists, setMusicEditorialPlaylists] = useState<MusicPlaylist[]>([]);
  const [musicPlaylists, setMusicPlaylists] = useState<MusicPlaylist[]>([]);
  const [musicArtists, setMusicArtists] = useState<MusicArtist[]>([]);
  const [musicAlbums, setMusicAlbums] = useState<MusicAlbum[]>([]);
  const [musicTopTracks, setMusicTopTracks] = useState<MusicTrack[]>([]);
  const [musicTrendingTracks, setMusicTrendingTracks] = useState<MusicTrack[]>([]);
  const [musicTopGlobalTracks, setMusicTopGlobalTracks] = useState<MusicTrack[]>([]);
  const [musicNewReleaseTracks, setMusicNewReleaseTracks] = useState<MusicTrack[]>([]);
  const [loadingMusic, setLoadingMusic] = useState(true);
  const [pendingMusicBrowse, setPendingMusicBrowse] = useState<{
    kind: 'playlist' | 'artist' | 'album';
    browseId: string;
    title: string;
    subtitle?: string;
    artworkUrl: string;
  } | null>(null);

  // Movies & Series Catalogs
  const [movieCatalogs, setMovieCatalogs] = useState<Record<string, MediaCatalogItem[]>>({});
  const [seriesCatalogs, setSeriesCatalogs] = useState<Record<string, MediaCatalogItem[]>>({});
  const [selectedMovieCat, setSelectedMovieCat] = useState<string>('all');
  const [selectedSeriesCat, setSelectedSeriesCat] = useState<string>('all');

  // Modals & Players
  const [selectedMedia, setSelectedMedia] = useState<MediaCatalogItem | null>(null);
  const [autoPlayMedia, setAutoPlayMedia] = useState(false);
  const [activePlayback, setActivePlayback] = useState<ActiveVideoPlayback | null>(null);
  const [focusManualNonce, setFocusManualNonce] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);

  // Strict audio exclusivity: only ONE audio engine (Music OR TV/Radio OR Movie/Series) can play at a time
  const claimMusicAudioFocus = useCallback(() => {
    setActivePlayback(null);
    setLivePauseSignalNonce((n) => n + 1);
  }, []);

  const musicPlayer = useYumaMusicPlayer({ onAudioFocusClaim: claimMusicAudioFocus });
  const musicBackRef = useRef<(() => boolean) | null>(null);

  const claimVideoAudioFocus = useCallback(() => {
    musicPlayer.stopAll();
  }, [musicPlayer.stopAll]);

  const activeScopeKey = activePlayback
    ? `video:${activePlayback.url}`
    : selectedMedia
      ? `detail:${selectedMedia.id}`
      : searchOpen
        ? 'search'
        : musicPlayer.nowPlayingOpen
          ? 'lyrics'
          : `tab:${activeTab}:${showMyListOnly}`;

  useTvDpadNavigation({
    activeScopeKey,
    onMediaPlayPause: () => {
      if (musicPlayer.currentTrack) musicPlayer.togglePlayPause();
    },
    onMediaNext: () => {
      if (musicPlayer.currentTrack) musicPlayer.stepTrack(1);
    },
    onMediaPrev: () => {
      if (musicPlayer.currentTrack) musicPlayer.stepTrack(-1);
    },
    onBack: () => {
      if (musicPlayer.nowPlayingOpen) musicPlayer.setNowPlayingOpen(false);
      else if (activePlayback) setActivePlayback(null);
      else if (selectedMedia) setSelectedMedia(null);
      else if (searchOpen) setSearchOpen(false);
      else if (showMyListOnly) setShowMyListOnly(false);
      else if (activeTab === 'music' && musicBackRef.current?.()) return;
      else if (activeTab !== 'home') setActiveTab('home');
    },
  });

  const loadLiveChannels = useCallback(async (forceRefresh = false) => {
    setLoadingLive(true);
    setLiveError(null);
    if (forceRefresh) setBrokenChannelIds([]);
    try {
      const resp = await apiFetch(`/api/tv-radio${forceRefresh ? '?refresh=1' : ''}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Erro ao carregar TV & Rádio.');
      setTvChannels((data.tv || []).filter((c: LiveChannel) => c.mode === 'tv'));
      setRadioStations((data.radio || []).filter((c: LiveChannel) => c.mode === 'radio'));
    } catch (err) {
      setLiveError((err as Error).message || 'Falha ao obter lista M3UPT.');
    } finally {
      setLoadingLive(false);
    }
  }, []);

  const loadMusicDiscover = useCallback(async () => {
    setLoadingMusic(true);
    try {
      const resp = await apiFetch('/api/music/discover');
      const data = await resp.json();
      setMusicEditorialPlaylists(data.editorialPlaylists || []);
      setMusicPlaylists(data.playlists || []);
      setMusicArtists(data.artists || []);
      setMusicAlbums(data.albums || []);
      setMusicTopTracks(data.topTracks || []);
      setMusicTrendingTracks(data.trendingTracks || data.topTracks || []);
      setMusicTopGlobalTracks(data.topGlobalTracks || []);
      setMusicNewReleaseTracks(data.newReleaseTracks || []);
    } catch {
      // Ignore transient network failure
    } finally {
      setLoadingMusic(false);
    }
  }, []);

  const loadAllCatalogs = useCallback(async () => {
    const primaryIds = new Set(['top', 'trending', 'imdb', 'nfx', 'atp', 'amp', 'dnp', 'hbm']);

    const fetchSubset = async (
      cats: CategoryChip[],
      type: 'movie' | 'series',
      setter: React.Dispatch<React.SetStateAction<Record<string, MediaCatalogItem[]>>>
    ) => {
      const entries = await Promise.allSettled(
        cats
          .filter((c) => c.id !== 'all')
          .map(async (cat) => ({
            id: cat.id,
            items: await fetchCatalog(cat.addonUrl, type, cat.catalogId, cat.genre),
          }))
      );
      setter((prev) => {
        const next = { ...prev };
        for (const r of entries) {
          if (r.status === 'fulfilled') next[r.value.id] = r.value.items;
        }
        return next;
      });
    };

    // Wave 1: Load primary trending & operator catalogs first for instant Hero + Rails
    await Promise.all([
      fetchSubset(
        MOVIE_CATEGORIES.filter((c) => primaryIds.has(c.id)),
        'movie',
        setMovieCatalogs
      ),
      fetchSubset(
        SERIES_CATEGORIES.filter((c) => primaryIds.has(c.id)),
        'series',
        setSeriesCatalogs
      ),
    ]);

    // Wave 2: Load genre rails cleanly without saturating initial bandwidth
    await Promise.all([
      fetchSubset(
        MOVIE_CATEGORIES.filter((c) => c.id !== 'all' && !primaryIds.has(c.id)),
        'movie',
        setMovieCatalogs
      ),
      fetchSubset(
        SERIES_CATEGORIES.filter((c) => c.id !== 'all' && !primaryIds.has(c.id)),
        'series',
        setSeriesCatalogs
      ),
    ]);
  }, []);

  useEffect(() => {
    void loadLiveChannels(false);
    void loadMusicDiscover();
    void loadAllCatalogs();
  }, [loadLiveChannels, loadMusicDiscover, loadAllCatalogs]);

  const activeTvChannels = useMemo(
    () => tvChannels.filter((c) => !brokenChannelIds.includes(c.id)),
    [tvChannels, brokenChannelIds]
  );

  const activeRadioStations = useMemo(
    () => radioStations.filter((c) => !brokenChannelIds.includes(c.id)),
    [radioStations, brokenChannelIds]
  );

  const handleRemoveBrokenChannel = useCallback((id: string) => {
    setBrokenChannelIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const dedupeHeroList = (candidates: MediaCatalogItem[], limit = 8) => {
    const seen = new Set<string>();
    const out: MediaCatalogItem[] = [];
    for (const item of candidates) {
      const key = `${item.type}:${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
        if (out.length >= limit) break;
      }
    }
    return out;
  };

  const movieFeaturedItems = useMemo(() => {
    return dedupeHeroList([
      ...(movieCatalogs.top || []).slice(0, 4),
      ...(movieCatalogs.trending || []).slice(0, 3),
      ...(movieCatalogs.nfx || []).slice(0, 2),
      ...(movieCatalogs.atp || []).slice(0, 2),
    ]);
  }, [movieCatalogs]);

  const seriesFeaturedItems = useMemo(() => {
    return dedupeHeroList([
      ...(seriesCatalogs.top || []).slice(0, 4),
      ...(seriesCatalogs.trending || []).slice(0, 3),
      ...(seriesCatalogs.nfx || []).slice(0, 2),
      ...(seriesCatalogs.atp || []).slice(0, 2),
    ]);
  }, [seriesCatalogs]);

  const homeFeaturedItems = useMemo(() => {
    const interleaved: MediaCatalogItem[] = [];
    const maxLen = Math.max(movieFeaturedItems.length, seriesFeaturedItems.length);
    for (let i = 0; i < maxLen; i++) {
      if (movieFeaturedItems[i]) interleaved.push(movieFeaturedItems[i]);
      if (seriesFeaturedItems[i]) interleaved.push(seriesFeaturedItems[i]);
    }
    return dedupeHeroList(interleaved, 8);
  }, [movieFeaturedItems, seriesFeaturedItems]);

  const handleToggleMyList = (item: MediaCatalogItem) => {
    setMyList((prev) => {
      const exists = prev.some((m) => m.id === item.id && m.type === item.type);
      const next = exists
        ? prev.filter((m) => !(m.id === item.id && m.type === item.type))
        : [item, ...prev];
      saveMyList(next);
      return next;
    });
  };

  const handleToggleChannelFavorite = (id: string) => {
    setFavoriteChannelIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveFavoriteChannels(next);
      return next;
    });
  };

  const handleToggleLikeTrack = (track: MusicTrack) => {
    setLikedTracks((prev) => {
      const exists = prev.some((t) => t.id === track.id);
      const next = exists ? prev.filter((t) => t.id !== track.id) : [track, ...prev];
      saveLikedTracks(next);
      return next;
    });
  };

  const handleToggleLikePlaylist = (playlist: MusicPlaylist) => {
    setLikedPlaylists((prev) => {
      const exists = prev.some((p) => p.browseId === playlist.browseId);
      const next = exists
        ? prev.filter((p) => p.browseId !== playlist.browseId)
        : [playlist, ...prev];
      saveLikedPlaylists(next);
      return next;
    });
  };

  const handleToggleLikeAlbum = (album: MusicAlbum) => {
    setLikedAlbums((prev) => {
      const exists = prev.some((a) => a.browseId === album.browseId);
      const next = exists
        ? prev.filter((a) => a.browseId !== album.browseId)
        : [album, ...prev];
      saveLikedAlbums(next);
      return next;
    });
  };

  const handleToggleAddon = (id: string) => {
    setAddons((prev) => {
      const next = prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
      saveAddons(next);
      return next;
    });
  };

  const handleAddCustomAddon = (addon: StremioAddon) => {
    setAddons((prev) => {
      const filtered = prev.filter((a) => a.id !== addon.id);
      const next = [...filtered, addon];
      saveAddons(next);
      return next;
    });
  };

  const handleRemoveCustomAddon = (id: string) => {
    setAddons((prev) => {
      const next = prev.filter((a) => a.id !== id);
      saveAddons(next);
      return next;
    });
  };

  const handleSaveDebrid = (cfg: DebridConfig) => {
    setDebrid(cfg);
    saveDebridConfig(cfg);
  };

  const handleStartVideoPlayback = (
    playback: ActiveVideoPlayback,
    item: MediaCatalogItem,
    ep?: EpisodeItem
  ) => {
    claimVideoAudioFocus();
    setActivePlayback(playback);
    setWatchHistory((prev) => {
      const filtered = prev.filter((w) => w.item.id !== item.id);
      const next: WatchProgressEntry[] = [
        {
          item,
          episodeId: ep?.id,
          season: ep?.season,
          episode: ep?.episode,
          positionSec: 120,
          durationSec: 3600,
          updatedAt: Date.now(),
        },
        ...filtered,
      ];
      saveWatchHistory(next);
      return next;
    });
  };

  const handleOpenPlaylistFromHome = (pl: MusicPlaylist) => {
    setShowMyListOnly(false);
    setPendingMusicBrowse({
      kind: 'playlist',
      browseId: pl.browseId,
      title: pl.title,
      subtitle: pl.subtitle,
      artworkUrl: pl.artworkUrl,
    });
    setActiveTab('music');
  };

  const handleOpenLiveChannel = (ch: LiveChannel) => {
    claimVideoAudioFocus();
    setShowMyListOnly(false);
    setSelectedLiveChannelId(ch.id);
    setActiveTab(ch.mode);
  };

  const openItemDetails = (item: MediaCatalogItem, autoPlay = false) => {
    setAutoPlayMedia(autoPlay);
    setSelectedMedia(item);
  };

  const favMovies = useMemo(() => myList.filter((m) => m.type === 'movie'), [myList]);
  const favSeries = useMemo(() => myList.filter((m) => m.type === 'series'), [myList]);
  const favTvChannels = useMemo(
    () => activeTvChannels.filter((c) => favoriteChannelIds.includes(c.id)),
    [activeTvChannels, favoriteChannelIds]
  );
  const favRadioStations = useMemo(
    () => activeRadioStations.filter((c) => favoriteChannelIds.includes(c.id)),
    [activeRadioStations, favoriteChannelIds]
  );
  const totalFavoritesCount =
    favMovies.length +
    favSeries.length +
    likedTracks.length +
    likedAlbums.length +
    likedPlaylists.length +
    favTvChannels.length +
    favRadioStations.length;

  return (
    <div className="min-h-screen cinema-red-bg text-[#F5F5F7]">
      {/* Hidden Yuma Audio + YouTube Music Engine */}
      <audio
        ref={musicPlayer.audioRef}
        className="hidden"
        onTimeUpdate={(e) => musicPlayer.setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            musicPlayer.setDuration(e.currentTarget.duration);
          }
        }}
        onError={musicPlayer.handleAudioError}
        onEnded={() => musicPlayer.stepTrack(1)}
      />
      <div
        ref={musicPlayer.ytHostRef}
        className="fixed -left-[9999px] -top-[9999px] w-[200px] h-[200px] pointer-events-none opacity-0"
        aria-hidden="true"
      />

      {/* Apple TV+ Floating Glass Top Bar */}
      <AppleTopNav
        activeTab={activeTab}
        onChangeTab={(tab) => {
          if (tab === 'tv' || tab === 'radio') {
            claimVideoAudioFocus();
          }
          setShowMyListOnly(false);
          setActiveTab(tab);
        }}
        onOpenSearch={() => setSearchOpen(true)}
        showMyListOnly={showMyListOnly}
        onToggleMyList={() => setShowMyListOnly((v) => !v)}
        myListCount={totalFavoritesCount}
      />

      {/* Main Content Stage */}
      <main className={musicPlayer.currentTrack ? 'pb-28' : 'pb-14'}>
        {showMyListOnly ? (
          <div className="max-w-[1600px] mx-auto px-5 md:px-10 py-6 space-y-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-white">
                  Favoritos por Categoria
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Filmes, séries, música, álbuns, playlists, TV e rádio separados por secção
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMyListOnly(false)}
                className="tv-focusable touch-pressable min-h-[44px] px-5 rounded-full bg-white text-black text-sm font-bold"
              >
                Voltar
              </button>
            </div>

            {/* Category Separator Tabs */}
            <div data-tv-row="true" className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {[
                { id: 'all' as const, label: `Tudo (${totalFavoritesCount})` },
                { id: 'movies' as const, label: `Filmes (${favMovies.length})` },
                { id: 'series' as const, label: `Séries (${favSeries.length})` },
                { id: 'tracks' as const, label: `Músicas (${likedTracks.length})` },
                { id: 'albums' as const, label: `Álbuns (${likedAlbums.length})` },
                { id: 'playlists' as const, label: `Playlists (${likedPlaylists.length})` },
                { id: 'tv' as const, label: `Canais TV (${favTvChannels.length})` },
                { id: 'radio' as const, label: `Rádios (${favRadioStations.length})` },
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFavFilter(chip.id)}
                  className={`tv-focusable touch-pressable min-h-[42px] px-4 rounded-full text-xs md:text-sm font-semibold whitespace-nowrap transition-colors ${
                    favFilter === chip.id
                      ? 'bg-white text-black'
                      : 'bg-white/[0.08] border border-white/[0.1] text-zinc-300 hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {totalFavoritesCount === 0 ? (
              <div className="p-12 rounded-2xl bg-[#141013]/90 border border-white/[0.09] text-center text-sm text-zinc-400">
                Ainda não guardaste favoritos. Podes favoritar filmes, séries, músicas, álbuns, playlists, canais de TV ou rádios.
              </div>
            ) : (
              <div className="space-y-9">
                {/* 1. Movies Only */}
                {(favFilter === 'all' || favFilter === 'movies') && favMovies.length > 0 && (
                  <section className="space-y-3.5">
                    <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <Film className="w-5 h-5 text-[#FF3B30]" />
                      <span>Filmes ({favMovies.length})</span>
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                      {favMovies.map((item) => (
                        <div
                          key={`mov-${item.id}`}
                          className="rounded-2xl bg-[#141013]/90 border border-white/[0.09] overflow-hidden flex flex-col justify-between"
                        >
                          <button
                            type="button"
                            onClick={() => openItemDetails(item)}
                            className="tv-focusable touch-pressable text-left"
                          >
                            <div className="aspect-[2/3] bg-zinc-900">
                              <MediaCardImage
                                src={item.poster}
                                alt={item.name}
                                fallbackTitle={item.name}
                              />
                            </div>
                            <div className="p-3 pb-1">
                              <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                              <p className="text-xs text-zinc-400 font-mono-nums">
                                {item.releaseInfo?.slice(0, 4) || 'Filme'}
                              </p>
                            </div>
                          </button>
                          <div className="px-3 pb-2.5 flex justify-end">
                            <button
                              type="button"
                              aria-label={`Remover ${item.name}`}
                              onClick={() => handleToggleMyList(item)}
                              className="tv-focusable min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-[#FF3B30] flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 2. Series Only */}
                {(favFilter === 'all' || favFilter === 'series') && favSeries.length > 0 && (
                  <section className="space-y-3.5">
                    <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <Clapperboard className="w-5 h-5 text-[#FF3B30]" />
                      <span>Séries ({favSeries.length})</span>
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                      {favSeries.map((item) => (
                        <div
                          key={`ser-${item.id}`}
                          className="rounded-2xl bg-[#141013]/90 border border-white/[0.09] overflow-hidden flex flex-col justify-between"
                        >
                          <button
                            type="button"
                            onClick={() => openItemDetails(item)}
                            className="tv-focusable touch-pressable text-left"
                          >
                            <div className="aspect-[2/3] bg-zinc-900">
                              <MediaCardImage
                                src={item.poster}
                                alt={item.name}
                                fallbackTitle={item.name}
                              />
                            </div>
                            <div className="p-3 pb-1">
                              <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                              <p className="text-xs text-zinc-400 font-mono-nums">
                                {item.releaseInfo?.slice(0, 4) || 'Série'}
                              </p>
                            </div>
                          </button>
                          <div className="px-3 pb-2.5 flex justify-end">
                            <button
                              type="button"
                              aria-label={`Remover ${item.name}`}
                              onClick={() => handleToggleMyList(item)}
                              className="tv-focusable min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-[#FF3B30] flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 3. Music Tracks Only */}
                {(favFilter === 'all' || favFilter === 'tracks') && likedTracks.length > 0 && (
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                        <Music2 className="w-5 h-5 text-[#FF3B30]" />
                        <span>Músicas ({likedTracks.length})</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => musicPlayer.playTrack(likedTracks[0], likedTracks)}
                        className="tv-focusable touch-pressable min-h-[40px] px-4 rounded-full bg-white text-black text-xs font-bold flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" />
                        <span>Reproduzir Músicas</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {likedTracks.map((track) => (
                        <div
                          key={track.id}
                          className="p-3 rounded-2xl bg-[#141013]/90 border border-white/[0.09] flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => musicPlayer.playTrack(track, likedTracks)}
                            className="tv-focusable touch-pressable flex-1 min-w-0 flex items-center gap-3 text-left rounded-xl p-1"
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
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{track.title}</p>
                              <p className="text-xs text-zinc-400 truncate">{track.artist}</p>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover ${track.title}`}
                            onClick={() => handleToggleLikeTrack(track)}
                            className="tv-focusable min-h-[40px] min-w-[40px] rounded-xl text-[#FF3B30] flex items-center justify-center shrink-0"
                          >
                            <Heart className="w-4 h-4" fill="currentColor" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 4. Albums Only */}
                {(favFilter === 'all' || favFilter === 'albums') && likedAlbums.length > 0 && (
                  <section className="space-y-3.5">
                    <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <Disc3 className="w-5 h-5 text-[#FF3B30]" />
                      <span>Álbuns ({likedAlbums.length})</span>
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
                      {likedAlbums.map((alb) => (
                        <div
                          key={alb.browseId}
                          className="p-3 rounded-2xl bg-[#141013]/90 border border-white/[0.09] flex flex-col justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setShowMyListOnly(false);
                              setPendingMusicBrowse({
                                kind: 'album',
                                browseId: alb.browseId,
                                title: alb.title,
                                subtitle: alb.artist,
                                artworkUrl: alb.artworkUrl,
                              });
                              setActiveTab('music');
                            }}
                            className="tv-focusable touch-pressable text-left space-y-2 rounded-xl"
                          >
                            <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                              <img
                                src={alb.artworkUrl}
                                alt={alb.title}
                                referrerPolicy="no-referrer"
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
                              aria-label={`Remover álbum ${alb.title}`}
                              onClick={() => handleToggleLikeAlbum(alb)}
                              className="tv-focusable min-h-[36px] min-w-[36px] rounded-lg text-[#FF3B30] flex items-center justify-center"
                            >
                              <Heart className="w-4 h-4" fill="currentColor" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 5. Playlists Only */}
                {(favFilter === 'all' || favFilter === 'playlists') && likedPlaylists.length > 0 && (
                  <section className="space-y-3.5">
                    <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <ListMusic className="w-5 h-5 text-[#FF3B30]" />
                      <span>Playlists ({likedPlaylists.length})</span>
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
                      {likedPlaylists.map((pl) => (
                        <div
                          key={pl.browseId}
                          className="p-3 rounded-2xl bg-[#141013]/90 border border-white/[0.09] flex flex-col justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenPlaylistFromHome(pl)}
                            className="tv-focusable touch-pressable text-left space-y-2 rounded-xl"
                          >
                            <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                              <img
                                src={pl.artworkUrl}
                                alt={pl.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-white truncate">{pl.title}</p>
                              <p className="text-xs text-zinc-400 truncate">{pl.subtitle}</p>
                            </div>
                          </button>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              aria-label={`Remover playlist ${pl.title}`}
                              onClick={() => handleToggleLikePlaylist(pl)}
                              className="tv-focusable min-h-[36px] min-w-[36px] rounded-lg text-[#FF3B30] flex items-center justify-center"
                            >
                              <Heart className="w-4 h-4" fill="currentColor" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 6. TV Channels Only */}
                {(favFilter === 'all' || favFilter === 'tv') && favTvChannels.length > 0 && (
                  <section className="space-y-3.5">
                    <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <Tv className="w-5 h-5 text-[#FF3B30]" />
                      <span>Canais de TV ({favTvChannels.length})</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
                      {favTvChannels.map((ch) => (
                        <div
                          key={ch.id}
                          className="p-3.5 rounded-2xl bg-[#141013]/90 border border-white/[0.09] flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenLiveChannel(ch)}
                            className="tv-focusable touch-pressable flex-1 min-w-0 flex items-center gap-3 text-left rounded-xl p-1"
                          >
                            <div className="w-11 h-11 rounded-lg bg-zinc-900 border border-white/10 p-1 flex items-center justify-center shrink-0">
                              {ch.logoUrl ? (
                                <img
                                  src={ch.logoUrl}
                                  alt={ch.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <Tv className="w-5 h-5 text-zinc-500" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                              <p className="text-xs text-zinc-400">TV em Direto</p>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover canal ${ch.name}`}
                            onClick={() => handleToggleChannelFavorite(ch.id)}
                            className="tv-focusable min-h-[38px] min-w-[38px] rounded-lg text-[#FF3B30] flex items-center justify-center shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 7. Radio Stations Only */}
                {(favFilter === 'all' || favFilter === 'radio') && favRadioStations.length > 0 && (
                  <section className="space-y-3.5">
                    <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                      <Radio className="w-5 h-5 text-[#FF3B30]" />
                      <span>Estações de Rádio ({favRadioStations.length})</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
                      {favRadioStations.map((ch) => (
                        <div
                          key={ch.id}
                          className="p-3.5 rounded-2xl bg-[#141013]/90 border border-white/[0.09] flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenLiveChannel(ch)}
                            className="tv-focusable touch-pressable flex-1 min-w-0 flex items-center gap-3 text-left rounded-xl p-1"
                          >
                            <div className="w-11 h-11 rounded-lg bg-zinc-900 border border-white/10 p-1 flex items-center justify-center shrink-0">
                              {ch.logoUrl ? (
                                <img
                                  src={ch.logoUrl}
                                  alt={ch.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <Radio className="w-5 h-5 text-zinc-500" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                              <p className="text-xs text-zinc-400">Rádio em Direto</p>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover rádio ${ch.name}`}
                            onClick={() => handleToggleChannelFavorite(ch.id)}
                            className="tv-focusable min-h-[38px] min-w-[38px] rounded-lg text-[#FF3B30] flex items-center justify-center shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        ) : activeTab === 'home' ? (
          <div className="space-y-10">
            {/* Apple TV+ Full-Bleed Featured Carousel */}
            <HeroCarousel
              items={homeFeaturedItems}
              badgeText="Em Destaque · Plavio, Torrentio & Legendas PT"
              fallbackTitle="Cinema, Séries, TV & Música"
              fallbackDescription="Plataforma de entretenimento ao estilo Apple TV com reprodução imediata, legendas em Português, TV e Rádio verificadas e música internacional."
              myList={myList}
              onWatchNow={(item) => openItemDetails(item, true)}
              onOpenDetails={(item) => openItemDetails(item, false)}
              onToggleMyList={handleToggleMyList}
            />

            {/* 1. Continue Watching */}
            {watchHistory.length > 0 && (
              <HorizontalRail
                title="Continuar a Ver"
                subtitle="Retoma os teus filmes e episódios"
                items={watchHistory.map((w) => w.item)}
                variant="backdrop"
                onSelect={(item) => openItemDetails(item)}
              />
            )}

            {/* 2. International Music Playlists with Favorite Button */}
            {musicPlaylists.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-end justify-between gap-4 px-5 md:px-10">
                  <div>
                    <h2 className="font-display text-lg md:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                      <ListMusic className="w-5 h-5 text-[#FF3B30]" />
                      <span>Playlists Internacionais</span>
                    </h2>
                    <p className="text-xs md:text-sm text-zinc-400 mt-0.5">
                      Áudio completo via YouTube Music · Guarda nos teus favoritos
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('music')}
                    className="tv-focusable touch-pressable min-h-[40px] px-4 rounded-full bg-white/[0.08] border border-white/[0.1] text-xs font-semibold text-white flex items-center gap-1"
                  >
                    <span>Ver Tudo</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div data-tv-row="true" className="flex items-stretch gap-4 overflow-x-auto no-scrollbar px-5 md:px-10 py-2.5">
                  {musicPlaylists.slice(0, 12).map((pl) => {
                    const plLiked = likedPlaylists.some((p) => p.browseId === pl.browseId);
                    return (
                      <div
                        key={pl.id}
                        className="shrink-0 w-[172px] md:w-[194px] p-3 rounded-2xl bg-[#141013]/90 border border-white/[0.09] flex flex-col justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenPlaylistFromHome(pl)}
                          className="tv-focusable touch-pressable group text-left space-y-2.5 rounded-xl"
                        >
                          <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900">
                            {pl.artworkUrl ? (
                              <img
                                src={pl.artworkUrl}
                                alt={pl.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <ListMusic className="w-8 h-8 text-zinc-600" />
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-white truncate">{pl.title}</p>
                            <p className="text-xs text-zinc-400 truncate">
                              {pl.subtitle || 'Global Hits'}
                            </p>
                          </div>
                        </button>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            aria-label={`Favoritar playlist ${pl.title}`}
                            onClick={() => handleToggleLikePlaylist(pl)}
                            className={`tv-focusable touch-pressable min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center ${
                              plLiked ? 'text-[#FF3B30]' : 'text-zinc-500 hover:text-white'
                            }`}
                          >
                            <Heart className="w-4 h-4" fill={plLiked ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 3. Featured Movies */}
              <HorizontalRail
                title="Filmes em Destaque"
                subtitle="Abre o submenu para detalhes e carrega em Reproduzir quando quiseres ver"
                items={movieCatalogs.top || []}
                onSelect={(item) => openItemDetails(item)}
              />

            {/* 4. Featured Series */}
            <HorizontalRail
              title="Séries em Destaque"
              subtitle="Episódios com miniatura e reprodução imediata"
              items={seriesCatalogs.top || []}
              onSelect={(item) => openItemDetails(item)}
            />

            {/* 5. Live Verified TV Channels */}
            {activeTvChannels.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-end justify-between gap-4 px-5 md:px-10">
                  <div>
                    <h2 className="font-display text-lg md:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                      <Tv className="w-5 h-5 text-[#FF3B30]" />
                      <span>TV em Direto</span>
                    </h2>
                    <p className="text-xs md:text-sm text-zinc-400 mt-0.5">
                      Addon TVs de Portugal · Lista oficial de canais em direto
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('tv')}
                    className="tv-focusable touch-pressable min-h-[40px] px-4 rounded-full bg-white/[0.08] border border-white/[0.1] text-xs font-semibold text-white flex items-center gap-1"
                  >
                    <span>Guia TV</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div data-tv-row="true" className="flex items-stretch gap-3.5 overflow-x-auto no-scrollbar px-5 md:px-10 py-2.5">
                  {activeTvChannels.slice(0, 12).map((ch, idx) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleOpenLiveChannel(ch)}
                      className="tv-focusable touch-pressable shrink-0 w-[204px] md:w-[228px] text-left p-4 rounded-2xl bg-[#141013]/90 hover:bg-[#1C1C24] border border-white/[0.09] flex items-center gap-3.5"
                    >
                      <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-white/10 p-1.5 flex items-center justify-center shrink-0">
                        {ch.logoUrl ? (
                          <img
                            src={ch.logoUrl}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <Tv className="w-5 h-5 text-zinc-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono-nums text-[#FF453A] font-semibold">
                          AO VIVO
                        </p>
                        <p className="text-sm font-bold text-white truncate">{ch.name}</p>
                        <p className="text-xs text-zinc-400 truncate">{ch.group}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 6. Live Verified Radio Stations */}
            {activeRadioStations.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-end justify-between gap-4 px-5 md:px-10">
                  <div>
                    <h2 className="font-display text-lg md:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                      <Radio className="w-5 h-5 text-[#FF3B30]" />
                      <span>Rádio em Direto</span>
                    </h2>
                    <p className="text-xs md:text-sm text-zinc-400 mt-0.5">
                      Mega Hits em 1.º lugar · Estações verificadas sem falhas
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('radio')}
                    className="tv-focusable touch-pressable min-h-[40px] px-4 rounded-full bg-white/[0.08] border border-white/[0.1] text-xs font-semibold text-white flex items-center gap-1"
                  >
                    <span>Ver Rádios</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div data-tv-row="true" className="flex items-stretch gap-3.5 overflow-x-auto no-scrollbar px-5 md:px-10 py-2.5">
                  {activeRadioStations.slice(0, 12).map((ch, idx) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleOpenLiveChannel(ch)}
                      className="tv-focusable touch-pressable shrink-0 w-[204px] md:w-[228px] text-left p-4 rounded-2xl bg-[#141013]/90 hover:bg-[#1C1C24] border border-white/[0.09] flex items-center gap-3.5"
                    >
                      <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-white/10 p-1.5 flex items-center justify-center shrink-0">
                        {ch.logoUrl ? (
                          <img
                            src={ch.logoUrl}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <Radio className="w-5 h-5 text-zinc-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono-nums text-[#FF3B30] font-semibold">
                          {idx === 0 ? '1.º RÁDIO' : 'EM DIRETO'}
                        </p>
                        <p className="text-sm font-bold text-white truncate">{ch.name}</p>
                        <p className="text-xs text-zinc-400 truncate">Rádio</p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : activeTab === 'movies' ? (
          <div className="space-y-8 pb-6">
            <HeroCarousel
              items={movieFeaturedItems}
              badgeText="Filmes em Destaque · Plavio & Torrentio"
              fallbackTitle="Filmes Populares & por Plataforma"
              fallbackDescription="Populares e em alta primeiro, seguidos por Netflix, Apple TV+, Prime Video, Disney+, HBO Max e géneros."
              myList={myList}
              onWatchNow={(item) => openItemDetails(item, true)}
              onOpenDetails={(item) => openItemDetails(item, false)}
              onToggleMyList={handleToggleMyList}
            />

            <div className="px-5 md:px-10 space-y-4">
              <div>
                <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                  Filmes · Populares, Em Alta &amp; Operadores
                </h2>
                <p className="text-sm text-zinc-400 mt-1">
                  Populares e Em Alta primeiro, seguidos de Netflix, Apple TV+, Prime Video, Disney+, HBO Max e Géneros
                </p>
              </div>

              <div data-tv-row="true" className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {MOVIE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedMovieCat(cat.id)}
                    className={`tv-focusable touch-pressable min-h-[42px] px-4 rounded-full text-xs md:text-sm font-semibold whitespace-nowrap transition-colors ${
                      selectedMovieCat === cat.id
                        ? 'bg-white text-black'
                        : 'bg-white/[0.07] border border-white/[0.1] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {selectedMovieCat !== 'all' ? (
              <div className="px-5 md:px-10 space-y-4">
                <h2 className="font-display text-xl font-bold text-white">
                  {MOVIE_CATEGORIES.find((c) => c.id === selectedMovieCat)?.label}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                  {(movieCatalogs[selectedMovieCat] || []).map((item) => (
                    <button
                      key={`${item.type}-${item.id}`}
                      type="button"
                      onClick={() => openItemDetails(item)}
                      className="tv-focusable touch-pressable text-left rounded-2xl bg-[#141013] border border-white/[0.09] overflow-hidden"
                    >
                      <div className="aspect-[2/3] bg-zinc-900">
                        <MediaCardImage
                          src={item.poster}
                          alt={item.name}
                          fallbackTitle={item.name}
                        />
                      </div>
                      <div className="p-3">
                        <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                        <p className="text-xs text-zinc-400 font-mono-nums">
                          {[item.releaseInfo?.slice(0, 4), item.imdbRating ? `${item.imdbRating} ★` : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-8">
                <HorizontalRail
                  title="Filmes Mais Populares"
                  items={movieCatalogs.top || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Em Alta · Estreias & Tendências"
                  items={movieCatalogs.trending || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Melhor Classificados (IMDb)"
                  items={movieCatalogs.imdb || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Netflix — Filmes"
                  items={movieCatalogs.nfx || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Apple TV+ — Filmes"
                  items={movieCatalogs.atp || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Prime Video — Filmes"
                  items={movieCatalogs.amp || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Disney+ — Filmes"
                  items={movieCatalogs.dnp || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="HBO Max — Filmes"
                  items={movieCatalogs.hbm || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Ação &amp; Adrenalina"
                  items={movieCatalogs.action || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Suspense &amp; Thriller"
                  items={movieCatalogs.thriller || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Ficção Científica"
                  items={movieCatalogs.scifi || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Drama"
                  items={movieCatalogs.drama || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Crime &amp; Mistério"
                  items={movieCatalogs.crime || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Comédia"
                  items={movieCatalogs.comedy || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Romance"
                  items={movieCatalogs.romance || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Terror"
                  items={movieCatalogs.horror || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Animação"
                  items={movieCatalogs.anim || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Documentários"
                  items={movieCatalogs.doc || []}
                  onSelect={(item) => openItemDetails(item)}
                />
              </div>
            )}
          </div>
        ) : activeTab === 'series' ? (
          <div className="space-y-8 pb-6">
            <HeroCarousel
              items={seriesFeaturedItems}
              badgeText="Séries em Destaque · Reprodução Imediata por Episódio"
              fallbackTitle="Séries Populares & por Plataforma"
              fallbackDescription="Populares e em alta primeiro, seguidas por Netflix, Apple TV+, Prime Video, Disney+ e HBO Max com legendas PT."
              myList={myList}
              onWatchNow={(item) => openItemDetails(item, true)}
              onOpenDetails={(item) => openItemDetails(item, false)}
              onToggleMyList={handleToggleMyList}
            />

            <div className="px-5 md:px-10 space-y-4">
              <div>
                <h2 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
                  Séries · Populares, Em Alta &amp; Operadores
                </h2>
                <p className="text-sm text-zinc-400 mt-1">
                  Populares e Em Alta primeiro, seguidas de Netflix, Apple TV+, Prime Video, Disney+, HBO Max e Géneros
                </p>
              </div>

              <div data-tv-row="true" className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {SERIES_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedSeriesCat(cat.id)}
                    className={`tv-focusable touch-pressable min-h-[42px] px-4 rounded-full text-xs md:text-sm font-semibold whitespace-nowrap transition-colors ${
                      selectedSeriesCat === cat.id
                        ? 'bg-white text-black'
                        : 'bg-white/[0.07] border border-white/[0.1] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {selectedSeriesCat !== 'all' ? (
              <div className="px-5 md:px-10 space-y-4">
                <h2 className="font-display text-xl font-bold text-white">
                  {SERIES_CATEGORIES.find((c) => c.id === selectedSeriesCat)?.label}
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                  {(seriesCatalogs[selectedSeriesCat] || []).map((item) => (
                    <button
                      key={`${item.type}-${item.id}`}
                      type="button"
                      onClick={() => openItemDetails(item)}
                      className="tv-focusable touch-pressable text-left rounded-2xl bg-[#141013] border border-white/[0.09] overflow-hidden"
                    >
                      <div className="aspect-[2/3] bg-zinc-900">
                        <MediaCardImage
                          src={item.poster}
                          alt={item.name}
                          fallbackTitle={item.name}
                        />
                      </div>
                      <div className="p-3">
                        <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                        <p className="text-xs text-zinc-400 font-mono-nums">
                          {[item.releaseInfo?.slice(0, 4), item.imdbRating ? `${item.imdbRating} ★` : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-8">
                <HorizontalRail
                  title="Séries Mais Populares"
                  items={seriesCatalogs.top || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Em Alta · Novos Episódios"
                  items={seriesCatalogs.trending || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Melhor Classificadas (IMDb)"
                  items={seriesCatalogs.imdb || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Netflix — Séries"
                  items={seriesCatalogs.nfx || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Apple TV+ — Séries"
                  items={seriesCatalogs.atp || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Prime Video — Séries"
                  items={seriesCatalogs.amp || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Disney+ — Séries"
                  items={seriesCatalogs.dnp || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="HBO Max — Séries"
                  items={seriesCatalogs.hbm || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Ação &amp; Aventura"
                  items={seriesCatalogs.action || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Suspense &amp; Thriller"
                  items={seriesCatalogs.thriller || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Ficção Científica"
                  items={seriesCatalogs.scifi || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Drama"
                  items={seriesCatalogs.drama || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Crime &amp; Mistério"
                  items={seriesCatalogs.crime || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Comédia"
                  items={seriesCatalogs.comedy || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Romance"
                  items={seriesCatalogs.romance || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Animação"
                  items={seriesCatalogs.anim || []}
                  onSelect={(item) => openItemDetails(item)}
                />
                <HorizontalRail
                  title="Documentários"
                  items={seriesCatalogs.doc || []}
                  onSelect={(item) => openItemDetails(item)}
                />
              </div>
            )}
          </div>
        ) : activeTab === 'tv' ? (
          <LiveTvRadioPlayer
            mode="tv"
            channels={activeTvChannels}
            initialChannelId={selectedLiveChannelId}
            onClearInitialChannel={() => setSelectedLiveChannelId(null)}
            loading={loadingLive}
            error={liveError}
            onRefresh={() => loadLiveChannels(true)}
            onRemoveBrokenChannel={handleRemoveBrokenChannel}
            favoriteIds={favoriteChannelIds}
            onToggleFavorite={handleToggleChannelFavorite}
            onAudioFocusClaim={claimVideoAudioFocus}
            suspended={Boolean(activePlayback)}
            pauseSignalNonce={livePauseSignalNonce}
          />
        ) : activeTab === 'radio' ? (
          <LiveTvRadioPlayer
            mode="radio"
            channels={activeRadioStations}
            initialChannelId={selectedLiveChannelId}
            onClearInitialChannel={() => setSelectedLiveChannelId(null)}
            loading={loadingLive}
            error={liveError}
            onRefresh={() => loadLiveChannels(true)}
            onRemoveBrokenChannel={handleRemoveBrokenChannel}
            favoriteIds={favoriteChannelIds}
            onToggleFavorite={handleToggleChannelFavorite}
            onAudioFocusClaim={claimVideoAudioFocus}
            suspended={Boolean(activePlayback)}
            pauseSignalNonce={livePauseSignalNonce}
          />
        ) : activeTab === 'extensions' ? (
          <ExtensionsView
            addons={addons}
            onToggleAddon={handleToggleAddon}
            onAddCustomAddon={handleAddCustomAddon}
            onRemoveCustomAddon={handleRemoveCustomAddon}
            debrid={debrid}
            onSaveDebrid={handleSaveDebrid}
            onPlayDirectStream={(playback) => {
              claimVideoAudioFocus();
              setActivePlayback(playback);
            }}
          />
        ) : null}

        {/* Keep Music Section mounted across all tabs so active albums, search, and playback state never reset */}
        <div className={!showMyListOnly && activeTab === 'music' ? 'block' : 'hidden'}>
          <YumaMusicSection
            editorialPlaylists={musicEditorialPlaylists}
            playlists={musicPlaylists}
            artists={musicArtists}
            albums={musicAlbums}
            topTracks={musicTopTracks}
            trendingTracks={musicTrendingTracks}
            topGlobalTracks={musicTopGlobalTracks}
            newReleaseTracks={musicNewReleaseTracks}
            loadingDiscover={loadingMusic}
            likedTracks={likedTracks}
            likedPlaylists={likedPlaylists}
            likedAlbums={likedAlbums}
            onToggleLikeTrack={handleToggleLikeTrack}
            onToggleLikePlaylist={handleToggleLikePlaylist}
            onToggleLikeAlbum={handleToggleLikeAlbum}
            player={musicPlayer}
            initialBrowse={pendingMusicBrowse}
            onClearInitialBrowse={() => setPendingMusicBrowse(null)}
            backHandlerRef={musicBackRef}
          />
        </div>
      </main>

      {/* Apple TV Frosted Music Mini-Bar & Lyrics — persistent across all tabs */}
      {!activePlayback && (
        <SpotifyNowPlayingDock
          player={musicPlayer}
          likedTracks={likedTracks}
          onToggleLike={handleToggleLikeTrack}
        />
      )}

      {/* Unified Search Modal */}
      {searchOpen && (
        <UnifiedSearchModal
          tvChannels={activeTvChannels}
          radioStations={activeRadioStations}
          onClose={() => setSearchOpen(false)}
          onSelectMedia={(item) => {
            setSearchOpen(false);
            openItemDetails(item);
          }}
          onSelectChannel={(ch) => {
            setSearchOpen(false);
            handleOpenLiveChannel(ch);
          }}
          onPlayMusicTrack={(track, list) => {
            setSearchOpen(false);
            setActiveTab('music');
            musicPlayer.playTrack(track, list, true);
          }}
          onOpenMusicCollection={(collection) => {
            setSearchOpen(false);
            setShowMyListOnly(false);
            setPendingMusicBrowse(collection);
            setActiveTab('music');
          }}
        />
      )}

      {/* Apple TV Submenu / Detail Sheet */}
      {selectedMedia && (
        <MediaDetailModal
          item={selectedMedia}
          addons={addons}
          debrid={debrid}
          autoPlayOnReady={autoPlayMedia}
          focusManualNonce={focusManualNonce}
          inMyList={myList.some(
            (m) => m.id === selectedMedia.id && m.type === selectedMedia.type
          )}
          onToggleMyList={handleToggleMyList}
          onClose={() => {
            setSelectedMedia(null);
            setAutoPlayMedia(false);
          }}
          onStartPlayback={handleStartVideoPlayback}
        />
      )}

      {/* Fullscreen Video Playback Overlay */}
      {activePlayback && (
        <VideoPlaybackOverlay
          playback={activePlayback}
          onClose={() => setActivePlayback(null)}
          onChooseManualSource={() => {
            setActivePlayback(null);
            if (selectedMedia) {
              setFocusManualNonce((n) => n + 1);
            }
          }}
        />
      )}
    </div>
  );
}
