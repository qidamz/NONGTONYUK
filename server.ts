import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { parseM3U } from './src/utils/m3uParser.ts';
import { formatDateYYMMDD, normalizeCode, parseDateYYMMDD } from './src/utils/license.ts';
import type { AppConfig, Channel } from './src/types/tv.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Runtime-only HMAC secret for activation codes unless provided via environment variable.
const LICENSE_SECRET =
  process.env.LICENSE_SECRET && process.env.LICENSE_SECRET.trim().length > 0
    ? process.env.LICENSE_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

// Optional env-configured admin passcode. If empty, first-run setup claims the passcode in memory.
const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
let claimedAdminHash: { salt: string; hash: string } | null = null;
const activeAdminTokens = new Map<string, number>();
const TOKEN_TTL_MS = 1000 * 60 * 60 * 4; // 4 hours

function hashPasscode(passcode: string, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasscode(passcode: string, salt: string, expectedHex: string): boolean {
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const DEFAULT_CONFIG: AppConfig = {
  brandName: 'NONGTON KEH',
  brandTagline: 'apps by @qidamzphotograph',
  whatsappNumber: '6289610949350',
  paymentInfo: [
    'DANA / OVO / GoPay: 0896-1094-9350 (a.n. Qidam)',
    'Transfer Bank: Hubungi WA Admin untuk nomor rekening aktif',
  ].join('\n'),
  promoTitle: 'Butuh Bantuan atau Perpanjang Paket?',
  promoDescription:
    'Scan QR Code di bawah untuk langsung terhubung ke WhatsApp Admin. Melayani aktivasi cepat, perpanjangan paket, dan request channel TV.',
  allowTrialPreview: true,
  packages: [
    {
      id: 'weekly',
      code: 'M',
      name: 'Paket 7 Hari',
      durationDays: 7,
      priceLabel: 'Rp 10.000',
      description: 'Cocok untuk uji coba penuh semua server & channel HD.',
    },
    {
      id: 'monthly',
      code: 'B',
      name: 'Paket 1 Bulan',
      durationDays: 30,
      priceLabel: 'Rp 25.000',
      description: 'Akses 30 hari tanpa batas ke Server Master & M3U Lokal.',
    },
    {
      id: 'quarterly',
      code: 'T',
      name: 'Paket 3 Bulan',
      durationDays: 90,
      priceLabel: 'Rp 65.000',
      description: 'Lebih hemat untuk pemakaian harian di Smart TV & HP.',
    },
    {
      id: 'yearly',
      code: 'Y',
      name: 'Paket 1 Tahun',
      durationDays: 365,
      priceLabel: 'Rp 220.000',
      description: 'Bebas perpanjang setahun penuh + prioritas support WA.',
    },
  ],
  masterSources: [
    {
      id: 'master1',
      label: 'Server Master 1',
      url: 'https://masterplayer.pro/playlist/Rizon875/Rizon875/m3u_plus',
    },
    {
      id: 'master2',
      label: 'Server Master 2',
      url: 'https://masterplayer.pro/playlist/Edisumardi96/Edisumardi96/m3u_plus',
    },
  ],
};

let appConfig: AppConfig = structuredClone(DEFAULT_CONFIG);

// Cache parsed playlists for 5 minutes so rapid switching stays snappy
interface PlaylistCacheEntry {
  channels: Channel[];
  fetchedAt: number;
}
const playlistCache = new Map<string, PlaylistCacheEntry>();
const PLAYLIST_CACHE_TTL_MS = 1000 * 60 * 5;

const ASSETS_BASE_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
const LOCAL_M3U_FILENAME = 'IPTV_Lokal_Campur_edf39181.m3u';

function loadLocalChannels(): Channel[] {
  const cached = playlistCache.get('local');
  if (cached && Date.now() - cached.fetchedAt < PLAYLIST_CACHE_TTL_MS) {
    return cached.channels;
  }
  const resolvedPath = path.resolve(ASSETS_BASE_DIR, LOCAL_M3U_FILENAME);
  if (!resolvedPath.startsWith(ASSETS_BASE_DIR + path.sep)) {
    throw new Error('Invalid local playlist path');
  }
  const raw = fs.readFileSync(resolvedPath, 'utf-8');
  const channels = parseM3U(raw, 'local', 'IPTV Lokal Campur');
  playlistCache.set('local', { channels, fetchedAt: Date.now() });
  return channels;
}

// Strict SSRF protection for outbound fetches and stream proxy
function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL tidak valid.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Hanya protokol http dan https yang diizinkan.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Akses ke alamat internal tidak diizinkan.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Akses ke alamat IP privat tidak diizinkan.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (records.length === 0) {
      throw new Error('Host tidak ditemukan.');
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Host mengarah ke jaringan internal yang diblokir.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('internal')) {
      throw err;
    }
    throw new Error('Gagal memverifikasi alamat server siaran.');
  }

  return parsed;
}

