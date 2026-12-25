import type { Channel, SourceId, StreamFormat } from '../types/tv';

const JUNK_EXT_REGEX = /\.(jpe?g|png|gif|webp|bmp|svg|ico)(?:[?#"]|$)/i;
const PLAYLIST_ENDPOINT_REGEX = /get\.php\?[^#\s]*type=m3u(?:_plus)?/i;
const STREAM_URL_EXTRACT_REGEX = /(https?:\/\/[^\s"'<>]+)$/i;

export function detectStreamFormat(url: string): StreamFormat {
  const lower = url.toLowerCase();
  if (lower.includes('/udp/') || lower.startsWith('udp://') || lower.startsWith('rtmp://') || lower.startsWith('rtsp://')) {
    return 'UDP';
  }
  if (lower.includes('.m3u8') || lower.includes('.m3u') || lower.includes('virtualdomain=')) {
    return 'HLS';
  }
  if (lower.includes('.ts') || /\/live\/[^/]+\/[^/]+\/\d+$/.test(lower)) {
    return 'TS';
  }
  if (lower.includes('.mp4') || lower.includes('.mkv')) {
    return 'MP4';
  }
  return 'OTHER';
}

export function normalizeCategory(rawGroup: string | undefined, channelName: string): string {
  const g = (rawGroup ?? '').trim();
  const upperGroup = g.toUpperCase();
  const upperName = channelName.toUpperCase();

  if (g) {
    if (upperGroup.includes('LOKAL') || upperGroup.includes('INDONESIA') || upperGroup === 'ID' || upperGroup.includes('NASIONAL')) {
      return 'TV Lokal';
    }
    if (upperGroup.includes('SPORT') || upperGroup.includes('OLAHRAGA') || upperGroup.includes('BOLA') || upperGroup.includes('SOCCER')) {
      return 'Olahraga';
    }
    if (upperGroup.includes('MOVIE') || upperGroup.includes('FILM') || upperGroup.includes('CINEMA') || upperGroup.includes('BIOSKOP')) {
      return 'Film';
    }
    if (upperGroup.includes('KID') || upperGroup.includes('ANAK') || upperGroup.includes('CARTOON') || upperGroup.includes('ANIME')) {
      return 'Anak & Anime';
    }
    if (upperGroup.includes('NEWS') || upperGroup.includes('BERITA')) {
      return 'Berita';
    }
    if (upperGroup.includes('MUSIC') || upperGroup.includes('MUSIK')) {
      return 'Musik';
    }
    if (upperGroup.includes('RELIGI') || upperGroup.includes('ISLAM') || upperGroup.includes('MUSLIM') || upperGroup.includes('DAKWAH')) {
      return 'Religi';
    }
    if (upperGroup.includes('DOC') || upperGroup.includes('KNOWLEDGE') || upperGroup.includes('SCIENCE')) {
      return 'Dokumenter';
    }
    if (upperGroup.includes('ENTERTAIN') || upperGroup.includes('HIBURAN') || upperGroup.includes('DRAMA') || upperGroup.includes('KOREA')) {
      return 'Hiburan';
    }
    return g.length > 24 ? `${g.slice(0, 24).trim()}…` : g;
  }

  // Fallback smart inference from channel name
  if (
    /\b(TVRI|RCTI|SCTV|INDOSIAR|MNCTV|MNC\b|GLOBAL\s*TV|GTV|INEWS|TRANS\s*7|TRANS\s*TV|TRANSVISION|ANTV|TV\s*ONE|TVONE|METRO\s*TV|METROTV|NET\b|NET\s*TV|RTV|RAJAWALI|KOMPAS|DAAI|JAK\s*TV|JAKTV|JTV|TVKU|RRI\s*NET|BERITA\s*SATU|DANGDUT|JGO|IDX\s*TV|IDXTV|AUTO\s*GADGET|FOOD\s*TRAVEL)\b/.test(
      upperName
    )
  ) {
    return 'TV Lokal';
  }
  if (/\b(CNN|CNBC|ALJAZEERA|SKY\s*NEWS|BBC|BLOOMBERG|DW\b|NEWS|ARISE|FORO\s*TV|MILENIO|ADN\s*40)\b/.test(upperName)) {
    return 'Berita';
  }
  if (/\b(SPORT|SPORTS|ESPN|NBA|MLB|FOX\s*SPORT|REDBULL|REAL\s*MADRID|ARENA|F1|SENTANA|VIASAT|STADIUM|FISHING|AUTOMOTO|EGG\s*NETWORK)\b/.test(upperName)) {
    return 'Olahraga';
  }
  if (/\b(HBO|CINEMA|CINEMAX|MOVIE|MOVIES|FOX\b|THRILL|KIX|SYFY|HALLMARK|SHOWTIME|ZEE\s*BIOSKOP|AXN|WOWOW|SONY\s*ONE|SONY\s*CHANEL|K-DRAMA|K\s*DRAMA|KBS|SBS|K\+)\b/.test(upperName)) {
    return 'Film & Drama';
  }
  if (/\b(DISNEY|DUCK\s*TV|MYKIDS|ANIMAX|ANIPLUS|CARTOON|ANIME|MIAOMI|DA\s*VINCI|EBS|GOSPEL\s*CARTOON)\b/.test(upperName)) {
    return 'Anak & Anime';
  }
  if (/\b(MAKKAH|MADINAH|RODJA|ASWAJA|WESAL|SURAU|TAHFIDZ|TV\s*IKIM|AL\s*AQSA)\b/.test(upperName)) {
    return 'Religi';
  }
  if (/\b(DISCOVERY|ANIMAL\s*PLANET|NAT\s*GEO|HISTORY|DOCUMENTARY|TLC|HOME\s*&\s*LIVING|FOODIE|FISH\s*CHANNEL)\b/.test(upperName)) {
    return 'Dokumenter';
  }
  if (/\b(MUSIC|KARAOKE|TMUSIC|BOX\s*HITS|MIX\s*MUSIC)\b/.test(upperName)) {
    return 'Musik';
  }

  return 'Internasional';
}

function cleanChannelName(rawName: string, url: string): string {
  let name = rawName.trim();

  // Handle concatenated #EXTINF inside the title (e.g. "O FHD#EXTINF:0 group-title=\"NEWS\"ABC NEWS")
  const nestedIdx = name.toUpperCase().lastIndexOf('#EXTINF:');
  if (nestedIdx !== -1) {
    name = name.slice(nestedIdx + '#EXTINF:'.length);
    const afterNum = name.replace(/^-?\d+\s*,?\s*/, '');
    name = afterNum;
  }

  // Strip embedded attributes glued to the name (e.g. group-title="LOKAL"MNCTV, tvg-logo=""Discovery ID)
  name = name.replace(/\b(?:tvg-id|tvg-name|tvg-logo|group-title|channel-id)\s*=\s*"[^"]*"\s*/gi, '');
  name = name.replace(/\b(?:tvg-id|tvg-name|tvg-logo|group-title|channel-id)\s*=\s*'[^']*'\s*/gi, '');

  // Strip trailing inline URL accidentally appended to the name
  name = name.replace(STREAM_URL_EXTRACT_REGEX, '').trim();

  // Clean leading commas or punctuation
  name = name.replace(/^[,;\s\-–—]+/, '').replace(/[,;\s]+$/, '').trim();

  // If empty or looks like a raw image URL, derive a readable fallback name from the URL
  if (!name || /^https?:\/\//i.test(name)) {
    return deriveNameFromUrl(url);
  }

  // Normalize excessive whitespace
  return name.replace(/\s{2,}/g, ' ');
}

function deriveNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const channelMatch = url.match(/Channel\(([^)]+)\)/i);
    if (channelMatch?.[1]) {
      return channelMatch[1].replace(/[_-]/g, ' ');
    }
    const meaningful = parts
      .filter((p) => !/^(index\d*\.m3u8|playlist\.m3u8|0\d\.m3u8|session|live|hls|content|s|h)$/i.test(p))
      .slice(-2)
      .join(' ');
    const cleaned = meaningful.replace(/[^a-zA-Z0-9\s-]/g, ' ').replace(/\s{2,}/g, ' ').trim();
    if (cleaned && cleaned.length >= 2 && cleaned.length <= 28) {
      return `Stream ${cleaned.toUpperCase()}`;
    }
    return `Channel ${parsed.hostname}`;
  } catch {
    return 'Channel Tanpa Nama';
  }
}

function extractAttribute(line: string, attrName: string): string | undefined {
  const regex = new RegExp(`${attrName}\\s*=\\s*"([^"]*)"`, 'i');
  const match = line.match(regex);
  if (match && match[1].trim()) {
    return match[1].trim();
  }
  const singleRegex = new RegExp(`${attrName}\\s*=\\s*'([^']*)'`, 'i');
  const singleMatch = line.match(singleRegex);
  if (singleMatch && singleMatch[1].trim()) {
    return singleMatch[1].trim();
  }
  return undefined;
}

export function isValidStreamUrl(rawUrl: string): boolean {
  const cleaned = rawUrl.trim().replace(/["']+$/, '');
  if (!cleaned) return false;
  if (!/^https?:\/\//i.test(cleaned)) return false;
  if (JUNK_EXT_REGEX.test(cleaned)) return false;
  if (PLAYLIST_ENDPOINT_REGEX.test(cleaned)) return false;
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function stableId(sourceId: SourceId, url: string, index: number): string {
  let hash = 2166136261;
  const input = `${sourceId}|${url}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${sourceId}-${(hash >>> 0).toString(36)}-${index}`;
}

export function parseM3U(
  content: string,
  sourceId: SourceId,
  sourceLabel: string
): Channel[] {
  const lines = content.split(/\r?\n/);
  const channels: Channel[] = [];
  const seenUrls = new Set<string>();

  let pendingInfo: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF')) {
      pendingInfo = line;
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    const url = line.replace(/["']+$/, '').trim();
    if (!isValidStreamUrl(url)) {
      pendingInfo = null;
      continue;
    }

    const dedupeKey = url.toLowerCase();
    if (seenUrls.has(dedupeKey)) {
      pendingInfo = null;
      continue;
    }
    seenUrls.add(dedupeKey);

    let rawGroup: string | undefined;
    let logo: string | undefined;
    let rawName = '';

    if (pendingInfo) {
      const targetInfo = pendingInfo.toUpperCase().lastIndexOf('#EXTINF:') > 0
        ? pendingInfo.slice(pendingInfo.toUpperCase().lastIndexOf('#EXTINF:'))
        : pendingInfo;

      rawGroup = extractAttribute(targetInfo, 'group-title');
      const rawLogo = extractAttribute(targetInfo, 'tvg-logo');
      if (rawLogo && /^https?:\/\//i.test(rawLogo)) {
        logo = rawLogo;
      }

      const commaIdx = targetInfo.indexOf(',');
      if (commaIdx !== -1) {
        rawName = targetInfo.slice(commaIdx + 1);
      } else {
        rawName = targetInfo.replace(/^#EXTINF:[^ ]*\s*/i, '');
      }
    }

    const name = cleanChannelName(rawName, url);
    const group = normalizeCategory(rawGroup, name);
    const format = detectStreamFormat(url);

    channels.push({
      id: stableId(sourceId, url, channels.length + 1),
      name,
      url,
      group,
      logo,
      format,
      sourceId,
      sourceLabel,
      isHttpOnly: url.toLowerCase().startsWith('http://'),
    });

    pendingInfo = null;
  }

  return channels;
}

export function extractCategories(channels: Channel[]): string[] {
  const counts = new Map<string, number>();
  for (const ch of channels) {
    counts.set(ch.group, (counts.get(ch.group) ?? 0) + 1);
  }
  const preferredOrder = [
    'TV Lokal',
    'Berita',
    'Olahraga',
    'Film',
    'Film & Drama',
    'Anak & Anime',
    'Hiburan',
    'Dokumenter',
    'Religi',
    'Musik',
    'Internasional',
  ];

  return Array.from(counts.keys()).sort((a, b) => {
    const idxA = preferredOrder.indexOf(a);
    const idxB = preferredOrder.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
  });
}

export function filterChannels(
  channels: Channel[],
  options: {
    sourceFilter: 'all' | 'favorites' | SourceId;
    category: string;
    query: string;
    favoriteIds: Set<string>;
  }
): Channel[] {
  const q = options.query.trim().toLowerCase();

  return channels.filter((ch) => {
    if (options.sourceFilter === 'favorites' && !options.favoriteIds.has(ch.id)) {
      return false;
    }
    if (
      options.sourceFilter !== 'all' &&
      options.sourceFilter !== 'favorites' &&
      ch.sourceId !== options.sourceFilter
    ) {
      return false;
    }
    if (options.category !== 'Semua' && ch.group !== options.category) {
      return false;
    }
    if (q) {
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.group.toLowerCase().includes(q) ||
        ch.sourceLabel.toLowerCase().includes(q)
      );
    }
    return true;
  });
}
