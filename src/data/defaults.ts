import type {
  MediaCatalogItem,
  MusicAlbum,
  MusicPlaylist,
  MusicTrack,
  StremioAddon,
  WatchProgressEntry,
} from '../types/media';

export const GENERATED_IMAGES = {
  heroCinema: '/src/assets/images/hero_cinema_noir_1797030970313.jpg',
  tvStudio: '/src/assets/images/tv_newsroom_studio_1797030970589.jpg',
  yumaAudio: '/src/assets/images/yuma_audio_studio_1797030969990.jpg',
  ptCoast: '/src/assets/images/portugal_cinema_coast_1797030970294.jpg',
};

export const PLAVIO_ENDPOINT = 'https://hd.plavio.site';

export const HDHUB_ENDPOINT =
  'https://hdhub.thevolecitor.qzz.io/eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjIxNjBwLDEwODBwLDcyMHAiLCJzb3J0IjoiZGVzYyJ9';

export const STREAMING_CATALOGS_ENDPOINT =
  'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club';

export const TV_PORTUGUESA_ENDPOINT = 'https://tvs-de-portugal.fly.dev/portuguesa';
export const CINEMETA_ENDPOINT = 'https://v3-cinemeta.strem.io';
export const TORRENTIO_ENDPOINT = 'https://torrentio.strem.fun';
export const OPENSUBTITLES_ENDPOINT = 'https://opensubtitles-v3.strem.io';

export const DEFAULT_ADDONS: StremioAddon[] = [
  {
    id: 'plavio',
    name: 'Plavio',
    description: 'Fonte principal (1.ª prioridade) para filmes e séries com streams 1080p, 720p e legendas.',
    endpoint: PLAVIO_ENDPOINT,
    enabled: true,
    locked: false,
    types: ['movie', 'series'],
    resources: ['stream', 'subtitles'],
    badge: '1.ª Opção',
  },
  {
    id: 'torrentio',
    name: 'Torrentio',
    description: 'Fonte torrent (2.ª prioridade) ordenada por maior número de seeds até 1080p e compatível com Debrid.',
    endpoint: TORRENTIO_ENDPOINT,
    enabled: true,
    locked: false,
    types: ['movie', 'series'],
    resources: ['stream'],
    badge: '2.ª Opção',
  },
  {
    id: 'hdhub',
    name: 'HDHub',
    description: 'Alternativa direta (3.ª prioridade) para filmes e séries com streams 1080p e 720p.',
    endpoint: HDHUB_ENDPOINT,
    enabled: true,
    locked: false,
    types: ['movie', 'series'],
    resources: ['stream'],
    badge: '3.ª Opção',
  },
  {
    id: 'tv-portuguesa',
    name: 'TV Portuguesa',
    description: 'Filmes, séries e novelas portuguesas (4.ª prioridade · Tugaflix e Novelas Portuguesas).',
    endpoint: TV_PORTUGUESA_ENDPOINT,
    enabled: true,
    locked: false,
    types: ['movie', 'series'],
    resources: ['catalog', 'meta', 'stream'],
    badge: '4.ª Opção',
  },
  {
    id: 'streaming-catalogs',
    name: 'Streaming Catalogs',
    description: 'Catálogos por plataforma: Netflix, Apple TV+, Prime Video, Disney+ e Max.',
    endpoint: STREAMING_CATALOGS_ENDPOINT,
    enabled: true,
    locked: true,
    types: ['movie', 'series'],
    resources: ['catalog'],
    badge: 'Plataformas',
  },
  {
    id: 'cinemeta',
    name: 'Cinemeta (Nuvio Core)',
    description: 'Catálogos gerais, sinopses, elenco, miniaturas de episódios e classificações IMDb.',
    endpoint: CINEMETA_ENDPOINT,
    enabled: true,
    locked: true,
    types: ['movie', 'series'],
    resources: ['catalog', 'meta'],
    badge: 'Metadados',
  },
  {
    id: 'opensubtitles',
    name: 'OpenSubtitles v3',
    description: 'Legendas automáticas em Português de Portugal e Português do Brasil.',
    endpoint: OPENSUBTITLES_ENDPOINT,
    enabled: true,
    locked: true,
    types: ['movie', 'series'],
    resources: ['subtitles'],
    badge: 'Legendas PT',
  },
];

