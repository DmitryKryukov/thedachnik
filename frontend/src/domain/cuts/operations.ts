import type { ITask, TaskCut } from '../../types/task';
import { CUT_NONE_KEY, cutSectionKeysEqual, cutSectionValue } from './keys';
import { matchesCut } from './membership';
import type { CutSection } from './types';

// Смена значения поля разреза у задачи (чистая): удалить значение
// инстанса-источника, добавить значение цели. targetSection = null —
// только удалить источник (бросок на секцию, где задача уже есть).
// Инстанс с единственным значением чистит поле целиком. trackId не трогается.
export function changeCutValue(
  task: ITask,
  cut: TaskCut,
  sourceSection: CutSection | null,
  targetSection: CutSection | null,
): ITask {
  switch (cut) {
    case 'assignee': {
      // Исполнители — идентификаторы сущностей: значения сравниваются
      // точно, по id. Многозначное поле: источник удаляется, цель
      // добавляется, единственное значение чистит поле.
      const original = task.assignees ?? [];
      const sourceValue = sourceSection ? cutSectionValue(cut, sourceSection.key) : null;
      const rest = original.filter((name) => name !== sourceValue);
      const removed = sourceValue !== null && original.includes(sourceValue);
      let added = false;
      if (targetSection && targetSection.key !== CUT_NONE_KEY) {
        const targetValue = cutSectionValue(cut, targetSection.key)!;
        const has = rest.includes(targetValue);
        if (!has) {
          rest.push(targetValue);
          added = true;
        }
      }
      // Ничего не удалили и не добавили — задача возвращается как есть,
      // иначе вызывающий код не отличит no-op от изменения.
      if (!removed && !added) return task;
      return {
        ...task,
        ...(rest.length > 0 ? { assignees: rest } : { assignees: undefined }),
      };
    }
    case 'type': {
      // Тип опционален и однозначен: секции «Без типа» соответствует
      // отсутствующее значение — дроп на неё стирает поле, дроп на
      // типовую — замена на каноническое написание сущности (сверка без
      // регистра). targetSection = null приходит только в случае «задача
      // уже есть в секции цели» — значение совпадает, no-op.
      if (!targetSection) return task;
      if (targetSection.key === CUT_NONE_KEY) {
        if (task.type === undefined) return task;
        return { ...task, type: undefined };
      }
      const nextType = cutSectionValue(cut, targetSection.key)!;
      if (task.type?.toLowerCase() === nextType.toLowerCase()) return task;
      return { ...task, type: targetSection.title };
    }
    case 'tag': {
      const original = task.tags ?? [];
      const foldedSource = sourceSection ? cutSectionValue(cut, sourceSection.key)?.toLowerCase() : undefined;
      const rest = original.filter((tag) => tag.toLowerCase() !== foldedSource);
      const removed = foldedSource
        ? original.some((tag) => tag.toLowerCase() === foldedSource)
        : false;
      let added = false;
      if (targetSection && targetSection.key !== CUT_NONE_KEY) {
        const targetValue = cutSectionValue(cut, targetSection.key)!;
        const foldedTarget = targetValue.toLowerCase();
        const has = rest.some((tag) => tag.toLowerCase() === foldedTarget);
        if (!has) {
          rest.push(targetSection.title);
          added = true;
        }
      }
      if (!removed && !added) return task;
      return {
        ...task,
        ...(rest.length > 0 ? { tags: rest } : { tags: undefined }),
      };
    }
    case 'track':
      // Поле разреза «по трекам» меняет applyMove, здесь значения нет.
      return task;
  }
}

