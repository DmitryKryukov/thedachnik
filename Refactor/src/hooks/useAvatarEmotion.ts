import { useCallback, useState } from 'react';
import { AvatarEmotion } from '../types/uiColor';
import { loadAvatarEmotion, saveAvatarEmotion } from '../utils/uiColorStorage';

// Эмоция аватара (модалка «Управление аккаунтом»): применяется сразу при
// выборе и хранится в localStorage. Аватар с выбранной эмоцией рендерится
// в шапке (триггер поп-апа пользователя) и в блоке имя/Email поп-апа.
export function useAvatarEmotion() {
  const [emotion, setEmotionState] = useState<AvatarEmotion>(() =>
    loadAvatarEmotion(),
  );

  const setAvatarEmotion = useCallback((next: AvatarEmotion) => {
    setEmotionState(next);
    saveAvatarEmotion(next);
  }, []);

  return { avatarEmotion: emotion, setAvatarEmotion };
}
