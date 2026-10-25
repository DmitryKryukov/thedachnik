import { lazy, Suspense, useCallback } from 'react';
import { AuthScreen } from './screens/AuthScreen/AuthScreen';
import { useAuth } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';
import { HotkeysProvider } from './hooks/useHotkeysProvider';
import { MotionProvider } from './hooks/useMotionProvider';
import { MiniAssigneeIndicatorsProvider } from './hooks/useMiniAssigneeIndicatorsProvider';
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

  return (
    <LangProvider>
      {!auth.isAuthenticated || !auth.user ? (
        <HotkeysProvider>
          <MotionProvider>
            <MiniAssigneeIndicatorsProvider>
              <AuthScreen
                isRegistered={auth.user !== null}
                onLogin={(code) => auth.login(auth.user?.name ?? '', code)}
                onRegister={auth.register}
              />
            </MiniAssigneeIndicatorsProvider>
          </MotionProvider>
        </HotkeysProvider>
      ) : (
        <HotkeysProvider>
          <MotionProvider>
            <MiniAssigneeIndicatorsProvider>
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
            </MiniAssigneeIndicatorsProvider>
          </MotionProvider>
        </HotkeysProvider>
      )}
    </LangProvider>
  );
}
