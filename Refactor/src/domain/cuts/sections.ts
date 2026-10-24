import { ASSIGNEES, TASK_TYPES, type ITask, type TaskCut } from '../../types/task';
import type { ITrack } from '../../types/track';
import { CUT_NONE_KEY, assigneeSectionKey, tagSectionKey } from './keys';
import type { CutSection, CutTranslate } from './types';

// Набор секций разреза: «Без …» всегда первая и всегда в наборе; треки —
// порядок ленты; исполнители — порядок справочника ASSIGNEES; типы — порядок
// TASK_TYPES; теги — по алфавиту (сложенные по регистру). Секции строятся
// из всех активных задач — поиск и фильтр статуса сужают содержимое секций,
// но не их набор.
export function buildCutSections(
  cut: TaskCut,
  tracks: ITrack[],
  activeTasks: ITask[],
  t: CutTranslate,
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
      // Тип обязателен: задача всегда попадает в свою секцию типа
      // (отсутствующее значение в хранилище означает дефолт), поэтому
      // «Без типа» в наборе нет — секции фиксированного справочника
      // выводятся все, даже пустые.
      return TASK_TYPES.map((type) => ({
        key: type,
        title: t(`type.${type}`),
      }));
    case 'tag': {
      // Теги без справочника: ключ — сложенное по lowercase написание,
      // в шапке — первое встреченное написание. Порядок — по алфавиту.
      const firstWritings = new Map<string, string>();
      for (const task of activeTasks) {
        for (const tag of task.tags ?? []) {
          const folded = tag.toLowerCase();
          if (!firstWritings.has(folded)) {
            firstWritings.set(folded, tag);
          }
        }
      }
      const foldedTags = [...firstWritings.entries()].sort((a, b) =>
        a[1].localeCompare(b[1], 'ru'),
      );
      return [
        { key: CUT_NONE_KEY, title: t('cut.withoutTags') },
        ...foldedTags.map(([folded, writing]) => ({
          key: tagSectionKey(folded),
          title: writing,
        })),
      ];
    }
  }
}

