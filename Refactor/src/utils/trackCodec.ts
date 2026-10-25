import { type ITrack, TRACK_COLORS, TRACK_ICONS } from '../types/track';

export const DEFAULT_TRACK_ID = 'default';

export function isValidTrack(value: unknown): value is ITrack {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const track = value as Record<string, unknown>;
  return (
    typeof track.id === 'string' && Boolean(track.id.trim()) &&
    typeof track.name === 'string' &&
    (track.color === undefined || (TRACK_COLORS as readonly unknown[]).includes(track.color)) &&
    (track.icon === undefined || (TRACK_ICONS as readonly unknown[]).includes(track.icon)) &&
    [track.archived, track.excludedFromCuts, track.completeOnMove, track.separator].every(
      (flag) => flag === undefined || typeof flag === 'boolean',
    )
  );
}

export function normalizeTrack(track: ITrack): ITrack {
  return {
    id: track.id,
    name: track.name,
    ...(track.color ? { color: track.color } : {}),
    ...(track.icon ? { icon: track.icon } : {}),
    ...(track.archived ? { archived: true } : {}),
    ...(track.excludedFromCuts ? { excludedFromCuts: true } : {}),
    ...(track.completeOnMove ? { completeOnMove: true } : {}),
    // Булев флаг сохраняется как есть: false каноничен для derive-прохода
    // кодека доски (линия с флагом false колонкой остаётся колонкой), а в
    // снимок после normalize-прохода чистки ложных значений не попадают.
    ...(typeof track.separator === 'boolean' ? { separator: track.separator } : {}),
  };
}
