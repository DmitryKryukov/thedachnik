import { useCallback, useState } from 'react';
import { User } from '../types/auth';
import {
  DEFAULT_ADMIN,
  loadAuthFlag,
  loadUser,
  saveAuthFlag,
  saveUser,
} from '../utils/authStorage';

export function useAuth() {
  const [user, setUser] = useState<User | null>(() => loadUser());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() =>
    loadAuthFlag(),
  );

  const login = useCallback(
    (name: string, password: string): boolean => {
      const isDefaultAdmin =
        name === DEFAULT_ADMIN.name && password === DEFAULT_ADMIN.password;
      const matchesUser =
        !!user && name === user.name && password === user.password;
      if (isDefaultAdmin || matchesUser) {
        if (isDefaultAdmin && !user) setUser(DEFAULT_ADMIN);
        setIsAuthenticated(true);
        saveAuthFlag(true);
        return true;
      }
      return false;
    },
    [user],
  );

  const register = useCallback((name: string, password: string) => {
    const nextUser: User = { name, password };
    setUser(nextUser);
    saveUser(nextUser);
    setIsAuthenticated(true);
    saveAuthFlag(true);
  }, []);

  const logout = useCallback(() => {
    setIsAuthenticated(false);
    saveAuthFlag(false);
  }, []);

  const updateUser = useCallback(
    (name: string, password?: string) => {
      const nextUser: User = { name, password: password ?? user?.password ?? '' };
      setUser(nextUser);
      saveUser(nextUser);
    },
    [user],
  );

  return { user, isAuthenticated, login, register, logout, updateUser };
}