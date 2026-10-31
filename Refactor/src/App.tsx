import { lazy, Suspense, useCallback } from 'react';
import { AuthScreen } from './screens/AuthScreen/AuthScreen';
import { NotificationsScreen } from './screens/NotificationsScreen/NotificationsScreen';
import { useAuth } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';
import { HotkeysProvider } from './hooks/useHotkeysProvider';
import { MotionProvider } from './hooks/useMotionProvider';
import { BigAssigneeIndicatorsProvider } from './hooks/useBigAssigneeIndicatorsProvider';
import { LangProvider } from './i18n/LangContext';

const TaskManager = lazy(() => import('./screens/TaskManager/TaskManager').then((module) => ({ default: module.TaskManager })));

export function App() {
  const auth = useAuth();
  const { theme, setTheme } = useTheme();
  const authReset = auth.reset;

  // «Удалить все данные»: чистим весь localStorage и сбрасываем
  // аутентификацию — App покажет AuthScreen в режиме регистрации
  // (isRegistered = false, так как user стал null).
  const handleDeleteAllData = useCallback(() => {
    localStorage.clear();
    authReset();
  }, [authReset]);

  // Справочная страница «/notifications»: список всех уведомлений программы.
  if (window.location.pathname === '/notifications') {
    return (
      <LangProvider>
        <NotificationsScreen />
      </LangProvider>
    );
  }

  return (
    <LangProvider>
      {!auth.isAuthenticated || !auth.user ? (
        <HotkeysProvider>
          <MotionProvider>
            <BigAssigneeIndicatorsProvider>
              <AuthScreen
                isRegistered={auth.user !== null}
                onLogin={(code) => auth.login(auth.user?.name ?? '', code)}
                onRegister={auth.register}
              />
            </BigAssigneeIndicatorsProvider>
          </MotionProvider>
        </HotkeysProvider>
      ) : (
        <HotkeysProvider>
          <MotionProvider>
            <BigAssigneeIndicatorsProvider>
              <Suspense fallback={<div role="status" aria-busy="true" />}>
                <TaskManager
                  userName={auth.user.name}
                  onLogout={auth.logout}
                  onUpdateUser={auth.updateUser}
                  onDeleteAllData={handleDeleteAllData}
                  theme={theme}
                  onThemeChange={setTheme}
                />
              </Suspense>
            </BigAssigneeIndicatorsProvider>
          </MotionProvider>
        </HotkeysProvider>
      )}
    </LangProvider>
  );
}
