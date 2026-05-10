import * as FileSystem from 'expo-file-system';

const CACHE_DIR = `${FileSystem.cacheDirectory}covers/`;

async function ensureCacheDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(CACHE_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
  }
}

function safeFilename(key: string): string {
  return key.replace(/[^a-z0-9]/gi, '_').toLowerCase();
}

export async function cacheImage(
  url: string,
  key: string,
): Promise<string | null> {
  await ensureCacheDir();
  const path = `${CACHE_DIR}${safeFilename(key)}.jpg`;

  const info = await FileSystem.getInfoAsync(path);
  if (info.exists) return path;

  try {
    const result = await FileSystem.downloadAsync(url, path);
    return result.status === 200 ? result.uri : null;
  } catch {
    return null;
  }
}

export function getCachedPath(key: string): string {
  return `${CACHE_DIR}${safeFilename(key)}.jpg`;
}
