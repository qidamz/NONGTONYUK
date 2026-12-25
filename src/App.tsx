import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ListVideo, QrCode, Tv } from 'lucide-react';
import type {
  AppConfig,
  Channel,
  LicenseState,
  PlaylistSourceStatus,
  SourceId,
} from './types/tv';
import { extractCategories, filterChannels } from './utils/m3uParser';
import {
  formatDisplayDateId,
  generateDeviceId,
  getDaysRemaining,
  isLicenseValid,
} from './utils/license';
import { PaywallScreen } from './components/PaywallScreen';
import { ChannelSidebar } from './components/ChannelSidebar';
import { VideoPlayer } from './components/VideoPlayer';
import { PromoPanel } from './components/PromoPanel';
import { AdminModal } from './components/AdminModal';

const STORAGE_KEYS = {
  deviceId: 'nk_device_id',
  license: 'nk_license',
  favorites: 'nk_favorites',
  lastChannelId: 'nk_last_channel_id',
};

const FALLBACK_CONFIG: AppConfig = {
  brandName: 'NONGTON KEH',
  brandTagline: 'apps by @qidamzphotograph',
  whatsappNumber: '6289610949350',
  paymentInfo:
    'DANA / OVO / GoPay: 0896-1094-9350 (a.n. Qidam)\nTransfer Bank: Hubungi WA Admin untuk nomor rekening aktif',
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

function loadOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEYS.deviceId);
    if (existing && /^NK-[A-F0-9]{4}-[A-F0-9]{4}$/.test(existing)) {
      return existing;
    }
    const created = generateDeviceId();
    localStorage.setItem(STORAGE_KEYS.deviceId, created);
    return created;
  } catch {
    return generateDeviceId();
  }
}

