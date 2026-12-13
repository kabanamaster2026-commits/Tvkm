import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Tv,
  Radio,
  Film,
  Music2,
  UserRound,
  Disc3,
  ListMusic,
  Clapperboard,
} from 'lucide-react';
import { MediaCardImage } from './HorizontalRail';
import { apiFetch } from '../lib/apiClient';
import type {
  LiveChannel,
  MediaCatalogItem,
  MusicAlbum,
  MusicArtist,
  MusicPlaylist,
  MusicTrack,
} from '../types/media';

interface UnifiedSearchModalProps {
  tvChannels: LiveChannel[];
  radioStations: LiveChannel[];
  onClose: () => void;
  onSelectMedia: (item: MediaCatalogItem) => void;
  onSelectChannel: (channel: LiveChannel) => void;
  onPlayMusicTrack: (track: MusicTrack, list: MusicTrack[]) => void;
  onOpenMusicCollection?: (collection: {
    kind: 'playlist' | 'artist' | 'album';
    browseId: string;
    title: string;
    subtitle?: string;
    artworkUrl: string;
  }) => void;
}

function normalizeSearchText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function scoreCandidates(query: string, names: string[]): number {
  if (!query || names.length === 0) return 0;
  const q = normalizeSearchText(query);
  if (!q) return 0;
  let best = 0;
  for (let idx = 0; idx < Math.min(names.length, 10); idx++) {
    const raw = normalizeSearchText(names[idx] || '');
    if (!raw) continue;
    let s = 18 - idx;
    if (raw === q) s += 150;
    else if (raw.startsWith(q)) s += 105;
    else if (raw.split(/\s+/).some((w) => w === q)) s += 80;
    else if (raw.includes(q)) s += 45;
    if (idx === 0 && s > 40) s += 20;
    if (s > best) best = s;
  }
  return best + Math.min(names.length, 6) * 2;
}

