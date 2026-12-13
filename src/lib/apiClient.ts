import {
  CINEMETA_ENDPOINT,
  OPENSUBTITLES_ENDPOINT,
  PLAVIO_ENDPOINT,
  STREAMING_CATALOGS_ENDPOINT,
} from '../data/defaults';
import type {
  AddonStreamGroup,
  LiveChannel,
  MediaCatalogItem,
  MediaMetaDetail,
  MusicAlbum,
  MusicArtist,
  MusicPlaylist,
  MusicTrack,
  StreamCandidate,
  SubtitleTrack,
} from '../types/media';

const TV_PT_LIVE_BASE = 'https://tvs-de-portugal.fly.dev/tv';
const M3UPT_URL = 'https://raw.githubusercontent.com/LITUATUI/M3UPT/main/M3U/M3UPT.m3u';
const PIPED_API_BASES = ['https://api.piped.private.coffee', 'https://pipedapi.kavin.rocks'];
const SERVER_URL_STORAGE_KEY = 'km_play_server_url_v1';

export function getSavedServerUrl(): string {
  try {
    return (localStorage.getItem(SERVER_URL_STORAGE_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setSavedServerUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) localStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
    else localStorage.removeItem(SERVER_URL_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

export function isCapacitorStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return true;
  if ((protocol === 'https:' || protocol === 'http:') && hostname === 'localhost' && !port) {
    return true;
  }
  return false;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return (await resp.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

function normalizeStremioEndpoint(raw: string): string {
  return raw.trim().replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
}

function convertSrtToVttClient(srtText: string): string {
  const clean = srtText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = clean.split(/\n{2,}/);
  const vttBlocks = blocks
    .map((block) => {
      const lines = block.split('\n').filter((l) => l.trim().length > 0);
      if (lines.length === 0) return '';
      if (/^\d+$/.test(lines[0].trim())) lines.shift();
      if (lines.length === 0) return '';
      lines[0] = lines[0]
        .replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, (_, hms: string, ms: string) => {
          const parts = hms.split(':');
          if (parts[0].length === 1) parts[0] = `0${parts[0]}`;
          return `${parts.join(':')}.${ms}`;
        })
        .replace(/\s+X\d+:.*$/i, '');
      return lines.join('\n');
    })
    .filter(Boolean);
  return `WEBVTT\n\n${vttBlocks.join('\n\n')}\n`;
}

function parseQualityRank(text: string): { label: string; score: number } {
  const lower = text.toLowerCase();
  if (lower.includes('2160p') || lower.includes('4k') || lower.includes('uhd')) return { label: '4K', score: 0 };
  if (lower.includes('1080p') || lower.includes('fhd')) return { label: '1080P', score: 1080 };
  if (lower.includes('720p') || lower.includes('hd')) return { label: '720P', score: 720 };
  if (lower.includes('480p') || lower.includes('sd')) return { label: '480P', score: 480 };
  return { label: 'AUTO', score: 650 };
}

function directPlayabilityScore(url: string, text: string): number {
  const lowerUrl = url.toLowerCase();
  const lowerText = text.toLowerCase();
  let score = 0;
  if (lowerUrl.includes('.m3u8')) score += 450;
  else if (lowerUrl.includes('.mp4')) score += 420;
  else if (lowerUrl.includes('.mpd')) score += 320;
  else if (lowerUrl.includes('.mkv')) score -= 180;
  if (/\b(x264|h264|h\.264|avc)\b/i.test(lowerText)) score += 120;
  if (/\b(hevc|x265|h265|h\.265)\b/i.test(lowerText)) score -= 220;
  if (/\b(ac3|dts|truehd|atmos)\b/i.test(lowerText)) score -= 100;
  if (/\b(pt|por|portugues|portuguese|multi|dual|eng|english)\b/i.test(lowerText)) score += 90;
  return score;
}

function parseSeeders(text: string): number {
  const m = text.match(/👤\s*(\d+)|seeders?[:\s]*(\d+)|S:\s*(\d+)/i);
  if (!m) return 0;
  return parseInt(m[1] || m[2] || m[3] || '0', 10) || 0;
}

function normalizeSubtitleLang(raw: string): { code: string; label: string; rank: number } {
  const lower = (raw || '').toLowerCase().trim();
  if (lower === 'por' || lower === 'pt' || lower === 'pt-pt' || lower.includes('portuguese (portugal)')) {
    return { code: 'pt', label: 'Português (PT)', rank: 0 };
  }
  if (lower === 'pob' || lower === 'pb' || lower === 'pt-br' || lower.includes('brazil')) {
    return { code: 'pt-BR', label: 'Português (BR)', rank: 1 };
  }
  if (lower === 'eng' || lower === 'en' || lower.includes('english')) {
    return { code: 'en', label: 'English', rank: 2 };
  }
  if (lower === 'spa' || lower === 'es' || lower.includes('spanish')) {
    return { code: 'es', label: 'Español', rank: 3 };
  }
  return { code: lower || 'und', label: (raw || 'Legenda').toUpperCase(), rank: 4 };
}

function parseM3uRadio(text: string): LiveChannel[] {
  const lines = text.split(/\r?\n/);
  const radio: LiveChannel[] = [];
  let pending: { id: string; name: string; logoUrl: string; group: string } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF:')) {
      const attrs: Record<string, string> = {};
      const attrRegex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(line)) !== null) attrs[m[1].toLowerCase()] = m[2];
      const commaIdx = line.lastIndexOf(',');
      const name = (commaIdx >= 0 ? line.slice(commaIdx + 1) : attrs['tvg-name'] || 'Rádio').trim();
      const groupTitle = (attrs['group-title'] || 'Rádio').trim();
      const isRadio =
        groupTitle.toLowerCase().includes('rádio') ||
        groupTitle.toLowerCase().includes('radio') ||
        attrs['radio'] === 'true';
      if (!isRadio) {
        pending = null;
        continue;
      }
      pending = {
        id: attrs['tvg-id'] || `m3u_radio_${radio.length}`,
        name,
        logoUrl: attrs['tvg-logo'] || '',
        group: groupTitle,
      };
    } else if (!line.startsWith('#') && pending) {
      const isHls = line.toLowerCase().includes('.m3u8');
      radio.push({
        id: pending.id,
        name: pending.name,
        mode: 'radio',
        streamUrl: line,
        playbackUrl: line,
        streamFormat: isHls ? 'hls' : 'audio',
        logoUrl: pending.logoUrl,
        group: pending.group,
        priority: radio.length,
      });
      pending = null;
    }
  }
  return radio;
}

