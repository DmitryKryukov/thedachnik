import type { TaskCut } from '../../types/task';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';
import { CUT_NONE_KEY, assigneeSectionKey, tagSectionKey, typeSectionKey, separatorSectionKey } from './keys';
import type { CutSection, CutTranslate } from './types';

// Набор секций разреза: «Без …» всегда первая и всегда в наборе; треки —
// порядок ленты; исполнители, теги и типы — сущности: порядок справочника
// (ручной, как у треков). Сепараторы — линии в общем потоке колонок:
// секции строятся по id (имена у линий могут повторяться). Набор секций
// не зависит от задач и фильтров — поиск и фильтр статуса сужают
// содержимое секций, но не их набор.
export function buildCutSections(
  cut: TaskCut,
  tracks: ITrack[],
  t: CutTranslate,
  tags: ITag[] = [],
  types: IType[] = [],
  assignees: IAssignee[] = [],
): CutSection[] {
  switch (cut) {
    case 'track':
      return tracks
        .filter((track) => !track.archived)
        .map((track) => track.separator
          ? { key: track.id, title: track.name, separator: true as const }
          : { key: track.id, title: track.name });
    case 'assignee': {
      // Исполнитель опционален: «Без исполнителя» — постоянная секция
      // отсутствующего значения (первая, выводится даже пустой); далее
      // секции-сущности справочника — тоже все, даже пустые, в ручном
      // порядке. Архивные исполнители колонок не строят. Сепараторы
      // сравниваются по id — линии могут быть с одинаковым именем.
      return [
        { key: CUT_NONE_KEY, title: t('cut.withoutAssignee') },
        ...assignees.filter((assignee) => !assignee.archived)
          .map((assignee) => assignee.separator
            ? { key: separatorSectionKey(assignee.id), title: assignee.name, separator: true as const }
            : { key: assigneeSectionKey(assignee.id), title: assignee.name }),
      ];
    }
    case 'type': {
      // Тип опционален: «Без типа» — постоянная секция отсутствующего
      // значения (первая, выводится даже пустой); далее секции-сущности
      // справочника — тоже все, даже пустые. Архивные типы колонок
      // не строят. Сепараторы выводятся из уникальности имён — ключом
      // секции служит id линии.
      return [
        { key: CUT_NONE_KEY, title: t('cut.withoutType') },
        ...types.filter((type) => !type.archived)
          .map((type) => type.separator
            ? { key: separatorSectionKey(type.id!), title: type.name, separator: true as const }
            : { key: typeSectionKey(type.name), title: type.name }),
      ];
    }
    case 'tag': {
      // Теги — сущности: ключ обычной колонки — свёрнутое по lowercase
      // имя, в шапке — каноническое написание сущности. Порядок — порядок
      // массива тегов, как у треков. Архивные теги колонок не строят.
      // Сепараторы выводятся из уникальности имён — ключом секции служит
      // id линии.
      return [
        { key: CUT_NONE_KEY, title: t('cut.withoutTags') },
        ...tags.filter((tag) => !tag.archived)
          .map((tag) => tag.separator
            ? { key: separatorSectionKey(tag.id!), title: tag.name, separator: true as const }
            : { key: tagSectionKey(tag.name), title: tag.name }),
      ];
    }
  }
}