export const UnifiedSearchModal: React.FC<UnifiedSearchModalProps> = ({
  tvChannels,
  radioStations,
  onClose,
  onSelectMedia,
  onSelectChannel,
  onPlayMusicTrack,
  onOpenMusicCollection,
}) => {
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const [movies, setMovies] = useState<MediaCatalogItem[]>([]);
  const [series, setSeries] = useState<MediaCatalogItem[]>([]);
  const [musicArtists, setMusicArtists] = useState<MusicArtist[]>([]);
  const [musicAlbums, setMusicAlbums] = useState<MusicAlbum[]>([]);
  const [musicTracks, setMusicTracks] = useState<MusicTrack[]>([]);
  const [musicPlaylists, setMusicPlaylists] = useState<MusicPlaylist[]>([]);

  const searchSeqRef = useRef(0);

  const executeSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) {
      setSubmittedQuery('');
      setMovies([]);
      setSeries([]);
      setMusicArtists([]);
      setMusicAlbums([]);
      setMusicTracks([]);
      setMusicPlaylists([]);
      setLoading(false);
      return;
    }

    const seq = ++searchSeqRef.current;
    setSubmittedQuery(q);
    setLoading(true);
    try {
      const [movRes, serRes, musicRes] = await Promise.allSettled([
        apiFetch(
          `/api/nuvio/catalog?addonUrl=${encodeURIComponent('https://v3-cinemeta.strem.io')}&type=movie&id=top&search=${encodeURIComponent(q)}`
        ).then((r) => r.json()),
        apiFetch(
          `/api/nuvio/catalog?addonUrl=${encodeURIComponent('https://v3-cinemeta.strem.io')}&type=series&id=top&search=${encodeURIComponent(q)}`
        ).then((r) => r.json()),
        apiFetch(`/api/music/search?q=${encodeURIComponent(q)}`).then((r) => r.json()),
      ]);

      if (searchSeqRef.current !== seq) return;

      setMovies(movRes.status === 'fulfilled' ? movRes.value.metas || [] : []);
      setSeries(serRes.status === 'fulfilled' ? serRes.value.metas || [] : []);
      if (musicRes.status === 'fulfilled') {
        setMusicArtists(musicRes.value.artists || []);
        setMusicAlbums(musicRes.value.albums || []);
        setMusicTracks(musicRes.value.tracks || []);
        setMusicPlaylists(musicRes.value.playlists || []);
      } else {
        setMusicArtists([]);
        setMusicAlbums([]);
        setMusicTracks([]);
        setMusicPlaylists([]);
      }
    } finally {
      if (searchSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, []);

  // Instant live search while typing (debounced 280ms)
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      searchSeqRef.current += 1;
      setSubmittedQuery('');
      setMovies([]);
      setSeries([]);
      setMusicArtists([]);
      setMusicAlbums([]);
      setMusicTracks([]);
      setMusicPlaylists([]);
      setLoading(false);
      return;
    }
    if (q.length < 2) return;

    const timer = window.setTimeout(() => {
      void executeSearch(q);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query, executeSearch]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch(query);
  };

  const qLower = normalizeSearchText(query);
  const matchedTv = useMemo(
    () =>
      qLower
        ? tvChannels.filter((c) => normalizeSearchText(c.name).includes(qLower))
        : [],
    [tvChannels, qLower]
  );
  const matchedRadio = useMemo(
    () =>
      qLower
        ? radioStations.filter((c) => normalizeSearchText(c.name).includes(qLower))
        : [],
    [radioStations, qLower]
  );

  // Adapt presentation order based on what the user actually searched for:
  // Searching for a singer ("adele", "coldplay") puts Artists/Songs/Albums at the TOP and Movies/Series BELOW;
  // Searching for a film/series ("titanic", "breaking bad") puts Movies/Series FIRST and Music AT THE END.
  const orderedSectionKeys = useMemo(() => {
    const activeQ = submittedQuery || query;
    const qNorm = normalizeSearchText(activeQ);

    let movieScore = scoreCandidates(
      activeQ,
      movies.map((m) => m.name)
    );
    let seriesScore = scoreCandidates(
      activeQ,
      series.map((s) => s.name)
    );
    let musicScore = scoreCandidates(activeQ, [
      ...musicArtists.map((a) => a.name),
      ...musicAlbums.map((al) => `${al.title} ${al.artist}`),
      ...musicTracks.map((t) => `${t.title} ${t.artist}`),
    ]);
    const tvScore = scoreCandidates(
      activeQ,
      matchedTv.map((c) => c.name)
    );
    const radioScore = scoreCandidates(
      activeQ,
      matchedRadio.map((c) => c.name)
    );

    if (qNorm.length >= 2) {
      const topArtistNorm = normalizeSearchText(musicArtists[0]?.name || '');
      const artistExact =
        Boolean(topArtistNorm) &&
        (topArtistNorm === qNorm ||
          (qNorm.length >= 4 && topArtistNorm.startsWith(qNorm)) ||
          (topArtistNorm.length >= 4 && qNorm.startsWith(topArtistNorm)));

      const artistCreditMatches =
        musicAlbums.filter((al) => normalizeSearchText(al.artist).includes(qNorm)).length +
        musicTracks.filter((t) => normalizeSearchText(t.artist).includes(qNorm)).length;

      const movieTopExact = movies.some((m, idx) => idx < 2 && normalizeSearchText(m.name) === qNorm);
      const seriesTopExact = series.some((s, idx) => idx < 2 && normalizeSearchText(s.name) === qNorm);

      const musicLooksLikeSoundtrack = [...musicAlbums.slice(0, 3), ...musicTracks.slice(0, 3)].some(
        (item) => {
          const txt = normalizeSearchText(
            `${'title' in item ? item.title : ''} ${'artist' in item ? item.artist : ''}`
          );
          return (
            txt.includes('soundtrack') ||
            txt.includes('motion picture') ||
            txt.includes('original score') ||
            txt.includes('television series') ||
            txt.includes('main title theme')
          );
        }
      );

      // Strong Artist Authority (e.g. "adele", "coldplay", "queen", "drake")
      if (artistExact && artistCreditMatches >= 2) {
        musicScore += 240;
      } else if (artistCreditMatches >= 3 && !movieTopExact && !seriesTopExact) {
        musicScore += 180;
      }

      // Strong Film/Series Title (e.g. "titanic", "breaking bad") without matching primary musician
      if ((movieTopExact || seriesTopExact) && !artistExact) {
        if (movieTopExact) movieScore += 190;
        if (seriesTopExact) seriesScore += 190;
        if (musicLooksLikeSoundtrack) musicScore = Math.max(10, musicScore - 70);
      }
    }

    const buckets: Array<{
      key: 'movies' | 'series' | 'music' | 'tv' | 'radio';
      score: number;
      priority: number;
    }> = [
      { key: 'movies', score: movieScore, priority: 5 },
      { key: 'series', score: seriesScore, priority: 4 },
      { key: 'music', score: musicScore, priority: 3 },
      { key: 'tv', score: tvScore, priority: 2 },
      { key: 'radio', score: radioScore, priority: 1 },
    ];

    return buckets
      .sort((a, b) => b.score - a.score || b.priority - a.priority)
      .map((b) => b.key);
  }, [
    submittedQuery,
    query,
    movies,
    series,
    musicArtists,
    musicAlbums,
    musicTracks,
    matchedTv,
    matchedRadio,
  ]);

  const hasMusicResults =
    musicArtists.length > 0 ||
    musicAlbums.length > 0 ||
    musicTracks.length > 0 ||
    musicPlaylists.length > 0;

  const hasAnyResults =
    movies.length > 0 ||
    series.length > 0 ||
    hasMusicResults ||
    matchedTv.length > 0 ||
    matchedRadio.length > 0;

  const renderSection = (key: 'movies' | 'series' | 'music' | 'tv' | 'radio') => {
    if (key === 'tv') {
      if (matchedTv.length === 0) return null;
      return (
        <section key="tv" className="space-y-3">
          <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Tv className="w-5 h-5 text-[#FF3B30]" />
            <span>Canais de TV ({matchedTv.length})</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {matchedTv.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelectChannel(ch)}
                className="tv-focusable touch-pressable p-3.5 rounded-2xl bg-[#141013] border border-white/[0.1] flex items-center gap-3 text-left"
              >
                <Tv className="w-5 h-5 text-[#FF3B30] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                  <p className="text-xs text-zinc-400">TV em Direto</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'radio') {
      if (matchedRadio.length === 0) return null;
      return (
        <section key="radio" className="space-y-3">
          <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Radio className="w-5 h-5 text-[#FF3B30]" />
            <span>Estações de Rádio ({matchedRadio.length})</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {matchedRadio.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelectChannel(ch)}
                className="tv-focusable touch-pressable p-3.5 rounded-2xl bg-[#141013] border border-white/[0.1] flex items-center gap-3 text-left"
              >
                <Radio className="w-5 h-5 text-[#FF3B30] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                  <p className="text-xs text-zinc-400">Rádio em Direto</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'movies') {
      if (movies.length === 0) return null;
      return (
        <section key="movies" className="space-y-3">
          <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Film className="w-5 h-5 text-[#FF3B30]" />
            <span>Filmes ({movies.length})</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3.5">
            {movies.slice(0, 12).map((item) => (
              <button
                key={`mov-${item.id}`}
                type="button"
                onClick={() => onSelectMedia(item)}
                className="tv-focusable touch-pressable text-left rounded-2xl bg-[#141013] border border-white/[0.1] overflow-hidden"
              >
                <div className="aspect-[2/3] bg-zinc-900">
                  <MediaCardImage
                    src={item.poster}
                    alt={item.name}
                    fallbackTitle={item.name}
                  />
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                  <p className="text-[11px] text-zinc-400 font-mono-nums">
                    {item.releaseInfo?.slice(0, 4) || 'Filme'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'series') {
      if (series.length === 0) return null;
      return (
        <section key="series" className="space-y-3">
          <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Clapperboard className="w-5 h-5 text-[#FF3B30]" />
            <span>Séries ({series.length})</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3.5">
            {series.slice(0, 12).map((item) => (
              <button
                key={`ser-${item.id}`}
                type="button"
                onClick={() => onSelectMedia(item)}
                className="tv-focusable touch-pressable text-left rounded-2xl bg-[#141013] border border-white/[0.1] overflow-hidden"
              >
                <div className="aspect-[2/3] bg-zinc-900">
                  <MediaCardImage
                    src={item.poster}
                    alt={item.name}
                    fallbackTitle={item.name}
                  />
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                  <p className="text-[11px] text-zinc-400 font-mono-nums">
                    {item.releaseInfo?.slice(0, 4) || 'Série'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      );
    }

    // Music section: ALWAYS present Artists -> Albums -> Songs FIRST, and Playlists AFTER
    if (!hasMusicResults) return null;
    return (
      <div key="music" className="space-y-5">
        {musicArtists.length > 0 && (
          <section className="space-y-3">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <UserRound className="w-5 h-5 text-[#FF3B30]" />
              <span>Artistas</span>
            </h3>
            <div data-tv-row="true" className="flex items-stretch gap-3.5 overflow-x-auto no-scrollbar py-1">
              {musicArtists.slice(0, 8).map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() =>
                    onOpenMusicCollection?.({
                      kind: 'artist',
                      browseId: art.browseId,
                      title: art.name,
                      subtitle: art.subtitle,
                      artworkUrl: art.artworkUrl,
                    })
                  }
                  className="tv-focusable touch-pressable shrink-0 w-[138px] p-3 rounded-2xl bg-[#141013] border border-white/[0.1] text-center space-y-2"
                >
                  <div className="w-20 h-20 mx-auto rounded-full overflow-hidden bg-zinc-900 border border-white/10">
                    {art.artworkUrl ? (
                      <img
                        src={art.artworkUrl}
                        alt={art.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <UserRound className="w-7 h-7 text-zinc-600" />
                      </div>
                    )}
                  </div>
                  <p className="text-xs font-bold text-white truncate">{art.name}</p>
                </button>
              ))}
            </div>
          </section>
        )}

        {musicAlbums.length > 0 && (
          <section className="space-y-3">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Disc3 className="w-5 h-5 text-[#FF3B30]" />
              <span>Álbuns</span>
            </h3>
            <div data-tv-row="true" className="flex items-stretch gap-3.5 overflow-x-auto no-scrollbar py-1">
              {musicAlbums.slice(0, 10).map((alb) => (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() =>
                    onOpenMusicCollection?.({
                      kind: 'album',
                      browseId: alb.browseId,
                      title: alb.title,
                      subtitle: alb.artist,
                      artworkUrl: alb.artworkUrl,
                    })
                  }
                  className="tv-focusable touch-pressable shrink-0 w-[150px] p-2.5 rounded-2xl bg-[#141013] border border-white/[0.1] text-left space-y-2"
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
                    <p className="text-xs font-bold text-white truncate">{alb.title}</p>
                    <p className="text-[11px] text-zinc-400 truncate">{alb.artist}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {musicTracks.length > 0 && (
          <section className="space-y-3">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Music2 className="w-5 h-5 text-[#FF3B30]" />
              <span>Músicas</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {musicTracks.slice(0, 8).map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onPlayMusicTrack(track, musicTracks)}
                  className="tv-focusable touch-pressable p-3 rounded-2xl bg-[#141013] border border-white/[0.1] flex items-center gap-3 text-left"
                >
                  <img
                    src={track.artworkUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-lg object-cover bg-zinc-900 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate">{track.title}</p>
                    <p className="text-xs text-zinc-400 truncate">{track.artist}</p>
                  </div>
                  <Music2 className="w-4 h-4 text-[#FF3B30] shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}

        {musicPlaylists.length > 0 && (
          <section className="space-y-3">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <ListMusic className="w-5 h-5 text-[#FF3B30]" />
              <span>Playlists Relacionadas</span>
            </h3>
            <div data-tv-row="true" className="flex items-stretch gap-3.5 overflow-x-auto no-scrollbar py-1">
              {musicPlaylists.slice(0, 10).map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() =>
                    onOpenMusicCollection?.({
                      kind: 'playlist',
                      browseId: pl.browseId,
                      title: pl.title,
                      subtitle: pl.subtitle,
                      artworkUrl: pl.artworkUrl,
                    })
                  }
                  className="tv-focusable touch-pressable shrink-0 w-[150px] p-2.5 rounded-2xl bg-[#141013] border border-white/[0.1] text-left space-y-2"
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
                    <p className="text-xs font-bold text-white truncate">{pl.title}</p>
                    <p className="text-[11px] text-zinc-400 truncate">{pl.subtitle || 'Playlist'}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  };

  return (
    <div
      data-tv-modal="true"
      role="dialog"
      aria-modal="true"
      aria-label="Pesquisa Global"
      className="fixed inset-0 z-50 bg-[#080507]/90 backdrop-blur-2xl overflow-y-auto sleek-scroll"
    >
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-bold text-white">
            Pesquisa Global (Filmes, Séries, TV, Rádio &amp; Música)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Voltar"
            className="tv-focusable touch-pressable min-h-[44px] px-4 rounded-full bg-white/[0.1] border border-white/15 text-white flex items-center justify-center gap-2 text-xs font-semibold"
          >
            <X className="w-4 h-4" />
            <span>Voltar</span>
          </button>
        </div>

        <form data-tv-row="true" onSubmit={handleSearch} className="flex gap-3">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              data-tv-autofocus="true"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Procura filmes, séries, cantores, álbuns, canais de TV ou rádios..."
              className="tv-focusable w-full min-h-[52px] pl-12 pr-4 rounded-2xl bg-[#141013] border border-white/15 text-base text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF3B30]"
            />
          </div>
          <button
            type="submit"
            className="tv-focusable touch-pressable min-h-[52px] px-7 rounded-2xl bg-white hover:bg-zinc-200 text-black font-bold text-sm"
          >
            {loading ? 'A procurar...' : 'Pesquisar'}
          </button>
        </form>

        {orderedSectionKeys.map((k) => renderSection(k))}

        {!loading && query.trim() && !hasAnyResults && (
          <div className="py-12 text-center text-sm text-zinc-400 flex flex-col items-center gap-2">
            <Film className="w-8 h-8 text-zinc-600" />
            <span>Sem resultados para &ldquo;{query}&rdquo;.</span>
          </div>
        )}
      </div>
    </div>
  );
};