const STORAGE_KEYS = {
  inputMode: 'km_play_input_mode_v3',
  addons: 'km_play_addons_v3',
  myList: 'km_play_my_list_v3',
  watchHistory: 'km_play_watch_history_v3',
  favChannels: 'km_play_fav_channels_v3',
  likedTracks: 'km_play_liked_tracks_v3',
  likedPlaylists: 'km_play_liked_playlists_v3',
  likedAlbums: 'km_play_liked_albums_v3',
  debrid: 'km_play_debrid_v3',
};

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage limits
  }
}

export function loadAddons(): StremioAddon[] {
  const saved = readStorage<StremioAddon[]>(STORAGE_KEYS.addons, []);
  if (!saved.length) return DEFAULT_ADDONS;
  const byId = new Map(saved.map((a) => [a.id, a]));
  const mergedDefaults = DEFAULT_ADDONS.map((def) => {
    const existing = byId.get(def.id);
    return existing ? { ...def, enabled: def.locked ? true : existing.enabled } : def;
  });
  const custom = saved.filter(
    (a) =>
      a.id.startsWith('custom_') &&
      !a.endpoint.includes('hd.plavio.site') &&
      !a.endpoint.includes('tvs-de-portugal.fly.dev/tv')
  );
  return [...mergedDefaults, ...custom];
}

export function saveAddons(addons: StremioAddon[]) {
  writeStorage(STORAGE_KEYS.addons, addons);
}

export function loadMyList(): MediaCatalogItem[] {
  return readStorage<MediaCatalogItem[]>(STORAGE_KEYS.myList, []);
}

export function saveMyList(items: MediaCatalogItem[]) {
  writeStorage(STORAGE_KEYS.myList, items);
}

export function loadWatchHistory(): WatchProgressEntry[] {
  return readStorage<WatchProgressEntry[]>(STORAGE_KEYS.watchHistory, []);
}

export function saveWatchHistory(items: WatchProgressEntry[]) {
  writeStorage(STORAGE_KEYS.watchHistory, items.slice(0, 20));
}

export function loadFavoriteChannels(): string[] {
  return readStorage<string[]>(STORAGE_KEYS.favChannels, []);
}

export function saveFavoriteChannels(ids: string[]) {
  writeStorage(STORAGE_KEYS.favChannels, ids);
}

export function loadLikedTracks(): MusicTrack[] {
  return readStorage<MusicTrack[]>(STORAGE_KEYS.likedTracks, []);
}

export function saveLikedTracks(tracks: MusicTrack[]) {
  writeStorage(STORAGE_KEYS.likedTracks, tracks);
}

export function loadLikedPlaylists(): MusicPlaylist[] {
  return readStorage<MusicPlaylist[]>(STORAGE_KEYS.likedPlaylists, []);
}

export function saveLikedPlaylists(playlists: MusicPlaylist[]) {
  writeStorage(STORAGE_KEYS.likedPlaylists, playlists);
}

export function loadLikedAlbums(): MusicAlbum[] {
  return readStorage<MusicAlbum[]>(STORAGE_KEYS.likedAlbums, []);
}

export function saveLikedAlbums(albums: MusicAlbum[]) {
  writeStorage(STORAGE_KEYS.likedAlbums, albums);
}

export function loadInitialInputMode(): 'tv' | 'tablet' {
  const saved = readStorage<'tv' | 'tablet' | null>(STORAGE_KEYS.inputMode, null);
  if (saved === 'tv' || saved === 'tablet') return saved;
  if (typeof window !== 'undefined') {
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    return hasTouch ? 'tablet' : 'tv';
  }
  return 'tv';
}

export function saveInputMode(mode: 'tv' | 'tablet') {
  writeStorage(STORAGE_KEYS.inputMode, mode);
}

export interface DebridConfig {
  provider: 'none' | 'realdebrid' | 'torbox';
  token: string;
}

export function loadDebridConfig(): DebridConfig {
  return readStorage<DebridConfig>(STORAGE_KEYS.debrid, { provider: 'none', token: '' });
}

export function saveDebridConfig(cfg: DebridConfig) {
  writeStorage(STORAGE_KEYS.debrid, cfg);
}
