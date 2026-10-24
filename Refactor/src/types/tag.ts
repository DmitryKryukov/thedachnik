import type { TrackColor, TrackIcon } from './track';

export { TRACK_COLORS as TAG_COLORS, TRACK_ICONS as TAG_ICONS } from './track';

// Тег — сущность разреза «по тегам»: оформление колонки, автоматизация и
// порядок ленты. Задачи при этом хранят теги строками: имя тега — его
// идентичность (уникально без учёта регистра), поэтому `id` не нужен.
export interface ITag {
  name: string;
  color?: TrackColor;
  icon?: TrackIcon;
  /**
   * Автозавершение: задача, получившая этот тег перетаскиванием в колонку
   * разреза или команд-добавлением, отмечается галочкой (статус Closed)
   * в той же undo-точке, что и добавление значения.
   */
  completeOnAdd?: boolean;
  archived?: boolean;
}
