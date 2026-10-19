import { LANGS, type Lang } from '../i18n/types';

const LANG_STORAGE_KEY = 'dk_lang';

function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as string[]).includes(value);
}

export function loadLang(): Lang {
  try {
    const value = localStorage.getItem(LANG_STORAGE_KEY);
    return isLang(value) ? value : 'ru';
  } catch (error) {
    console.error('Ошибка чтения языка из localStorage:', error);
    return 'ru';
  }
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch (error) {
    console.error('Ошибка сохранения языка в localStorage:', error);
  }
}
