import { AuthScreen } from './screens/AuthScreen/AuthScreen';
import { TaskManager } from './screens/TaskManager/TaskManager';
import { useAuth } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';

export function App() {
  const auth = useAuth();
  const { theme, setTheme } = useTheme();

  if (!auth.isAuthenticated || !auth.user) {
    return (
      <AuthScreen
        isRegistered={auth.user !== null}
        onLogin={auth.login}
        onRegister={auth.register}
      />
    );
  }

  return (
    <TaskManager
      userName={auth.user.name}
      onLogout={auth.logout}
      onUpdateUser={auth.updateUser}
      theme={theme}
      onThemeChange={setTheme}
    />
  );
}