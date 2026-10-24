import type { ITask, TaskCut } from '../../types/task';
import type { TrackSort } from '../../types/track';
import { matchesCut } from './membership';

// Компараторы одноразовой сортировки (как у трека). Живут здесь, чтобы
// чистая логика разрезов была самодостаточной для тестов.
export const trackSortComparators: Record<TrackSort, (a: ITask, b: ITask) => number> = {
  new: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  old: (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  alpha: (a, b) => a.title.localeCompare(b.title, 'ru'),
  assignee: (a, b) => {
    const aName = a.assignees?.[0] ?? '';
    const bName = b.assignees?.[0] ?? '';
    if (!aName && !bName) return 0;
    if (!aName) return 1;
    if (!bName) return -1;
    return aName.localeCompare(bName, 'ru');
  },
};

// Одноразовое физическое переупорядочивание задач секции (как
// sortTasksInTrack): порядок в хранилище сдвигается один раз, порядок в
// других разрезах после этого — какой получится (производный).
export function applySortInSection(
  prev: ITask[],
  cut: TaskCut,
  sectionKey: string,
  sort: TrackSort,
): ITask[] {
  const comparator = trackSortComparators[sort];
  const tracked = prev
    .map((task, index) => ({ task, index }))
    .filter(
      ({ task }) => !task.archived && matchesCut(task, cut, sectionKey),
    );
  if (tracked.length < 2) return prev;
  const sorted = tracked.map(({ task }) => task).sort(comparator);
  const result = [...prev];
  tracked.forEach(({ index }, i) => {
    result[index] = sorted[i];
  });
  return result;
}

