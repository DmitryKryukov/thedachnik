import { createContext, useContext } from 'react';

export interface BigAssigneeIndicatorsApi {
  // true — обычный большой портрет карточки (картинка/буква); false —
  // портрет заменяется кружочками 12/12 цветов исполнителей (мини).
  bigAssigneeIndicators: boolean;
  setBigAssigneeIndicators: (value: boolean) => void;
}

export const BigAssigneeIndicatorsContext =
  createContext<BigAssigneeIndicatorsApi | null>(null);

export function useBigAssigneeIndicators(): BigAssigneeIndicatorsApi {
  const api = useContext(BigAssigneeIndicatorsContext);
  if (!api) {
    throw new Error(
      'useBigAssigneeIndicators должен вызываться внутри <BigAssigneeIndicatorsProvider>',
    );
  }
  return api;
}