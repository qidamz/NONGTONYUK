import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Lock, LogOut, Settings, ShieldCheck, X } from 'lucide-react';
import type { AppConfig } from '../types/tv';
import { formatDisplayDateId } from '../utils/license';

interface AdminModalProps {
  open: boolean;
  config: AppConfig;
  defaultDeviceId: string;
  onClose: () => void;
  onConfigUpdated: (next: AppConfig) => void;
}

export function AdminModal({
  open,
  config,
  defaultDeviceId,
  onClose,
  onConfigUpdated,
}: AdminModalProps) {
  const [adminStatus, setAdminStatus] = useState<{ configured: boolean; envLocked: boolean } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<'generator' | 'settings'>('generator');

  // Generator state
  const [targetDeviceId, setTargetDeviceId] = useState(defaultDeviceId);
  const [selectedPlanId, setSelectedPlanId] = useState(config.packages[1]?.id || config.packages[0]?.id || '');
  const [customDays, setCustomDays] = useState('');
  const [generated, setGenerated] = useState<{
    code: string;
    deviceId: string;
    packageName: string;
    expiresAt: string;
  } | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Settings state
  const [draft, setDraft] = useState<AppConfig>(config);
  const [saveMessage, setSaveMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTargetDeviceId(defaultDeviceId);
    setDraft(config);
    setAuthError(null);
    setSaveMessage(null);

    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((data) => setAdminStatus(data))
      .catch(() => setAdminStatus({ configured: false, envLocked: false }));
  }, [open, defaultDeviceId, config]);

  if (!open) return null;

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    const endpoint = adminStatus?.configured ? '/api/admin/login' : '/api/admin/setup';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Gagal masuk Panel Admin.');
        return;
      }
      setToken(data.token);
      setPasscode('');
      setAdminStatus((prev) => ({ configured: true, envLocked: prev?.envLocked ?? false }));
    } catch {
      setAuthError('Tidak dapat terhubung ke server.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
    setGenerated(null);
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setGenError(null);
    setGenerated(null);

    const payload: Record<string, unknown> = {
      deviceId: targetDeviceId.trim().toUpperCase(),
      packageId: selectedPlanId,
    };
    if (customDays.trim()) {
      const parsedDays = Number(customDays);
      if (Number.isInteger(parsedDays) && parsedDays > 0) {
        payload.customDays = parsedDays;
      }
    }

    try {
      const res = await fetch('/api/license/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 401) {
        setToken(null);
        setAuthError('Sesi berakhir. Silakan login kembali.');
        return;
      }
      if (!res.ok) {
        setGenError(data.error || 'Gagal membuat kode.');
        return;
      }
      setGenerated(data);
    } catch {
      setGenError('Gagal terhubung ke server.');
    }
  };

  const handleCopyCode = async () => {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(generated.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setSaveMessage(null);

    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          brandName: draft.brandName,
          brandTagline: draft.brandTagline,
          whatsappNumber: draft.whatsappNumber,
          paymentInfo: draft.paymentInfo,
          promoTitle: draft.promoTitle,
          promoDescription: draft.promoDescription,
          allowTrialPreview: draft.allowTrialPreview,
          masterSources: draft.masterSources,
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setToken(null);
        setAuthError('Sesi berakhir. Silakan login kembali.');
        return;
      }
      if (!res.ok) {
        setSaveMessage({ type: 'err', text: data.error || 'Gagal menyimpan pengaturan.' });
        return;
      }
      onConfigUpdated(data.config);
      setSaveMessage({ type: 'ok', text: 'Pengaturan & server master berhasil diperbarui.' });
    } catch {
      setSaveMessage({ type: 'err', text: 'Gagal terhubung ke server.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Panel Admin"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[#0f172a] border border-slate-700 rounded-3xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-300" />
            <h2 className="text-base font-bold text-white">Panel Admin · {config.brandName}</h2>
          </div>
          <div className="flex items-center gap-1.5">
            {token && (
              <button
                type="button"
                onClick={handleLogout}
                className="tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel admin"
              className="tv-focus p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {!token ? (
            <form onSubmit={handleAuthSubmit} className="max-w-sm mx-auto space-y-4 py-4">
              <div className="text-center space-y-1.5">
                <div className="w-11 h-11 mx-auto rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center">
                  <Lock className="w-5 h-5 text-amber-300" />
                </div>
                <h3 className="text-base font-bold text-white">
                  {adminStatus?.configured ? 'Masuk Panel Admin' : 'Atur PIN Admin Pertama Kali'}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {adminStatus?.configured
                    ? 'Masukkan PIN Admin untuk membuat kode aktivasi dan mengelola sumber server master.'
                    : 'Buat PIN Admin baru (minimal 4 karakter) untuk mengamankan generator kode dan pengaturan aplikasi.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="adminPasscodeInput" className="block text-xs font-semibold text-slate-300">
                  PIN / Kata Sandi Admin
                </label>
                <input
                  id="adminPasscodeInput"
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  required
                  minLength={4}
                  placeholder="Minimal 4 karakter"
                  className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500"
                />
              </div>

              {authError && (
                <p role="alert" className="text-xs text-red-200 bg-red-950/50 border border-red-800/80 rounded-xl px-3 py-2">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="tv-focus w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
              >
                {authLoading
                  ? 'Memproses…'
                  : adminStatus?.configured
                    ? 'Buka Panel Admin'
                    : 'Simpan PIN & Masuk'}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-1 p-1 bg-[#070b14] rounded-xl border border-slate-800 w-fit">
                <button
                  type="button"
                  onClick={() => setTab('generator')}
                  className={`tv-focus inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    tab === 'generator'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Generator Kode
                </button>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className={`tv-focus inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    tab === 'settings'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  Pengaturan &amp; Server
                </button>
              </div>

              {tab === 'generator' ? (
                <form onSubmit={handleGenerate} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="genDeviceId" className="block text-xs font-semibold text-slate-300">
                        ID Perangkat Pelanggan
                      </label>
                      <input
                        id="genDeviceId"
                        type="text"
                        required
                        value={targetDeviceId}
                        onChange={(e) => setTargetDeviceId(e.target.value.toUpperCase())}
                        placeholder="NK-ABCD-1234"
                        className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase text-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="genPlan" className="block text-xs font-semibold text-slate-300">
                        Paket Langganan
                      </label>
                      <select
                        id="genPlan"
                        value={selectedPlanId}
                        onChange={(e) => setSelectedPlanId(e.target.value)}
                        className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                      >
                        {config.packages.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.durationDays} hari)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-w-xs">
                    <label htmlFor="genCustomDays" className="block text-xs font-semibold text-slate-300">
                      Durasi Khusus (opsional, hari)
                    </label>
                    <input
                      id="genCustomDays"
                      type="number"
                      min={1}
                      max={3650}
                      value={customDays}
                      onChange={(e) => setCustomDays(e.target.value)}
                      placeholder="Kosongkan untuk ikuti paket"
                      className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3.5 py-2 text-sm font-mono tabular-nums text-white"
                    />
                  </div>

                  {genError && (
                    <p role="alert" className="text-xs text-red-200 bg-red-950/50 border border-red-800/80 rounded-xl px-3 py-2">
                      {genError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="tv-focus px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                  >
                    Buat Kode Aktivasi
                  </button>

                  {generated && (
                    <div className="mt-4 pt-4 border-t border-slate-800 space-y-2.5">
                      <p className="text-xs text-emerald-400 font-semibold">
                        Kode berhasil dibuat · Berlaku s/d {formatDisplayDateId(generated.expiresAt)}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#070b14] border border-slate-700 rounded-xl p-3.5">
                        <code className="text-sm sm:text-base font-mono font-bold text-amber-300 break-all">
                          {generated.code}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer shrink-0"
                        >
                          {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedCode ? 'Disalin' : 'Salin'}
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              ) : (
                <form onSubmit={handleSaveConfig} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="cfgBrand" className="block text-xs font-semibold text-slate-300">
                        Nama Aplikasi
                      </label>
                      <input
                        id="cfgBrand"
                        type="text"
                        required
                        value={draft.brandName}
                        onChange={(e) => setDraft({ ...draft, brandName: e.target.value })}
                        className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="cfgTagline" className="block text-xs font-semibold text-slate-300">
                        Tagline
                      </label>
                      <input
                        id="cfgTagline"
                        type="text"
                        value={draft.brandTagline}
                        onChange={(e) => setDraft({ ...draft, brandTagline: e.target.value })}
                        className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="cfgWa" className="block text-xs font-semibold text-slate-300">
                      Nomor WhatsApp Admin (format 628…)
                    </label>
                    <input
                      id="cfgWa"
                      type="text"
                      required
                      value={draft.whatsappNumber}
                      onChange={(e) => setDraft({ ...draft, whatsappNumber: e.target.value })}
                      className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="cfgPay" className="block text-xs font-semibold text-slate-300">
                      Informasi Pembayaran
                    </label>
                    <textarea
                      id="cfgPay"
                      rows={2}
                      value={draft.paymentInfo}
                      onChange={(e) => setDraft({ ...draft, paymentInfo: e.target.value })}
                      className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                    />
                  </div>

                  {draft.masterSources.map((src, idx) => (
                    <div key={src.id} className="space-y-1.5">
                      <label htmlFor={`cfgSrc-${src.id}`} className="block text-xs font-semibold text-slate-300">
                        URL {src.label}
                      </label>
                      <input
                        id={`cfgSrc-${src.id}`}
                        type="url"
                        required
                        value={src.url}
                        onChange={(e) => {
                          const next = [...draft.masterSources];
                          next[idx] = { ...src, url: e.target.value };
                          setDraft({ ...draft, masterSources: next });
                        }}
                        className="tv-focus w-full bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100"
                      />
                    </div>
                  ))}

                  <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.allowTrialPreview}
                      onChange={(e) => setDraft({ ...draft, allowTrialPreview: e.target.checked })}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span className="text-xs text-slate-200">
                      Izinkan tombol &ldquo;Coba Gratis (Mode Preview)&rdquo; di layar aktivasi
                    </span>
                  </label>

                  {saveMessage && (
                    <p
                      role="alert"
                      className={`text-xs rounded-xl px-3 py-2 border ${
                        saveMessage.type === 'ok'
                          ? 'bg-emerald-950/50 border-emerald-800/80 text-emerald-200'
                          : 'bg-red-950/50 border-red-800/80 text-red-200'
                      }`}
                    >
                      {saveMessage.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={saving}
                    className="tv-focus px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                  >
                    {saving ? 'Menyimpan…' : 'Simpan Pengaturan'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
