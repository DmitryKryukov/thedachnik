import { useCallback } from 'react';
import { AuthScreen } from './screens/AuthScreen/AuthScreen';
import { TaskManager } from './screens/TaskManager/TaskManager';
import { useAuth } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';
import { HotkeysProvider } from './hooks/useHotkeysProvider';
import { MotionProvider } from './hooks/useMotionProvider';
import { LangProvider } from './i18n/LangContext';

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
            <AuthScreen
              isRegistered={auth.user !== null}
              onLogin={(code) => auth.login(auth.user?.name ?? '', code)}
              onRegister={auth.register}
            />
          </MotionProvider>
        </HotkeysProvider>
      ) : (
        <HotkeysProvider>
          <MotionProvider>
            <TaskManager
              userName={auth.user.name}
              onLogout={auth.logout}
              onUpdateUser={auth.updateUser}
              onDeleteAllData={handleDeleteAllData}
              theme={theme}
              onThemeChange={setTheme}
            />
          </MotionProvider>
        </HotkeysProvider>
      )}
    </LangProvider>
  );
}
