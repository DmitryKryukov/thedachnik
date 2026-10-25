import { createContext, useContext } from 'react';

export interface MiniAssigneeIndicatorsApi {
  // true — прямоугольный портрет карточки заменяется кружочками 12/12
  // цветов исполнителей; false — обычный портрет (картинка/буква).
  miniAssigneeIndicators: boolean;
  setMiniAssigneeIndicators: (value: boolean) => void;
}

export const MiniAssigneeIndicatorsContext =
  createContext<MiniAssigneeIndicatorsApi | null>(null);

export function useMiniAssigneeIndicators(): MiniAssigneeIndicatorsApi {
  const api = useContext(MiniAssigneeIndicatorsContext);
  if (!api) {
    throw new Error(
      'useMiniAssigneeIndicators должен вызываться внутри <MiniAssigneeIndicatorsProvider>',
    );
  }
  return api;
}