async function fetchWithSafeRedirects(rawUrl: string, timeoutMs = 10000, accept?: string): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let currentUrl = rawUrl;
  const maxRedirects = 4;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'VLC/3.0.18 LibVLC/3.0.18',
          ...(accept ? { Accept: accept } : {}),
        },
      });
      clearTimeout(timer);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { response, finalUrl: safeUrl.toString() };
        }
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }

      return { response, finalUrl: safeUrl.toString() };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  throw new Error('Terlalu banyak pengalihan (redirect).');
}

function rewriteM3u8Manifest(manifest: string, baseUrl: string): string {
  const base = new URL(baseUrl);
  const toProxyUrl = (candidate: string): string => {
    try {
      const resolved = new URL(candidate, base);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
        return candidate;
      }
      return `/api/stream?url=${encodeURIComponent(resolved.toString())}`;
    } catch {
      return candidate;
    }
  };

  return manifest
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_match, uri) => `URI="${toProxyUrl(uri)}"`);
      }
      return toProxyUrl(trimmed);
    })
    .join('\n');
}

function signActivationCode(deviceId: string, startCode: string, endCode: string, pkgCode: string): string {
  const payload = `${deviceId.trim().toUpperCase()}|${startCode}|${endCode}|${pkgCode.toUpperCase()}`;
  const sig = crypto
    .createHmac('sha256', LICENSE_SECRET)
    .update(payload)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `NK-${startCode}-${endCode}-${pkgCode.toUpperCase()}-${sig}`;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi admin tidak ditemukan. Silakan login kembali.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const expiresAt = activeAdminTokens.get(token);
  if (!expiresAt || expiresAt < Date.now()) {
    activeAdminTokens.delete(token);
    res.status(401).json({ error: 'Sesi admin telah berakhir. Silakan login kembali.' });
    return;
  }
  next();
}

