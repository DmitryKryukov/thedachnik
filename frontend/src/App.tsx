import { lazy, Suspense, useCallback } from 'react';
import { AuthScreen } from './screens/AuthScreen/AuthScreen';
import { NotificationsScreen } from './screens/NotificationsScreen/NotificationsScreen';
import { useAuth } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';
import { HotkeysProvider } from './hooks/useHotkeysProvider';
import { MotionProvider } from './hooks/useMotionProvider';
import { BigAssigneeIndicatorsProvider } from './hooks/useBigAssigneeIndicatorsProvider';
import { AlwaysShowAddTaskProvider } from './hooks/useAlwaysShowAddTaskProvider';
import { LangProvider } from './i18n/LangContext';

const TaskManager = lazy(() => import('./screens/TaskManager/TaskManager').then((module) => ({ default: module.TaskManager })));

export function App() {
  const auth = useAuth();
  const { theme, setTheme } = useTheme();

  // «Удалить все данные»: аккаунт и доска удаляются на сервере; при
  // успехе чистим весь localStorage (кэши доски и настройки) — App
  // покажет AuthScreen. При ошибке сети данные не трогаем.
  const handleDeleteAllData = useCallback(async () => {
    await auth.reset();
    localStorage.clear();
  }, [auth]);

  // Справочная страница «/notifications»: список всех уведомлений программы.
  // Путь сравнивается по хвосту: SPA может жить в подпапке
  // (/thedachnik/notifications), а не только в корне.
  if (window.location.pathname.replace(/\/$/, '').endsWith('/notifications')) {
    return (
      <LangProvider>
        <NotificationsScreen />
      </LangProvider>
    );
  }

  // Boot: пока сессия не проверена, показываем тот же плейсхолдер, что у
  // ленивого чанка, — без мелькания экрана входа.
  if (auth.status === 'checking') {
    return <div role="status" aria-busy="true" />;
  }

  return (
    <LangProvider>
      {auth.status === 'signedOut' || !auth.user ? (
        <HotkeysProvider>
          <MotionProvider>
            <BigAssigneeIndicatorsProvider>
              <AlwaysShowAddTaskProvider>
                <AuthScreen
                  onLogin={auth.login}
                  onRegister={auth.register}
                />
              </AlwaysShowAddTaskProvider>
            </BigAssigneeIndicatorsProvider>
          </MotionProvider>
        </HotkeysProvider>
      ) : (
        <HotkeysProvider>
          <MotionProvider>
            <BigAssigneeIndicatorsProvider>
              <AlwaysShowAddTaskProvider>
                <Suspense fallback={<div role="status" aria-busy="true" />}>
                  <TaskManager
                    userName={auth.user.name}
                    onLogout={auth.logout}
                    onUpdateUser={auth.updateUser}
                    onDeleteAllData={handleDeleteAllData}
                    theme={theme}
                    onThemeChange={setTheme}
                    expireSession={auth.expireSession}
                  />
                </Suspense>
              </AlwaysShowAddTaskProvider>
            </BigAssigneeIndicatorsProvider>
          </MotionProvider>
        </HotkeysProvider>
      )}
    </LangProvider>
  );
}