function loadSavedLicense(): LicenseState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.license);
    if (!raw) return null;
    return JSON.parse(raw) as LicenseState;
  } catch {
    return null;
  }
}

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.favorites);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export default function App() {
  const [config, setConfig] = useState<AppConfig>(FALLBACK_CONFIG);
  const [deviceId] = useState<string>(() => loadOrCreateDeviceId());
  const [license, setLicense] = useState<LicenseState | null>(() => {
    const saved = loadSavedLicense();
    if (isLicenseValid(saved)) return saved;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const now = new Date();
      return {
        active: true,
        mode: 'trial',
        deviceId: loadOrCreateDeviceId(),
        packageName: 'Mode Preview',
        packageCode: 'P',
        activatedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      };
    }
    return null;
  });
  const [expiredNotice, setExpiredNotice] = useState<string | null>(() => {
    const saved = loadSavedLicense();
    if (saved && !isLicenseValid(saved)) {
      return 'Masa aktif langganan Anda telah berakhir. Silakan perpanjang atau masukkan kode aktivasi baru.';
    }
    return null;
  });

  // Channels & source health
  const [localChannels, setLocalChannels] = useState<Channel[]>([]);
  const [master1Channels, setMaster1Channels] = useState<Channel[]>([]);
  const [master2Channels, setMaster2Channels] = useState<Channel[]>([]);
  const [sources, setSources] = useState<PlaylistSourceStatus[]>([
    {
      id: 'local',
      label: 'IPTV Lokal Campur',
      url: '/assets/aistudio/IPTV_Lokal_Campur_edf39181.m3u',
      status: 'idle',
      count: 0,
    },
    {
      id: 'master1',
      label: FALLBACK_CONFIG.masterSources[0].label,
      url: FALLBACK_CONFIG.masterSources[0].url,
      status: 'idle',
      count: 0,
    },
    {
      id: 'master2',
      label: FALLBACK_CONFIG.masterSources[1].label,
      url: FALLBACK_CONFIG.masterSources[1].url,
      status: 'idle',
      count: 0,
    },
  ]);

  const [sourceFilter, setSourceFilter] = useState<'all' | 'favorites' | SourceId>('all');
  const [activeCategory, setActiveCategory] = useState('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => loadFavorites());
  const [activeChannelId, setActiveChannelId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.lastChannelId);
    } catch {
      return null;
    }
  });

  const [showChannels, setShowChannels] = useState(true);
  const [showPromo, setShowPromo] = useState(() => window.innerWidth >= 1280);
  const [adminOpen, setAdminOpen] = useState(false);

  // Secret 7-tap trigger
  const tapCountRef = useRef(0);
  const tapResetTimerRef = useRef<number | null>(null);

  const handleBrandTap = useCallback(() => {
    tapCountRef.current += 1;
    if (tapResetTimerRef.current !== null) {
      window.clearTimeout(tapResetTimerRef.current);
    }
    if (tapCountRef.current >= 7) {
      tapCountRef.current = 0;
      setAdminOpen(true);
      return;
    }
    tapResetTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 2200);
  }, []);

  // Load config from backend
  useEffect(() => {
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AppConfig | null) => {
        if (!data) return;
        setConfig(data);
        setSources((prev) =>
          prev.map((src) => {
            const match = data.masterSources.find((m) => m.id === src.id);
            return match ? { ...src, label: match.label, url: match.url } : src;
          })
        );
      })
      .catch(() => {});
  }, []);

  const updateSource = useCallback((id: SourceId, patch: Partial<PlaylistSourceStatus>) => {
    setSources((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const loadAllPlaylists = useCallback(
    async (forceRefresh = false) => {
      // 1. Local attached M3U playlist (fast, reliable)
      updateSource('local', { status: 'loading', error: undefined });
      fetch('/api/playlist/local')
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal memuat M3U Lokal');
          const list = Array.isArray(data.channels) ? (data.channels as Channel[]) : [];
          setLocalChannels(list);
          updateSource('local', {
            status: 'online',
            count: list.length,
            updatedAt: data.updatedAt,
          });
        })
        .catch((err) => {
          updateSource('local', {
            status: 'error',
            error: err instanceof Error ? err.message : 'Gagal memuat file M3U Lokal.',
          });
        });

      // 2. Master Server 1 & 2 via backend proxy (avoids browser CORS)
      const q = forceRefresh ? '&refresh=1' : '';
      (['master1', 'master2'] as const).forEach((id) => {
        updateSource(id, { status: 'loading', error: undefined });
        fetch(`/api/playlist/master?id=${id}${q}`)
          .then(async (res) => {
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Server master tidak merespons');
            const list = Array.isArray(data.channels) ? (data.channels as Channel[]) : [];
            if (id === 'master1') setMaster1Channels(list);
            else setMaster2Channels(list);
            updateSource(id, {
              status: 'online',
              count: list.length,
              updatedAt: data.updatedAt,
            });
          })
          .catch((err) => {
            if (id === 'master1') setMaster1Channels([]);
            else setMaster2Channels([]);
            updateSource(id, {
              status: 'error',
              count: 0,
              error: err instanceof Error ? err.message : 'Belum dapat dijangkau saat ini.',
            });
          });
      });
    },
    [updateSource]
  );

  // Trigger playlist loading when app opens
  useEffect(() => {
    if (!license) return;
    void loadAllPlaylists(false);
  }, [license !== null, loadAllPlaylists]);

  const allChannels = useMemo(
    () => [...master1Channels, ...master2Channels, ...localChannels],
    [master1Channels, master2Channels, localChannels]
  );

  const categories = useMemo(() => extractCategories(allChannels), [allChannels]);

  const filteredChannels = useMemo(
    () =>
      filterChannels(allChannels, {
        sourceFilter,
        category: activeCategory,
        query: searchQuery,
        favoriteIds,
      }),
    [allChannels, sourceFilter, activeCategory, searchQuery, favoriteIds]
  );

  const activeChannel = useMemo(() => {
    if (activeChannelId) {
      const found = allChannels.find((c) => c.id === activeChannelId);
      if (found) return found;
    }
    return allChannels[0] ?? null;
  }, [allChannels, activeChannelId]);

  const activeIndexInFiltered = useMemo(() => {
    if (!activeChannel) return -1;
    return filteredChannels.findIndex((c) => c.id === activeChannel.id);
  }, [filteredChannels, activeChannel]);

  const handleSelectChannel = useCallback((channel: Channel) => {
    setActiveChannelId(channel.id);
    try {
      localStorage.setItem(STORAGE_KEYS.lastChannelId, channel.id);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handlePrevChannel = useCallback(() => {
    if (filteredChannels.length === 0) return;
    const prevIdx = activeIndexInFiltered > 0 ? activeIndexInFiltered - 1 : filteredChannels.length - 1;
    handleSelectChannel(filteredChannels[prevIdx]);
  }, [filteredChannels, activeIndexInFiltered, handleSelectChannel]);

  const handleNextChannel = useCallback(() => {
    if (filteredChannels.length === 0) return;
    const nextIdx =
      activeIndexInFiltered >= 0 && activeIndexInFiltered < filteredChannels.length - 1
        ? activeIndexInFiltered + 1
        : 0;
    handleSelectChannel(filteredChannels[nextIdx]);
  }, [filteredChannels, activeIndexInFiltered, handleSelectChannel]);

  const handleToggleFavorite = useCallback((channelId: string) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      try {
        localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  // Global keyboard shortcuts (C, P, Alt+ArrowUp/Down)
  useEffect(() => {
    if (!license) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key.toLowerCase() === 'c') {
        setShowChannels((v) => !v);
      } else if (e.key.toLowerCase() === 'p') {
        setShowPromo((v) => !v);
      } else if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevChannel();
      } else if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        handleNextChannel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [license, handlePrevChannel, handleNextChannel]);

  const handleActivated = (nextLicense: LicenseState) => {
    setLicense(nextLicense);
    setExpiredNotice(null);
    try {
      localStorage.setItem(STORAGE_KEYS.license, JSON.stringify(nextLicense));
    } catch {
      // Ignore
    }
  };

  const handleStartTrial = () => {
    const now = new Date();
    const trialLicense: LicenseState = {
      active: true,
      mode: 'trial',
      deviceId,
      packageName: 'Mode Preview (1 Hari)',
      packageCode: 'P',
      activatedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    };
    handleActivated(trialLicense);
  };

  const handleLogout = () => {
    setLicense(null);
    try {
      localStorage.removeItem(STORAGE_KEYS.license);
    } catch {
      // Ignore
    }
  };

  const isLoadingAny = sources.some((s) => s.status === 'loading');

  return (
    <>
      {!license ? (
        <PaywallScreen
          config={config}
          deviceId={deviceId}
          onActivated={handleActivated}
          onStartTrial={handleStartTrial}
          onBrandTap={handleBrandTap}
          expiredNotice={expiredNotice}
        />
      ) : (
        <div className="flex flex-col min-h-screen lg:h-screen lg:overflow-hidden bg-[#070b14]">
          {/* HEADER (clean 3-zone bar) */}
          <header className="shrink-0 h-14 lg:h-16 bg-[#0f172a] border-b border-slate-800 px-3 sm:px-5 flex items-center justify-between gap-4 z-40">
            <button
              type="button"
              onClick={handleBrandTap}
              className="tv-focus flex items-center gap-2.5 min-w-0 rounded-lg text-left cursor-pointer"
              aria-label={config.brandName}
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                <Tv className="w-5 h-5" strokeWidth={2.3} />
              </div>
              <span className="text-base font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
                {config.brandName}
              </span>
            </button>

            <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 truncate min-w-0">
              <span>{license.mode === 'trial' ? 'Mode Preview' : license.packageName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-amber-300">
                {getDaysRemaining(license.expiresAt)} hari tersisa
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                s/d {formatDisplayDateId(license.expiresAt)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowChannels((v) => !v)}
                aria-expanded={showChannels}
                className={`tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 lg:py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  showChannels
                    ? 'bg-slate-800 text-white border border-slate-600'
                    : 'bg-[#070b14] text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                <ListVideo className="w-4 h-4 text-emerald-400" />
                <span>Channel</span>
                <span className="font-mono tabular-nums text-xs text-slate-400">{allChannels.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPromo((v) => !v)}
                aria-expanded={showPromo}
                className={`tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 lg:py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  showPromo
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/35'
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span className="hidden sm:inline">Info &amp; QR</span>
              </button>
            </div>
          </header>

          {/* MAIN WORKSPACE */}
          <main className="flex-1 flex flex-col lg:flex-row min-h-0">
            {/* Video Player (top on mobile, center on desktop) */}
            <div className="order-1 lg:order-2 flex-1 min-w-0 flex flex-col lg:h-full">
              <VideoPlayer
                channel={activeChannel}
                onPrevChannel={handlePrevChannel}
                onNextChannel={handleNextChannel}
                hasPrev={filteredChannels.length > 1}
                hasNext={filteredChannels.length > 1}
              />
            </div>

            {/* Channel Sidebar (below player on mobile, left on desktop) */}
            {showChannels && (
              <div className="order-2 lg:order-1 flex flex-col min-h-0 lg:h-full flex-1 lg:flex-none">
                <ChannelSidebar
                  channels={filteredChannels}
                  totalCount={allChannels.length}
                  activeChannelId={activeChannel?.id ?? null}
                  sourceFilter={sourceFilter}
                  onSourceFilterChange={setSourceFilter}
                  categories={categories}
                  activeCategory={activeCategory}
                  onCategoryChange={setActiveCategory}
                  query={searchQuery}
                  onQueryChange={setSearchQuery}
                  favoriteIds={favoriteIds}
                  onToggleFavorite={handleToggleFavorite}
                  onSelectChannel={handleSelectChannel}
                  sources={sources}
                  loading={isLoadingAny}
                  onCloseMobile={() => setShowChannels(false)}
                />
              </div>
            )}

            {/* Right Info & QR Promo Panel */}
            {showPromo && (
              <div className="order-3 flex flex-col lg:h-full">
                <PromoPanel
                  config={config}
                  license={license}
                  sources={sources}
                  onRefreshSources={() => void loadAllPlaylists(true)}
                  onLogout={handleLogout}
                  onClose={() => setShowPromo(false)}
                />
              </div>
            )}
          </main>
        </div>
      )}

      <AdminModal
        open={adminOpen}
        config={config}
        defaultDeviceId={deviceId}
        onClose={() => setAdminOpen(false)}
        onConfigUpdated={(next) => {
          setConfig(next);
          setSources((prev) =>
            prev.map((src) => {
              const match = next.masterSources.find((m) => m.id === src.id);
              return match ? { ...src, label: match.label, url: match.url } : src;
            })
          );
          if (license) void loadAllPlaylists(true);
        }}
      />
    </>
  );
}
