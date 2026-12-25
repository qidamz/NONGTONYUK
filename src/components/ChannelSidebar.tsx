import { Search, Star, X } from 'lucide-react';
import type { Channel, PlaylistSourceStatus, SourceId } from '../types/tv';
import { ChannelLogo } from './ChannelLogo';

interface ChannelSidebarProps {
  channels: Channel[];
  totalCount: number;
  activeChannelId: string | null;
  sourceFilter: 'all' | 'favorites' | SourceId;
  onSourceFilterChange: (next: 'all' | 'favorites' | SourceId) => void;
  categories: string[];
  activeCategory: string;
  onCategoryChange: (category: string) => void;
  query: string;
  onQueryChange: (q: string) => void;
  favoriteIds: Set<string>;
  onToggleFavorite: (channelId: string) => void;
  onSelectChannel: (channel: Channel) => void;
  sources: PlaylistSourceStatus[];
  loading: boolean;
  onCloseMobile: () => void;
}

export function ChannelSidebar({
  channels,
  totalCount,
  activeChannelId,
  sourceFilter,
  onSourceFilterChange,
  categories,
  activeCategory,
  onCategoryChange,
  query,
  onQueryChange,
  favoriteIds,
  onToggleFavorite,
  onSelectChannel,
  sources,
  loading,
  onCloseMobile,
}: ChannelSidebarProps) {
  const sourceTabs: Array<{ id: 'all' | 'favorites' | SourceId; label: string; title: string; count?: number }> = [
    { id: 'all', label: 'Semua', title: 'Semua Sumber', count: totalCount },
    { id: 'local', label: 'Lokal', title: 'IPTV Lokal Campur', count: sources.find((s) => s.id === 'local')?.count },
    { id: 'master1', label: 'M1', title: 'Server Master 1', count: sources.find((s) => s.id === 'master1')?.count },
    { id: 'master2', label: 'M2', title: 'Server Master 2', count: sources.find((s) => s.id === 'master2')?.count },
    { id: 'favorites', label: 'Favorit', title: 'Channel Favorit', count: favoriteIds.size },
  ];

  return (
    <aside
      aria-label="Daftar Channel TV"
      className="w-full lg:w-[320px] xl:w-[340px] shrink-0 bg-[#0f172a] border-t lg:border-t-0 lg:border-r border-slate-800 flex flex-col min-h-0 flex-1 lg:flex-none lg:h-full"
    >
      {/* Search + Close mobile */}
      <div className="p-3 border-b border-slate-800 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <h2 className="text-sm font-bold text-white">
            Daftar Channel <span className="text-slate-400 font-mono tabular-nums font-normal">({channels.length})</span>
          </h2>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup daftar channel"
            className="tv-focus p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Cari channel atau kategori…"
            aria-label="Cari channel atau kategori"
            className="tv-focus w-full bg-[#070b14] border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 transition-colors"
          />
        </div>

        {/* Source filter tabs */}
        <div
          className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5"
          role="tablist"
          aria-label="Filter sumber server"
        >
          {sourceTabs.map((tab) => {
            const active = sourceFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                title={tab.title}
                aria-selected={active}
                onClick={() => onSourceFilterChange(tab.id)}
                className={`tv-focus px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#070b14] text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {tab.label}
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className={`ml-1 font-mono tabular-nums text-[10px] ${active ? 'text-slate-900' : 'text-slate-500'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Category selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {['Semua', ...categories].map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onCategoryChange(cat)}
                className={`tv-focus px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-amber-300 border border-slate-600'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable channel list */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60" data-testid="channel-list">
        {loading && channels.length === 0 ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="w-9 h-9 rounded-lg bg-slate-800 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-2/3 bg-slate-800 rounded" />
                  <div className="h-2.5 w-1/3 bg-slate-800/70 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : channels.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-200">Tidak ada channel ditemukan</p>
            <p className="text-xs text-slate-400 leading-relaxed">
              {sourceFilter === 'favorites'
                ? 'Belum ada channel favorit. Ketuk ikon bintang pada channel pilihan Anda.'
                : sourceFilter === 'master1' || sourceFilter === 'master2'
                  ? 'Server master sedang tidak merespons atau belum memuat playlist. Coba pilih tab M3U Lokal.'
                  : 'Ubah kata kunci pencarian atau pilih kategori lain.'}
            </p>
          </div>
        ) : (
          channels.map((ch, idx) => {
            const isActive = ch.id === activeChannelId;
            const isFav = favoriteIds.has(ch.id);
            const num = String(idx + 1).padStart(3, '0');
            return (
              <div
                key={ch.id}
                className={`flex items-center gap-1 pr-2 transition-colors ${
                  isActive ? 'bg-[#131d33]' : 'hover:bg-slate-800/45'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChannel(ch)}
                  aria-current={isActive ? 'true' : undefined}
                  className="tv-focus flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 text-left cursor-pointer"
                >
                  <span
                    className={`w-7 text-[11px] font-mono tabular-nums shrink-0 ${
                      isActive ? 'text-amber-300 font-bold' : 'text-slate-500'
                    }`}
                  >
                    {num}
                  </span>
                  <ChannelLogo name={ch.name} src={ch.logo} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-semibold truncate leading-tight ${
                        isActive ? 'text-emerald-300' : 'text-slate-100'
                      }`}
                    >
                      {ch.name}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                      <span>{ch.group}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{ch.format}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ch.sourceId === 'local' ? 'Lokal' : ch.sourceId === 'master1' ? 'M1' : 'M2'}</span>
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(ch.id)}
                  aria-label={isFav ? `Hapus ${ch.name} dari favorit` : `Tambah ${ch.name} ke favorit`}
                  aria-pressed={isFav}
                  className="tv-focus p-2 rounded-lg text-slate-500 hover:text-amber-300 transition-colors cursor-pointer shrink-0"
                >
                  <Star className={`w-4 h-4 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
