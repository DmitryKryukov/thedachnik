import { ASSIGNEES, TASK_TYPES, type ITask, type TaskCut } from '../../types/task';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import { CUT_NONE_KEY, assigneeSectionKey, tagSectionKey } from './keys';
import type { CutSection, CutTranslate } from './types';

// Набор секций разреза: «Без …» всегда первая и всегда в наборе; треки —
// порядок ленты; исполнители — порядок справочника ASSIGNEES; типы — «Без
// типа» + порядок TASK_TYPES; теги — порядок справочника-сущностей
// (ручной, как у треков). Секции строятся из всех активных задач
// и сущностей — поиск и фильтр статуса сужают содержимое секций, но не их
// набор.
export function buildCutSections(
  cut: TaskCut,
  tracks: ITrack[],
  activeTasks: ITask[],
  t: CutTranslate,
  tags: ITag[] = [],
): CutSection[] {
  switch (cut) {
    case 'track':
      return tracks
        .filter((track) => !track.archived)
        .map((track) => ({ key: track.id, title: track.name }));
    case 'assignee': {
      const names = new Set<string>(ASSIGNEES);
      const extraNames = new Set<string>();
      for (const task of activeTasks) {
        for (const name of task.assignees ?? []) {
          if (!names.has(name)) extraNames.add(name);
        }
      }
      return [
        { key: CUT_NONE_KEY, title: t('cut.withoutAssignee') },
        ...[...ASSIGNEES, ...[...extraNames].sort((a, b) => a.localeCompare(b, 'ru'))]
          .map((name) => ({ key: assigneeSectionKey(name), title: name })),
      ];
    }
    case 'type':
      // Тип опционален: «Без типа» — постоянная секция отсутствующего
      // значения (первая, выводится даже пустой); далее секции
      // фиксированного справочника — тоже все, даже пустые.
      return [
        { key: CUT_NONE_KEY, title: t('cut.withoutType') },
        ...TASK_TYPES.map((type) => ({
          key: type,
          title: t(`type.${type}`),
        })),
      ];
    case 'tag': {
      // Теги — сущности: ключ — свёрнутое по lowercase имя, в шапке —
      // каноническое написание сущности. Порядок — порядок массива тегов,
      // как у треков. Архивные теги колонок не строят.
      return [
        { key: CUT_NONE_KEY, title: t('cut.withoutTags') },
        ...tags.filter((tag) => !tag.archived)
          .map((tag) => ({ key: tagSectionKey(tag.name), title: tag.name })),
      ];
    }
  }
}
