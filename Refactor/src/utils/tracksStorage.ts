import { ITrack, TRACK_COLORS, TRACK_ICONS } from '../types/track';

export const TRACKS_STORAGE_KEY = 'dk_tracks';
export const DEFAULT_TRACK_ID = 'default';

function isValidTrack(value: unknown): value is ITrack {
  const track = value as ITrack;
  if (
    typeof value !== 'object' ||
    value === null ||
    typeof track.id !== 'string' ||
    typeof track.name !== 'string'
  ) {
    return false;
  }
  return true;
}

function normalizeTrack(track: ITrack): ITrack {
  const color = (TRACK_COLORS as readonly unknown[]).includes(track.color)
    ? track.color
    : undefined;
  const icon = (TRACK_ICONS as readonly unknown[]).includes(track.icon)
    ? track.icon
    : undefined;
  return {
    id: track.id,
    name: track.name,
    ...(color ? { color } : {}),
    ...(icon ? { icon } : {}),
    ...(track.archived ? { archived: true } : {}),
  };
}

export function loadTracksFromStorage(): ITrack[] {
  try {
    const raw = localStorage.getItem(TRACKS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const tracks = parsed
          .filter(isValidTrack)
          .map((track) => normalizeTrack(track));
        if (tracks.length > 0) {
          return tracks;
        }
      }
    }
  } catch (error) {
    console.error('Ошибка чтения треков из localStorage:', error);
  }

  return [];
}

export function saveTracksToStorage(tracks: ITrack[]): void {
  try {
    localStorage.setItem(TRACKS_STORAGE_KEY, JSON.stringify(tracks));
  } catch (error) {
    console.error('Ошибка сохранения треков в localStorage:', error);
  }
}