// Перенос инстанса между секциями разреза: смена значения + физическая
// вставка по якорю (зеркально applyMove — гэп показывается там, где карта
// реально окажется). В своей секции меняется только порядок; no-op
// возвращает prev без изменения. Бросок на секцию, где задача уже есть (дубль), только удаляет
// значение источника — оставшийся инстанс не двигается.
export function applyCutMove(
  prev: ITask[],
  taskId: string,
  cut: TaskCut,
  sourceSection: CutSection | null,
  targetSection: CutSection,
  index?: number,
): ITask[] {
  const moving = prev.find((task) => task.id === taskId);
  if (!moving) return prev;
  const sameSection = sourceSection !== null &&
    cutSectionKeysEqual(cut, sourceSection.key, targetSection.key);
  const already = matchesCut(moving, cut, targetSection.key);
  const changed = sameSection ? moving : changeCutValue(
    moving, cut, sourceSection, already ? null : targetSection,
  );

  if (already && !sameSection) {
    if (changed === moving) return prev;
    return prev.map((task) => (task.id === taskId ? changed : task));
  }

  if (sameSection) {
    const sectionTasks = prev.filter((task) => !task.archived && matchesCut(task, cut, targetSection.key));
    const nextIndex = Math.max(0, Math.min(index ?? sectionTasks.indexOf(moving), sectionTasks.length - 1));
    if (nextIndex === sectionTasks.indexOf(moving)) return prev;
  }

  const rest = prev.filter((task) => task.id !== taskId);
  const targetTasks = rest.filter(
    (task) => !task.archived && matchesCut(task, cut, targetSection.key),
  );
  const insertIndex = Math.max(
    0,
    Math.min(index ?? targetTasks.length, targetTasks.length),
  );
  const anchorId = targetTasks[insertIndex]?.id;

  const result: ITask[] = [];
  let inserted = false;
  for (const task of rest) {
    if (task.id === anchorId) {
      result.push(changed);
      inserted = true;
    }
    result.push(task);
  }
  if (!inserted) {
    result.push(changed);
  }
  return result;
}

// Альт-дубль в разрезе: копия задачи ведёт себя как инстанс — из её поля
// удаляется значение источника и добавляется значение цели (семантика
// смены значения, а не замены всего поля), затем копия вставляется по
// якорю в целевую секцию. Дубль на свою секцию копируется как есть —
// как альт-драг внутри трека.
export function applyCutDuplicate(
  prev: ITask[],
  duplicate: ITask,
  cut: TaskCut,
  sourceSection: CutSection | null,
  targetSection: CutSection,
  index?: number,
): ITask[] {
  const sameSection =
    sourceSection &&
    cutSectionKeysEqual(cut, sourceSection.key, targetSection.key);
  const changed = sameSection
    ? duplicate
    : changeCutValue(duplicate, cut, sourceSection, targetSection);

  const targetTasks = prev.filter(
    (task) => !task.archived && matchesCut(task, cut, targetSection.key),
  );
  const insertIndex = Math.max(
    0,
    Math.min(index ?? targetTasks.length, targetTasks.length),
  );
  const anchorId = targetTasks[insertIndex]?.id;

  const result: ITask[] = [];
  let inserted = false;
  for (const task of prev) {
    if (task.id === anchorId) {
      result.push(changed);
      inserted = true;
    }
    result.push(task);
  }
  if (!inserted) {
    result.push(changed);
  }
  return result;
}

// Команд-добавление в разрезе (по исполнителям и тегам): «раздвоение» без
// копии — к полю задачи добавляется значение цели, существующие значения
// остаются на местах (задача остаётся и в своих секциях). Позиция задачи
// в хранилище не меняется — порядок в секциях производный. Дроп на
// «Без …» и значение, которое уже есть, — no-op (без изменения).
export function applyCutAddValue(
  prev: ITask[],
  taskId: string,
  cut: TaskCut,
  targetSection: CutSection,
): ITask[] {
  const moving = prev.find((task) => task.id === taskId);
  if (!moving) return prev;
  const changed = changeCutValue(moving, cut, null, targetSection);
  if (changed === moving) return prev;
  return prev.map((task) => (task.id === taskId ? changed : task));
}
