/**
 * Opcjonalna integracja z Dyskiem Google wyłącznie w minimalnym zakresie `drive.file`
 * (dostęp tylko do plików utworzonych przez MojaEWP-JPK — brak dostępu do reszty Dysku).
 * Token OAuth2 przechowywany jest wyłącznie w pamięci operacyjnej karty przeglądarki.
 */
export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

interface TokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => TokenClient;
}

interface GoogleGlobal {
  accounts?: {
    oauth2?: GoogleAccountsOAuth2;
  };
}

let gsiScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  const existing = (window as unknown as { google?: GoogleGlobal }).google;
  if (existing?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (!gsiScriptPromise) {
    gsiScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gsiScriptPromise = null;
        reject(
          new Error(
            'Nie udało się załadować biblioteki logowania Google (sprawdź połączenie z internetem).',
          ),
        );
      };
      document.head.appendChild(script);
    });
  }

  return gsiScriptPromise;
}

export async function requestGoogleDriveAccessToken(
  clientId: string,
): Promise<string> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error(
      'Najpierw wpisz swój Google OAuth Client ID (z Google Cloud Console), aby połączyć Dysk Google.',
    );
  }

  await loadGoogleIdentityScript();
  const oauth2 = (window as unknown as { google?: GoogleGlobal }).google?.accounts
    ?.oauth2;
  if (!oauth2) {
    throw new Error('Biblioteka Google Identity Services nie jest gotowa.');
  }

  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: trimmed,
      scope: GOOGLE_DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description ||
                'Autoryzacja Dysku Google została anulowana lub nie powiodła się.',
            ),
          );
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.message || 'Okno logowania Google zostało zamknięte przed zakończeniem.',
          ),
        );
      },
    });
    client.requestAccessToken({ prompt: 'consent' });
  });
}

export async function uploadBackupToGoogleDrive(
  accessToken: string,
  fileName: string,
  content: string,
): Promise<{ id: string; name: string }> {
  const boundary = `moja_ewp_${crypto.randomUUID().replace(/-/g, '')}`;
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
  };

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );

  if (!response.ok) {
    throw new Error(
      `Dysk Google zwrócił błąd HTTP ${response.status} podczas wysyłania kopii.`,
    );
  }

  return (await response.json()) as { id: string; name: string };
}

export interface GoogleDriveBackupItem {
  id: string;
  name: string;
  modifiedTime?: string;
}

export async function listGoogleDriveBackups(
  accessToken: string,
): Promise<GoogleDriveBackupItem[]> {
  const q = encodeURIComponent(
    "name contains 'MojaEWP_JPK_kopia_' and trashed = false",
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=20&fields=files(id,name,modifiedTime)`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    throw new Error(
      `Nie udało się pobrać listy kopii z Dysku Google (HTTP ${response.status}).`,
    );
  }

  const data = (await response.json()) as { files?: GoogleDriveBackupItem[] };
  return data.files ?? [];
}

export async function downloadGoogleDriveFile(
  accessToken: string,
  fileId: string,
): Promise<string> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    throw new Error(
      `Nie udało się pobrać pliku kopii z Dysku Google (HTTP ${response.status}).`,
    );
  }

  return response.text();
}
