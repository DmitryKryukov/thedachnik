import type {
  AnimationEvent,
  ClipboardEvent,
  KeyboardEvent,
} from 'react';
import { useEffect, useRef, useState } from 'react';
import { Logo } from '../../components/Graphics';
import { IconEnter } from '../../components/Icons/IconEnter';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useTranslation } from '../../i18n/LangContext';

const CODE_LENGTH = 6;

type Step = 'code' | 'name';
type Direction = 'fwd' | 'back';

interface AuthScreenProps {
  // Пользователь зарегистрирован — показываем экран входа по коду,
  // иначе — двухшаговую регистрацию.
  isRegistered: boolean;
  onLogin: (code: string) => boolean;
  onRegister: (name: string, code: string) => void;
}

const emptyCode = (): string[] =>
  Array.from({ length: CODE_LENGTH }, () => '');

export function AuthScreen({
  isRegistered,
  onLogin,
  onRegister,
}: AuthScreenProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('code');
  const [direction, setDirection] = useState<Direction>('fwd');
  // Входящий шаг сначала рисуется в сдвинутом положении (без transition),
  // затем через кадр отпускается — класс --pre снимается и он анимируется на место.
  const [enterReady, setEnterReady] = useState(true);
  const [digits, setDigits] = useState<string[]>(emptyCode);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState(false);
  const [nameShaking, setNameShaking] = useState(false);
  const [error, setError] = useState(false);
  const [shaking, setShaking] = useState(false);

  const isDesktop = useIsDesktop();
  const { hotkeysEnabled } = useHotkeys();
  const codeRefs = useRef<(HTMLInputElement | null)[]>([]);
  const nameRef = useRef<HTMLInputElement>(null);

  // Фокус на первом поле кода при открытии экрана — только на десктопе.
  useEffect(() => {
    if (!isDesktop) return;
    const timer = requestAnimationFrame(() => {
      codeRefs.current[0]?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(timer);
  }, [isDesktop]);

  // Фокус на поле имени при переходе ко второму шагу — только на десктопе.
  useEffect(() => {
    if (step !== 'name' || !isDesktop) return;
    const timer = requestAnimationFrame(() => {
      nameRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(timer);
  }, [step, isDesktop]);

  // Дебаг/разработка: F3 сбрасывает данные и возвращает регистрацию.
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'F3') {
        event.preventDefault();
        localStorage.clear();
        setDigits(emptyCode());
        setName('');
        setNameError(false);
        setNameShaking(false);
        setError(false);
        setShaking(false);
        // Обратный переход: имя улетает вправо, код возвращается слева.
        setDirection('back');
        setEnterReady(true);
        setStep('code');
        if (isDesktop) {
          requestAnimationFrame(() => {
            codeRefs.current[0]?.focus({ preventScroll: true });
          });
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [hotkeysEnabled, isDesktop]);

  const goTo = (next: Step, dir: Direction) => {
    setDirection(dir);
    setEnterReady(false);
    setStep(next);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setEnterReady(true)),
    );
  };

  const submitLogin = (code: string) => {
    if (onLogin(code)) return;
    // Неверный код: ошибка + тряска ряда, фокус возвращается в первое поле.
    setError(true);
    setShaking(true);
    codeRefs.current[0]?.focus({ preventScroll: true });
  };

  const handleCodeChange = (index: number, raw: string) => {
    const value = raw.replace(/\D/g, '');
    if (error) {
      // Повторный ввод после ошибки: обновление первой цифры очищает
      // все остальные поля, ошибка снимается.
      if (index === 0 && value) {
        setDigits([
          value.slice(-1),
          ...emptyCode().slice(1),
        ]);
        setError(false);
        codeRefs.current[1]?.focus({ preventScroll: true });
      }
      return;
    }
    if (!value) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }
    const next = [...digits];
    next[index] = value.slice(-1);
    setDigits(next);
    if (index < CODE_LENGTH - 1) {
      codeRefs.current[index + 1]?.focus({ preventScroll: true });
    }
    if (next.every((digit) => digit !== '')) {
      if (isRegistered) submitLogin(next.join(''));
      else goTo('name', 'fwd');
    }
  };

  const handleCodeKeyDown = (
    index: number,
    event: KeyboardEvent<HTMLInputElement>,
  ) => {
    const isDigit =
      /^[0-9]$/.test(event.key) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey;
    if (isDigit) {
      const field = codeRefs.current[index];
      if (field?.value) {
        // Заполненное поле с maxLength=1 не пропустит событие ввода, поэтому
        // цифру заменяем вручную. В ошибке это повторный ввод: обновляется
        // первая цифра, остальные поля очищаются.
        event.preventDefault();
        handleCodeChange(index, event.key);
      }
      return;
    }
    if (event.key !== 'Backspace') return;
    const field = codeRefs.current[index];
    if (!field?.value) {
      event.preventDefault();
      const prev = index - 1;
      if (prev >= 0) {
        setDigits((current) => {
          const next = [...current];
          next[prev] = '';
          return next;
        });
        codeRefs.current[prev]?.focus({ preventScroll: true });
      }
    }
  };

  const handleCodePaste =
    (index: number) => (event: ClipboardEvent<HTMLInputElement>) => {
      const text = event.clipboardData.getData('text').replace(/\D/g, '');
      if (!text) return;
      event.preventDefault();
      if (error) {
        // В ошибке вставка считается повторным вводом: первая цифра вставки.
        setDigits([text[0], ...emptyCode().slice(1)]);
        setError(false);
        codeRefs.current[1]?.focus({ preventScroll: true });
        return;
      }
      const next = [...digits];
      for (let i = 0; i < text.length && index + i < CODE_LENGTH; i += 1) {
        next[index + i] = text[i];
      }
      setDigits(next);
      const last = Math.min(index + text.length, CODE_LENGTH) - 1;
      codeRefs.current[Math.max(0, last)]?.focus({ preventScroll: true });
      if (next.every((digit) => digit !== '')) {
        if (isRegistered) submitLogin(next.join(''));
        else goTo('name', 'fwd');
      }
    };

  const handleShakeEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    setShaking(false);
  };

  const handleNameShakeEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    setNameShaking(false);
  };

  const submitName = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      // Пустое имя: тряска поля из стороны в сторону и ошибка.
      setNameError(true);
      setNameShaking(true);
      nameRef.current?.focus({ preventScroll: true });
      return;
    }
    onRegister(trimmed, digits.join(''));
  };

  // Класс шага: активный виден; входящий стартует со «своей» стороны
  // (по направлению перехода), уходящий улетает в противоположную.
  const stepClass = (own: Step): string => {
    if (own === step) {
      const side =
        direction === 'fwd'
          ? own === 'name'
            ? 'right'
            : 'left'
          : own === 'code'
            ? 'left'
            : 'right';
      return enterReady
        ? 'auth-step--active'
        : `auth-step--pre auth-step--${side}`;
    }
    return `auth-step--exit auth-step--${direction === 'fwd' ? 'left' : 'right'}`;
  };

  const renderBlock = (start: number) => (
    <span className="auth-code__block">
      {digits.slice(start, start + 3).map((digit, offset) => {
        const index = start + offset;
        return (
          <span
            key={index}
            className="auth-code__field"
            data-filled={Boolean(digit)}
          >
            <input
              ref={(element) => {
                codeRefs.current[index] = element;
              }}
              className="auth-code__input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={1}
              aria-label={t('auth.digitAria', { number: index + 1 })}
              value={digit}
              onChange={(event) => handleCodeChange(index, event.target.value)}
              onKeyDown={(event) => handleCodeKeyDown(index, event)}
              onPaste={handleCodePaste(index)}
            />
            <span className="auth-code__dot" />
          </span>
        );
      })}
    </span>
  );

  return (
    <div className="auth">
      <Logo className="auth__logo" />

      <div className="auth-steps">
        <div className={`auth-step ${stepClass('code')}`}>
          <div className={`auth-form ${isRegistered ? 'auth-form--login' : ''}`}>
            <h1 className="auth-title">
              {t(isRegistered ? 'auth.loginTitle' : 'auth.registerTitle')}
            </h1>
            <div className="auth-code">
              <div
                className={[
                  'auth-code__row',
                  error ? 'auth-code__row--error' : '',
                  shaking ? 'auth-code__row--shake' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onAnimationEnd={handleShakeEnd}
              >
                {renderBlock(0)}
                {renderBlock(3)}
              </div>
              {error && (
                <p className="auth-code__error" role="alert">
                  {t('auth.wrongCode')}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className={`auth-step ${stepClass('name')}`}>
          <div className="auth-form">
            <h1 className="auth-title">{t('auth.nameTitle')}</h1>
            <div className="auth-name">
              <div
                className={[
                  'auth-name-field',
                  'field-fade',
                  nameShaking ? 'auth-name-field--shake' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onAnimationEnd={handleNameShakeEnd}
              >
                <input
                  ref={nameRef}
                  className="auth-name__input"
                  type="text"
                  autoComplete="off"
                  placeholder="Дима"
                  aria-label={t('auth.nameAria')}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (nameError) setNameError(false);
                  }}
                  onKeyDown={(event) => {
                    // На этом шаге Enter отправляет имя — в отличие от остальных
                    // форм приложения.
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      submitName();
                    }
                  }}
                />
                <button
                  className="auth-name__key"
                  type="button"
                  aria-label={t('auth.nameSubmitAria')}
                  // Кейкап не забирает фокус у поля: поле остаётся в фокусе
                  // и не перекрашивается при клике по нему.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={submitName}
                >
                  <IconEnter />
                </button>
              </div>
              {nameError && (
                <p className="auth-name__error" role="alert">
                  {t('auth.nameError')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
