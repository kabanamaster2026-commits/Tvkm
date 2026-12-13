import type { SubtitleTrack } from '../types/media';

const SOURCE_TAGS = [
  'web-dl',
  'webdl',
  'webrip',
  'web',
  'bluray',
  'blu-ray',
  'bdrip',
  'brrip',
  'remux',
  'hdrip',
  'hdtv',
  'dvdrip',
];

const QUALITY_TAGS = ['1080p', '720p', '480p'];
const CODEC_TAGS = ['x265', 'h265', 'hevc', 'x264', 'h264', 'av1'];
const SERVICE_TAGS = ['nf', 'netflix', 'amzn', 'amazon', 'atvp', 'dsnp', 'hmax', 'hbo', 'pcok'];

function extractGroupTag(text: string): string | null {
  const m = text.match(/-([A-Za-z0-9]{2,14})(?:\.[a-z0-9]{2,4})?$/i);
  return m ? m[1].toLowerCase() : null;
}

function tokenizeRelease(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((tok) => tok.length >= 3)
    )
  );
}

/**
 * Ranks subtitles for a specific video stream release string,
 * prioritizing PT-PT > PT-BR > EN while boosting matching release group, source, quality and codec.
 */
export function rankSubtitlesForStream(
  subtitles: SubtitleTrack[],
  streamHint?: string
): SubtitleTrack[] {
  if (!subtitles || subtitles.length === 0) return [];
  const hint = (streamHint || '').toLowerCase();
  const hintTokens = tokenizeRelease(hint);
  const hintGroup = extractGroupTag(streamHint || '');

  const scored = subtitles.map((sub, originalIndex) => {
    const langBase =
      sub.lang === 'por'
        ? 1000
        : sub.lang === 'pob'
          ? 850
          : sub.lang === 'eng'
            ? 250
            : sub.lang === 'spa'
              ? 120
              : 0;

    let score = langBase;
    if (hint) {
      const subText = `${sub.fileName || ''} ${sub.releaseName || ''}`.toLowerCase();
      const subGroup = extractGroupTag(sub.releaseName || sub.fileName || '');

      if (hintGroup && subGroup && hintGroup === subGroup) {
        score += 220;
      } else if (hintGroup && subText.includes(hintGroup)) {
        score += 140;
      }

      for (const src of SOURCE_TAGS) {
        if (hint.includes(src) && subText.includes(src)) {
          score += 110;
          break;
        }
      }

      for (const q of QUALITY_TAGS) {
        if (hint.includes(q) && subText.includes(q)) {
          score += 60;
          break;
        }
      }

      for (const c of CODEC_TAGS) {
        if (hint.includes(c) && subText.includes(c)) {
          score += 45;
          break;
        }
      }

      for (const svc of SERVICE_TAGS) {
        if (hint.includes(svc) && subText.includes(svc)) {
          score += 75;
          break;
        }
      }

      for (const tok of hintTokens) {
        if (subText.includes(tok)) {
          score += tok.length >= 5 ? 32 : 16;
        }
      }
    }

    return { sub: { ...sub, matchScore: score }, score, originalIndex };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.originalIndex - b.originalIndex;
  });

  return scored.map((entry) => entry.sub);
}
