import type { LicenseState, PackagePlan } from '../types/tv';

export function formatDateYYMMDD(date: Date): string {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

export function parseDateYYMMDD(value: string): Date | null {
  if (!/^\d{6}$/.test(value)) return null;
  const yy = Number(value.slice(0, 2));
  const mm = Number(value.slice(2, 4));
  const dd = Number(value.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const year = 2000 + yy;
  const dt = new Date(Date.UTC(year, mm - 1, dd, 23, 59, 59));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) {
    return null;
  }
  return dt;
}

export function formatDisplayDateId(isoString: string): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function getDaysRemaining(expiresAt: string, now = new Date()): number {
  const exp = new Date(expiresAt);
  if (Number.isNaN(exp.getTime())) return 0;
  const diffMs = exp.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

export function isLicenseValid(license: LicenseState | null, now = new Date()): boolean {
  if (!license || !license.active) return false;
  const exp = new Date(license.expiresAt);
  if (Number.isNaN(exp.getTime())) return false;
  return exp.getTime() > now.getTime();
}

export function generateDeviceId(randomBytesHex?: string): string {
  const hex =
    randomBytesHex && randomBytesHex.length >= 8
      ? randomBytesHex.toUpperCase()
      : Array.from({ length: 8 }, () => Math.floor(Math.random() * 16).toString(16))
          .join('')
          .toUpperCase();
  return `NK-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

export function formatWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

export function formatWhatsappDisplay(raw: string): string {
  const digits = formatWhatsappNumber(raw);
  if (digits.startsWith('62') && digits.length >= 10) {
    const rest = digits.slice(2);
    return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`;
  }
  return raw;
}

export function buildWhatsappConfirmUrl(params: {
  whatsappNumber: string;
  brandName: string;
  deviceId: string;
  selectedPlan: PackagePlan;
}): string {
  const phone = formatWhatsappNumber(params.whatsappNumber);
  const message = [
    `Halo Admin ${params.brandName}, saya ingin konfirmasi aktivasi berlangganan:`,
    ``,
    `• Paket: ${params.selectedPlan.name} (${params.selectedPlan.priceLabel})`,
    `• ID Perangkat: ${params.deviceId}`,
    ``,
    `Berikut saya lampirkan bukti pembayarannya. Terima kasih!`,
  ].join('\n');

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}
