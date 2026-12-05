import { useCallback, useEffect, useState } from 'react';
import type { User } from '../types/auth';
import {
  deleteAccount,
  fetchSessionUser,
  loginUser,
  logoutUser,
  registerUser,
  updateProfile,
} from '../utils/authApi';
import { resetBoardLoad } from '../utils/boardRepository';
import { clearSessionUser } from '../utils/sessionUser';

export type AuthStatus = 'checking' | 'signedOut' | 'signedIn';

interface AuthState {
  status: AuthStatus;
  user: User | null;
}

/**
 * Сессия живёт на сервере (cookie). Boot проверяет её запросом
 * /api/user; вход/регистрация уходят в API и при успехе сами ставят
 * signedIn. Поля-заглушки (Admin/123, бэкдор) удалены: код проверяет
 * только сервер.
 */
export function useAuth() {
  const [state, setState] = useState<AuthState>({ status: 'checking', user: null });

  useEffect(() => {
    let stale = false;
    fetchSessionUser()
      .then((user) => {
        if (!stale) {
          setState(
            user
              ? { status: 'signedIn', user }
              : { status: 'signedOut', user: null },
          );
        }
      })
      .catch(() => {
        // Сервер недоступен: без сессии показываем экран входа,
        // ошибки сети доска покажет сама при загрузке.
        if (!stale) setState({ status: 'signedOut', user: null });
      });
    return () => {
      stale = true;
    };
  }, []);

  const login = useCallback(
    async (name: string, code: string): Promise<void> => {
      const user = await loginUser(name, code);
      setState({ status: 'signedIn', user });
    },
    [],
  );

  // Регистрация пробрасывает пофилдовые ошибки API вызывающему экрану.
  const register = useCallback(async (name: string, code: string): Promise<void> => {
    const user = await registerUser(name, code);
    setState({ status: 'signedIn', user });
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    // Загрузка доски — promise на сессию: выход сбрасывает его.
    resetBoardLoad();
    setState({ status: 'signedOut', user: null });
  }, []);

  const updateUser = useCallback(
    async (name: string, code?: string): Promise<void> => {
      const user = await updateProfile(name, code);
      setState((current) =>
        current.status === 'signedIn'
          ? { status: 'signedIn', user }
          : current,
      );
    },
    [],
  );

  // «Удалить всё»: аккаунт и его доска удаляются на сервере; локальный
  // clear делает вызывающий (App) после успеха.
  const reset = useCallback(async (): Promise<void> => {
    await deleteAccount();
    resetBoardLoad();
    setState({ status: 'signedOut', user: null });
  }, []);

  // Истёкшая сессия (401 из API): сброс локальной сессии — App сам
  // показывает экран входа. Тост живёт в подписчике внутри дерева локали
  // (useSessionExpiry в TaskManager): useAuth вызывается вне <LangProvider>.
  // Повторные 401 идемпотентны.
  const expireSession = useCallback(() => {
    clearSessionUser();
    resetBoardLoad();
    setState({ status: 'signedOut', user: null });
  }, []);

  return { status: state.status, user: state.user, login, register, logout, updateUser, reset, expireSession };
}
