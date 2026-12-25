import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsappConfirmUrl,
  formatDateYYMMDD,
  formatWhatsappDisplay,
  formatWhatsappNumber,
  generateDeviceId,
  getDaysRemaining,
  isLicenseValid,
  normalizeCode,
  parseDateYYMMDD,
} from './license';

test('date YYMMDD round-trip and validation', () => {
  const dt = new Date(Date.UTC(2026, 11, 25, 12, 0, 0));
  const encoded = formatDateYYMMDD(dt);
  assert.equal(encoded, '261225');
  const decoded = parseDateYYMMDD(encoded);
  assert.ok(decoded);
  assert.equal(decoded?.getUTCFullYear(), 2026);
  assert.equal(decoded?.getUTCMonth(), 11);
  assert.equal(decoded?.getUTCDate(), 25);
  assert.equal(parseDateYYMMDD('261399'), null);
  assert.equal(parseDateYYMMDD('invalid'), null);
});

test('isLicenseValid and getDaysRemaining check expiry properly', () => {
  const now = new Date('2026-12-25T00:00:00.000Z');
  const future = new Date('2027-01-24T00:00:00.000Z').toISOString();
  const past = new Date('2026-12-20T00:00:00.000Z').toISOString();

  assert.equal(
    isLicenseValid(
      {
        active: true,
        mode: 'code',
        deviceId: 'NK-1234-ABCD',
        packageName: 'Bulanan',
        packageCode: 'B',
        activatedAt: now.toISOString(),
        expiresAt: future,
      },
      now
    ),
    true
  );
  assert.equal(getDaysRemaining(future, now), 30);

  assert.equal(
    isLicenseValid(
      {
        active: true,
        mode: 'code',
        deviceId: 'NK-1234-ABCD',
        packageName: 'Bulanan',
        packageCode: 'B',
        activatedAt: now.toISOString(),
        expiresAt: past,
      },
      now
    ),
    false
  );
  assert.equal(getDaysRemaining(past, now), 0);
});

test('device id and whatsapp URL formatting', () => {
  assert.equal(generateDeviceId('a1b2c3d4'), 'NK-A1B2-C3D4');
  assert.equal(formatWhatsappNumber('0896-1094-9350'), '6289610949350');
  assert.equal(formatWhatsappDisplay('6289610949350'), '+62 896-1094-9350');
  assert.equal(normalizeCode('  nk-261225-270124-b-a7f3c91d '), 'NK-261225-270124-B-A7F3C91D');

  const url = buildWhatsappConfirmUrl({
    whatsappNumber: '6289610949350',
    brandName: 'NONGTON KEH',
    deviceId: 'NK-A1B2-C3D4',
    selectedPlan: {
      id: 'monthly',
      code: 'B',
      name: 'Paket 1 Bulan',
      durationDays: 30,
      priceLabel: 'Rp 25.000',
      description: 'Akses penuh 30 hari',
    },
  });
  assert.ok(url.startsWith('https://wa.me/6289610949350?text='));
  assert.ok(decodeURIComponent(url).includes('NK-A1B2-C3D4'));
});
