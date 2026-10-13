import { FormEvent, KeyboardEvent, useEffect, useState } from 'react';
import { Button } from '../../components/Button/Button';
import { Logo } from '../../components/Graphics';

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

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && event.key === 'Enter') {
      event.preventDefault();
      handleSubmit();
    }
  };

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
          <div className="form-field">
            <input
              className="input"
              type="text"
              placeholder="Логин"
              autoComplete="off"
              autoFocus
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError('');
              }}
            />
            {nameError && (
              <span className="form-field__error">{nameError}</span>
            )}
          </div>

          <div className="form-field">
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
            {passwordError && (
              <span className="form-field__error">{passwordError}</span>
            )}
          </div>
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