import { describe, expect, it } from 'vitest';
import {
  computeSha256Hex,
  decryptBackupJson,
  encryptBackupJson,
  isEncryptedBackupJson,
} from '../backupCrypto';

describe('Szyfrowanie kopii zapasowej AES-256-GCM i skrót SHA-256', () => {
  const samplePlain = JSON.stringify({
    app: 'MojaEWP-JPK',
    note: 'Zażółć gęślą jaźń — ĄĆĘŁŃÓŚŹŻ',
    amountGrosze: 123_456,
  });

  it('poprawnie szyfruje i odszyfrowuje kopię JSON z polskimi znakami UTF-8', async () => {
    const encrypted = await encryptBackupJson(
      samplePlain,
      'TajneHaslo2027!',
      '2027-05-01T10:00:00.000Z',
    );

    expect(isEncryptedBackupJson(encrypted)).toBe(true);
    expect(encrypted).not.toContain('Zażółć');

    const decrypted = await decryptBackupJson(encrypted, 'TajneHaslo2027!');
    expect(decrypted.ok).toBe(true);
    if (!decrypted.ok) return;
    expect(decrypted.plainJson).toBe(samplePlain);
  });

  it('odrzuca błędne hasło z czytelnym komunikatem po polsku', async () => {
    const encrypted = await encryptBackupJson(samplePlain, 'PoprawneHaslo1');
    const decrypted = await decryptBackupJson(encrypted, 'ZleHaslo999');

    expect(decrypted.ok).toBe(false);
    if (decrypted.ok) return;
    expect(decrypted.error).toContain('Nie udało się odszyfrować');
  });

  it('odrzuca zmodyfikowany (uszkodzony) szyfrogram AES-GCM', async () => {
    const encrypted = await encryptBackupJson(samplePlain, 'HasloTestowe123');
    const parsed = JSON.parse(encrypted) as { ciphertextBase64: string };
    const chars = parsed.ciphertextBase64.split('');
    chars[0] = chars[0] === 'A' ? 'B' : 'A';
    parsed.ciphertextBase64 = chars.join('');

    const decrypted = await decryptBackupJson(
      JSON.stringify(parsed),
      'HasloTestowe123',
    );
    expect(decrypted.ok).toBe(false);
  });

  it('rozpoznaje plik zaszyfrowany vs jawny JSON', async () => {
    const encrypted = await encryptBackupJson(samplePlain, 'HasloBezpieczne1');
    expect(isEncryptedBackupJson(encrypted)).toBe(true);
    expect(isEncryptedBackupJson(samplePlain)).toBe(false);
    expect(isEncryptedBackupJson('not json')).toBe(false);
  });

  it('wymusza minimalną długość hasła oraz wylicza poprawny skrót SHA-256', async () => {
    await expect(encryptBackupJson(samplePlain, '12345')).rejects.toThrow(
      /co najmniej 6 znaków/,
    );

    const hash = await computeSha256Hex('MojaEWP-JPK');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const hash2 = await computeSha256Hex('MojaEWP-JPK');
    expect(hash2).toBe(hash);
  });
});
