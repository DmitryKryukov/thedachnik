import { User } from '../types/auth';

export const USER_STORAGE_KEY = 'dk_user';
export const AUTH_STORAGE_KEY = 'dk_is_authenticated';

export const DEFAULT_ADMIN: User = { name: 'Admin', password: '123' };

export function loadUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        typeof (parsed as User).name === 'string' &&
        typeof (parsed as User).password === 'string'
      ) {
        return { name: (parsed as User).name, password: (parsed as User).password };
      }
    }
  } catch (error) {
    console.error('Ошибка чтения пользователя из localStorage:', error);
  }

  return null;
}

export function saveUser(user: User): void {
  try {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch (error) {
    console.error('Ошибка сохранения пользователя в localStorage:', error);
  }
}

export function loadAuthFlag(): boolean {
  try {
    return localStorage.getItem(AUTH_STORAGE_KEY) === 'true';
  } catch (error) {
    console.error('Ошибка чтения флага авторизации:', error);
    return false;
  }
}

export function saveAuthFlag(flag: boolean): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, String(flag));
  } catch (error) {
    console.error('Ошибка сохранения флага авторизации:', error);
  }
}