function mapItunesSong(item: Record<string, unknown>, idx = 0): MusicTrack | null {
  const trackName = String(item.trackName || item.collectionName || '').trim();
  const artistName = String(item.artistName || 'Artista').trim();
  if (!trackName) return null;
  const art100 = String(item.artworkUrl100 || item.artworkUrl60 || '');
  const artworkUrl = art100 ? art100.replace(/100x100bb/i, '600x600bb') : '';
  const trackId = String(item.trackId || item.collectionId || `${idx}_${trackName}`);
  const durationSec = Math.round(Number(item.trackTimeMillis || 180000) / 1000) || 180;
  return {
    id: `itunes_${trackId}`,
    videoId: `itunes:${trackId}`,
    title: trackName,
    artist: artistName,
    album: String(item.collectionName || ''),
    durationSec,
    artworkUrl,
    source: 'youtube-music',
  };
}

function parseSyncedLrcClient(lrc: string): { timeSec: number; text: string }[] {
  const lines = lrc.split(/\r?\n/);
  const result: { timeSec: number; text: string }[] = [];
  for (const line of lines) {
    const m = line.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (!m) continue;
    const min = parseInt(m[1], 10);
    const sec = parseInt(m[2], 10);
    const frac = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0;
    const text = m[4].trim();
    if (text) result.push({ timeSec: min * 60 + sec + frac, text });
  }
  return result.sort((a, b) => a.timeSec - b.timeSec);
}

