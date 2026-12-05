import { lazy, Suspense, useCallback } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthScreen } from './screens/AuthScreen/AuthScreen';
import { useAuth } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';
import { HotkeysProvider } from './hooks/useHotkeysProvider';
import { MotionProvider } from './hooks/useMotionProvider';
import { BigAssigneeIndicatorsProvider } from './hooks/useBigAssigneeIndicatorsProvider';
import { AlwaysShowAddTaskProvider } from './hooks/useAlwaysShowAddTaskProvider';
import { LangProvider } from './i18n/LangContext';
import { routerBasename } from './utils/deepLink';

const TaskManager = lazy(() => import('./screens/TaskManager/TaskManager').then((module) => ({ default: module.TaskManager })));

/**
 * Оболочка с роутером deep links (`/`, `/{boardKey}-{boardSlug}`,
 * `/{boardKey}-{boardSlug}/{taskKey}-{taskSlug}`, см. utils/deepLink.ts):
 * `basename` берётся из BASE_URL сборки, поэтому ссылки работают и в
 * подпапке деплоя (docs/DEPLOY.md). Экран входа живёт на том же адресе —
 * после логина роутер сам открывает нужную доску и задачу.
 */
export function App() {
  return (
    <BrowserRouter basename={routerBasename()}>
      <AppShell />
    </BrowserRouter>
  );
}

function AppShell() {
  const auth = useAuth();
  const { theme, setTheme } = useTheme();

  // «Удалить все данные»: аккаунт и доска удаляются на сервере; при
  // успехе чистим весь localStorage (кэши доски и настройки) — App
  // покажет AuthScreen. При ошибке сети данные не трогаем.
  const handleDeleteAllData = useCallback(async () => {
    await auth.reset();
    localStorage.clear();
  }, [auth]);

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
