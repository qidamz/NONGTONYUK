import { useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, MessageCircle, Play, Tv } from 'lucide-react';
import type { AppConfig, LicenseState, PackagePlan } from '../types/tv';
import { buildWhatsappConfirmUrl, formatWhatsappDisplay, normalizeCode } from '../utils/license';
import { QrCodeBox } from './QrCodeBox';

interface PaywallScreenProps {
  config: AppConfig;
  deviceId: string;
  onActivated: (license: LicenseState) => void;
  onStartTrial: () => void;
  onBrandTap: () => void;
  expiredNotice?: string | null;
}

export function PaywallScreen({
  config,
  deviceId,
  onActivated,
  onStartTrial,
  onBrandTap,
  expiredNotice,
}: PaywallScreenProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    config.packages[1]?.id || config.packages[0]?.id || ''
  );
  const [codeInput, setCodeInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    expiredNotice ? { type: 'error', text: expiredNotice } : null
  );

  const selectedPlan: PackagePlan =
    config.packages.find((p) => p.id === selectedPlanId) || config.packages[0];

  const waUrl = selectedPlan
    ? buildWhatsappConfirmUrl({
        whatsappNumber: config.whatsappNumber,
        brandName: config.brandName,
        deviceId,
        selectedPlan,
      })
    : `https://wa.me/${config.whatsappNumber}`;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Gagal menyalin ID. Silakan catat ID perangkat secara manual.' });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeCode(codeInput);
    if (!cleaned) {
      setFeedback({ type: 'error', text: 'Masukkan kode aktivasi terlebih dahulu.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/license/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, code: cleaned }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setFeedback({ type: 'error', text: data.error || 'Kode aktivasi tidak valid.' });
        return;
      }

      setFeedback({ type: 'success', text: 'Aktivasi berhasil. Membuka pemutar TV…' });
      window.setTimeout(() => onActivated(data.license), 350);
    } catch {
      setFeedback({ type: 'error', text: 'Tidak dapat terhubung ke server aktivasi. Coba beberapa saat lagi.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen w-full bg-[#070b14] flex items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-5xl bg-[#0f172a] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Kolom Kiri: Brand, Pilihan Paket, Info Pembayaran & ID Perangkat */}
        <div className="lg:col-span-7 p-6 sm:p-8 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col gap-6">
          <div className="flex items-center gap-3.5 select-none">
            <button
              type="button"
              onClick={onBrandTap}
              className="tv-focus flex items-center gap-3.5 text-left rounded-xl cursor-pointer"
              aria-label={config.brandName}
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                <Tv className="w-6 h-6" strokeWidth={2.3} />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-tight">
                  {config.brandName}
                </h1>
                <p className="text-xs font-medium text-emerald-400 mt-0.5">{config.brandTagline}</p>
              </div>
            </button>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
            Pilih paket berlangganan, lakukan pembayaran, lalu kirim bukti transfer ke WhatsApp Admin untuk menerima{' '}
            <span className="text-amber-300 font-semibold">Kode Aktivasi</span>.
          </p>

          {/* 1. Pilih Paket */}
          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold text-slate-400">1. Pilih Paket Layanan</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Pilih paket layanan">
              {config.packages.map((plan) => {
                const isSelected = plan.id === selectedPlan?.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`tv-focus text-left p-4 rounded-2xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#131d33] border-emerald-500 text-white'
                        : 'bg-[#0b1220] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-white">{plan.name}</span>
                      <span className="text-sm font-bold font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                        {plan.priceLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{plan.description}</p>
                    <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
                      Durasi {plan.durationDays} hari
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Metode Pembayaran */}
          <div className="pt-5 border-t border-slate-800/80 space-y-1.5">
            <h2 className="text-xs font-semibold text-amber-300">2. Metode Pembayaran</h2>
            <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">{config.paymentInfo}</p>
          </div>

          {/* Device ID */}
          <div className="pt-5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 mt-auto">
            <div>
              <p className="text-xs text-slate-400">ID Perangkat Anda</p>
              <p
                data-testid="device-id"
                className="text-lg font-mono font-bold text-amber-300 tracking-wider tabular-nums mt-0.5"
              >
                {deviceId}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyId}
              className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copied ? 'ID Disalin' : 'Salin ID'}
            </button>
          </div>
        </div>

        {/* Kolom Kanan: QR WA Admin & Form Kode Aktivasi */}
        <div className="lg:col-span-5 p-6 sm:p-8 bg-[#0b1220] flex flex-col justify-center gap-7">
          <div className="space-y-4 text-center">
            <h2 className="text-xs font-semibold text-emerald-400">3. Konfirmasi &amp; Kirim Bukti Bayar</h2>
            <QrCodeBox value={waUrl} size={204} label="QR Code WhatsApp Admin" />
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              WhatsApp Admin · {formatWhatsappDisplay(config.whatsappNumber)}
            </p>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tv-focus w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Kirim Bukti ke WA Admin
            </a>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Scan QR pakai kamera HP atau ketuk tombol di atas untuk membuka WhatsApp.
            </p>
          </div>

          <div className="pt-6 border-t border-slate-800 space-y-3">
            <label htmlFor="activationCodeInput" className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <KeyRound className="w-3.5 h-3.5 text-amber-300" />
              4. Masukkan Kode Aktivasi
            </label>
            <form onSubmit={handleSubmit} className="space-y-2.5">
              <input
                id="activationCodeInput"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                autoComplete="off"
                placeholder="NK-261225-270124-B-A7F3C91D"
                className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase text-white placeholder-slate-500 focus:border-emerald-500 transition-colors"
              />
              <button
                type="submit"
                disabled={submitting}
                className="tv-focus w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
              >
                {submitting ? 'Memeriksa Kode…' : 'Aktifkan & Buka Aplikasi'}
              </button>
            </form>

            {config.allowTrialPreview && (
              <button
                type="button"
                onClick={onStartTrial}
                className="tv-focus w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 text-emerald-400" />
                Coba Gratis (Mode Preview)
              </button>
            )}

            {feedback && (
              <p
                role="alert"
                className={`text-xs rounded-xl px-3 py-2.5 border leading-relaxed ${
                  feedback.type === 'error'
                    ? 'bg-red-950/50 border-red-800/80 text-red-200'
                    : 'bg-emerald-950/50 border-emerald-800/80 text-emerald-200'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
