export const DO_NOT_DISTURB_STORAGE_KEY = 'dk_do_not_disturb';

export function loadDoNotDisturb(): boolean {
  try {
    const value = localStorage.getItem(DO_NOT_DISTURB_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «Не беспокоить» из localStorage:', error);
  }

  return false;
}

export function saveDoNotDisturb(value: boolean): void {
  try {
    localStorage.setItem(DO_NOT_DISTURB_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «Не беспокоить» в localStorage:', error);
  }
}