const app = express();
app.use(express.json({ limit: '256kb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Direct access / download for standalone APK-ready HTML file
app.get('/NONGTON_KEH_APK.html', (req, res) => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const target = path.resolve(publicDir, 'NONGTON_KEH_APK.html');
  if (!target.startsWith(publicDir + path.sep) || !fs.existsSync(target)) {
    res.status(404).send('File tidak ditemukan.');
    return;
  }
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', 'attachment; filename="NONGTON_KEH_APK.html"');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.sendFile(target);
});

// Public config
app.get('/api/config', (_req, res) => {
  res.json(appConfig);
});

// Bundled local M3U playlist (public/assets/aistudio/IPTV_Lokal_Campur_edf39181.m3u)
app.get('/api/playlist/local', (_req, res) => {
  try {
    const channels = loadLocalChannels();
    res.json({
      id: 'local',
      label: 'IPTV Lokal Campur',
      count: channels.length,
      channels,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'Gagal memuat playlist M3U Lokal Campur.' });
  }
});

// Master playlist fetcher (allowlisted to configured master sources)
app.get('/api/playlist/master', async (req, res) => {
  const id = String(req.query.id || '').trim();
  const forceRefresh = req.query.refresh === '1';
  const source = appConfig.masterSources.find((s) => s.id === id);

  if (!source) {
    res.status(400).json({ error: 'Sumber server master tidak valid.' });
    return;
  }

  const cached = playlistCache.get(source.id);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < PLAYLIST_CACHE_TTL_MS) {
    res.json({
      id: source.id,
      label: source.label,
      count: cached.channels.length,
      channels: cached.channels,
      updatedAt: new Date(cached.fetchedAt).toISOString(),
      cached: true,
    });
    return;
  }

  try {
    const { response } = await fetchWithSafeRedirects(source.url, 12000, '*/*');
    if (!response.ok) {
      res.status(502).json({
        error: `${source.label} merespons HTTP ${response.status}. Periksa masa aktif akun server master.`,
      });
      return;
    }

    const text = await response.text();
    if (!text.includes('#EXTM3U') && !text.includes('#EXTINF')) {
      res.status(502).json({
        error: `${source.label} tidak mengembalikan format playlist M3U yang valid.`,
      });
      return;
    }

    const channels = parseM3U(text, source.id, source.label);
    if (channels.length === 0) {
      res.status(502).json({
        error: `${source.label} tidak memiliki daftar channel aktif saat ini.`,
      });
      return;
    }

    playlistCache.set(source.id, { channels, fetchedAt: Date.now() });
    res.json({
      id: source.id,
      label: source.label,
      count: channels.length,
      channels,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? `Koneksi ke ${source.label} timeout. Gunakan M3U Lokal Campur sementara.`
        : `${source.label} belum dapat dijangkau dari jaringan ini.`;
    res.status(502).json({ error: message });
  }
});

// Stream & HLS manifest proxy (helps play http:// channels over https:// and bypass CORS)
app.get('/api/stream', async (req, res) => {
  const rawUrl = String(req.query.url || '').trim();
  if (!rawUrl) {
    res.status(400).json({ error: 'Parameter url wajib diisi.' });
    return;
  }

  try {
    const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, 12000);
    if (!response.ok) {
      res.status(response.status).send(`Upstream HTTP ${response.status}`);
      return;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isManifest =
      contentType.includes('mpegurl') ||
      finalUrl.toLowerCase().includes('.m3u8') ||
      rawUrl.toLowerCase().includes('.m3u8');

    if (isManifest) {
      const bodyText = await response.text();
      if (bodyText.trimStart().startsWith('#EXTM3U')) {
        const rewritten = rewriteM3u8Manifest(bodyText, finalUrl);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(rewritten);
        return;
      }
      res.setHeader('Content-Type', response.headers.get('content-type') || 'text/plain; charset=utf-8');
      res.send(bodyText);
      return;
    }

    res.setHeader('Content-Type', response.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');

    if (!response.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
    req.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal mengambil stream.';
    res.status(400).json({ error: message });
  }
});

// License verification
const verifySchema = z.object({
  deviceId: z.string().min(4).max(40),
  code: z.string().min(8).max(80),
});

app.post('/api/license/verify', (req, res) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Format ID Perangkat atau Kode Aktivasi tidak valid.' });
    return;
  }

  const deviceId = parsed.data.deviceId.trim().toUpperCase();
  const code = normalizeCode(parsed.data.code);
  const parts = code.split('-');

  if (parts.length !== 5 || parts[0] !== 'NK') {
    res.status(400).json({ error: 'Format kode harus seperti NK-YYMMDD-YYMMDD-PKT-HASH.' });
    return;
  }

  const [, startStr, endStr, pkgCode, providedSig] = parts;
  const startDate = parseDateYYMMDD(startStr);
  const endDate = parseDateYYMMDD(endStr);

  if (!startDate || !endDate || endDate.getTime() < startDate.getTime()) {
    res.status(400).json({ error: 'Tanggal berlaku pada kode aktivasi tidak valid.' });
    return;
  }

  const expectedCode = signActivationCode(deviceId, startStr, endStr, pkgCode);
  const expectedSig = expectedCode.split('-')[4];

  const sigBuf = Buffer.from(providedSig, 'utf-8');
  const expBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(403).json({
      error: 'Kode aktivasi tidak cocok untuk ID Perangkat ini. Pastikan Anda menyalin kode dengan benar.',
    });
    return;
  }

  if (endDate.getTime() < Date.now()) {
    res.status(403).json({
      error: 'Masa aktif kode ini sudah berakhir. Silakan hubungi WA Admin untuk perpanjangan.',
    });
    return;
  }

  const pkg = appConfig.packages.find((p) => p.code.toUpperCase() === pkgCode.toUpperCase());

  res.json({
    valid: true,
    license: {
      active: true,
      mode: 'code',
      code,
      deviceId,
      packageName: pkg?.name ?? `Paket (${pkgCode})`,
      packageCode: pkgCode,
      activatedAt: new Date().toISOString(),
      expiresAt: endDate.toISOString(),
    },
  });
});

// Admin auth & management
app.get('/api/admin/status', (_req, res) => {
  res.json({
    envLocked: ENV_ADMIN_PASSCODE.length > 0,
    configured: ENV_ADMIN_PASSCODE.length > 0 || claimedAdminHash !== null,
  });
});

const passcodeSchema = z.object({
  passcode: z.string().min(4, 'PIN minimal 4 karakter').max(64),
});

app.post('/api/admin/setup', (req, res) => {
  if (ENV_ADMIN_PASSCODE.length > 0) {
    res.status(409).json({ error: 'PIN Admin sudah dikunci melalui environment server (ADMIN_PASSCODE).' });
    return;
  }
  if (claimedAdminHash !== null) {
    res.status(409).json({ error: 'PIN Admin sudah pernah dibuat. Silakan login.' });
    return;
  }

  const parsed = passcodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'PIN tidak valid.' });
    return;
  }

  claimedAdminHash = hashPasscode(parsed.data.passcode);
  const token = crypto.randomBytes(24).toString('hex');
  activeAdminTokens.set(token, Date.now() + TOKEN_TTL_MS);

  res.json({ ok: true, token });
});

