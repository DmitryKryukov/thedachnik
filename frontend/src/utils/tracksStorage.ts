import type { ITrack } from '../types/track';
import { isValidTrack, normalizeTrack } from './trackCodec';
import { allowStorageWrites, protectStorageKey, readStorageValue, writeStorageValue, type StorageWriteResult } from './storageAdapter';

export { DEFAULT_TRACK_ID } from './trackCodec';
export const TRACKS_STORAGE_KEY = 'dk_tracks';

export function loadTracksFromStorage(): ITrack[] {
  const read = readStorageValue(TRACKS_STORAGE_KEY);
  if (!read.ok) {
    console.error('Ошибка чтения треков из localStorage:', read.error);
    return [];
  }
  if (read.value === null) return [];
  try {
    const parsed: unknown = JSON.parse(read.value);
    if (!Array.isArray(parsed)) throw new Error('Треки — не массив');
    const ids = new Set<string>();
    const tracks = parsed.map((track: unknown) => {
      if (!isValidTrack(track)) throw new Error('Некорректный трек в хранилище');
      if (ids.has(track.id)) throw new Error('Повторяющийся идентификатор трека');
      ids.add(track.id);
      return normalizeTrack(track);
    });
    allowStorageWrites(TRACKS_STORAGE_KEY);
    return tracks;
  } catch (error) {
    protectStorageKey(TRACKS_STORAGE_KEY, error);
    console.error('Ошибка загрузки треков из localStorage:', error);
    return [];
  }
}

export function saveTracksToStorage(tracks: ITrack[]): StorageWriteResult {
  const result = writeStorageValue(TRACKS_STORAGE_KEY, JSON.stringify(tracks));
  if (!result.ok) console.error('Ошибка сохранения треков в localStorage:', result.error);
  return result;
}
