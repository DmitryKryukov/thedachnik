import { useCallback, useEffect, useRef, useState } from 'react';
import { ITask, TaskDraft, TaskStatus } from '../types/task';
import { ITrack, TrackSort } from '../types/track';
import { loadTasksFromStorage, saveTasksToStorage } from '../utils/storage';

const sortComparators: Record<TrackSort, (a: ITask, b: ITask) => number> = {
  new: (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  old: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  alpha: (a, b) => a.title.localeCompare(b.title, 'ru'),
};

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
      dueDate: draft.dueDate,
      trackId,
      type: draft.type,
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
              dueDate: draft.dueDate,
              type: draft.type,
            }
          : task,
      ),
    );
  }, []);

  const deleteTask = useCallback((id: string): void => {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }, []);

  const archiveTask = useCallback((id: string): void => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, archived: true } : task)),
    );
  }, []);

  const moveTask = useCallback(
    (id: string, trackId: string, index?: number): void => {
      setTasks((prev) => {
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
      });
    },
    [],
  );

  const reassignTasks = useCallback((fromTrackId: string, toTrackId: string): void => {
    setTasks((prev) =>
      prev.map((task) =>
        task.trackId === fromTrackId ? { ...task, trackId: toTrackId } : task,
      ),
    );
  }, []);

  const deleteTasksFromTrack = useCallback((trackId: string): void => {
    setTasks((prev) => prev.filter((task) => task.trackId !== trackId));
  }, []);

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

  return {
    tasks,
    createTask,
    updateTask,
    deleteTask,
    archiveTask,
    deleteTasksFromTrack,
    addTasks,
    archiveTasksFromTrack,
    sortTasksInTrack,
    toggleTaskStatus,
    moveTask,
    reassignTasks,
    restoreTasks,
    insertTaskAfter,
  };
}