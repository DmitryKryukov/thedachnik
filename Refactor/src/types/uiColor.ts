export const UI_COLORS = [
  'gray',
  'pink',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'violet',
  'magenta',
] as const;

export type UiColor = (typeof UI_COLORS)[number];

// Порядок ряда эмоций по макету Account: «радость» — первая и по умолчанию.
export const AVATAR_EMOTIONS = ['joy', 'smile', 'wink', 'wow', 'smug'] as const;

export type AvatarEmotion = (typeof AVATAR_EMOTIONS)[number];
