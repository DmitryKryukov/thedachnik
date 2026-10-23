import { useCallback, useEffect, useRef, useState } from 'react';
import { ITask, TaskDraft, TaskStatus } from '../types/task';
import { ITrack, TrackSort } from '../types/track';
import { loadTasksFromStorage, saveTasksToStorage } from '../utils/storage';
import { normalizeTagList } from '../utils/tags';

const sortComparators: Record<TrackSort, (a: ITask, b: ITask) => number> = {
  new: (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  old: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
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

// Возвращает новый порядок задач после переноса id в trackId на позицию index,
// не меняя исходный массив. Если задача не найдена — возвращает prev как есть.
// Логика совпадает с moveTask и вынесена отдельно, чтобы вызывающий код мог
// заранее понять, изменится ли порядок (бросок на то же место — отмена переноса,
// тогда точка undo/redo не нужна).
export function applyMove(
  prev: ITask[],
  id: string,
  trackId: string,
  index?: number,
): ITask[] {
  const moving = prev.find((task) => task.id === id);
  if (!moving) return prev;

  const rest = prev.filter((task) => task.id !== id);
  const targetTasks = rest.filter(
    (task) => task.trackId === trackId && !task.archived,
  );
  const insertIndex = Math.max(
    0,
    Math.min(index ?? targetTasks.length, targetTasks.length),
  );
  if (moving.trackId === trackId) {
    const currentIndex = prev
      .filter((task) => task.trackId === trackId && !task.archived)
      .findIndex((task) => task.id === id);
    // Не переставляем задачу в общем массиве, если её видимая позиция
    // внутри трека не изменилась: иначе появится пустой шаг undo.
    if (currentIndex === insertIndex) return prev;
  }
  const anchorId = targetTasks[insertIndex]?.id;
  const moved: ITask = { ...moving, trackId };

  const result: ITask[] = [];
  let inserted = false;
  for (const task of rest) {
    if (task.id === anchorId) {
      result.push(moved);
      inserted = true;
    }
    result.push(task);
  }
  if (!inserted) {
    result.push(moved);
  }
  return result;
}

// Совпадают ли порядок задач и их треки. При вставке в конец id могут
// остаться в том же порядке, хотя задача реально перешла в другой трек.
export function isSameTaskOrder(a: ITask[], b: ITask[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id || a[i].trackId !== b[i].trackId) return false;
  }
  return true;
}

export function useTasks(tracks: ITrack[]) {
  const [tasks, setTasks] = useState<ITask[]>(() => loadTasksFromStorage(tracks));
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    saveTasksToStorage(tasks);
  }, [tasks]);

  const createTask = useCallback((draft: TaskDraft, trackId: string): ITask => {
    const task: ITask = {
      id: crypto.randomUUID(),
      title: draft.title.trim() || 'Новая задача',
      description: draft.description.trim(),
      status: TaskStatus.Open,
      createdAt: new Date(),
      trackId,
      type: draft.type,
      priority: draft.priority,
      assignees: draft.assignees,
      tags: normalizeTagList(draft.tags ?? []),
    };
    setTasks((prev) => [task, ...prev]);
    return task;
  }, []);

  const updateTask = useCallback((id: string, draft: TaskDraft): void => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id
          ? {
              ...task,
              title: draft.title.trim(),
              description: draft.description.trim(),
              type: draft.type,
              priority: draft.priority,
              assignees: draft.assignees,
              tags: normalizeTagList(draft.tags ?? []),
            }
          : task,
      ),
    );
  }, []);

  const archiveTask = useCallback((id: string): void => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, archived: true } : task)),
    );
  }, []);

  const archiveAllTasks = useCallback((): void => {
    setTasks((prev) =>
      prev.map((task) => (task.archived ? task : { ...task, archived: true })),
    );
  }, []);

  const moveTask = useCallback(
    (id: string, trackId: string, index?: number): void => {
      setTasks((prev) => applyMove(prev, id, trackId, index));
    },
    [],
  );

  const insertTask = useCallback(
    (task: ITask, trackId: string, index?: number): void => {
      setTasks((prev) => {
        const targetTasks = prev.filter(
          (item) => item.trackId === trackId && !item.archived,
        );
        const insertIndex = Math.max(
          0,
          Math.min(index ?? targetTasks.length, targetTasks.length),
        );
        const anchorId = targetTasks[insertIndex]?.id;

        const result: ITask[] = [];
        let inserted = false;
        for (const item of prev) {
          if (item.id === anchorId) {
            result.push(task);
            inserted = true;
          }
          result.push(item);
        }
        if (!inserted) {
          result.push(task);
        }
        return result;
      });
    },
    [],
  );

  const addTasks = useCallback((next: ITask[]): void => {
    setTasks((prev) => [...prev, ...next]);
  }, []);

  const insertTaskAfter = useCallback((anchorId: string, next: ITask): void => {
    setTasks((prev) => {
      const result: ITask[] = [];
      let inserted = false;
      for (const task of prev) {
        result.push(task);
        if (task.id === anchorId) {
          result.push(next);
          inserted = true;
        }
      }
      if (!inserted) {
        result.push(next);
      }
      return result;
    });
  }, []);

  const archiveTasksFromTrack = useCallback((trackId: string): void => {
    setTasks((prev) =>
      prev.map((task) =>
        task.trackId === trackId ? { ...task, archived: true } : task,
      ),
    );
  }, []);

  const sortTasksInTrack = useCallback((trackId: string, sort: TrackSort): void => {
    setTasks((prev) => {
      const comparator = sortComparators[sort];
      const tracked = prev
        .map((task, index) => ({ task, index }))
        .filter(({ task }) => task.trackId === trackId && !task.archived);
      if (tracked.length < 2) return prev;
      const sorted = tracked.map(({ task }) => task).sort(comparator);
      const result = [...prev];
      tracked.forEach(({ index }, i) => {
        result[index] = sorted[i];
      });
      return result;
    });
  }, []);

  const toggleTaskStatus = useCallback((id: string): void => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id
          ? {
              ...task,
              status:
                task.status === TaskStatus.Closed
                  ? TaskStatus.Open
                  : TaskStatus.Closed,
            }
          : task,
      ),
    );
  }, []);

  const restoreTasks = useCallback((next: ITask[]): void => {
    setTasks(next);
  }, []);

  // Полное удаление записей из массива (архивирование оставляет их с флагом).
  // Предикат возвращает true для задач, которые надо удалить.
  const deleteTasksWhere = useCallback(
    (predicate: (task: ITask) => boolean): void => {
      setTasks((prev) => prev.filter((task) => !predicate(task)));
    },
    [],
  );

  return {
    tasks,
    createTask,
    updateTask,
    archiveTask,
    archiveAllTasks,
    addTasks,
    archiveTasksFromTrack,
    sortTasksInTrack,
    toggleTaskStatus,
    moveTask,
    restoreTasks,
    deleteTasksWhere,
    insertTask,
    insertTaskAfter,
  };
}
