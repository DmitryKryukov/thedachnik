export const TRACK_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'violet',
  'pink',
] as const;

export type TrackColor = (typeof TRACK_COLORS)[number];

export const TRACK_ICONS = [
  'folder',
  'calendar',
  'case',
  'flask',
  'pencil',
  'signal',
  'code-block',
  'rocket',
  'fire',
  'flag',
  'cross',
  'pause',
  'play',
] as const;

export type TrackIcon = (typeof TRACK_ICONS)[number];

export const TRACK_SORTS = ['new', 'old', 'alpha', 'assignee'] as const;

export type TrackSort = (typeof TRACK_SORTS)[number];

export interface ITrack {
  id: string;
  name: string;
  color?: TrackColor;
  icon?: TrackIcon;
  archived?: boolean;
}