app.post('/api/admin/login', (req, res) => {
  const parsed = passcodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Masukkan PIN Admin yang valid.' });
    return;
  }

  let matched = false;
  if (ENV_ADMIN_PASSCODE.length > 0) {
    const a = Buffer.from(parsed.data.passcode, 'utf-8');
    const b = Buffer.from(ENV_ADMIN_PASSCODE, 'utf-8');
    matched = a.length === b.length && crypto.timingSafeEqual(a, b);
  } else if (claimedAdminHash) {
    matched = verifyPasscode(parsed.data.passcode, claimedAdminHash.salt, claimedAdminHash.hash);
  } else {
    res.status(409).json({ error: 'PIN Admin belum dibuat. Silakan atur PIN terlebih dahulu.' });
    return;
  }

  if (!matched) {
    res.status(401).json({ error: 'PIN Admin salah.' });
    return;
  }

  const token = crypto.randomBytes(24).toString('hex');
  activeAdminTokens.set(token, Date.now() + TOKEN_TTL_MS);
  res.json({ ok: true, token });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.slice(7).trim();
  activeAdminTokens.delete(token);
  res.json({ ok: true });
});

const generateCodeSchema = z.object({
  deviceId: z.string().min(4).max(40),
  packageId: z.string().min(1).max(40),
  customDays: z.number().int().min(1).max(3650).optional(),
});

app.post('/api/license/generate', requireAdmin, (req, res) => {
  const parsed = generateCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data pembuatan kode tidak lengkap atau tidak valid.' });
    return;
  }

  const pkg = appConfig.packages.find((p) => p.id === parsed.data.packageId) || appConfig.packages[0];
  const durationDays = parsed.data.customDays ?? pkg.durationDays;
  const deviceId = parsed.data.deviceId.trim().toUpperCase();

  const start = new Date();
  const end = new Date(start.getTime() + durationDays * 24 * 60 * 60 * 1000);
  const startStr = formatDateYYMMDD(start);
  const endStr = formatDateYYMMDD(end);
  const code = signActivationCode(deviceId, startStr, endStr, pkg.code);

  res.json({
    code,
    deviceId,
    packageName: pkg.name,
    durationDays,
    expiresAt: end.toISOString(),
  });
});

const configUpdateSchema = z.object({
  brandName: z.string().min(2).max(60),
  brandTagline: z.string().max(80),
  whatsappNumber: z.string().min(6).max(25),
  paymentInfo: z.string().max(500),
  promoTitle: z.string().max(100),
  promoDescription: z.string().max(400),
  allowTrialPreview: z.boolean(),
  masterSources: z
    .array(
      z.object({
        id: z.enum(['master1', 'master2']),
        label: z.string().min(2).max(40),
        url: z.string().url().max(300),
      })
    )
    .length(2),
});

app.put('/api/admin/config', requireAdmin, async (req, res) => {
  const parsed = configUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Beberapa pengaturan tidak valid. Periksa kembali URL & field.' });
    return;
  }

  try {
    for (const src of parsed.data.masterSources) {
      await assertSafePublicUrl(src.url);
    }
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'URL server master tidak aman.',
    });
    return;
  }

  appConfig = {
    ...appConfig,
    brandName: parsed.data.brandName.trim(),
    brandTagline: parsed.data.brandTagline.trim(),
    whatsappNumber: parsed.data.whatsappNumber.replace(/\D/g, ''),
    paymentInfo: parsed.data.paymentInfo.trim(),
    promoTitle: parsed.data.promoTitle.trim(),
    promoDescription: parsed.data.promoDescription.trim(),
    allowTrialPreview: parsed.data.allowTrialPreview,
    masterSources: parsed.data.masterSources.map((s) => ({
      id: s.id,
      label: s.label.trim(),
      url: s.url.trim(),
    })),
  };

  // Invalidate master caches if URLs changed
  playlistCache.delete('master1');
  playlistCache.delete('master2');

  res.json({ ok: true, config: appConfig });
});

// Mount Vite in dev or static dist in production
async function bootstrap() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NONGTON KEH server berjalan di http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
