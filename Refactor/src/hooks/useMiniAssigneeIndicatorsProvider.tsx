import { ReactNode, useCallback, useMemo, useState } from 'react';
import { MiniAssigneeIndicatorsContext, MiniAssigneeIndicatorsApi } from './useMiniAssigneeIndicators';
import { loadMiniAssigneeIndicators, saveMiniAssigneeIndicators } from '../utils/settingsStorage';

export function MiniAssigneeIndicatorsProvider({ children }: { children: ReactNode }) {
  const [miniAssigneeIndicators, setMiniAssigneeIndicatorsState] = useState<boolean>(
    () => loadMiniAssigneeIndicators(),
  );

  const setMiniAssigneeIndicators = useCallback((value: boolean) => {
    setMiniAssigneeIndicatorsState(value);
    saveMiniAssigneeIndicators(value);
  }, []);

  const api = useMemo<MiniAssigneeIndicatorsApi>(
    () => ({ miniAssigneeIndicators, setMiniAssigneeIndicators }),
    [miniAssigneeIndicators, setMiniAssigneeIndicators],
  );

  return (
    <MiniAssigneeIndicatorsContext.Provider value={api}>
      {children}
    </MiniAssigneeIndicatorsContext.Provider>
  );
}