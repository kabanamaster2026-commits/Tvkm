import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { createServer as createViteServer } from 'vite';
import torrentStream from 'torrent-stream';
import type { TorrentStreamEngine, TorrentStreamFile } from 'torrent-stream';

const PORT = Number(process.env.PORT || 3000);
const M3UPT_URL = 'https://m3upt.com/iptv';
const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';
const PLAVIO_BASE = 'https://hd.plavio.site';
const TV_PT_LIVE_BASE = 'https://tvs-de-portugal.fly.dev/tv';
const TV_PORTUGUESA_BASE = 'https://tvs-de-portugal.fly.dev/portuguesa';
const HDHUB_BASE =
  'https://hdhub.thevolecitor.qzz.io/eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjIxNjBwLDEwODBwLDcyMHAiLCJzb3J0IjoiZGVzYyJ9';
const TORRENTIO_BASE = 'https://torrentio.strem.fun';
const OPENSUBTITLES_BASE = 'https://opensubtitles-v3.strem.io';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry<unknown>>();
function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.data as T;
  cache.delete(key);
  return null;
}
function setCached<T>(key: string, data: T, ttlMs: number): T {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  return data;
}

function isSafeHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizeStr(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function buildProxyUrl(
  endpoint: '/api/proxy/hls' | '/api/proxy/mpd' | '/api/proxy/stream',
  targetUrl: string,
  headers?: { userAgent?: string; origin?: string; referer?: string }
): string {
  const params = new URLSearchParams();
  params.set('url', targetUrl);
  if (headers?.userAgent) params.set('ua', headers.userAgent);
  if (headers?.origin) params.set('origin', headers.origin);
  if (headers?.referer) params.set('referer', headers.referer);
  return `${endpoint}?${params.toString()}`;
}

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 10000): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} em ${new URL(url).hostname}`);
  }
  return (await resp.json()) as T;
}

async function getIolFreshToken(force = false): Promise<string | null> {
  if (!force) {
    const cached = getCached<string>('iol:wms-token');
    if (cached) return cached;
  }
  try {
    const resp = await fetch('https://services.iol.pt/matrix?userId=', {
      headers: {
        'User-Agent': DEFAULT_UA,
        Referer: 'https://tviplayer.iol.pt/',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) return null;
    const token = (await resp.text()).trim();
    if (!token || token.length < 20) return null;
    return setCached('iol:wms-token', token, 10 * 60 * 1000);
  } catch {
    return null;
  }
}

function replaceWmsToken(url: string, token: string): string {
  if (!url.includes('iol.pt/') || !url.includes('wmsAuthSign=')) return url;
  return url.replace(/wmsAuthSign=[^&\s"]+/g, `wmsAuthSign=${token}`);
}

function cleanMusicSearchTerm(val: string): string {
  return val
    .replace(/\((?:official|audio|video|lyric|lyrics|visualizer|hd|4k|feat\.?[^)]*|ft\.?[^)]*)\)/gi, '')
    .replace(/\[(?:official|audio|video|lyric|lyrics|visualizer|hd|4k)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeMusicArtist(artist: string): string {
  const cleaned = cleanMusicSearchTerm(artist);
  if (!cleaned || /^(artist|artista|unknown|various artists|vários artistas)$/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

async function fetchDeezerCover(
  title: string,
  artist: string,
  kind: 'song' | 'album' | 'artist'
): Promise<string> {
  const cleanTitle = cleanMusicSearchTerm(title);
  const cleanArtist = sanitizeMusicArtist(artist);
  if (!cleanTitle && !cleanArtist) return '';

  try {
    if (kind === 'artist') {
      const q = cleanTitle || cleanArtist;
      const url = `https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=3`;
      const data = await fetchJson<{
        data?: Array<{ name?: string; picture_big?: string; picture_xl?: string; picture_medium?: string }>;
      }>(url, {}, 2500);
      const item = data.data?.[0];
      return item?.picture_big || item?.picture_xl || item?.picture_medium || '';
    }

    const endpoint = kind === 'album' ? 'album' : 'track';
    const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
    const url = `https://api.deezer.com/search/${endpoint}?q=${encodeURIComponent(q)}&limit=5`;
    const data = await fetchJson<{
      data?: Array<{
        cover_big?: string;
        cover_xl?: string;
        cover_medium?: string;
        artist?: { name?: string };
        album?: { cover_big?: string; cover_xl?: string; cover_medium?: string };
      }>;
    }>(url, {}, 2500);
    const list = data.data || [];
    if (!list.length) return '';
    const normArt = normalizeStr(cleanArtist);
    const matched =
      (normArt
        ? list.find((r) => normalizeStr(r.artist?.name || '').includes(normArt))
        : undefined) || list[0];
    if (kind === 'album') {
      return matched.cover_big || matched.cover_xl || matched.cover_medium || '';
    }
    return matched.album?.cover_big || matched.album?.cover_xl || matched.album?.cover_medium || '';
  } catch {
    return '';
  }
}

async function fetchItunesCover(
  title: string,
  artist: string,
  kind: 'song' | 'album',
  fallbackUrl: string
): Promise<string> {
  const cleanTitle = cleanMusicSearchTerm(title);
  const cleanArtist = sanitizeMusicArtist(artist);
  if (!cleanTitle) return fallbackUrl;

  const cacheKey = `cover:v2:${kind}:${normalizeStr(`${cleanArtist}:${cleanTitle}`)}`;
  const hit = getCached<string>(cacheKey);
  if (hit) return hit;

  const tryItunesSearch = async (term: string) => {
    const entity = kind === 'album' ? 'album' : 'song';
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=${entity}&limit=5`;
    const data = await fetchJson<{
      results?: Array<{
        artworkUrl100?: string;
        artistName?: string;
        wrapperType?: string;
        kind?: string;
      }>;
    }>(url, {}, 2500);
    const list = (data.results || []).filter(
      (r) => r.artworkUrl100 && r.kind !== 'music-video'
    );
    if (!list.length) return '';
    const normArt = normalizeStr(cleanArtist);
    const matched =
      (normArt
        ? list.find((r) => normalizeStr(r.artistName || '').includes(normArt))
        : undefined) || list[0];
    return matched.artworkUrl100
      ? matched.artworkUrl100.replace(/100x100bb/i, '600x600bb')
      : '';
  };

  try {
    const fullTerm = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
    let cover = await tryItunesSearch(fullTerm);
    if (!cover && cleanArtist) {
      cover = await tryItunesSearch(cleanTitle);
    }
    if (!cover) {
      cover = await fetchDeezerCover(cleanTitle, cleanArtist, kind);
    }
    const finalCover = cover || fallbackUrl;
    if (cover) setCached(cacheKey, cover, 24 * 60 * 60 * 1000);
    return finalCover;
  } catch {
    const dz = await fetchDeezerCover(cleanTitle, cleanArtist, kind).catch(() => '');
    if (dz) return setCached(cacheKey, dz, 24 * 60 * 60 * 1000);
    return fallbackUrl;
  }
}

// ============================================================================
// TV & RADIO (Addon Order: CNN #1 in TV, Mega Hits #1 in Radio + All Working Addon Channels)
// ============================================================================
function tvPriority(name: string): number {
  const n = normalizeStr(name);
  if (n.includes('radio') || n.includes('antena1') || n.includes('antena2') || n.includes('antena3')) {
    return 9999;
  }
  if (n.startsWith('cnnportugal')) return 0;
  if (n === 'rtp1' || n.startsWith('rtp1')) return 1;
  if (n === 'tvi') return 2;
  if (n === 'sic') return 3;
  if (n.startsWith('sicnoticias')) return 4;
  if (n.startsWith('rtpnoticias') || n.startsWith('rtp3')) return 5;
  if (n.startsWith('vtvi') || n.startsWith('vmaistvi') || n.startsWith('vplustvi')) return 6;
  if (n === 'rtp2' || n.startsWith('rtp2')) return 7;
  if (n.startsWith('portocanal')) return 8;
  if (n.startsWith('canal11')) return 9;
  if (n.startsWith('euronewspt') || n.startsWith('euronewsportugues')) return 10;
  if (n.startsWith('rtpmemoria')) return 11;
  if (n === 'tviinternacional') return 12;
  if (n.startsWith('rtpafrica')) return 13;
  if (n.startsWith('tvificcao')) return 14;
  if (n.startsWith('tvireality')) return 15;
  if (n.startsWith('sicreplay')) return 16;
  if (n.startsWith('sicaltadefinicao')) return 17;
  if (n.startsWith('artv')) return 18;
  if (n === 'cnn' || n.startsWith('cnninternational')) return 20;
  return 100;
}

function radioRank(name: string): number {
  const n = normalizeStr(name);
  const matches = (...aliases: string[]) =>
    aliases.some((alias) => {
      const stripped = n.replace(/^radio/, '');
      return n === alias || stripped === alias || n.startsWith(alias) || stripped.startsWith(alias);
    });

  if (matches('megahits', 'radiomegahits')) return 0;
  if (n === 'radiocomercial' || n === 'comercial') return 1;
  if (n === 'radiorfm' || n === 'rfm') return 2;
  if (n === 'radiom80' || n === 'm80') return 3;
  if (matches('observador', 'radioobservador')) return 4;
  if (matches('smoothfm', 'radiosmoothfm', 'smooth')) return 5;
  if (n === 'radiocidadefm' || n === 'cidadefm') return 6;
  if (matches('renascenca', 'radiorenascenca')) return 7;
  if (n === 'radiortpantena1' || n === 'antena1' || n === 'rtpantena1') return 8;
  if (matches('tsf', 'radiotsf')) return 9;
  if (matches('amalia', 'radioamalia')) return 10;
  if (n === 'radiortpantena3' || n === 'antena3') return 11;
  if (n.includes('rfmoitentas')) return 12;
  if (n.includes('rfmdancefloor')) return 13;
  if (n.includes('comercialrock')) return 14;
  if (n.includes('batidafm')) return 15;
  if (n.includes('cidadehiphop')) return 16;
  return 100;
}

function resolvePreferredRadioDirectUrl(line: string, channelName: string): string | null {
  const lower = line.toLowerCase();
  const n = normalizeStr(channelName);

  // Bauermedia HLS (.aac/playlist.m3u8) -> clean Icecast MP3 (zero XML-in-EXTINF / ADTS MSE glitches)
  const bauerMatch = line.match(/https?:\/\/stream-hls\.bauermedia\.pt\/([^/]+)\.aac\/playlist\.m3u8/i);
  if (bauerMatch?.[1]) {
    return `https://stream-icy.bauermedia.pt/${bauerMatch[1]}.mp3`;
  }

  // Observador StreamTheWorld HLS -> direct MP3
  if (lower.includes('observador_adp') || n.includes('observador')) {
    return 'https://playerservices.streamtheworld.com/api/livestream-redirect/OBSERVADOR.mp3';
  }

  // RFM direct MP3
  if (n === 'radiorfm' || n === 'rfm') {
    return 'https://25703.live.streamtheworld.com/RFM.mp3';
  }

  // RTP Antena 1 / 2 / 3 HLS -> direct Radiocast MP3
  const rtpRadioMatch = line.match(/https?:\/\/streaming-live\.rtp\.pt\/liveradio\/(antena[123]\w*)\/playlist\.m3u8/i);
  if (rtpRadioMatch?.[1]) {
    return `https://radiocast.rtp.pt/${rtpRadioMatch[1]}.mp3`;
  }

  return null;
}

interface ParsedM3uChannel {
  id: string;
  name: string;
  mode: 'tv' | 'radio';
  streamUrl: string;
  playbackUrl: string;
  streamFormat: 'hls' | 'dash' | 'audio';
  logoUrl: string;
  group: string;
  priority: number;
  addonOrder: number;
  clearKey: { kid: string; key: string } | null;
  headers: { userAgent?: string; origin?: string; referer?: string };
}

