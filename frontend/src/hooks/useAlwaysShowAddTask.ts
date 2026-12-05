import { createContext, useContext } from 'react';

export interface AlwaysShowAddTaskApi {
  // true (по умолчанию) — кнопка «Добавить задачу» с разделителем видна в
  // колонках постоянно; false — кнопка скрыта и появляется при наведении на
  // колонку (мгновенно), а при уходе курсора плавно гаснет по opacity.
  alwaysShowAddTask: boolean;
  setAlwaysShowAddTask: (value: boolean) => void;
}

export const AlwaysShowAddTaskContext =
  createContext<AlwaysShowAddTaskApi | null>(null);

export function useAlwaysShowAddTask(): AlwaysShowAddTaskApi {
  const api = useContext(AlwaysShowAddTaskContext);
  if (!api) {
    throw new Error(
      'useAlwaysShowAddTask должен вызываться внутри <AlwaysShowAddTaskProvider>',
    );
  }
  return api;
}
