export type InputMode = 'tv' | 'tablet';

export type AppTab =
  | 'home'
  | 'movies'
  | 'series'
  | 'tv'
  | 'radio'
  | 'music'
  | 'extensions';

export interface ClearKeyPair {
  kid: string;
  key: string;
}

export interface StreamHeaders {
  userAgent?: string;
  origin?: string;
  referer?: string;
}

export interface LiveChannel {
  id: string;
  name: string;
  mode: 'tv' | 'radio';
  streamUrl: string;
  playbackUrl: string;
  streamFormat: 'hls' | 'dash' | 'audio';
  logoUrl: string;
  group: string;
  priority: number;
  clearKey?: ClearKeyPair | null;
  headers?: StreamHeaders;
}

export interface MediaCatalogItem {
  id: string;
  imdbId: string;
  type: 'movie' | 'series';
  name: string;
  poster: string;
  background?: string;
  logo?: string;
  description?: string;
  releaseInfo?: string;
  imdbRating?: string;
  genres?: string[];
  runtime?: string;
  origin?: string[];
  sourceAddon?: string;
}

export interface EpisodeItem {
  id: string;
  season: number;
  episode: number;
  title: string;
  overview: string;
  thumbnail?: string;
  released?: string;
}

export interface MediaMetaDetail extends MediaCatalogItem {
  cast?: string[];
  director?: string[];
  country?: string;
  trailers?: { source: string; type: string }[];
  videos?: EpisodeItem[];
  seasons?: number[];
}

export interface StreamCandidate {
  addonId: string;
  addonName: string;
  title: string;
  name: string;
  quality: string;
  kind: 'direct' | 'embed' | 'torrent';
  url?: string;
  playbackUrl?: string;
  streamFormat?: 'mp4' | 'hls' | 'dash';
  torrentStreamUrl?: string;
  externalUrl?: string;
  infoHash?: string;
  magnetUri?: string;
  fileIdx?: number;
  fileName?: string;
  seeders: number;
}

export interface AddonStreamGroup {
  addonId: string;
  addonName: string;
  streams: StreamCandidate[];
  error?: string;
}

export interface SubtitleTrack {
  id: string;
  lang: string;
  langLabel: string;
  url: string;
  vttUrl: string;
  fileName: string;
  releaseName?: string;
  matchScore?: number;
}

export interface StremioAddon {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  enabled: boolean;
  locked?: boolean;
  types: string[];
  resources: string[];
  badge?: string;
}

export interface MusicTrack {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string;
  durationSec: number;
  source: 'youtube-music';
}

export interface MusicPlaylist {
  id: string;
  browseId: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
  tag?: string;
}

export interface MusicArtist {
  id: string;
  browseId: string;
  name: string;
  subtitle?: string;
  artworkUrl: string;
}

export interface MusicAlbum {
  id: string;
  browseId: string;
  title: string;
  artist: string;
  artworkUrl: string;
}

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsPayload {
  found: boolean;
  synced: LyricLine[];
  plain: string;
  trackName?: string;
  artistName?: string;
}

export interface WatchProgressEntry {
  item: MediaCatalogItem;
  episodeId?: string;
  season?: number;
  episode?: number;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}