async function handleStandaloneApi(pathWithQuery: string, init?: RequestInit): Promise<Response> {
  const parsedUrl = new URL(pathWithQuery, 'https://kmplay.local');
  const pathname = parsedUrl.pathname;
  const params = parsedUrl.searchParams;

  // 1. Live TV (TVs de Portugal) & Radio (M3UPT)
  if (pathname === '/api/tv-radio') {
    const [tvRes, m3uRes] = await Promise.allSettled([
      fetchJsonWithTimeout<{ metas?: Array<{ id?: string; name?: string; poster?: string; logo?: string }> }>(
        `${TV_PT_LIVE_BASE}/catalog/tv/tv-pt.json`,
        10000
      ),
      fetch(M3UPT_URL).then((r) => (r.ok ? r.text() : '')),
    ]);

    const tvMetas = tvRes.status === 'fulfilled' ? tvRes.value.metas || [] : [];
    const tvChannels: LiveChannel[] = await Promise.all(
      tvMetas.map(async (m, idx) => {
        const chId = String(m.id || `tvpt_${idx}`);
        let streamUrl = '';
        let streamFormat: 'hls' | 'dash' | 'audio' = 'hls';
        try {
          const sData = await fetchJsonWithTimeout<{ streams?: Array<{ url?: string; externalUrl?: string }> }>(
            `${TV_PT_LIVE_BASE}/stream/tv/${encodeURIComponent(chId)}.json`,
            7000
          );
          const pick = (sData.streams || []).find((s) => (s.url || s.externalUrl || '').startsWith('http'));
          streamUrl = pick?.url || pick?.externalUrl || '';
          streamFormat = streamUrl.toLowerCase().includes('.mpd') ? 'dash' : 'hls';
        } catch {
          // Resolve on channel select
        }
        return {
          id: chId,
          name: m.name || chId,
          logoUrl: m.poster || m.logo || '',
          group: 'TVs de Portugal',
          mode: 'tv',
          streamUrl,
          playbackUrl: streamUrl,
          streamFormat,
          priority: idx,
        };
      })
    );

    const radio = m3uRes.status === 'fulfilled' && m3uRes.value ? parseM3uRadio(m3uRes.value) : [];
    return jsonResponse({ tv: tvChannels, radio });
  }

  if (pathname === '/api/tv/resolve') {
    const id = params.get('id') || '';
    if (!id) return jsonResponse({ error: 'ID em falta' }, 400);
    const sData = await fetchJsonWithTimeout<{ streams?: Array<{ url?: string; externalUrl?: string }> }>(
      `${TV_PT_LIVE_BASE}/stream/tv/${encodeURIComponent(id)}.json`,
      9000
    );
    const pick = (sData.streams || []).find((s) => (s.url || s.externalUrl || '').startsWith('http'));
    const streamUrl = pick?.url || pick?.externalUrl || '';
    if (!streamUrl) return jsonResponse({ error: 'Stream indisponível' }, 404);
    const streamFormat = streamUrl.toLowerCase().includes('.mpd') ? 'dash' : 'hls';
    return jsonResponse({ streamUrl, playbackUrl: streamUrl, streamFormat });
  }

  // 2. Stremio Catalogs
  if (pathname === '/api/nuvio/catalog') {
    const rawAddon = params.get('addonUrl') || CINEMETA_ENDPOINT;
    const type = params.get('type') || 'movie';
    const id = params.get('id') || 'top';
    const genre = params.get('genre') || '';
    const search = params.get('search') || '';
    const base = normalizeStremioEndpoint(rawAddon);

    const buildCatalogUrl = (ep: string, catId: string) => {
      if (search) return `${ep}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catId)}/search=${encodeURIComponent(search)}.json`;
      if (genre) return `${ep}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catId)}/genre=${encodeURIComponent(genre)}.json`;
      return `${ep}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catId)}.json`;
    };

    try {
      const data = await fetchJsonWithTimeout<{ metas?: MediaCatalogItem[] }>(buildCatalogUrl(base, id), 9000);
      return jsonResponse({ metas: (data.metas || []).slice(0, 32) });
    } catch {
      if (base === normalizeStremioEndpoint(STREAMING_CATALOGS_ENDPOINT)) {
        const fallbackId = id === 'nfx' || id === 'atp' ? 'top' : id === 'amp' || id === 'dnp' ? 'year' : 'imdbRating';
        try {
          const fb = await fetchJsonWithTimeout<{ metas?: MediaCatalogItem[] }>(
            buildCatalogUrl(CINEMETA_ENDPOINT, fallbackId),
            9000
          );
          return jsonResponse({ metas: (fb.metas || []).slice(0, 28) });
        } catch {
          return jsonResponse({ metas: [] });
        }
      }
      return jsonResponse({ metas: [] });
    }
  }

  // 3. Stremio Meta
  if (pathname === '/api/nuvio/meta') {
    const type = params.get('type') || 'movie';
    const id = params.get('id') || '';
    const data = await fetchJsonWithTimeout<{ meta?: MediaMetaDetail }>(
      `${CINEMETA_ENDPOINT}/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`,
      10000
    );
    const meta = data.meta || ({ id, imdbId: id, type: type === 'series' ? 'series' : 'movie', name: id, poster: '' } as MediaMetaDetail);
    const seasonsSet = new Set<number>();
    for (const v of meta.videos || []) {
      if (typeof v.season === 'number' && v.season > 0) seasonsSet.add(v.season);
    }
    meta.seasons = Array.from(seasonsSet).sort((a, b) => a - b);
    return jsonResponse({ meta });
  }

  // 4. Stremio Streams (1. Plavio -> 2. Torrentio -> 3. HDHub -> 4. TV Portuguesa)
  if (pathname === '/api/nuvio/streams') {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const type = String(body.type || 'movie');
    const id = String(body.id || '');
    const addonsList: Array<{ id: string; name: string; endpoint: string }> = body.addons || [];
    const orderRank = (addonId: string) =>
      addonId === 'plavio' ? 0 : addonId === 'torrentio' ? 1 : addonId === 'hdhub' ? 2 : addonId === 'tv-portuguesa' ? 3 : 4;

    const sortedAddons = [...addonsList].sort((a, b) => orderRank(a.id) - orderRank(b.id));
    const groups: AddonStreamGroup[] = await Promise.all(
      sortedAddons.map(async (addon) => {
        const ep = normalizeStremioEndpoint(addon.endpoint);
        try {
          const data = await fetchJsonWithTimeout<{ streams?: Array<Record<string, unknown>> }>(
            `${ep}/stream/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`,
            12000
          );
          const rawStreams = data.streams || [];
          const seen = new Set<string>();
          const parsed: Array<{ candidate: StreamCandidate; qScore: number }> = [];

          for (const s of rawStreams) {
            const title = String(s.title || s.description || '');
            const name = String(s.name || addon.name);
            const combined = `${name} ${title}`;
            const q = parseQualityRank(combined);
            if (q.score === 0) continue;
            const url = typeof s.url === 'string' ? s.url.trim() : '';
            const externalUrl = typeof s.externalUrl === 'string' ? s.externalUrl.trim() : '';
            const infoHash = typeof s.infoHash === 'string' ? s.infoHash.trim() : '';
            if (url && /\.(zip|rar|7z|iso|txt|nfo|srt|ass|sub)(?:$|\?)/i.test(url)) continue;

            if (url && url.startsWith('http')) {
              if (seen.has(url)) continue;
              seen.add(url);
              const lower = url.toLowerCase();
              const streamFormat = lower.includes('.mpd') ? 'dash' : lower.includes('.m3u8') ? 'hls' : 'mp4';
              parsed.push({
                qScore: q.score,
                candidate: {
                  addonId: addon.id,
                  addonName: addon.name,
                  name,
                  title,
                  quality: q.label,
                  kind: 'direct',
                  url,
                  playbackUrl: url,
                  streamFormat,
                  seeders: 0,
                },
              });
            } else if (infoHash) {
              const magnetUri = `magnet:?xt=urn:btih:${infoHash}&dn=${encodeURIComponent(name)}`;
              if (seen.has(magnetUri)) continue;
              seen.add(magnetUri);
              parsed.push({
                qScore: q.score,
                candidate: {
                  addonId: addon.id,
                  addonName: addon.name,
                  name,
                  title,
                  quality: q.label,
                  kind: 'torrent',
                  infoHash,
                  magnetUri,
                  seeders: parseSeeders(combined),
                },
              });
            } else if (externalUrl && externalUrl.startsWith('http')) {
              if (seen.has(externalUrl)) continue;
              seen.add(externalUrl);
              parsed.push({
                qScore: q.score,
                candidate: {
                  addonId: addon.id,
                  addonName: addon.name,
                  name,
                  title,
                  quality: q.label,
                  kind: 'embed',
                  externalUrl,
                  seeders: 0,
                },
              });
            }
          }

          parsed.sort((a, b) => {
            const ca = a.candidate;
            const cb = b.candidate;
            if (ca.kind === 'direct' && cb.kind !== 'direct') return -1;
            if (cb.kind === 'direct' && ca.kind !== 'direct') return 1;
            if (ca.kind === 'direct' && cb.kind === 'direct') {
              const pa = directPlayabilityScore(ca.url || '', `${ca.name} ${ca.title}`);
              const pb = directPlayabilityScore(cb.url || '', `${cb.name} ${cb.title}`);
              if (pb !== pa) return pb - pa;
              return b.qScore - a.qScore;
            }
            if (ca.kind === 'torrent' && cb.kind === 'torrent') {
              return cb.seeders - ca.seeders || b.qScore - a.qScore;
            }
            return b.qScore - a.qScore;
          });

          return {
            addonId: addon.id,
            addonName: addon.name,
            streams: parsed.slice(0, 24).map((p) => p.candidate),
          };
        } catch (err) {
          return {
            addonId: addon.id,
            addonName: addon.name,
            streams: [],
            error: (err as Error).message || 'Sem resposta',
          };
        }
      })
    );

    return jsonResponse({ groups });
  }

  // 5. Subtitles (OpenSubtitles v3 + Plavio)
  if (pathname === '/api/nuvio/subtitles') {
    const type = params.get('type') || 'movie';
    const id = params.get('id') || '';
    const [osRes, plavioRes] = await Promise.allSettled([
      fetchJsonWithTimeout<{ subtitles?: Array<{ id?: string; url?: string; lang?: string }> }>(
        `${OPENSUBTITLES_ENDPOINT}/subtitles/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`,
        8000
      ),
      fetchJsonWithTimeout<{ subtitles?: Array<{ id?: string; url?: string; lang?: string }> }>(
        `${PLAVIO_ENDPOINT}/subtitles/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`,
        8000
      ),
    ]);
    const combined = [
      ...(plavioRes.status === 'fulfilled' ? plavioRes.value.subtitles || [] : []),
      ...(osRes.status === 'fulfilled' ? osRes.value.subtitles || [] : []),
    ];
    const seen = new Set<string>();
    const normalized: Array<{ track: SubtitleTrack; rank: number }> = [];
    for (const s of combined) {
      if (!s.url || seen.has(s.url)) continue;
      seen.add(s.url);
      const langInfo = normalizeSubtitleLang(s.lang || '');
      normalized.push({
        rank: langInfo.rank,
        track: {
          id: s.id || s.url,
          lang: langInfo.code,
          langLabel: langInfo.label,
          url: s.url,
          vttUrl: s.url,
          fileName: langInfo.label,
        },
      });
    }
    normalized.sort((a, b) => a.rank - b.rank);
    const topSubs = normalized.slice(0, 12).map((n) => n.track);
    await Promise.all(
      topSubs.slice(0, 4).map(async (sub) => {
        if (!sub.url.toLowerCase().includes('.vtt')) {
          try {
            const resp = await fetch(sub.url);
            if (resp.ok) {
              const srt = await resp.text();
              const vtt = convertSrtToVttClient(srt);
              sub.vttUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
            }
          } catch {
            // Keep direct URL if CORS blocks
          }
        }
      })
    );
    return jsonResponse({ subtitles: topSubs });
  }

  // 6. Validate Custom Addon
  if (pathname === '/api/nuvio/validate-addon') {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const ep = normalizeStremioEndpoint(String(body.url || ''));
    const manifest = await fetchJsonWithTimeout<{
      id?: string;
      name?: string;
      description?: string;
      types?: Array<'movie' | 'series'>;
      resources?: Array<string | { name: string }>;
    }>(`${ep}/manifest.json`, 8000);
    const resources = (manifest.resources || []).map((r) => (typeof r === 'string' ? r : r.name));
    return jsonResponse({
      addon: {
        id: `custom_${Date.now()}`,
        name: manifest.name || 'Addon Personalizado',
        description: manifest.description || ep,
        endpoint: ep,
        enabled: true,
        types: (manifest.types || ['movie', 'series']).filter((t) => t === 'movie' || t === 'series'),
        resources,
        badge: 'Personalizado',
      },
    });
  }

  // 7. Music Discover (iTunes Global & Portugal Hits)
  if (pathname === '/api/music/discover') {
    const [topRes, ptRes, newRes] = await Promise.allSettled([
      fetchJsonWithTimeout<{ results?: Record<string, unknown>[] }>(
        'https://itunes.apple.com/search?term=top+global+hits+2025&entity=song&limit=25',
        9000
      ),
      fetchJsonWithTimeout<{ results?: Record<string, unknown>[] }>(
        'https://itunes.apple.com/search?term=portugal+pop+hits&country=PT&entity=song&limit=20',
        9000
      ),
      fetchJsonWithTimeout<{ results?: Record<string, unknown>[] }>(
        'https://itunes.apple.com/search?term=new+music+2025&entity=album&limit=16',
        9000
      ),
    ]);

    const topGlobalTracks = (topRes.status === 'fulfilled' ? topRes.value.results || [] : [])
      .map((r, i) => mapItunesSong(r, i))
      .filter((t): t is MusicTrack => Boolean(t));

    const ptTracks = (ptRes.status === 'fulfilled' ? ptRes.value.results || [] : [])
      .map((r, i) => mapItunesSong(r, i + 100))
      .filter((t): t is MusicTrack => Boolean(t));

    const albums: MusicAlbum[] = (newRes.status === 'fulfilled' ? newRes.value.results || [] : []).map((a, i) => ({
      id: `alb_${a.collectionId || i}`,
      browseId: `album:${a.collectionId || i}`,
      title: String(a.collectionName || 'Álbum'),
      artist: String(a.artistName || 'Artista'),
      artworkUrl: String(a.artworkUrl100 || '').replace(/100x100bb/i, '600x600bb'),
    }));

    const artistsMap = new Map<string, MusicArtist>();
    for (const t of [...topGlobalTracks, ...ptTracks]) {
      if (!artistsMap.has(t.artist)) {
        artistsMap.set(t.artist, {
          id: `art_${artistsMap.size}`,
          browseId: `artist:${t.artist}`,
          name: t.artist,
          artworkUrl: t.artworkUrl,
        });
      }
    }

    const editorialPlaylists: MusicPlaylist[] = [
      {
        id: 'pl_top_global',
        browseId: 'query:top+global+hits',
        title: 'Top Global · Éxitos',
        subtitle: 'As músicas mais ouvidas no mundo',
        artworkUrl: topGlobalTracks[0]?.artworkUrl || '',
        tag: 'Top Global',
      },
      {
        id: 'pl_pt_hits',
        browseId: 'query:portugal+hits',
        title: 'Portugal Agora',
        subtitle: 'Tendências e sucessos nacionais',
        artworkUrl: ptTracks[0]?.artworkUrl || topGlobalTracks[1]?.artworkUrl || '',
        tag: 'Portugal',
      },
      {
        id: 'pl_new_releases',
        browseId: 'query:new+pop+releases',
        title: 'Novos Lançamentos',
        subtitle: 'Estreias recentes de vários artistas',
        artworkUrl: albums[0]?.artworkUrl || topGlobalTracks[2]?.artworkUrl || '',
        tag: 'Novidades',
      },
      {
        id: 'pl_chill_hiphop',
        browseId: 'query:rnb+hip+hop+hits',
        title: 'Urban & R&B',
        subtitle: 'Ritmos atuais e sucessos urbanos',
        artworkUrl: topGlobalTracks[3]?.artworkUrl || '',
        tag: 'Urban',
      },
    ];

    return jsonResponse({
      editorialPlaylists,
      playlists: editorialPlaylists,
      artists: Array.from(artistsMap.values()).slice(0, 14),
      albums,
      topTracks: topGlobalTracks,
      trendingTracks: ptTracks.length ? ptTracks : topGlobalTracks,
      topGlobalTracks,
      newReleaseTracks: [...ptTracks.slice(0, 6), ...topGlobalTracks.slice(0, 8)],
    });
  }

  // 8. Music Search
  if (pathname === '/api/music/search') {
    const q = params.get('q') || '';
    const [songsRes, albumsRes] = await Promise.allSettled([
      fetchJsonWithTimeout<{ results?: Record<string, unknown>[] }>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=20`,
        8000
      ),
      fetchJsonWithTimeout<{ results?: Record<string, unknown>[] }>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=album&limit=10`,
        8000
      ),
    ]);

    const tracks = (songsRes.status === 'fulfilled' ? songsRes.value.results || [] : [])
      .map((r, i) => mapItunesSong(r, i))
      .filter((t): t is MusicTrack => Boolean(t));
    const albums: MusicAlbum[] = (albumsRes.status === 'fulfilled' ? albumsRes.value.results || [] : []).map((a, i) => ({
      id: `alb_${a.collectionId || i}`,
      browseId: `album:${a.collectionId || i}`,
      title: String(a.collectionName || 'Álbum'),
      artist: String(a.artistName || 'Artista'),
      artworkUrl: String(a.artworkUrl100 || '').replace(/100x100bb/i, '600x600bb'),
    }));
    const artists: MusicArtist[] = [];
    const seenArt = new Set<string>();
    for (const t of tracks) {
      if (!seenArt.has(t.artist)) {
        seenArt.add(t.artist);
        artists.push({
          id: `art_${artists.length}`,
          browseId: `artist:${t.artist}`,
          name: t.artist,
          artworkUrl: t.artworkUrl,
        });
      }
    }
    return jsonResponse({ tracks, albums, artists: artists.slice(0, 8), playlists: [] });
  }

  // 9. Music Browse
  if (pathname.startsWith('/api/music/browse/')) {
    const browseId = decodeURIComponent(pathname.replace('/api/music/browse/', ''));
    const artistParam = params.get('artist') || '';
    const titleParam = params.get('title') || '';

    if (browseId.startsWith('album:')) {
      const colId = browseId.replace('album:', '');
      const data = await fetchJsonWithTimeout<{ results?: Record<string, unknown>[] }>(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(colId)}&entity=song`,
        8000
      );
      const tracks = (data.results || [])
        .filter((r) => r.wrapperType === 'track')
        .map((r, i) => mapItunesSong(r, i))
        .filter((t): t is MusicTrack => Boolean(t));
      return jsonResponse({ tracks, albums: [], resolvedArtwork: tracks[0]?.artworkUrl });
    }

    const term = browseId.startsWith('artist:')
      ? browseId.replace('artist:', '')
      : browseId.startsWith('query:')
        ? browseId.replace('query:', '').replace(/\+/g, ' ')
        : `${titleParam} ${artistParam}`.trim() || browseId;
    const data = await fetchJsonWithTimeout<{ results?: Record<string, unknown>[] }>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=25`,
      8000
    );
    const tracks = (data.results || [])
      .map((r, i) => mapItunesSong(r, i))
      .filter((t): t is MusicTrack => Boolean(t));
    return jsonResponse({ tracks, albums: [], resolvedArtwork: tracks[0]?.artworkUrl });
  }

  // 10. Music Lyrics (LrcLib)
  if (pathname === '/api/music/lyrics') {
    const title = params.get('title') || '';
    const artist = params.get('artist') || '';
    try {
      const data = await fetchJsonWithTimeout<{ syncedLyrics?: string; plainLyrics?: string }>(
        `https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`,
        7000
      );
      return jsonResponse({
        found: Boolean(data.syncedLyrics || data.plainLyrics),
        synced: data.syncedLyrics ? parseSyncedLrcClient(data.syncedLyrics) : [],
        plain: data.plainLyrics || '',
      });
    } catch {
      return jsonResponse({ found: false, synced: [], plain: '' });
    }
  }

  // 11. Music Stream (Piped audio/YouTube ID resolution)
  if (pathname === '/api/music/stream') {
    const rawVid = params.get('videoId') || '';
    const title = params.get('title') || '';
    const artist = params.get('artist') || '';
    const q = `${title} ${artist} audio`.trim();

    let ytId = !rawVid.startsWith('itunes:') && /^[a-zA-Z0-9_-]{11}$/.test(rawVid) ? rawVid : '';
    if (!ytId) {
      for (const base of PIPED_API_BASES) {
        try {
          const searchRes = await fetchJsonWithTimeout<{ items?: Array<{ url?: string }> }>(
            `${base}/search?q=${encodeURIComponent(q)}&filter=music_songs`,
            6000
          );
          const first = searchRes.items?.find((i) => i.url?.includes('/watch?v='));
          const m = first?.url?.match(/v=([a-zA-Z0-9_-]{11})/);
          if (m) {
            ytId = m[1];
            break;
          }
        } catch {
          // Try next Piped instance
        }
      }
    }

    if (ytId) {
      return jsonResponse({
        youtubeVideoId: ytId,
        engine: 'YouTube Music · Modo APK',
      });
    }
    return jsonResponse({ error: 'Faixa indisponível neste momento.' }, 404);
  }

  return jsonResponse({ error: 'Endpoint indisponível em modo offline.' }, 404);
}

