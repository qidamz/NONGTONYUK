import { Copy, Check, Keyboard, LogOut, MessageCircle, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import type { AppConfig, LicenseState, PlaylistSourceStatus } from '../types/tv';
import {
  buildWhatsappConfirmUrl,
  formatDisplayDateId,
  formatWhatsappDisplay,
  getDaysRemaining,
} from '../utils/license';
import { QrCodeBox } from './QrCodeBox';

interface PromoPanelProps {
  config: AppConfig;
  license: LicenseState;
  sources: PlaylistSourceStatus[];
  onRefreshSources: () => void;
  onLogout: () => void;
  onClose: () => void;
}

export function PromoPanel({
  config,
  license,
  sources,
  onRefreshSources,
  onLogout,
  onClose,
}: PromoPanelProps) {
  const [copied, setCopied] = useState(false);

  const daysLeft = getDaysRemaining(license.expiresAt);
  const waPlan = config.packages[1] || config.packages[0];
  const waUrl = waPlan
    ? buildWhatsappConfirmUrl({
        whatsappNumber: config.whatsappNumber,
        brandName: config.brandName,
        deviceId: license.deviceId,
        selectedPlan: waPlan,
      })
    : `https://wa.me/${config.whatsappNumber}`;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(license.deviceId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  return (
    <aside
      aria-label="Panel Info dan QR WhatsApp Admin"
      className="w-full lg:w-[300px] xl:w-[320px] shrink-0 bg-[#0f172a] border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col overflow-y-auto"
    >
      <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-white">Info &amp; Bantuan</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel info"
          className="tv-focus p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 flex flex-col gap-6">
        {/* QR WhatsApp Admin */}
        <section className="space-y-3 text-center">
          <h3 className="text-sm font-bold text-white text-wrap-balance">{config.promoTitle}</h3>
          <p className="text-xs text-slate-400 leading-relaxed">{config.promoDescription}</p>
          <QrCodeBox value={waUrl} size={160} label="QR Code WhatsApp Admin" />
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tv-focus w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            Hubungi WA Admin
          </a>
          <p className="text-xs text-slate-400 font-mono tabular-nums">
            {formatWhatsappDisplay(config.whatsappNumber)}
          </p>
        </section>

        {/* Status Paket & Perangkat */}
        <section className="pt-5 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-300">Status Berlangganan</h3>
            <span className="text-xs font-medium text-emerald-400">
              {license.mode === 'trial' ? 'Mode Preview' : 'Aktif'}
            </span>
          </div>
          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-400">Paket</dt>
              <dd className="text-slate-100 font-medium text-right">{license.packageName}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-400">Berlaku s/d</dt>
              <dd className="text-slate-100 font-mono tabular-nums text-right">
                {formatDisplayDateId(license.expiresAt)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-400">Sisa Masa Aktif</dt>
              <dd className="text-amber-300 font-mono tabular-nums font-semibold text-right">
                {daysLeft} hari
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <dt className="text-slate-400">ID Perangkat</dt>
              <dd className="flex items-center gap-1.5">
                <span className="text-slate-200 font-mono tabular-nums">{license.deviceId}</span>
                <button
                  type="button"
                  onClick={handleCopyId}
                  aria-label="Salin ID Perangkat"
                  className="tv-focus p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </dd>
            </div>
          </dl>
        </section>

        {/* Sumber Playlist */}
        <section className="pt-5 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-300">Sumber Playlist</h3>
            <button
              type="button"
              onClick={onRefreshSources}
              className="tv-focus inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat Ulang
            </button>
          </div>
          <ul className="space-y-2.5">
            {sources.map((src) => (
              <li key={src.id} className="text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-200 truncate">{src.label}</span>
                  <span
                    className={`font-mono tabular-nums shrink-0 ${
                      src.status === 'online'
                        ? 'text-emerald-400'
                        : src.status === 'loading'
                          ? 'text-amber-300'
                          : 'text-slate-500'
                    }`}
                  >
                    {src.status === 'loading'
                      ? 'Memuat…'
                      : src.status === 'online'
                        ? `${src.count} ch`
                        : 'Tidak aktif'}
                  </span>
                </div>
                {src.status === 'error' && src.error && (
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{src.error}</p>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Pintasan Remote / Keyboard */}
        <section className="pt-5 border-t border-slate-800 space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <Keyboard className="w-3.5 h-3.5 text-slate-400" />
            Pintasan Keyboard &amp; Remote
          </h3>
          <dl className="grid grid-cols-2 gap-y-1.5 gap-x-2 text-[11px] text-slate-400">
            <dt className="font-mono text-slate-200">C</dt>
            <dd>Buka/tutup channel</dd>
            <dt className="font-mono text-slate-200">P</dt>
            <dd>Buka/tutup panel info</dd>
            <dt className="font-mono text-slate-200">Spasi</dt>
            <dd>Play / Pause</dd>
            <dt className="font-mono text-slate-200">M</dt>
            <dd>Bisukan suara</dd>
            <dt className="font-mono text-slate-200">F</dt>
            <dd>Layar penuh</dd>
            <dt className="font-mono text-slate-200">Alt + ↑ / ↓</dt>
            <dd>Ganti channel</dd>
          </dl>
        </section>

        <div className="pt-4 border-t border-slate-800">
          <button
            type="button"
            onClick={onLogout}
            className="tv-focus w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Kembali ke Layar Aktivasi
          </button>
        </div>
      </div>
    </aside>
  );
}
