import { ReactNode, useCallback, useMemo, useState } from 'react';
import { AlwaysShowAddTaskContext, AlwaysShowAddTaskApi } from './useAlwaysShowAddTask';
import { loadAlwaysShowAddTask, saveAlwaysShowAddTask } from '../utils/settingsStorage';

export function AlwaysShowAddTaskProvider({ children }: { children: ReactNode }) {
  const [alwaysShowAddTask, setAlwaysShowAddTaskState] = useState<boolean>(
    () => loadAlwaysShowAddTask(),
  );

  const setAlwaysShowAddTask = useCallback((value: boolean) => {
    setAlwaysShowAddTaskState(value);
    saveAlwaysShowAddTask(value);
  }, []);

  const api = useMemo<AlwaysShowAddTaskApi>(
    () => ({ alwaysShowAddTask, setAlwaysShowAddTask }),
    [alwaysShowAddTask, setAlwaysShowAddTask],
  );

  return (
    <AlwaysShowAddTaskContext.Provider value={api}>
      {children}
    </AlwaysShowAddTaskContext.Provider>
  );
}