async function fetchTvPortuguesaLiveStream(channelId: string): Promise<{
  streamUrl: string;
  playbackUrl: string;
  streamFormat: 'hls' | 'dash';
  headers: { userAgent?: string; origin?: string; referer?: string };
} | null> {
  const data = await fetchJson<{
    streams?: Array<{
      url?: string;
      behaviorHints?: {
        proxyHeaders?: { request?: Record<string, string> };
      };
    }>;
  }>(`${TV_PT_LIVE_BASE}/stream/tv/${encodeURIComponent(channelId)}.json`, {}, 7000);

  const stream = (data.streams || []).find((s) => s.url && isSafeHttpUrl(s.url));
  if (!stream?.url) return null;

  const reqHdrs = stream.behaviorHints?.proxyHeaders?.request || {};
  const headers: { userAgent?: string; origin?: string; referer?: string } = {
    userAgent: reqHdrs['User-Agent'] || reqHdrs['user-agent'],
    origin: reqHdrs['Origin'] || reqHdrs['origin'],
    referer: reqHdrs['Referer'] || reqHdrs['referer'],
  };

  let resolvedUrl = stream.url;
  if (resolvedUrl.includes('iol.pt/') && resolvedUrl.includes('wmsAuthSign=')) {
    const freshToken = await getIolFreshToken(false);
    if (freshToken) resolvedUrl = replaceWmsToken(resolvedUrl, freshToken);
  }

  const isMpd = resolvedUrl.toLowerCase().includes('.mpd');
  const streamFormat: 'hls' | 'dash' = isMpd ? 'dash' : 'hls';
  const playbackUrl = isMpd
    ? buildProxyUrl('/api/proxy/mpd', resolvedUrl, headers)
    : buildProxyUrl('/api/proxy/hls', resolvedUrl, headers);

  return { streamUrl: resolvedUrl, playbackUrl, streamFormat, headers };
}

async function fetchTvPortuguesaAddonChannels(): Promise<ParsedM3uChannel[]> {
  const results: ParsedM3uChannel[] = [];
  const catalogData = await fetchJson<{
    metas?: Array<{ id: string; name: string; poster?: string; genres?: string[] }>;
  }>(`${TV_PT_LIVE_BASE}/catalog/tv/tv-pt.json`, {}, 7000);

  const metas = catalogData.metas || [];
  const streamResponses = await Promise.allSettled(
    metas.map((entry) => fetchTvPortuguesaLiveStream(entry.id))
  );

  metas.forEach((entry, idx) => {
    const res = streamResponses[idx];
    if (res.status !== 'fulfilled' || !res.value) return;
    const resolved = res.value;
    const displayName =
      entry.name === 'V+'
        ? 'V+ TVI'
        : entry.name === 'RTP1'
          ? 'RTP 1'
          : entry.name === 'RTP2'
            ? 'RTP 2'
            : entry.name;

    results.push({
      id: entry.id,
      name: displayName,
      mode: 'tv',
      streamUrl: resolved.streamUrl,
      playbackUrl: resolved.playbackUrl,
      streamFormat: resolved.streamFormat,
      logoUrl: entry.poster || '',
      group: entry.genres?.[0] ? `${entry.genres[0]} · TV Portuguesa` : 'TVs de Portugal',
      priority: idx,
      addonOrder: idx,
      clearKey: null,
      headers: resolved.headers,
    });
  });

  return results;
}

async function fetchTvRadioChannels(forceRefresh = false): Promise<{
  tv: ParsedM3uChannel[];
  radio: ParsedM3uChannel[];
}> {
  if (!forceRefresh) {
    const cached = getCached<{ tv: ParsedM3uChannel[]; radio: ParsedM3uChannel[] }>('m3upt:channels:v8');
    if (cached) return cached;
  }

  const [tvPtAddonList, m3uText] = await Promise.all([
    fetchTvPortuguesaAddonChannels().catch(() => [] as ParsedM3uChannel[]),
    fetch(M3UPT_URL, {
      headers: { 'User-Agent': 'KM-Play/3.0' },
      signal: AbortSignal.timeout(12000),
    })
      .then(async (r) => (r.ok ? r.text() : ''))
      .catch(() => ''),
  ]);

  const lines = m3uText ? m3uText.split(/\r?\n/) : [];
  const radioList: ParsedM3uChannel[] = [];

  let currentName = '';
  let currentId = '';
  let currentLogo = '';
  let currentGroup = '';
  let isRadio = false;
  let headers: { userAgent?: string; origin?: string; referer?: string } = {};
  let clearKey: { kid: string; key: string } | null = null;
  let addonSeq = tvPtAddonList.length + 100;

  const extractAttr = (line: string, key: string) => {
    const regex = new RegExp(`${key}="([^"]*)"`, 'i');
    return line.match(regex)?.[1] ?? '';
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.toUpperCase().startsWith('#EXTINF')) {
      currentId = extractAttr(line, 'tvg-id');
      currentLogo = extractAttr(line, 'tvg-logo');
      currentGroup = extractAttr(line, 'group-title');
      isRadio =
        /radio="true"/i.test(line) ||
        currentGroup.toLowerCase().includes('rádio') ||
        currentGroup.toLowerCase().includes('radio');
      const commaIdx = line.lastIndexOf(',');
      currentName = (commaIdx >= 0 ? line.slice(commaIdx + 1) : 'Canal')
        .trim()
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"');
      headers = {};
      clearKey = null;
    } else if (line.toUpperCase().startsWith('#EXTVLCOPT:')) {
      const opt = line.slice('#EXTVLCOPT:'.length).trim();
      if (opt.toLowerCase().startsWith('http-user-agent=')) {
        headers.userAgent = opt.slice('http-user-agent='.length).replace(/^"|"$/g, '');
      } else if (opt.toLowerCase().startsWith('http-origin=')) {
        headers.origin = opt.slice('http-origin='.length).replace(/^"|"$/g, '');
      } else if (opt.toLowerCase().startsWith('http-referrer=')) {
        headers.referer = opt.slice('http-referrer='.length).replace(/^"|"$/g, '');
      }
    } else if (line.toUpperCase().startsWith('#KODIPROP:INPUTSTREAM.ADAPTIVE.DRM_LEGACY=')) {
      const drm = line.slice('#KODIPROP:inputstream.adaptive.drm_legacy='.length).trim();
      if (drm.toLowerCase().startsWith('org.w3.clearkey|')) {
        const pair = drm.split('|')[1] || '';
        const [kid, key] = pair.split(':');
        if (kid && key) clearKey = { kid: kid.trim(), key: key.trim() };
      }
    } else if (!line.startsWith('#') && currentName) {
      if (isSafeHttpUrl(line)) {
        const lower = line.toLowerCase();
        const isMpd = lower.includes('.mpd');
        const isHls = lower.includes('.m3u8');
        const grpLower = currentGroup.toLowerCase();

        if (isRadio) {
          const rank = radioRank(currentName);
          const directMp3 = resolvePreferredRadioDirectUrl(line, currentName);
          const effectiveUrl = directMp3 || line;
          const useAudio = Boolean(directMp3) || !isHls;
          const streamFormat: 'hls' | 'audio' = useAudio ? 'audio' : 'hls';
          const playbackUrl =
            streamFormat === 'hls'
              ? buildProxyUrl('/api/proxy/hls', effectiveUrl, headers)
              : buildProxyUrl('/api/proxy/stream', effectiveUrl, headers);
          radioList.push({
            id: currentId || `radio-${normalizeStr(currentName)}-${radioList.length}`,
            name: currentName,
            mode: 'radio',
            streamUrl: effectiveUrl,
            playbackUrl,
            streamFormat,
            logoUrl: currentLogo,
            group: currentGroup || 'Rádios',
            priority: rank,
            addonOrder: addonSeq++,
            clearKey: null,
            headers,
          });
        }
      }
      currentName = '';
      currentId = '';
      currentLogo = '';
      currentGroup = '';
      isRadio = false;
      headers = {};
      clearKey = null;
    } else if (line.startsWith('#') && !line.toUpperCase().startsWith('#EXT')) {
      if (line.includes('http://') || line.includes('https://')) {
        currentName = '';
      }
    }
  }

  if (!radioList.some((r) => normalizeStr(r.name).includes('megahits'))) {
    const megaUrl = 'https://29023.live.streamtheworld.com/MEGA_HITS_SC';
    radioList.unshift({
      id: 'megahits.pt',
      name: 'Rádio Mega Hits',
      mode: 'radio',
      streamUrl: megaUrl,
      playbackUrl: buildProxyUrl('/api/proxy/stream', megaUrl),
      streamFormat: 'audio',
      logoUrl: 'https://raw.githubusercontent.com/LITUATUI/M3UPT/main/logos/logo_megafm_new.png',
      group: 'Rádios',
      priority: 0,
      addonOrder: -1,
      clearKey: null,
      headers: {},
    });
  }

  const probeChannelAlive = async (ch: ParsedM3uChannel): Promise<boolean> => {
    try {
      const fetchHeaders: Record<string, string> = {
        'User-Agent': ch.headers.userAgent || DEFAULT_UA,
      };
      if (ch.headers.origin) fetchHeaders['Origin'] = ch.headers.origin;
      if (ch.headers.referer) fetchHeaders['Referer'] = ch.headers.referer;
      if (ch.streamFormat === 'audio') {
        fetchHeaders['Range'] = 'bytes=0-128';
      }

      const r = await fetch(ch.streamUrl, {
        headers: fetchHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(3500),
      });
      if (!r.ok) {
        await r.body?.cancel();
        return false;
      }

      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (ch.streamFormat === 'audio') {
        await r.body?.cancel();
        if (
          ct.includes('text/html') ||
          ct.includes('application/flv') ||
          ct.includes('video/x-flv')
        ) {
          return false;
        }
        return true;
      }

      const finalUrl = r.url || ch.streamUrl;
      const bodyText = await r.text();

      if (ch.streamFormat === 'hls') {
        if (!bodyText.includes('#EXT')) return false;
        const firstEntry = bodyText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l && !l.startsWith('#'));
        if (firstEntry) {
          let targetUrl = new URL(firstEntry, finalUrl).toString();
          const subHeaders = { ...fetchHeaders };
          if (!targetUrl.toLowerCase().includes('.m3u8')) {
            subHeaders['Range'] = 'bytes=0-64';
          }
          let subRes = await fetch(targetUrl, {
            headers: subHeaders,
            redirect: 'follow',
            signal: AbortSignal.timeout(3500),
          });
          if (subRes.status === 403 && targetUrl.includes('iol.pt/')) {
            await subRes.body?.cancel().catch(() => {});
            const freshToken = await getIolFreshToken(true);
            if (freshToken) {
              targetUrl = replaceWmsToken(targetUrl, freshToken);
              subRes = await fetch(targetUrl, {
                headers: subHeaders,
                redirect: 'follow',
                signal: AbortSignal.timeout(3500),
              });
            }
          }
          await subRes.body?.cancel().catch(() => {});
          if (!subRes.ok) return false;
        }
        return true;
      }

      if (ch.streamFormat === 'dash') {
        if (!bodyText.includes('<MPD')) return false;
        if (/<ContentProtection/i.test(bodyText) && !ch.clearKey) {
          return false;
        }
        return true;
      }
      return true;
    } catch {
      return false;
    }
  };

  const probeBatch = async (items: ParsedM3uChannel[]) => {
    const alive: ParsedM3uChannel[] = [];
    const batchSize = 20;
    for (let i = 0; i < items.length; i += batchSize) {
      const slice = items.slice(i, i + batchSize);
      const results = await Promise.all(slice.map((ch) => probeChannelAlive(ch)));
      slice.forEach((ch, idx) => {
        if (results[idx]) alive.push(ch);
      });
    }
    return alive;
  };

  const seenRadioName = new Set<string>();
  const sortedRadioRaw = radioList
    .filter((item) => item.mode === 'radio')
    .sort((a, b) => a.priority - b.priority || a.addonOrder - b.addonOrder)
    .filter((item) => {
      const key = normalizeStr(item.name);
      if (seenRadioName.has(key)) return false;
      seenRadioName.add(key);
      return true;
    });

  const sortedRadio = await probeBatch(sortedRadioRaw.slice(0, 60));

  // Strictly use TVs de Portugal addon channels in exact addon order without hiding geo-CDN channels
  const sortedTv = [...tvPtAddonList].sort((a, b) => a.addonOrder - b.addonOrder);

  return setCached('m3upt:channels:v8', { tv: sortedTv, radio: sortedRadio }, 3 * 60 * 1000);
}

