import { useCallback, useEffect, useRef, useState } from 'react';
import { ITask, TaskDraft, TaskStatus } from '../types/task';
import { ITrack } from '../types/track';
import { loadTasksFromStorage, saveTasksToStorage } from '../utils/storage';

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
      title: draft.title.trim(),
      description: draft.description.trim(),
      status: TaskStatus.Open,
      createdAt: new Date(),
      dueDate: draft.dueDate,
      trackId,
    };
    setTasks((prev) => [...prev, task]);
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
            }
          : task,
      ),
    );
  }, []);

  const deleteTask = useCallback((id: string): void => {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }, []);

  const moveTask = useCallback(
    (id: string, trackId: string, index?: number): void => {
      setTasks((prev) => {
        const moving = prev.find((task) => task.id === id);
        if (!moving) return prev;

        const rest = prev.filter((task) => task.id !== id);
        const targetTasks = rest.filter((task) => task.trackId === trackId);
        const insertIndex = Math.max(
          0,
          Math.min(index ?? targetTasks.length, targetTasks.length),
        );
        const anchorId = targetTasks[targetTasks.length - insertIndex]?.id;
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
    deleteTasksFromTrack,
    toggleTaskStatus,
    moveTask,
    reassignTasks,
    restoreTasks,
  };
}