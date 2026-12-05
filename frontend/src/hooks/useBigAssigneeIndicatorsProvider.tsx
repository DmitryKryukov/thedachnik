import { ReactNode, useCallback, useMemo, useState } from 'react';
import { BigAssigneeIndicatorsContext, BigAssigneeIndicatorsApi } from './useBigAssigneeIndicators';
import { loadBigAssigneeIndicators, saveBigAssigneeIndicators } from '../utils/settingsStorage';

export function BigAssigneeIndicatorsProvider({ children }: { children: ReactNode }) {
  const [bigAssigneeIndicators, setBigAssigneeIndicatorsState] = useState<boolean>(
    () => loadBigAssigneeIndicators(),
  );

  const setBigAssigneeIndicators = useCallback((value: boolean) => {
    setBigAssigneeIndicatorsState(value);
    saveBigAssigneeIndicators(value);
  }, []);

  const api = useMemo<BigAssigneeIndicatorsApi>(
    () => ({ bigAssigneeIndicators, setBigAssigneeIndicators }),
    [bigAssigneeIndicators, setBigAssigneeIndicators],
  );

  return (
    <BigAssigneeIndicatorsContext.Provider value={api}>
      {children}
    </BigAssigneeIndicatorsContext.Provider>
  );
}