export function resolvePlaybackUrl(url: string): string {
  if (!url || !url.startsWith('/api/')) return url;
  const server = getSavedServerUrl();
  return server ? `${server}${url}` : url;
}

async function normalizeServerPlaybackResponse(resp: Response, server: string): Promise<Response> {
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) return resp;
  try {
    const payload = await resp.clone().json();
    const visit = (value: unknown, key = ''): unknown => {
      if (Array.isArray(value)) return value.map((item) => visit(item, key));
      if (!value || typeof value !== 'object') {
        if (typeof value === 'string' && value.startsWith('/api/') &&
          ['url', 'playbackUrl', 'torrentStreamUrl', 'streamUrl', 'subtitleUrl'].includes(key)) {
          return `${server}${value}`;
        }
        return value;
      }
      return Object.fromEntries(Object.entries(value as Record<string, unknown>)
        .map(([childKey, child]) => [childKey, visit(child, childKey)]));
    };
    const headers = new Headers(resp.headers);
    headers.delete('content-length');
    return new Response(JSON.stringify(visit(payload)), {
      status: resp.status, statusText: resp.statusText, headers,
    });
  } catch {
    return resp;
  }
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  if (!input.startsWith('/api/')) return fetch(input, init);

  const customServer = getSavedServerUrl();
  if (customServer) {
    try {
      const resp = await fetch(`${customServer}${input}`, init);
      if (resp.status !== 404) return normalizeServerPlaybackResponse(resp, customServer);
    } catch {
      // Continue with the built-in standalone data providers.
    }
  }

  if (isCapacitorStandalone()) return handleStandaloneApi(input, init);
  try {
    const resp = await fetch(input, init);
    return resp.status === 404 ? handleStandaloneApi(input, init) : resp;
  } catch {
    return handleStandaloneApi(input, init);
  }
}