// ============================================================================
// 100% YOUTUBE MUSIC INNERTUBE (YumaPlayer Method — Zero Deezer)
// ============================================================================
async function ytmRequest<T>(endpoint: 'search' | 'browse', body: Record<string, unknown>): Promise<T> {
  return fetchJson<T>(
    `https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': DEFAULT_UA,
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        ...body,
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20241202.01.00',
            hl: 'en',
            gl: 'US',
          },
        },
      }),
    },
    10000
  );
}

function parseYtmDuration(text: string): number {
  const m = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function extractYtmTracks(data: unknown, limit = 40) {
  const tracks: Array<{
    id: string;
    videoId: string;
    title: string;
    artist: string;
    album: string;
    artworkUrl: string;
    durationSec: number;
    source: 'youtube-music';
  }> = [];
  const seen = new Set<string>();

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || tracks.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const r = obj.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
    if (r) {
      const pid = (r.playlistItemData as { videoId?: string })?.videoId;
      const overlayWatch = (
        (
          (r.overlay as Record<string, unknown>)?.musicItemThumbnailOverlayRenderer as Record<
            string,
            unknown
          >
        )?.content as Record<string, unknown>
      )?.musicPlayButtonRenderer as Record<string, unknown>;
      const watchVid = (
        (overlayWatch?.playNavigationEndpoint as Record<string, unknown>)?.watchEndpoint as {
          videoId?: string;
        }
      )?.videoId;

      const videoId = pid || watchVid;
      if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
        const cols = (r.flexColumns as Array<Record<string, unknown>>) || [];
        const getCol = (idx: number) =>
          (
            (cols[idx]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown>)
              ?.text as { runs?: Array<{ text: string }> }
          )?.runs
            ?.map((x) => x.text)
            .join('') || '';
        const title = getCol(0).trim();
        const meta = getCol(1).trim();
        const parts = meta
          .split(' • ')
          .map((s) => s.trim())
          .filter((s) => s && !/^\d+:\d{2}$/.test(s) && !/^\d+[\d.,]*\s*(?:plays|views|reproduções)/i.test(s));
        const rawArtist = parts[0] || '';
        const artist =
          rawArtist && !/^\d+$/.test(rawArtist) ? rawArtist : '';
        const album = parts.length >= 2 && !/^\d+:\d{2}$/.test(parts[1]) ? parts[1] : '';
        const durationSec = parseYtmDuration(meta) || parseYtmDuration(getCol(2));
        const thumbs =
          (
            (r.thumbnail as Record<string, unknown>)?.musicThumbnailRenderer as {
              thumbnail?: { thumbnails?: Array<{ url: string }> };
            }
          )?.thumbnail?.thumbnails || [];
        const artworkUrl =
          thumbs[thumbs.length - 1]?.url?.replace(/=w\d+-h\d+/, '=w600-h600') || '';

        if (title) {
          seen.add(videoId);
          tracks.push({
            id: `ytm-${videoId}`,
            videoId,
            title,
            artist: artist || 'Artista',
            album,
            artworkUrl,
            durationSec,
            source: 'youtube-music',
          });
        }
      }
    }
    for (const v of Object.values(obj)) walk(v);
  };
  walk(data);
  return tracks;
}

function extractYtmHeaderMeta(data: unknown): {
  title: string;
  artist: string;
  artworkUrl: string;
} {
  let title = '';
  let artist = '';
  let artworkUrl = '';

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const header =
      (obj.musicDetailHeaderRenderer as Record<string, unknown> | undefined) ||
      (obj.musicResponsiveHeaderRenderer as Record<string, unknown> | undefined) ||
      (obj.musicImmersiveHeaderRenderer as Record<string, unknown> | undefined);
    if (header) {
      if (!title) {
        title =
          (header.title as { runs?: Array<{ text: string }> })?.runs
            ?.map((x) => x.text)
            .join('')
            .trim() || '';
      }
      if (!artist) {
        const subText =
          (header.subtitle as { runs?: Array<{ text: string }> })?.runs
            ?.map((x) => x.text)
            .join('') ||
          (header.straplineTextOne as { runs?: Array<{ text: string }> })?.runs
            ?.map((x) => x.text)
            .join('') ||
          '';
        const subParts = subText
          .split(' • ')
          .map((s) => s.trim())
          .filter((s) => s && !/^(album|álbum|single|ep|playlist|\d{4}|\d+\s+songs?)$/i.test(s));
        artist = subParts[0] || '';
      }
      if (!artworkUrl) {
        const thumbs =
          (
            (header.thumbnail as Record<string, unknown>)?.croppedSquareThumbnailRenderer as {
              thumbnail?: { thumbnails?: Array<{ url: string }> };
            }
          )?.thumbnail?.thumbnails ||
          (
            (header.thumbnail as Record<string, unknown>)?.musicThumbnailRenderer as {
              thumbnail?: { thumbnails?: Array<{ url: string }> };
            }
          )?.thumbnail?.thumbnails ||
          [];
        artworkUrl =
          thumbs[thumbs.length - 1]?.url?.replace(/=w\d+-h\d+/, '=w600-h600') || '';
      }
    }
    for (const v of Object.values(obj)) walk(v);
  };
  walk(data);
  return { title, artist, artworkUrl };
}

function extractYtmItems(data: unknown) {
  const playlists: Array<{
    id: string;
    browseId: string;
    title: string;
    subtitle: string;
    artworkUrl: string;
  }> = [];
  const artists: Array<{
    id: string;
    browseId: string;
    name: string;
    subtitle: string;
    artworkUrl: string;
  }> = [];
  const albums: Array<{
    id: string;
    browseId: string;
    title: string;
    artist: string;
    artworkUrl: string;
  }> = [];
  const seenBrowse = new Set<string>();

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;

    const twoRow = obj.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
    if (twoRow) {
      const browseId =
        (
          (twoRow.navigationEndpoint as Record<string, unknown>)?.browseEndpoint as {
            browseId?: string;
          }
        )?.browseId || '';
      const title =
        (twoRow.title as { runs?: Array<{ text: string }> })?.runs
          ?.map((x) => x.text)
          .join('')
          .trim() || '';
      const subtitle =
        (twoRow.subtitle as { runs?: Array<{ text: string }> })?.runs
          ?.map((x) => x.text)
          .join('')
          .trim() || '';
      const thumbs =
        (
          (twoRow.thumbnailRenderer as Record<string, unknown>)?.musicThumbnailRenderer as {
            thumbnail?: { thumbnails?: Array<{ url: string }> };
          }
        )?.thumbnail?.thumbnails || [];
      const artworkUrl = thumbs[thumbs.length - 1]?.url || '';

      if (browseId && title && !seenBrowse.has(browseId)) {
        seenBrowse.add(browseId);
        if (browseId.startsWith('VL')) {
          playlists.push({ id: browseId, browseId, title, subtitle, artworkUrl });
        } else if (browseId.startsWith('MPREb')) {
          albums.push({ id: browseId, browseId, title, artist: subtitle, artworkUrl });
        } else if (browseId.startsWith('UC')) {
          artists.push({ id: browseId, browseId, name: title, subtitle, artworkUrl });
        }
      }
    }

    const row = obj.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
    if (row) {
      const browseId =
        (
          (row.navigationEndpoint as Record<string, unknown>)?.browseEndpoint as {
            browseId?: string;
          }
        )?.browseId || '';
      if (browseId && !seenBrowse.has(browseId)) {
        const cols = (row.flexColumns as Array<Record<string, unknown>>) || [];
        const getCol = (idx: number) =>
          (
            (cols[idx]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown>)
              ?.text as { runs?: Array<{ text: string }> }
          )?.runs
            ?.map((x) => x.text)
            .join('')
            .trim() || '';
        const title = getCol(0);
        const subtitle = getCol(1);
        const thumbs =
          (
            (row.thumbnail as Record<string, unknown>)?.musicThumbnailRenderer as {
              thumbnail?: { thumbnails?: Array<{ url: string }> };
            }
          )?.thumbnail?.thumbnails || [];
        const artworkUrl = thumbs[thumbs.length - 1]?.url || '';
        if (title) {
          seenBrowse.add(browseId);
          if (browseId.startsWith('VL')) {
            playlists.push({ id: browseId, browseId, title, subtitle, artworkUrl });
          } else if (browseId.startsWith('MPREb')) {
            albums.push({ id: browseId, browseId, title, artist: subtitle, artworkUrl });
          } else if (browseId.startsWith('UC')) {
            artists.push({ id: browseId, browseId, name: title, subtitle, artworkUrl });
          }
        }
      }
    }

    for (const v of Object.values(obj)) walk(v);
  };

  walk(data);
  return { playlists, artists, albums };
}

async function resolveYouTubeAudioStream(videoId: string): Promise<{
  url: string;
  mimeType: string;
  bitrate: number;
  codec: string;
} | null> {
  const cached = getCached<{ url: string; mimeType: string; bitrate: number; codec: string }>(
    `yt-stream:${videoId}`
  );
  if (cached) return cached;

  const clients = [
    {
      name: 'ANDROID_VR',
      version: '1.56.21',
      ua: 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      extra: { deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12L' },
    },
    {
      name: 'ANDROID_MUSIC',
      version: '7.29.52',
      ua: 'com.google.android.apps.youtube.music/7.29.52 (Linux; U; Android 14)',
      extra: { osName: 'Android', osVersion: '14' },
    },
  ];

  for (const c of clients) {
    try {
      const resp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': c.ua },
        body: JSON.stringify({
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
          context: {
            client: {
              clientName: c.name,
              clientVersion: c.version,
              hl: 'en',
              gl: 'US',
              ...c.extra,
            },
          },
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        playabilityStatus?: { status?: string };
        streamingData?: {
          adaptiveFormats?: Array<{ mimeType?: string; url?: string; bitrate?: number }>;
        };
      };
      if (json.playabilityStatus?.status !== 'OK') continue;
      const audioFormats = (json.streamingData?.adaptiveFormats || [])
        .filter((f) => f.url && f.mimeType?.startsWith('audio/'))
        .sort((a, b) => {
          const aMp4 = a.mimeType?.includes('audio/mp4') ? 1 : 0;
          const bMp4 = b.mimeType?.includes('audio/mp4') ? 1 : 0;
          if (aMp4 !== bMp4) return bMp4 - aMp4;
          return (b.bitrate || 0) - (a.bitrate || 0);
        });
      const best = audioFormats[0];
      if (best?.url) {
        const result = {
          url: best.url,
          mimeType: best.mimeType || 'audio/mp4',
          bitrate: Math.round((best.bitrate || 128000) / 1000),
          codec: best.mimeType?.includes('opus') ? 'OPUS' : 'AAC-LC',
        };
        return setCached(`yt-stream:${videoId}`, result, 30 * 60 * 1000);
      }
    } catch {
      // Next client
    }
  }
  return null;
}

function parseLrc(lrc: string): Array<{ timeSec: number; text: string }> {
  const lines: Array<{ timeSec: number; text: string }> = [];
  const regex = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
  for (const raw of lrc.split(/\r?\n/)) {
    const m = raw.trim().match(regex);
    if (!m) continue;
    const min = Number(m[1]);
    const sec = Number(m[2]);
    const ms = Number((m[3] || '0').padEnd(3, '0').slice(0, 3));
    const text = m[4].trim();
    if (text) lines.push({ timeSec: min * 60 + sec + ms / 1000, text });
  }
  return lines;
}

function convertSrtToVtt(srt: string): string {
  const clean = srt.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const vttBody = clean.replace(/(\d{1,2}):(\d{2}:\d{2}),(\d{3})/g, (_m, h, ms, frac) => {
    return `${String(h).padStart(2, '0')}:${ms}.${frac}`;
  });
  return `WEBVTT\n\n${vttBody}\n`;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Live TV & Radio API (Strictly TVs de Portugal addon for TV, M3UPT for Radio)
  app.get('/api/tv-radio', async (req: Request, res: Response) => {
    try {
      const refresh = req.query.refresh === '1';
      const data = await fetchTvRadioChannels(refresh);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'Falha ao carregar TV/Rádio.' });
    }
  });

  // 1b. Fresh token/URL resolver for a specific TVs de Portugal channel on tune/retry
  app.get('/api/tv/resolve', async (req: Request, res: Response) => {
    const channelId = String(req.query.id || '').trim();
    if (!channelId) {
      res.status(400).json({ error: 'ID de canal em falta' });
      return;
    }
    try {
      const resolved = await fetchTvPortuguesaLiveStream(channelId);
      if (!resolved) {
        res.status(404).json({ error: 'Stream não encontrado no addon TVs de Portugal.' });
        return;
      }
      res.json(resolved);
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'Falha ao resolver canal.' });
    }
  });

  // 2. HLS Proxy
  app.get('/api/proxy/hls', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '');
    const parsed = isSafeHttpUrl(rawUrl);
    if (!parsed) {
      res.status(400).send('URL inválida');
      return;
    }

    const ua = String(req.query.ua || DEFAULT_UA);
    const origin = req.query.origin ? String(req.query.origin) : '';
    const referer = req.query.referer ? String(req.query.referer) : '';
    const headerObj = {
      ...(ua ? { userAgent: ua } : {}),
      ...(origin ? { origin } : {}),
      ...(referer ? { referer } : {}),
    };

    try {
      const fetchHeaders: Record<string, string> = { 'User-Agent': ua };
      if (origin) fetchHeaders['Origin'] = origin;
      if (referer) fetchHeaders['Referer'] = referer;

      let targetRequestUrl = parsed.toString();
      let swappedIolToken: string | null = null;

      let upstream = await fetch(targetRequestUrl, {
        headers: fetchHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(12000),
      });
      if (upstream.status === 403 && targetRequestUrl.includes('iol.pt/')) {
        const freshToken = await getIolFreshToken(true);
        if (freshToken) {
          swappedIolToken = freshToken;
          targetRequestUrl = replaceWmsToken(targetRequestUrl, freshToken);
          upstream = await fetch(targetRequestUrl, {
            headers: fetchHeaders,
            redirect: 'follow',
            signal: AbortSignal.timeout(12000),
          });
        }
      }
      if (!upstream.ok) {
        res.status(upstream.status).send(`Upstream HTTP ${upstream.status}`);
        return;
      }

      const finalUrl = upstream.url || targetRequestUrl;
      const contentType = upstream.headers.get('content-type') || 'application/vnd.apple.mpegurl';
      const body = await upstream.text();
      const trimmedLower = body.trimStart().toLowerCase();
      if (
        !body.includes('#EXT') &&
        (contentType.toLowerCase().includes('text/html') ||
          trimmedLower.startsWith('<!doctype') ||
          trimmedLower.startsWith('<html'))
      ) {
        res.status(502).send('Upstream devolveu HTML em vez de playlist HLS');
        return;
      }

      const resolveTarget = (rel: string) => {
        try {
          const abs = new URL(rel, finalUrl).toString();
          return swappedIolToken ? replaceWmsToken(abs, swappedIolToken) : abs;
        } catch {
          return rel;
        }
      };

      const rewritten = body
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith('#')) {
            // Strip XML payloads injected into #EXTINF lines (e.g. Bauermedia <RadioInfo>) so Hls.js never errors
            if (trimmed.toUpperCase().startsWith('#EXTINF:') && trimmed.includes('<')) {
              const colonSplit = trimmed.split(',');
              if (colonSplit.length > 1) {
                return `${colonSplit[0]},`;
              }
            }
            return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
              const abs = resolveTarget(uri);
              const endpoint = abs.toLowerCase().includes('.m3u8')
                ? '/api/proxy/hls'
                : '/api/proxy/stream';
              return `URI="${buildProxyUrl(endpoint, abs, headerObj)}"`;
            });
          }
          const abs = resolveTarget(trimmed);
          const endpoint = abs.toLowerCase().includes('.m3u8')
            ? '/api/proxy/hls'
            : '/api/proxy/stream';
          return buildProxyUrl(endpoint, abs, headerObj);
        })
        .join('\n');

      res.setHeader(
        'Content-Type',
        contentType.includes('mpegurl') ? contentType : 'application/vnd.apple.mpegurl'
      );
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(rewritten);
    } catch (err) {
      res.status(502).send(`Erro proxy HLS: ${(err as Error).message}`);
    }
  });

  // 3. MPD Proxy + Relative DASH Segment Proxy
  app.get('/api/proxy/mpd', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '');
    const parsed = isSafeHttpUrl(rawUrl);
    if (!parsed) {
      res.status(400).send('URL inválida');
      return;
    }
    const ua = String(req.query.ua || DEFAULT_UA);
    const origin = req.query.origin ? String(req.query.origin) : '';
    const referer = req.query.referer ? String(req.query.referer) : '';

    try {
      const fetchHeaders: Record<string, string> = { 'User-Agent': ua };
      if (origin) fetchHeaders['Origin'] = origin;
      if (referer) fetchHeaders['Referer'] = referer;
      const upstream = await fetch(parsed.toString(), {
        headers: fetchHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(12000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).send(`Upstream HTTP ${upstream.status}`);
        return;
      }
      const finalUrl = upstream.url || parsed.toString();
      const defaultBaseDir = finalUrl.slice(0, finalUrl.lastIndexOf('/') + 1);
      let mpdXml = await upstream.text();
      if (!mpdXml.includes('<MPD')) {
        res.status(502).send('Upstream não devolveu manifesto DASH válido');
        return;
      }

      const encodeRelBase = (targetDir: string) => {
        const meta = Buffer.from(
          JSON.stringify({ baseUrl: targetDir, ua, origin, referer }),
          'utf-8'
        ).toString('base64url');
        return `/api/proxy/rel/${meta}/`;
      };

      if (/<BaseURL>([^<]+)<\/BaseURL>/i.test(mpdXml)) {
        mpdXml = mpdXml.replace(/<BaseURL>([^<]+)<\/BaseURL>/gi, (_m, inner) => {
          const abs = new URL(inner.trim(), finalUrl).toString();
          return `<BaseURL>${encodeRelBase(abs)}</BaseURL>`;
        });
      } else {
        mpdXml = mpdXml.replace(/(<MPD[^>]*>)/i, `$1\n  <BaseURL>${encodeRelBase(defaultBaseDir)}</BaseURL>`);
      }
      res.setHeader('Content-Type', 'application/dash+xml');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(mpdXml);
    } catch (err) {
      res.status(502).send(`Erro proxy MPD: ${(err as Error).message}`);
    }
  });

  app.use('/api/proxy/rel/:meta', async (req: Request, res: Response) => {
    try {
      const rawMeta = JSON.parse(
        Buffer.from(String(req.params.meta || ''), 'base64url').toString('utf-8')
      ) as { baseUrl?: string; ua?: string; origin?: string; referer?: string };
      const rel = req.url.replace(/^\//, '');
      const targetUrl = new URL(rel, rawMeta.baseUrl || '').toString();
      if (!isSafeHttpUrl(targetUrl)) {
        res.status(400).send('URL inválida');
        return;
      }
      const fetchHeaders: Record<string, string> = {
        'User-Agent': rawMeta.ua || DEFAULT_UA,
      };
      if (rawMeta.origin) fetchHeaders['Origin'] = rawMeta.origin;
      if (rawMeta.referer) fetchHeaders['Referer'] = rawMeta.referer;
      if (req.headers.range) fetchHeaders['Range'] = String(req.headers.range);

      const upstream = await fetch(targetUrl, {
        headers: fetchHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      });
      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.body) {
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) res.write(Buffer.from(value));
      }
      res.end();
    } catch (err) {
      if (!res.headersSent) res.status(502).send(`Erro rel stream: ${(err as Error).message}`);
      else res.end();
    }
  });

  // 4. Binary Stream Proxy (with Range support)
  app.get('/api/proxy/stream', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '');
    const parsed = isSafeHttpUrl(rawUrl);
    if (!parsed) {
      res.status(400).send('URL inválida');
      return;
    }
    const ua = String(req.query.ua || DEFAULT_UA);
    const origin = req.query.origin ? String(req.query.origin) : '';
    const referer = req.query.referer ? String(req.query.referer) : '';

    try {
      const fetchHeaders: Record<string, string> = { 'User-Agent': ua };
      if (origin) fetchHeaders['Origin'] = origin;
      if (referer) fetchHeaders['Referer'] = referer;
      if (req.headers.range) fetchHeaders['Range'] = String(req.headers.range);

      let targetStreamUrl = parsed.toString();
      let upstream = await fetch(targetStreamUrl, {
        headers: fetchHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(25000),
      });
      if (upstream.status === 403 && targetStreamUrl.includes('iol.pt/') && targetStreamUrl.includes('wmsAuthSign=')) {
        const freshToken = await getIolFreshToken(true);
        if (freshToken) {
          targetStreamUrl = replaceWmsToken(targetStreamUrl, freshToken);
          upstream = await fetch(targetStreamUrl, {
            headers: fetchHeaders,
            redirect: 'follow',
            signal: AbortSignal.timeout(25000),
          });
        }
      }

      if (upstream.status >= 400) {
        await upstream.body?.cancel().catch(() => {});
        res.status(upstream.status).send(`Upstream HTTP ${upstream.status}`);
        return;
      }
      const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
      if (upstreamCt.includes('text/html') || upstreamCt.includes('application/xhtml+xml')) {
        await upstream.body?.cancel().catch(() => {});
        res.status(502).send('Upstream devolveu HTML em vez de stream de media');
        return;
      }

      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      for (const h of [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'icy-name',
        'icy-genre',
      ]) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.body) {
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) res.write(Buffer.from(value));
      }
      res.end();
    } catch (err) {
      if (!res.headersSent) res.status(502).send(`Erro stream: ${(err as Error).message}`);
      else res.end();
    }
  });

  // 5. NuvioTV + Stremio + Streaming Catalogs (supports genre & platform catalogs)
  app.get('/api/nuvio/catalog', async (req: Request, res: Response) => {
    const addonBase = String(req.query.addonUrl || CINEMETA_BASE)
      .replace(/\/manifest\.json$/, '')
      .replace(/\/$/, '');
    const type = req.query.type === 'series' ? 'series' : 'movie';
    const catalogId = String(req.query.id || 'top');
    const search = req.query.search ? String(req.query.search).trim() : '';
    const genre = req.query.genre ? String(req.query.genre).trim() : '';

    if (!isSafeHttpUrl(addonBase)) {
      res.status(400).json({ error: 'Addon URL inválido' });
      return;
    }

    try {
      const extraParts: string[] = [];
      if (search) extraParts.push(`search=${encodeURIComponent(search)}`);
      if (genre) extraParts.push(`genre=${encodeURIComponent(genre)}`);
      const extra = extraParts.length ? `/${extraParts.join('&')}` : '';
      const url = `${addonBase}/catalog/${type}/${encodeURIComponent(catalogId)}${extra}.json`;
      const cacheKey = `catalog:${url}`;
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const data = await fetchJson<{ metas?: Array<Record<string, unknown>> }>(url, {}, 11000);
      const metas = (data.metas || []).map((m) => {
        const id = String(m.id || m.imdb_id || '');
        const imdbId = String(m.imdb_id || m.id || '');
        return {
          id,
          imdbId,
          type: (m.type === 'series' ? 'series' : 'movie') as 'movie' | 'series',
          name: String(m.name || 'Sem título'),
          poster: String(
            m.poster || (imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : '')
          ),
          background: String(
            m.background ||
              (imdbId ? `https://images.metahub.space/background/medium/${imdbId}/img` : '')
          ),
          logo: imdbId ? `https://images.metahub.space/logo/medium/${imdbId}/img` : undefined,
          description: m.description ? String(m.description) : undefined,
          releaseInfo: m.releaseInfo
            ? String(m.releaseInfo)
            : m.year
              ? String(m.year)
              : m.released
                ? String(m.released).slice(0, 4)
                : undefined,
          imdbRating: m.imdbRating ? String(m.imdbRating) : undefined,
          genres: Array.isArray(m.genres)
            ? m.genres.map(String)
            : Array.isArray(m.genre)
              ? m.genre.map(String)
              : [],
          runtime: m.runtime ? String(m.runtime) : undefined,
          origin: Array.isArray(m.origin) ? m.origin.map(String) : undefined,
        };
      });
      const payload = { metas };
      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({ error: (err as Error).message, metas: [] });
    }
  });

  // 6. NuvioTV Meta Details (ensures episode thumbnails on every series episode!)
  app.get('/api/nuvio/meta', async (req: Request, res: Response) => {
    const type = req.query.type === 'series' ? 'series' : 'movie';
    const id = String(req.query.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'ID em falta' });
      return;
    }
    const cacheKey = `meta:v2:${type}:${id}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const [cinemetaRes, ptRes] = await Promise.allSettled([
        fetchJson<{ meta?: Record<string, unknown> }>(
          `${CINEMETA_BASE}/meta/${type}/${encodeURIComponent(id)}.json`,
          {},
          9000
        ),
        fetchJson<{ meta?: Record<string, unknown> }>(
          `${TV_PORTUGUESA_BASE}/meta/${type}/${encodeURIComponent(id)}.json`,
          {},
          7000
        ),
      ]);

      const cMeta = cinemetaRes.status === 'fulfilled' ? cinemetaRes.value.meta : undefined;
      const pMeta = ptRes.status === 'fulfilled' ? ptRes.value.meta : undefined;
      const base = cMeta || pMeta;
      if (!base) {
        res.status(404).json({ error: 'Metadados não encontrados.' });
        return;
      }

      const imdbId = String(base.imdb_id || base.id || id);
      const rawVideos =
        ((Array.isArray(pMeta?.videos) && pMeta.videos.length > 0
          ? pMeta.videos
          : cMeta?.videos) as Array<Record<string, unknown>> | undefined) || [];

      const videos = rawVideos.map((v) => {
        const season = Number(v.season ?? 1);
        const episode = Number(v.episode ?? v.number ?? 1);
        const fallbackThumb = `https://episodes.metahub.space/${imdbId}/${season}/${episode}/w780.jpg`;
        return {
          id: String(v.id || `${imdbId}:${season}:${episode}`),
          season,
          episode,
          title: String(v.name || v.title || `Episódio ${episode}`),
          overview: String(v.overview || v.description || ''),
          thumbnail: String(v.thumbnail || fallbackThumb),
          released: v.released || v.firstAired ? String(v.released || v.firstAired) : undefined,
        };
      });

      const seasons = Array.from(new Set(videos.map((v) => v.season)))
        .filter((s) => s > 0)
        .sort((a, b) => a - b);

      const meta = {
        id: String(base.id || id),
        imdbId,
        type,
        name: String(pMeta?.name || cMeta?.name || 'Sem título'),
        poster: String(base.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`),
        background: String(
          base.background || `https://images.metahub.space/background/medium/${imdbId}/img`
        ),
        logo: `https://images.metahub.space/logo/medium/${imdbId}/img`,
        description: String(pMeta?.description || cMeta?.description || ''),
        releaseInfo: String(base.releaseInfo || base.year || ''),
        imdbRating: base.imdbRating ? String(base.imdbRating) : undefined,
        genres: Array.isArray(base.genres)
          ? base.genres.map(String)
          : Array.isArray(base.genre)
            ? base.genre.map(String)
            : [],
        runtime: base.runtime ? String(base.runtime) : undefined,
        cast: Array.isArray(base.cast) ? base.cast.map(String) : [],
        director: Array.isArray(base.director) ? base.director.map(String) : [],
        country: base.country ? String(base.country) : undefined,
        trailers: Array.isArray(base.trailers) ? base.trailers : [],
        videos,
        seasons,
      };

      setCached(cacheKey, { meta }, 30 * 60 * 1000);
      res.json({ meta });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // 7. NuvioTV Stream Aggregation (Plavio #1 -> Torrentio #2 -> HDHub #3 -> TV Portuguesa #4 -> Custom)
  app.post('/api/nuvio/streams', async (req: Request, res: Response) => {
    const type = req.body?.type === 'series' ? 'series' : 'movie';
    const contentId = String(req.body?.id || '').trim();
    const rawAddons: Array<{ id: string; name: string; endpoint: string }> = Array.isArray(
      req.body?.addons
    )
      ? req.body.addons
      : [
          { id: 'plavio', name: 'Plavio', endpoint: PLAVIO_BASE },
          { id: 'torrentio', name: 'Torrentio', endpoint: TORRENTIO_BASE },
          { id: 'hdhub', name: 'HDHub', endpoint: HDHUB_BASE },
          { id: 'tv-portuguesa', name: 'TV Portuguesa', endpoint: TV_PORTUGUESA_BASE },
        ];

    if (!contentId) {
      res.status(400).json({ error: 'ID em falta' });
      return;
    }

    const addonPriority = (id: string) => {
      if (id === 'plavio') return 0;
      if (id === 'torrentio') return 1;
      if (id === 'hdhub') return 2;
      if (id === 'tv-portuguesa') return 3;
      return 4;
    };

    const addons = [...rawAddons].sort((a, b) => addonPriority(a.id) - addonPriority(b.id));

    const qualityRank = (q: string) => {
      switch (q) {
        case '1080P':
          return 4;
        case '720P':
          return 3;
        case '2160P':
        case '4K':
          return 2;
        case '480P':
          return 1;
        default:
          return 2;
      }
    };

    const nonVideoExtRegex = /\.(zip|rar|7z|tar|gz|iso|txt|nfo|srt|ass|sub)(?:$|[?#&])/i;

    const directPlayabilityScore = (
      streamFormat: 'mp4' | 'hls' | 'dash' | undefined,
      combinedText: string,
      url: string
    ) => {
      let score = 0;
      const lowerText = `${combinedText} ${url}`.toLowerCase();
      if (streamFormat === 'hls') score += 110;
      else if (streamFormat === 'dash') score += 65;
      else if (lowerText.includes('.mp4') || /\b(x264|h264|avc|aac)\b/.test(lowerText)) score += 95;
      if (lowerText.includes('.mkv') || /\b(x265|hevc|ac3|eac3|dts|truehd)\b/.test(lowerText)) {
        score -= 55;
      }
      if (/\b(pt-pt|pt-br|portugu[eê]s|tuga)\b/.test(lowerText)) score += 45;
      else if (/\b(multi|dual|eng|english)\b/.test(lowerText)) score += 15;
      else if (/\b(hindi|hin|tamil|telugu|malayalam|kannada)\b/.test(lowerText)) score -= 50;
      return score;
    };

    const groups = await Promise.all(
      addons.map(async (addon) => {
        const rawEndpoint = String(
          (addon as { endpoint?: string; baseUrl?: string })?.endpoint ||
            (addon as { baseUrl?: string })?.baseUrl ||
            ''
        );
        const base = rawEndpoint.replace(/\/manifest\.json$/, '').replace(/\/$/, '');
        if (!isSafeHttpUrl(base)) {
          return { addonId: addon.id, addonName: addon.name, streams: [], error: 'URL inválido' };
        }
        try {
          const url = `${base}/stream/${type}/${encodeURIComponent(contentId)}.json`;
          const data = await fetchJson<{ streams?: Array<Record<string, unknown>> }>(url, {}, 11000);
          const seenUrls = new Set<string>();

          const streams = (data.streams || [])
            .map((row) => {
              const streamUrl = typeof row.url === 'string' ? row.url : undefined;
              const externalUrl = typeof row.externalUrl === 'string' ? row.externalUrl : undefined;
              const infoHash = typeof row.infoHash === 'string' ? row.infoHash : undefined;
              const name = String(row.name || addon.name);
              const rawTitle = String(row.description || row.title || row.name || 'Fonte');

              // Filter out donation / discord promotional links
              if (
                externalUrl &&
                (externalUrl.includes('donation') ||
                  externalUrl.includes('discord.gg') ||
                  name.includes('Donation') ||
                  name.includes('Discord'))
              ) {
                return null;
              }

              const behaviorHints = (row.behaviorHints || {}) as {
                filename?: string;
                proxyHeaders?: { request?: Record<string, string> };
              };
              const fileName =
                typeof row.fileName === 'string' ? row.fileName : behaviorHints.filename;

              const combinedText = `${name} ${rawTitle} ${fileName || ''}`;
              // Exclude all 4K / 2160p / UHD sources and non-playable archives (.zip/.rar/etc.)
              if (
                /\b(2160p|4k|uhd)\b/i.test(combinedText) ||
                (streamUrl && nonVideoExtRegex.test(streamUrl)) ||
                (fileName && nonVideoExtRegex.test(fileName))
              ) {
                return null;
              }

              if (streamUrl) {
                if (seenUrls.has(streamUrl)) return null;
                seenUrls.add(streamUrl);
              }

              const qMatch = combinedText.match(/\b(1080p|720p|480p)\b/i);
              const quality = qMatch ? qMatch[1].toUpperCase() : 'AUTO';
              const sMatch = combinedText.match(/(?:👤\s*|seeders?\s*[:=]?\s*|seeds?\s*[:=]?\s*)(\d+)/i);
              const seeders = Number(row.seeders ?? (sMatch ? sMatch[1] : 0)) || 0;

              const isDirectHttp =
                Boolean(streamUrl) &&
                (streamUrl!.startsWith('http://') || streamUrl!.startsWith('https://')) &&
                Boolean(isSafeHttpUrl(streamUrl!));
              const kind: 'direct' | 'embed' | 'torrent' = isDirectHttp
                ? 'direct'
                : externalUrl
                  ? 'embed'
                  : 'torrent';

              let magnetUri = streamUrl?.startsWith('magnet:') ? streamUrl : undefined;
              if (!magnetUri && infoHash) {
                const dn = fileName ? `&dn=${encodeURIComponent(fileName)}` : '';
                magnetUri = `magnet:?xt=urn:btih:${infoHash}${dn}&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce&tr=udp%3A%2F%2Fopen.stealth.si%3A80%2Fannounce&tr=wss%3A%2F%2Ftracker.openwebtorrent.com&tr=wss%3A%2F%2Ftracker.btorrent.xyz`;
              }
              const parsedFileIdx = typeof row.fileIdx === 'number' ? row.fileIdx : undefined;
              const torrentStreamUrl =
                kind === 'torrent' && magnetUri
                  ? `/api/torrent/stream?magnet=${encodeURIComponent(magnetUri)}${
                      parsedFileIdx !== undefined ? `&fileIdx=${parsedFileIdx}` : ''
                    }`
                  : undefined;

              const reqHdrs = behaviorHints.proxyHeaders?.request || {};
              const proxyHeaders = {
                userAgent: reqHdrs['User-Agent'] || reqHdrs['user-agent'],
                origin: reqHdrs['Origin'] || reqHdrs['origin'],
                referer: reqHdrs['Referer'] || reqHdrs['referer'],
              };

              const lowerUrl = (streamUrl || '').toLowerCase();
              let streamFormat: 'mp4' | 'hls' | 'dash' | undefined;
              let directProxyEndpoint: '/api/proxy/hls' | '/api/proxy/mpd' | '/api/proxy/stream' =
                '/api/proxy/stream';

              if (isDirectHttp) {
                if (lowerUrl.includes('.m3u8')) {
                  streamFormat = 'hls';
                  directProxyEndpoint = '/api/proxy/hls';
                } else if (lowerUrl.includes('.mpd')) {
                  streamFormat = 'dash';
                  directProxyEndpoint = '/api/proxy/mpd';
                } else {
                  streamFormat = 'mp4';
                  directProxyEndpoint = '/api/proxy/stream';
                }
              }

              return {
                addonId: addon.id,
                addonName: addon.name,
                title: rawTitle,
                name,
                quality,
                kind,
                url: streamUrl,
                playbackUrl: isDirectHttp
                  ? buildProxyUrl(directProxyEndpoint, streamUrl!, proxyHeaders)
                  : undefined,
                streamFormat,
                torrentStreamUrl,
                externalUrl,
                infoHash,
                magnetUri,
                fileIdx: parsedFileIdx,
                fileName,
                seeders,
                _playScore: isDirectHttp
                  ? directPlayabilityScore(streamFormat, combinedText, streamUrl!)
                  : 0,
              };
            })
            .filter((s): s is NonNullable<typeof s> => Boolean(s && (s.url || s.externalUrl || s.infoHash)))
            .sort((a, b) => {
              const kindOrder = (k: 'direct' | 'embed' | 'torrent') =>
                k === 'direct' ? 0 : k === 'embed' ? 1 : 2;
              const ko = kindOrder(a.kind) - kindOrder(b.kind);
              if (ko !== 0) return ko;
              if (a.kind === 'torrent' && b.kind === 'torrent') {
                if (b.seeders !== a.seeders) return b.seeders - a.seeders;
                return qualityRank(b.quality) - qualityRank(a.quality);
              }
              if (a.kind === 'direct' && b.kind === 'direct') {
                if (b._playScore !== a._playScore) return b._playScore - a._playScore;
              }
              const qr = qualityRank(b.quality) - qualityRank(a.quality);
              if (qr !== 0) return qr;
              return b.seeders - a.seeders;
            })
            .map(({ _playScore: _ps, ...clean }) => clean);

          return { addonId: addon.id, addonName: addon.name, streams };
        } catch (err) {
          return {
            addonId: addon.id,
            addonName: addon.name,
            streams: [],
            error: (err as Error).message,
          };
        }
      })
    );

    res.json({ groups });
  });

  // 8. OpenSubtitles v3 + Plavio Subtitles (Prioritizes PT-PT & PT-BR first + smart matching by stream release hints)
  app.get('/api/nuvio/subtitles', async (req: Request, res: Response) => {
    const type = req.query.type === 'series' ? 'series' : 'movie';
    const id = String(req.query.id || '').trim();
    const streamHint = String(req.query.hint || '').toLowerCase();
    if (!id) {
      res.json({ subtitles: [] });
      return;
    }
    try {
      const [osRes, plavioRes] = await Promise.allSettled([
        fetchJson<{ subtitles?: Array<Record<string, unknown>> }>(
          `${OPENSUBTITLES_BASE}/subtitles/${type}/${encodeURIComponent(id)}.json`,
          {},
          9000
        ),
        fetchJson<{ subtitles?: Array<Record<string, unknown>> }>(
          `${PLAVIO_BASE}/subtitles/${type}/${encodeURIComponent(id)}.json`,
          {},
          6000
        ),
      ]);

      const rawSubs = [
        ...(osRes.status === 'fulfilled' ? osRes.value.subtitles || [] : []),
        ...(plavioRes.status === 'fulfilled' ? plavioRes.value.subtitles || [] : []),
      ];

      const normalizeSubtitleLanguage = (raw: string) => {
        const value = raw.trim().toLowerCase().replace(/_/g, '-');
        if (['por', 'pt', 'pt-pt', 'ptpt', 'portuguese'].includes(value)) return 'por';
        if (['pob', 'pb', 'pt-br', 'ptbr', 'portuguese-brazilian'].includes(value)) return 'pob';
        if (['eng', 'en'].includes(value)) return 'eng';
        if (['spa', 'es'].includes(value)) return 'spa';
        if (['fre', 'fr'].includes(value)) return 'fre';
        return value || 'und';
      };
      const langMap: Record<string, string> = {
        por: 'Português (PT-PT)',
        pob: 'Português (PT-BR)',
        eng: 'Inglês',
        spa: 'Espanhol',
        fre: 'Francês',
      };
      const priorityLang = (lang: string) => {
        if (lang === 'por') return 1000;
        if (lang === 'pob') return 850;
        if (lang === 'eng') return 250;
        if (lang === 'spa') return 120;
        return 0;
      };

      const hintTokens = Array.from(
        new Set(
          streamHint
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length >= 2)
        )
      );

      const seenUrls = new Set<string>();
      const subtitles = rawSubs
        .map((s) => {
          const lang = normalizeSubtitleLanguage(String(s.lang || 'und'));
          const subUrl = String(s.url || '');
          const fileName = String(
            s.subtitleFileName || s.SubFileName || s.movieReleaseName || s.MovieReleaseName || `Legenda (${lang})`
          );
          const releaseName = String(s.movieReleaseName || s.MovieReleaseName || fileName);
          let matchScore = priorityLang(lang);
          if (hintTokens.length > 0) {
            const subText = `${fileName} ${releaseName}`.toLowerCase();
            for (const tok of hintTokens) {
              if (subText.includes(tok)) {
                matchScore += tok.length >= 4 ? 45 : 20;
              }
            }
          }
          return {
            id: String(s.id || subUrl),
            lang,
            langLabel: langMap[lang] || lang.toUpperCase(),
            url: subUrl,
            vttUrl: `/api/subtitles/vtt?url=${encodeURIComponent(subUrl)}`,
            fileName,
            releaseName,
            matchScore,
          };
        })
        .filter((s) => {
          if (!isSafeHttpUrl(s.url) || seenUrls.has(s.url)) return false;
          seenUrls.add(s.url);
          return true;
        })
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, 32);

      res.json({ subtitles });
    } catch {
      res.json({ subtitles: [] });
    }
  });

  app.get('/api/subtitles/vtt', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '');
    const parsed = isSafeHttpUrl(rawUrl);
    if (!parsed) {
      res.status(400).send('URL inválida');
      return;
    }
    try {
      const upstream = await fetch(parsed.toString(), {
        headers: { 'User-Agent': DEFAULT_UA },
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).send('Erro ao obter legenda');
        return;
      }
      const text = await upstream.text();
      const vtt = text.trimStart().startsWith('WEBVTT') ? text : convertSrtToVtt(text);
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(vtt);
    } catch (err) {
      res.status(502).send(`Erro legenda: ${(err as Error).message}`);
    }
  });

  // 9. Validate Custom Stremio / Nuvio Addon
  app.post('/api/nuvio/validate-addon', async (req: Request, res: Response) => {
    const raw = String(req.body?.url || '').trim();
    const manifestUrl = raw.endsWith('/manifest.json')
      ? raw
      : `${raw.replace(/\/$/, '')}/manifest.json`;
    const parsed = isSafeHttpUrl(manifestUrl);
    if (!parsed) {
      res.status(400).json({ error: 'Endereço HTTPS inválido.' });
      return;
    }
    try {
      const manifest = await fetchJson<{
        id?: string;
        name?: string;
        description?: string;
        types?: string[];
        resources?: Array<string | { name: string }>;
      }>(manifestUrl, {}, 9000);
      if (!manifest.id || !manifest.name) {
        res.status(400).json({ error: 'Manifest Stremio inválido.' });
        return;
      }
      const resources = (manifest.resources || []).map((r) =>
        typeof r === 'string' ? r : r.name
      );
      res.json({
        addon: {
          id: `custom_${manifest.id}`,
          name: manifest.name,
          description: manifest.description || 'Addon Stremio / Nuvio personalizado.',
          endpoint: manifestUrl.replace(/\/manifest\.json$/, ''),
          enabled: true,
          locked: false,
          types: manifest.types || ['movie', 'series'],
          resources,
        },
      });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // 10. Debrid Resolution (Real-Debrid / TorBox)
  app.post('/api/nuvio/debrid-resolve', async (req: Request, res: Response) => {
    const provider = String(req.body?.provider || '');
    const token = String(req.body?.token || '').trim();
    const magnet = String(req.body?.magnet || '').trim();
    if (!token || !magnet) {
      res.status(400).json({ error: 'Token Debrid ou Magnet em falta.' });
      return;
    }

    try {
      if (provider === 'realdebrid') {
        const addResp = await fetch('https://api.real-debrid.com/rest/1.0/torrents/addMagnet', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ magnet }),
          signal: AbortSignal.timeout(10000),
        });
        const addData = (await addResp.json()) as { id?: string; error?: string };
        if (!addResp.ok || !addData.id) {
          res.status(400).json({ error: addData.error || 'Falha Real-Debrid.' });
          return;
        }
        await fetch(`https://api.real-debrid.com/rest/1.0/torrents/selectFiles/${addData.id}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ files: 'all' }),
          signal: AbortSignal.timeout(10000),
        });
        const infoResp = await fetch(
          `https://api.real-debrid.com/rest/1.0/torrents/info/${addData.id}`,
          { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) }
        );
        const infoData = (await infoResp.json()) as { links?: string[] };
        const link = infoData.links?.[0];
        if (!link) {
          res.status(409).json({ error: 'Torrent ainda não em cache no Real-Debrid.' });
          return;
        }
        const unrestrictResp = await fetch(
          'https://api.real-debrid.com/rest/1.0/unrestrict/link',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ link }),
            signal: AbortSignal.timeout(10000),
          }
        );
        const unrestrict = (await unrestrictResp.json()) as { download?: string };
        if (!unrestrict.download) {
          res.status(502).json({ error: 'Real-Debrid não devolveu URL direto.' });
          return;
        }
        res.json({
          directUrl: unrestrict.download,
          playbackUrl: buildProxyUrl('/api/proxy/stream', unrestrict.download),
        });
        return;
      }

      if (provider === 'torbox') {
        const createResp = await fetch('https://api.torbox.app/v1/api/torrents/createtorrent', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ magnet }),
          signal: AbortSignal.timeout(10000),
        });
        const created = (await createResp.json()) as {
          data?: { torrent_id?: number };
          detail?: string;
        };
        const torrentId = created.data?.torrent_id;
        if (!createResp.ok || !torrentId) {
          res.status(400).json({ error: created.detail || 'Falha TorBox.' });
          return;
        }
        const listResp = await fetch(
          `https://api.torbox.app/v1/api/torrents/mylist?id=${torrentId}`,
          { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) }
        );
        const listData = (await listResp.json()) as {
          data?: { files?: Array<{ id: number; size: number }> };
        };
        const files = (listData.data?.files || []).sort((a, b) => b.size - a.size);
        const fileId = files[0]?.id ?? 0;
        const dlResp = await fetch(
          `https://api.torbox.app/v1/api/torrents/requestdl?token=${encodeURIComponent(token)}&torrent_id=${torrentId}&file_id=${fileId}`,
          { signal: AbortSignal.timeout(10000) }
        );
        const dlData = (await dlResp.json()) as { data?: string; detail?: string };
        if (!dlData.data) {
          res.status(409).json({ error: dlData.detail || 'Torrent não em cache no TorBox.' });
          return;
        }
        res.json({
          directUrl: dlData.data,
          playbackUrl: buildProxyUrl('/api/proxy/stream', dlData.data),
        });
        return;
      }
      res.status(400).json({ error: 'Fornecedor Debrid não suportado.' });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // 11. YumaPlayer Spotify / YouTube Music International Discovery (Top Global, New Releases, Trending + Balanced Genres)
  app.get('/api/music/discover', async (_req: Request, res: Response) => {
    const cached = getCached<unknown>('music:discover:intl:v5');
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const [
        popPlaylistsRes,
        rockPlaylistsRes,
        hiphopPlaylistsRes,
        dancePlaylistsRes,
        chillPlaylistsRes,
        artistsRes,
        albumsRes,
        ytmGlobalChartRes,
        ytmReleasedRes,
        appleUsMostPlayedRes,
        appleGbMostPlayedRes,
        deezerChartRes,
      ] = await Promise.allSettled([
        ytmRequest('search', {
          query: 'Pop Hits Today Biggest Hits Playlist',
          params: 'EgeKAQQoADgBagwQAxAEEAkQChAFEBU%3D',
        }),
        ytmRequest('search', {
          query: 'Rock Anthems Classic Rock Hits Playlist',
          params: 'EgeKAQQoADgBagwQAxAEEAkQChAFEBU%3D',
        }),
        ytmRequest('search', {
          query: 'Hip Hop Rap R&B Global Hits Playlist',
          params: 'EgeKAQQoADgBagwQAxAEEAkQChAFEBU%3D',
        }),
        ytmRequest('search', {
          query: 'Dance Electronic Workout Club Hits Playlist',
          params: 'EgeKAQQoADgBagwQAxAEEAkQChAFEBU%3D',
        }),
        ytmRequest('search', {
          query: 'Chill Acoustic Lo-Fi Late Night Vibes Playlist',
          params: 'EgeKAQQoADgBagwQAxAEEAkQChAFEBU%3D',
        }),
        ytmRequest('search', {
          query: 'The Weeknd Dua Lipa Coldplay Taylor Swift Billie Eilish',
          params: 'EgWKAQIgAWoMEAMQBBAJEAoQBRAV',
        }),
        ytmRequest('search', {
          query: 'Top International Albums Hits',
          params: 'EgWKAQIYAWoMEAMQBBAJEAoQBRAV',
        }),
        ytmRequest('browse', {
          browseId: 'VLPL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
        }),
        ytmRequest('browse', {
          browseId: 'VLRDCLAK5uy_n4JlAuNLjhr4Sz8BQVS9IfeQiiKnx2_bc',
        }),
        fetch('https://rss.applemarketingtools.com/api/v2/us/music/most-played/40/songs.json', {
          signal: AbortSignal.timeout(5500),
        }).then((r) => (r.ok ? r.json() : null)),
        fetch('https://rss.applemarketingtools.com/api/v2/gb/music/most-played/30/songs.json', {
          signal: AbortSignal.timeout(5500),
        }).then((r) => (r.ok ? r.json() : null)),
        fetch('https://api.deezer.com/chart/0/tracks?limit=25', {
          signal: AbortSignal.timeout(5500),
        }).then((r) => (r.ok ? r.json() : null)),
      ]);

      const ytmGlobalHeader =
        ytmGlobalChartRes.status === 'fulfilled' ? extractYtmHeaderMeta(ytmGlobalChartRes.value) : null;
      const ytmReleasedHeader =
        ytmReleasedRes.status === 'fulfilled' ? extractYtmHeaderMeta(ytmReleasedRes.value) : null;

      const editorialPlaylists: Array<{
        id: string;
        browseId: string;
        title: string;
        subtitle: string;
        artworkUrl: string;
        tag?: string;
      }> = [];

      if (ytmGlobalHeader) {
        editorialPlaylists.push({
          id: 'VLPL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
          browseId: 'VLPL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
          title: 'Top 100 Songs Global',
          subtitle: 'As músicas mais ouvidas no mundo agora',
          artworkUrl:
            ytmGlobalHeader.artworkUrl ||
            (await fetchItunesCover('Top Global Hits', '', 'album', '')),
          tag: 'Top Global',
        });
      }

      if (ytmReleasedHeader) {
        editorialPlaylists.push({
          id: 'VLRDCLAK5uy_n4JlAuNLjhr4Sz8BQVS9IfeQiiKnx2_bc',
          browseId: 'VLRDCLAK5uy_n4JlAuNLjhr4Sz8BQVS9IfeQiiKnx2_bc',
          title: 'Novos Lançamentos · RELEASED',
          subtitle: 'Estreias da semana selecionadas no YouTube Music',
          artworkUrl:
            ytmReleasedHeader.artworkUrl ||
            (await fetchItunesCover('New Music Friday', '', 'album', '')),
          tag: 'New Releases',
        });
      }

      editorialPlaylists.push({
        id: 'VLPL4fGSI1pDJn5kI81J1fYWK5eZRl1zJ5kM',
        browseId: 'VLPL4fGSI1pDJn5kI81J1fYWK5eZRl1zJ5kM',
        title: 'Top Global · Músicas do Momento',
        subtitle: 'Os maiores sucessos e virais internacionais',
        artworkUrl: await fetchItunesCover('Blinding Lights', 'The Weeknd', 'song', ''),
        tag: 'Momento',
      });

      // Balance playlists across ALL 5 genres so Pop, Hip-Hop, Rock, Dance & Chill are always populated
      const playlistsMap = new Map<
        string,
        { id: string; browseId: string; title: string; subtitle: string; artworkUrl: string; tag?: string }
      >();
      for (const pl of editorialPlaylists) {
        playlistsMap.set(pl.browseId, pl);
      }
      const taggedGroups: Array<{ res: PromiseSettledResult<unknown>; tag: string }> = [
        { res: popPlaylistsRes, tag: 'Pop & Hits' },
        { res: hiphopPlaylistsRes, tag: 'Hip-Hop & R&B' },
        { res: rockPlaylistsRes, tag: 'Rock' },
        { res: dancePlaylistsRes, tag: 'Dance & Energia' },
        { res: chillPlaylistsRes, tag: 'Chill & Acoustic' },
      ];
      const byTag: Record<string, Array<{ id: string; browseId: string; title: string; subtitle: string; artworkUrl: string; tag?: string }>> = {};
      for (const { res: r, tag } of taggedGroups) {
        byTag[tag] = [];
        if (r.status === 'fulfilled') {
          for (const pl of extractYtmItems(r.value).playlists) {
            if (!playlistsMap.has(pl.browseId) && byTag[tag].length < 5) {
              const tagged = { ...pl, tag };
              playlistsMap.set(pl.browseId, tagged);
              byTag[tag].push(tagged);
            }
          }
        }
      }
      // Interleave genres fairly so editorial & every tag appear cleanly
      const balancedGenrePlaylists: Array<{ id: string; browseId: string; title: string; subtitle: string; artworkUrl: string; tag?: string }> = [];
      for (let round = 0; round < 5; round++) {
        for (const { tag } of taggedGroups) {
          const item = byTag[tag]?.[round];
          if (item) balancedGenrePlaylists.push(item);
        }
      }

      const rawArtists =
        artistsRes.status === 'fulfilled' ? extractYtmItems(artistsRes.value).artists.slice(0, 14) : [];
      const rawAlbums =
        albumsRes.status === 'fulfilled' ? extractYtmItems(albumsRes.value).albums.slice(0, 14) : [];

      type DiscoverTrack = {
        id: string;
        videoId: string;
        title: string;
        artist: string;
        album: string;
        artworkUrl: string;
        durationSec: number;
        source: 'youtube-music';
        releaseDate?: string;
      };

      const parseAppleFeed = (resVal: PromiseSettledResult<any>): DiscoverTrack[] => {
        const list: DiscoverTrack[] = [];
        if (resVal.status === 'fulfilled' && resVal.value?.feed?.results) {
          const results = resVal.value.feed.results as Array<{
            id?: string;
            name?: string;
            artistName?: string;
            artworkUrl100?: string;
            releaseDate?: string;
          }>;
          for (const item of results) {
            if (!item.name || !item.artistName) continue;
            const art = item.artworkUrl100
              ? item.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.')
              : '';
            list.push({
              id: `apple-${item.id || `${item.name}-${item.artistName}`}`,
              videoId: '',
              title: item.name,
              artist: item.artistName,
              album: '',
              artworkUrl: art,
              durationSec: 0,
              source: 'youtube-music',
              releaseDate: item.releaseDate || '',
            });
          }
        }
        return list;
      };

      const appleUsRaw = parseAppleFeed(appleUsMostPlayedRes);
      const appleGbRaw = parseAppleFeed(appleGbMostPlayedRes);

      const dzRaw: DiscoverTrack[] = [];
      if (deezerChartRes.status === 'fulfilled' && deezerChartRes.value?.data) {
        const rows = deezerChartRes.value.data as Array<{
          id?: number;
          title?: string;
          duration?: number;
          artist?: { name?: string };
          album?: { title?: string; cover_big?: string; cover_xl?: string };
        }>;
        for (const row of rows) {
          if (!row.title || !row.artist?.name) continue;
          dzRaw.push({
            id: `chart-${row.id || row.title}`,
            videoId: '',
            title: row.title,
            artist: row.artist.name,
            album: row.album?.title || '',
            artworkUrl: row.album?.cover_xl || row.album?.cover_big || '',
            durationSec: row.duration || 0,
            source: 'youtube-music',
          });
        }
      }

      const ytmGlobalTracks =
        ytmGlobalChartRes.status === 'fulfilled' ? extractYtmTracks(ytmGlobalChartRes.value, 25) : [];
      const ytmReleasedTracks =
        ytmReleasedRes.status === 'fulfilled' ? extractYtmTracks(ytmReleasedRes.value, 25) : [];

      const primaryArtistKey = (artist: string) => {
        const base = artist.split(/,|&|\bfeat\.?\b|\bft\.?\b|\sx\s/i)[0] || artist;
        return normalizeStr(base);
      };

      const diversifyTracks = (list: DiscoverTrack[], maxPerArtist: number, maxTotal: number) => {
        const seenTrack = new Set<string>();
        const artistCount = new Map<string, number>();
        const out: DiscoverTrack[] = [];
        for (const t of list) {
          const key = `${normalizeStr(t.title)}::${primaryArtistKey(t.artist)}`;
          if (seenTrack.has(key)) continue;
          const aKey = primaryArtistKey(t.artist);
          const count = artistCount.get(aKey) || 0;
          if (count >= maxPerArtist) continue;
          seenTrack.add(key);
          artistCount.set(aKey, count + 1);
          out.push(t);
          if (out.length >= maxTotal) break;
        }
        return out;
      };

      const appleMixedRecent = [...appleGbRaw, ...appleUsRaw].sort((a, b) =>
        (b.releaseDate || '').localeCompare(a.releaseDate || '')
      );

      // Interleave YTM RELEASED + Apple newest drops + Deezer Chart with STRICT 1 track per artist!
      const newReleasePool: DiscoverTrack[] = [];
      const maxPoolLen = Math.max(ytmReleasedTracks.length, appleMixedRecent.length, dzRaw.length);
      for (let i = 0; i < maxPoolLen; i++) {
        if (ytmReleasedTracks[i]) newReleasePool.push(ytmReleasedTracks[i]);
        if (appleMixedRecent[i]) newReleasePool.push(appleMixedRecent[i]);
        if (dzRaw[i]) newReleasePool.push(dzRaw[i]);
      }

      const rawTrending = diversifyTracks([...appleUsRaw, ...appleGbRaw, ...ytmGlobalTracks], 1, 14);
      const rawTopGlobal = diversifyTracks([...ytmGlobalTracks, ...dzRaw, ...appleUsRaw], 1, 16);
      const rawNewReleases = diversifyTracks(newReleasePool, 1, 16);

      const enrichTrackCovers = async (list: DiscoverTrack[]) =>
        Promise.all(
          list.map(async ({ releaseDate: _rd, ...tr }) => ({
            ...tr,
            artworkUrl: await fetchItunesCover(tr.title, tr.artist, 'song', tr.artworkUrl),
          }))
        );

      const [artists, albums, trendingTracks, topGlobalTracks, newReleaseTracks] = await Promise.all([
        Promise.all(
          rawArtists.map(async (art) => ({
            ...art,
            artworkUrl: art.artworkUrl || (await fetchDeezerCover(art.name, '', 'artist')),
          }))
        ),
        Promise.all(
          rawAlbums.map(async (al) => ({
            ...al,
            artworkUrl: await fetchItunesCover(al.title, al.artist, 'album', al.artworkUrl),
          }))
        ),
        enrichTrackCovers(rawTrending),
        enrichTrackCovers(rawTopGlobal),
        enrichTrackCovers(rawNewReleases),
      ]);

      const allPlaylists = [...editorialPlaylists, ...balancedGenrePlaylists];
      const fullEditorial = [
        ...editorialPlaylists,
        balancedGenrePlaylists.find((p) => p.tag === 'Pop & Hits'),
        balancedGenrePlaylists.find((p) => p.tag === 'Hip-Hop & R&B'),
        balancedGenrePlaylists.find((p) => p.tag === 'Rock'),
        balancedGenrePlaylists.find((p) => p.tag === 'Dance & Energia'),
        balancedGenrePlaylists.find((p) => p.tag === 'Chill & Acoustic'),
      ].filter(Boolean) as typeof allPlaylists;

      const payload = {
        editorialPlaylists: fullEditorial.slice(0, 10),
        playlists: allPlaylists.slice(0, 30),
        artists,
        albums,
        trendingTracks,
        topGlobalTracks,
        newReleaseTracks,
        topTracks: trendingTracks.length > 0 ? trendingTracks : topGlobalTracks,
      };
      setCached('music:discover:intl:v5', payload, 25 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // 12. YouTube Music Search (Tracks, Playlists, Artists, Albums + iTunes/Deezer Covers)
  app.get('/api/music/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ tracks: [], playlists: [], artists: [], albums: [] });
      return;
    }

    try {
      const [tracksRes, playlistsRes, artistsRes, albumsRes] = await Promise.allSettled([
        ytmRequest('search', { query: q, params: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV' }),
        ytmRequest('search', { query: q, params: 'EgeKAQQoADgBagwQAxAEEAkQChAFEBU%3D' }),
        ytmRequest('search', { query: q, params: 'EgWKAQIgAWoMEAMQBBAJEAoQBRAV' }),
        ytmRequest('search', { query: q, params: 'EgWKAQIYAWoMEAMQBBAJEAoQBRAV' }),
      ]);

      const rawTracks = tracksRes.status === 'fulfilled' ? extractYtmTracks(tracksRes.value, 24) : [];
      const rawAlbums =
        albumsRes.status === 'fulfilled' ? extractYtmItems(albumsRes.value).albums.slice(0, 12) : [];
      const rawArtists =
        artistsRes.status === 'fulfilled' ? extractYtmItems(artistsRes.value).artists.slice(0, 12) : [];

      const [tracks, albums, artists] = await Promise.all([
        Promise.all(
          rawTracks.map(async (tr) => ({
            ...tr,
            artworkUrl: await fetchItunesCover(tr.title, tr.artist, 'song', tr.artworkUrl),
          }))
        ),
        Promise.all(
          rawAlbums.map(async (al) => ({
            ...al,
            artworkUrl: await fetchItunesCover(al.title, al.artist, 'album', al.artworkUrl),
          }))
        ),
        Promise.all(
          rawArtists.map(async (art) => ({
            ...art,
            artworkUrl: art.artworkUrl || (await fetchDeezerCover(art.name, '', 'artist')),
          }))
        ),
      ]);

      res.json({
        tracks,
        playlists:
          playlistsRes.status === 'fulfilled'
            ? extractYtmItems(playlistsRes.value).playlists.slice(0, 12)
            : [],
        artists,
        albums,
      });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // 13. YouTube Music Browse (Playlists, Albums, Artists + Fast iTunes/Deezer Covers)
  app.get('/api/music/browse/:browseId', async (req: Request, res: Response) => {
    const rawId = String(req.params.browseId || '').trim();
    const queryArtist = sanitizeMusicArtist(String(req.query.artist || ''));
    const queryAlbumTitle = String(req.query.title || '').trim();
    const queryFallbackCover = String(req.query.fallbackCover || '').trim();

    if (!rawId) {
      res.status(400).json({ error: 'browseId em falta' });
      return;
    }
    const cacheKey = `ytm:browse:v5:${rawId}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      let data = await ytmRequest<Record<string, unknown>>('browse', { browseId: rawId });
      let rawTracks = extractYtmTracks(data, 60);
      let items = extractYtmItems(data);

      // Fallback if playlist ID arrived without VL prefix
      if (rawTracks.length === 0 && !rawId.startsWith('VL') && (rawId.startsWith('PL') || rawId.startsWith('RD') || rawId.startsWith('OLAK'))) {
        try {
          const vlData = await ytmRequest<Record<string, unknown>>('browse', { browseId: `VL${rawId}` });
          const vlTracks = extractYtmTracks(vlData, 60);
          if (vlTracks.length > 0) {
            data = vlData;
            rawTracks = vlTracks;
            items = extractYtmItems(vlData);
          }
        } catch {
          // ignore
        }
      }

      const headerMeta = extractYtmHeaderMeta(data);

      const resolvedArtist = sanitizeMusicArtist(headerMeta.artist) || queryArtist;
      const resolvedAlbumTitle = headerMeta.title || queryAlbumTitle;
      const isAlbumPage = rawId.startsWith('MPREb');
      const albumFallbackCover = await (isAlbumPage && resolvedAlbumTitle
        ? fetchItunesCover(
            resolvedAlbumTitle,
            resolvedArtist,
            'album',
            headerMeta.artworkUrl || queryFallbackCover
          )
        : Promise.resolve(headerMeta.artworkUrl || queryFallbackCover));

      // Enrich top 25 tracks in parallel for instant playlist load; keep high-res YTM artwork for the rest
      const headTracks = await Promise.all(
        rawTracks.slice(0, 25).map(async (tr) => {
          const trackArtist = sanitizeMusicArtist(tr.artist) || resolvedArtist;
          const lookupCover = await fetchItunesCover(
            tr.title,
            trackArtist,
            'song',
            tr.artworkUrl || albumFallbackCover
          );
          return {
            ...tr,
            artist: trackArtist || tr.artist,
            album: tr.album || (isAlbumPage ? resolvedAlbumTitle : ''),
            artworkUrl: lookupCover || albumFallbackCover || tr.artworkUrl,
          };
        })
      );
      const tailTracks = rawTracks.slice(25).map((tr) => ({
        ...tr,
        artist: sanitizeMusicArtist(tr.artist) || resolvedArtist || tr.artist,
        album: tr.album || (isAlbumPage ? resolvedAlbumTitle : ''),
        artworkUrl: tr.artworkUrl || albumFallbackCover,
      }));
      const enrichedTracks = [...headTracks, ...tailTracks];

      const enrichedAlbums = await Promise.all(
        items.albums.slice(0, 16).map(async (al) => {
          const alArtist = sanitizeMusicArtist(al.artist) || resolvedArtist;
          return {
            ...al,
            artist: alArtist || al.artist,
            artworkUrl:
              (await fetchItunesCover(al.title, alArtist, 'album', al.artworkUrl)) ||
              albumFallbackCover,
          };
        })
      );

      const payload = {
        tracks: enrichedTracks,
        albums: enrichedAlbums,
        playlists: items.playlists,
        resolvedArtwork: albumFallbackCover,
      };
      setCached(cacheKey, payload, 20 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // 13b. iTunes + Deezer Cover Lookup
  app.get('/api/music/artwork', async (req: Request, res: Response) => {
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const kind = req.query.kind === 'album' ? 'album' : 'song';
    const artworkUrl = await fetchItunesCover(title, artist, kind, '');
    res.json({ artworkUrl });
  });

  // 14. YumaPlayer Full Song Playback Resolver (Innertube direct audio + full YouTube Music Player)
  app.get('/api/music/stream', async (req: Request, res: Response) => {
    let videoId = String(req.query.videoId || '').trim();
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();

    try {
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) && title) {
        const found = await ytmRequest('search', {
          query: `${title} ${artist}`.trim(),
          params: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
        });
        const tracks = extractYtmTracks(found, 1);
        if (tracks[0]?.videoId) videoId = tracks[0].videoId;
      }

      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        res.status(404).json({ error: 'Música não encontrada no YouTube Music.' });
        return;
      }

      const resolved = await resolveYouTubeAudioStream(videoId);
      if (resolved) {
        res.json({
          streamUrl: buildProxyUrl('/api/proxy/stream', resolved.url),
          youtubeVideoId: videoId,
          codec: resolved.codec,
          bitrate: resolved.bitrate,
          fullTrack: true,
          engine: 'Yuma Audio Engine (Innertube)',
        });
        return;
      }

      // Full-length YouTube Music playback via browser YT Player API (no 30s limits)
      res.json({
        streamUrl: '',
        youtubeVideoId: videoId,
        codec: 'YouTube Music',
        bitrate: 256,
        fullTrack: true,
        engine: 'Yuma YouTube Music Player',
      });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  // 15. LRCLIB Synced Lyrics
  app.get('/api/music/lyrics', async (req: Request, res: Response) => {
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const album = String(req.query.album || '').trim();
    const duration = Number(req.query.duration || 0);
    if (!title || !artist) {
      res.json({ found: false, synced: [], plain: '' });
      return;
    }

    const cacheKey = `lyrics:${normalizeStr(artist)}:${normalizeStr(title)}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const params = new URLSearchParams({ track_name: title, artist_name: artist });
      if (album) params.set('album_name', album);
      if (duration > 0) params.set('duration', String(Math.round(duration)));

      let match: {
        syncedLyrics?: string;
        plainLyrics?: string;
        trackName?: string;
        artistName?: string;
      } | null = null;
      try {
        match = await fetchJson(`https://lrclib.net/api/get?${params.toString()}`, {}, 6000);
      } catch {
        const list = await fetchJson<
          Array<{
            syncedLyrics?: string;
            plainLyrics?: string;
            trackName?: string;
            artistName?: string;
          }>
        >(`https://lrclib.net/api/search?q=${encodeURIComponent(`${title} ${artist}`)}`, {}, 6000);
        match = list.find((item) => item.syncedLyrics || item.plainLyrics) || list[0] || null;
      }

      if (!match || (!match.syncedLyrics && !match.plainLyrics)) {
        res.json({ found: false, synced: [], plain: '' });
        return;
      }
      const payload = {
        found: true,
        synced: match.syncedLyrics ? parseLrc(match.syncedLyrics) : [],
        plain: match.plainLyrics || '',
        trackName: match.trackName,
        artistName: match.artistName,
      };
      setCached(cacheKey, payload, 60 * 60 * 1000);
      res.json(payload);
    } catch {
      res.json({ found: false, synced: [], plain: '' });
    }
  });

  // 16. Built-in Pure-JS Torrent Streaming Engine for Torrentio (HTTP 206 Range Video)
  const tsTempDir = path.join(os.tmpdir(), 'kmplay-ts');
  fs.mkdirSync(tsTempDir, { recursive: true });
  const activeEngines = new Map<string, { engine: TorrentStreamEngine; ready: boolean; lastUsed: number }>();

  const getTorrentReady = (magnet: string) =>
    new Promise<TorrentStreamEngine>((resolve, reject) => {
      const hashMatch = magnet.match(/btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/i);
      const key = (hashMatch ? hashMatch[1] : magnet).toLowerCase();
      const existing = activeEngines.get(key);
      if (existing) {
        existing.lastUsed = Date.now();
        if (existing.ready) {
          resolve(existing.engine);
          return;
        }
        const timer = setTimeout(() => reject(new Error('Timeout a obter metadados Torrent.')), 18000);
        existing.engine.once('ready', () => {
          clearTimeout(timer);
          resolve(existing.engine);
        });
        return;
      }

      // Evict oldest engines if >= 3 active to preserve container space
      if (activeEngines.size >= 3) {
        let oldestKey: string | null = null;
        let oldestTime = Infinity;
        for (const [k, v] of activeEngines.entries()) {
          if (v.lastUsed < oldestTime) {
            oldestTime = v.lastUsed;
            oldestKey = k;
          }
        }
        if (oldestKey) {
          const old = activeEngines.get(oldestKey);
          activeEngines.delete(oldestKey);
          old?.engine.destroy();
        }
      }

      const engine = torrentStream(magnet, {
        path: path.join(tsTempDir, key.slice(0, 16)),
        connections: 60,
        uploads: 4,
        dht: true,
        tracker: true,
        trackers: [
          'udp://tracker.opentrackr.org:1337/announce',
          'udp://open.stealth.si:80/announce',
          'udp://tracker.torrent.eu.org:451/announce',
          'http://tracker.opentrackr.org:1337/announce',
        ],
      });
      const record = { engine, ready: false, lastUsed: Date.now() };
      activeEngines.set(key, record);

      const timer = setTimeout(() => {
        if (!record.ready) {
          activeEngines.delete(key);
          engine.destroy();
          reject(new Error('Sem peers suficientes para iniciar este torrent rapidamente.'));
        }
      }, 20000);

      engine.once('ready', () => {
        clearTimeout(timer);
        record.ready = true;
        resolve(engine);
      });
      engine.on('error', (err: unknown) => {
        if (!record.ready) {
          clearTimeout(timer);
          activeEngines.delete(key);
          engine.destroy();
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    });

  app.get('/api/torrent/stream', async (req: Request, res: Response) => {
    const magnet = String(req.query.magnet || '').trim();
    const fileIdxParam = req.query.fileIdx !== undefined ? Number(req.query.fileIdx) : undefined;
    if (!magnet.startsWith('magnet:')) {
      res.status(400).send('Link magnet inválido.');
      return;
    }

    try {
      const engine = await getTorrentReady(magnet);
      const videoRegex = /\.(mp4|mkv|webm|mov|m4v|avi)$/i;
      let targetFile: TorrentStreamFile | undefined =
        fileIdxParam !== undefined && Number.isInteger(fileIdxParam) && engine.files[fileIdxParam]
          ? engine.files[fileIdxParam]
          : undefined;

      if (!targetFile) {
        const videoFiles = engine.files
          .filter((f: TorrentStreamFile) => videoRegex.test(f.name))
          .sort((a: TorrentStreamFile, b: TorrentStreamFile) => b.length - a.length);
        targetFile =
          videoFiles[0] ||
          [...engine.files].sort((a: TorrentStreamFile, b: TorrentStreamFile) => b.length - a.length)[0];
      }

      if (!targetFile) {
        res.status(404).send('Ficheiro de vídeo não encontrado no torrent.');
        return;
      }

      targetFile.select();
      const total = targetFile.length;
      const lowerName = targetFile.name.toLowerCase();
      const mimeType = lowerName.endsWith('.webm')
        ? 'video/webm'
        : lowerName.endsWith('.mkv')
          ? 'video/x-matroska'
          : 'video/mp4';

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Access-Control-Allow-Origin', '*');

      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        const start = match ? Math.min(Number(match[1]), total - 1) : 0;
        const end =
          match && match[2]
            ? Math.min(Number(match[2]), total - 1)
            : Math.min(start + 4 * 1024 * 1024, total - 1);
        const chunkSize = end - start + 1;

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(chunkSize));

        const stream = targetFile.createReadStream({ start, end });
        req.on('close', () => {
          stream.destroy();
        });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        stream.pipe(res);
      } else {
        res.status(200);
        res.setHeader('Content-Length', String(total));
        const stream = targetFile.createReadStream();
        req.on('close', () => {
          stream.destroy();
        });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        stream.pipe(res);
      }
    } catch (err) {
      if (!res.headersSent) {
        res.status(504).send(`Erro streaming Torrentio: ${(err as Error).message}`);
      }
    }
  });

  app.get('/api/torrent/status', (req: Request, res: Response) => {
    const magnet = String(req.query.magnet || '').trim();
    const hashMatch = magnet.match(/btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/i);
    const key = (hashMatch ? hashMatch[1] : magnet).toLowerCase();
    const rec = activeEngines.get(key);
    if (!rec) {
      res.json({ active: false, ready: false, peers: 0, downloadSpeedKb: 0, downloadedMb: 0 });
      return;
    }
    const peers = rec.engine.swarm?.wires?.length ?? 0;
    const speedBps = rec.engine.swarm?.downloadSpeed?.() ?? 0;
    const downloadedBytes = rec.engine.swarm?.downloaded ?? 0;
    res.json({
      active: true,
      ready: rec.ready,
      peers,
      downloadSpeedKb: Math.round(speedBps / 1024),
      downloadedMb: Number((downloadedBytes / (1024 * 1024)).toFixed(1)),
      fileName: rec.engine.files?.[0]?.name || '',
    });
  });

  app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
    const prodPath = path.resolve(process.cwd(), 'dist', 'manifest.webmanifest');
    const pubPath = path.resolve(process.cwd(), 'public', 'manifest.webmanifest');
    const filePath = fs.existsSync(pubPath) ? pubPath : prodPath;
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'manifest not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.sendFile(filePath);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', app: 'KM Play', timestamp: Date.now() });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KM Play server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
