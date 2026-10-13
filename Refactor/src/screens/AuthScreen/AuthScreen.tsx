import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button/Button';
import { FormField } from '../../components/FormField/FormField';
import { Logo } from '../../components/Graphics';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';

interface AuthScreenProps {
  isRegistered: boolean;
  onLogin: (name: string, password: string) => boolean;
  onRegister: (name: string, password: string) => void;
}

export function AuthScreen({
  isRegistered,
  onLogin,
  onRegister,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(
    isRegistered ? 'login' : 'register',
  );
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [nameError, setNameError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const nameInputRef = useRef<HTMLInputElement>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'F3') {
        event.preventDefault();
        localStorage.clear();
        setMode('register');
        setName('');
        setPassword('');
        setNameError('');
        setPasswordError('');
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    const focusTimer = requestAnimationFrame(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(focusTimer);
  }, [isDesktop]);

  const isRegister = mode === 'register';

  const handleSubmit = () => {
    let hasError = false;

    if (!name.trim()) {
      setNameError('Введите логин');
      hasError = true;
    } else {
      setNameError('');
    }

    if (!password) {
      setPasswordError('Введите пароль');
      hasError = true;
    } else {
      setPasswordError('');
    }

    if (hasError) return;

    if (isRegister) {
      onRegister(name.trim(), password);
      return;
    }

    if (!onLogin(name.trim(), password)) {
      setPasswordError('Неверный логин или пароль');
    }
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit);

  return (
    <div className="auth">
      <form
        className="auth-card"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <Logo className="auth__logo" />

        <fieldset className="modal-content-group">
          <FormField error={nameError}>
            <input
              ref={nameInputRef}
              className="input"
              type="text"
              placeholder="Логин"
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError('');
              }}
            />
          </FormField>

          <FormField error={passwordError}>
            <input
              className="input"
              type="password"
              placeholder="Пароль"
              autoComplete="off"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (passwordError) setPasswordError('');
              }}
            />
          </FormField>
        </fieldset>

        <footer className="auth-footer">
          <Button type="submit" showShortcut align={isRegister ? 'left' : 'center'}>
            {isRegister ? 'Зарегистрироваться' : 'Войти'}
          </Button>
        </footer>
      </form>
    </div>
  );
}
