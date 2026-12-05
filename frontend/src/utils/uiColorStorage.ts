import {
  AVATAR_EMOTIONS,
  AvatarEmotion,
  UI_COLORS,
  UiColor,
} from '../types/uiColor';

export const UI_COLOR_STORAGE_KEY = 'dk_ui_color';
export const AVATAR_EMOTION_STORAGE_KEY = 'dk_avatar_emotion';

export function loadUiColor(): UiColor {
  try {
    const value = localStorage.getItem(UI_COLOR_STORAGE_KEY);
    if (value !== null && UI_COLORS.includes(value as UiColor)) {
      return value as UiColor;
    }
  } catch (error) {
    console.error('Ошибка чтения цвета интерфейса из localStorage:', error);
  }

  return 'green';
}

export function saveUiColor(color: UiColor): void {
  try {
    localStorage.setItem(UI_COLOR_STORAGE_KEY, color);
  } catch (error) {
    console.error('Ошибка сохранения цвета интерфейса в localStorage:', error);
  }
}

export function loadAvatarEmotion(): AvatarEmotion {
  try {
    const value = localStorage.getItem(AVATAR_EMOTION_STORAGE_KEY);
    if (value !== null && AVATAR_EMOTIONS.includes(value as AvatarEmotion)) {
      return value as AvatarEmotion;
    }
  } catch (error) {
    console.error('Ошибка чтения эмоции аватара из localStorage:', error);
  }

  return 'joy';
}

export function saveAvatarEmotion(emotion: AvatarEmotion): void {
  try {
    localStorage.setItem(AVATAR_EMOTION_STORAGE_KEY, emotion);
  } catch (error) {
    console.error('Ошибка сохранения эмоции аватара в localStorage:', error);
  }
}
