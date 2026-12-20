export const PBKDF2_ITERATIONS = 310_000;
export const MIN_BACKUP_PASSWORD_LENGTH = 6;

export interface EncryptedBackupEnvelope {
  app: 'MojaEWP-JPK';
  encrypted: true;
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  exportedAt: string;
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'Przeglądarka nie udostępnia interfejsu Web Crypto (wymagany bezpieczny kontekst HTTPS lub localhost).',
    );
  }
  return subtle;
}

/**
 * Bezpieczna konwersja tablicy bajtów do Base64 (działa również dla dużych plików PDF/XML).
 */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Bezpieczna konwersja Base64 do Uint8Array z własnym ArrayBuffer.
 */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function utf8ToBytes(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const copy = new Uint8Array(buffer);
  copy.set(encoded);
  return copy;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const baseKey = await subtle.importKey(
    'raw',
    utf8ToBytes(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

/**
 * Wylicza skrót SHA-256 w formacie szesnastkowym (do weryfikacji integralności plików XML i UPO).
 */
export async function computeSha256Hex(text: string): Promise<string> {
  const subtle = getSubtle();
  const digest = await subtle.digest('SHA-256', utf8ToBytes(text));
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Sprawdza, czy podany tekst JSON jest zaszyfrowaną kopią zapasową MojaEWP-JPK (AES-256-GCM).
 */
export function isEncryptedBackupJson(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as Partial<EncryptedBackupEnvelope>;
    return (
      Boolean(parsed) &&
      parsed.app === 'MojaEWP-JPK' &&
      parsed.encrypted === true &&
      parsed.cipher === 'AES-256-GCM'
    );
  } catch {
    return false;
  }
}

/**
 * Szyfruje jawny JSON kopii zapasowej hasłem użytkownika (PBKDF2-SHA256 + AES-256-GCM).
 */
export async function encryptBackupJson(
  plainJson: string,
  password: string,
  exportedAt = new Date().toISOString(),
): Promise<string> {
  if (password.length < MIN_BACKUP_PASSWORD_LENGTH) {
    throw new Error(
      `Hasło szyfrowania musi mieć co najmniej ${MIN_BACKUP_PASSWORD_LENGTH} znaków.`,
    );
  }

  const subtle = getSubtle();
  const salt = new Uint8Array(new ArrayBuffer(16));
  const iv = new Uint8Array(new ArrayBuffer(12));
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKey(password, salt, PBKDF2_ITERATIONS, ['encrypt']);
  const encryptedBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    utf8ToBytes(plainJson),
  );

  const envelope: EncryptedBackupEnvelope = {
    app: 'MojaEWP-JPK',
    encrypted: true,
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-256-GCM',
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encryptedBuf)),
    exportedAt,
  };

  return JSON.stringify(envelope, null, 2);
}

/**
 * Odszyfrowuje plik kopii zapasowej AES-256-GCM za pomocą hasła użytkownika.
 */
export async function decryptBackupJson(
  rawText: string,
  password: string,
): Promise<{ ok: true; plainJson: string } | { ok: false; error: string }> {
  if (!password) {
    return { ok: false, error: 'Wpisz hasło, aby odszyfrować kopię zapasową.' };
  }

  let env: Partial<EncryptedBackupEnvelope>;
  try {
    env = JSON.parse(rawText) as Partial<EncryptedBackupEnvelope>;
  } catch {
    return { ok: false, error: 'Wybrany plik nie jest poprawnym plikiem JSON.' };
  }

  if (
    env.app !== 'MojaEWP-JPK' ||
    env.encrypted !== true ||
    env.cipher !== 'AES-256-GCM' ||
    !env.saltBase64 ||
    !env.ivBase64 ||
    !env.ciphertextBase64 ||
    typeof env.iterations !== 'number' ||
    env.iterations < 10_000
  ) {
    return {
      ok: false,
      error: 'Plik nie jest poprawną zaszyfrowaną kopią zapasową MojaEWP-JPK (AES-256-GCM).',
    };
  }

  try {
    const salt = base64ToBytes(env.saltBase64);
    const iv = base64ToBytes(env.ivBase64);
    const ciphertext = base64ToBytes(env.ciphertextBase64);

    const key = await deriveAesKey(password, salt, env.iterations, ['decrypt']);
    const decryptedBuf = await getSubtle().decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext,
    );
    const plainJson = new TextDecoder().decode(decryptedBuf);
    return { ok: true, plainJson };
  } catch {
    return {
      ok: false,
      error:
        'Nie udało się odszyfrować kopii. Sprawdź, czy hasło jest poprawne i czy plik nie został uszkodzony.',
    };
  }
}
