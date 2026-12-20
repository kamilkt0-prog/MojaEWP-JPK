interface WritableFileStreamLike {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FileHandleLike {
  createWritable: () => Promise<WritableFileStreamLike>;
}

export interface BackupDirectoryHandle {
  name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<FileHandleLike>;
}

type DirectoryPickerFn = (options?: {
  mode?: 'read' | 'readwrite';
}) => Promise<BackupDirectoryHandle>;

function getDirectoryPicker(): DirectoryPickerFn | undefined {
  const win = window as unknown as { showDirectoryPicker?: DirectoryPickerFn };
  return win.showDirectoryPicker;
}

/**
 * Czy przeglądarka obsługuje wybór lokalnego folderu (Chrome, Edge, Opera — także folder Dysku Google / OneDrive).
 */
export function isDirectoryPickerSupported(): boolean {
  return typeof window !== 'undefined' && typeof getDirectoryPicker() === 'function';
}

/**
 * Otwiera systemowy wybór folderu do zapisu kopii zapasowych.
 * Zwraca null, jeśli użytkownik anulował okno wyboru.
 */
export async function pickBackupDirectory(): Promise<{
  handle: BackupDirectoryHandle;
  name: string;
} | null> {
  const picker = getDirectoryPicker();
  if (!picker) {
    throw new Error(
      'Twoja przeglądarka nie obsługuje bezpośredniego zapisu do wybranego folderu. Użyj przycisku „Eksportuj do pliku” (np. w Chrome/Edge wybór folderu jest dostępny).',
    );
  }

  try {
    const handle = await picker({ mode: 'readwrite' });
    return { handle, name: handle.name };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

/**
 * Zapisuje tekstowy plik kopii zapasowej bezpośrednio w wybranym folderze na dysku.
 */
export async function writeTextFileToDirectory(
  handle: BackupDirectoryHandle,
  fileName: string,
  content: string,
): Promise<void> {
  const fileHandle = await handle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}
