import { useCallback, useEffect, useRef, useState } from 'react';
import { ITask, TaskDraft, TaskStatus } from '../types/task';
import { loadTasksFromStorage, saveTasksToStorage } from '../utils/storage';

export function useTasks() {
  const [tasks, setTasks] = useState<ITask[]>(() => loadTasksFromStorage());
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    saveTasksToStorage(tasks);
  }, [tasks]);

  const createTask = useCallback((draft: TaskDraft): ITask => {
    const task: ITask = {
      id: crypto.randomUUID(),
      title: draft.title.trim(),
      description: draft.description.trim(),
      status: TaskStatus.Open,
      createdAt: new Date(),
      dueDate: draft.dueDate,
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

  return { tasks, createTask, updateTask, deleteTask, toggleTaskStatus };
}