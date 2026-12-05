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
  'task-list',
  'team',
  'calendar',
  'case',
  'flask',
  'pencil',
  'signal',
  'code-block',
  'rocket',
  'rocket-stroke',
  'fire',
  'flag',
  'cross',
  'pause',
  'play',
  'bug-fill',
  // Иконки типов задач: доступны и для треков.
  'new-component',
  'improvement',
  'tokens',
  'docs',
  'epic',
  'other',
  'sprint',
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
  /**
   * Сепаратор: колонка-линия между треками. Состояние хранится явно:
   * имя после трима состоит из дефисов и у трека нет задач (включая
   * архивные). Сепаратор выводится только в ленте «по трекам», задач
   * не держит, не архивируется — только удаляется.
   */
  separator?: boolean;
  /**
   * Трек исключён из альтернативных разрезов: его задачи не выводятся
   * ни в одном разрезе, кроме «по трекам» (содержимое и счётчики секций;
   * набор секций не сужается).
   */
  excludedFromCuts?: boolean;
  /**
   * Автозавершение: задача, перенесённая драгом в этот трек, отмечается
   * галочкой (статус Closed) в той же undo-точке, что и перенос.
   */
  completeOnMove?: boolean;
}