import { ITrack } from '../types/track';

export const TRACKS_STORAGE_KEY = 'dk_tracks';
export const DEFAULT_TRACK_ID = 'default';
export const DEFAULT_TRACK_NAME = 'Задачи';

export function createDefaultTrack(): ITrack {
  return { id: DEFAULT_TRACK_ID, name: DEFAULT_TRACK_NAME };
}

function isValidTrack(value: unknown): value is ITrack {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ITrack).id === 'string' &&
    typeof (value as ITrack).name === 'string'
  );
}

export function loadTracksFromStorage(): ITrack[] {
  try {
    const raw = localStorage.getItem(TRACKS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const tracks = parsed
          .filter(isValidTrack)
          .map((track) => ({ id: track.id, name: track.name }));
        if (tracks.length > 0) {
          return tracks;
        }
      }
    }
  } catch (error) {
    console.error('Ошибка чтения треков из localStorage:', error);
  }

  return [createDefaultTrack()];
}

export function saveTracksToStorage(tracks: ITrack[]): void {
  try {
    localStorage.setItem(TRACKS_STORAGE_KEY, JSON.stringify(tracks));
  } catch (error) {
    console.error('Ошибка сохранения треков в localStorage:', error);
  }
}
