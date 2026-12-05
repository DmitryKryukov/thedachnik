import type { AnimationEvent, RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Logo } from '../../components/Graphics';
import { Button } from '../../components/Button/Button';
import { ApiError } from '../../utils/api';

import { useHotkeys } from '../../hooks/useHotkeys';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';

// Порядок шагов регистрации: сначала представление (имя), затем код-пароль.
type Mode = 'login' | 'register';
type Step = 'name' | 'code';
type Direction = 'fwd' | 'back';

// Единая ошибка формы входа: в момент времени активна не более одной,
// привязана к первому невалидному полю (имя приоритетнее).
interface FormError {
  field: 'name' | 'code';
  text: string;
}

interface AuthScreenProps {
  // Сессия на сервере: вход по имени + коду (произвольный текст, на сервере
  // — bcrypt-хэш) — режим по умолчанию, ссылка «Создать аккаунт» ведёт в
  // двухшаговую регистрацию. Провал запроса бросает ApiError с пофилдовыми
  // кодами.
  onLogin: (name: string, code: string) => Promise<void>;
  onRegister: (name: string, code: string) => Promise<void>;
}

interface FieldRender {
  inputRef: RefObject<HTMLInputElement>;
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  ariaLabel: TranslationKey;
  placeholder?: string;
  // Невалидное поле обводится красным; текст ошибки может жить отдельно
  // (на входе оба поля делят одну точку ошибок под вторым полем).
  invalid: boolean;
  error: string;
  shaking: boolean;
  onShakeEnd: (event: AnimationEvent<HTMLDivElement>) => void;
  // Код-пароль маскируется; имя — обычный видимый текст.
  masked?: boolean;
}

// Плейсхолдер поля имени в регистрации — случайное имя из списка.
// Перебирается при каждом открытии регистрации (и при сбросе по F3),
// чтобы подсказка не была зашитой.
export const NAME_PLACEHOLDERS = ['Дима', 'Юра', 'Баха', 'Маша', 'Настя'];
const pickNamePlaceholder = (): string =>
  NAME_PLACEHOLDERS[Math.floor(Math.random() * NAME_PLACEHOLDERS.length)];

export function AuthScreen({
  onLogin,
  onRegister,
}: AuthScreenProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('login');
  // Режим по умолчанию — вход: его форма живёт в шаге кода-пароля.
  // Регистрация начинается с шага имени (см. switchMode).
  const [step, setStep] = useState<Step>('code');
  const [direction, setDirection] = useState<Direction>('fwd');
  // Входящий шаг сначала рисуется в сдвинутом положении (без transition),
  // затем через кадр отпускается — класс --pre снимается и он анимируется на место.
  const [enterReady, setEnterReady] = useState(true);
  const [code, setCode] = useState('');
  const [codeShaking, setCodeShaking] = useState(false);
  const [name, setName] = useState('');
  const [nameShaking, setNameShaking] = useState(false);
  // Случайный плейсхолдер имени: перебирается при каждом открытии регистрации
  // и при сбросе по F3 — подсказка не зашита в код.
  const [namePlaceholder, setNamePlaceholder] = useState(pickNamePlaceholder);
  const [error, setError] = useState<FormError | null>(null);
  // На время вылета контент формы замораживается: уходящая форма должна
  // долететь своей, а не перерисованной под новый режим. Заморозка снимается
  // таймером после конца анимации.
  const [exitingMode, setExitingMode] = useState<Mode | null>(null);
  const exitTimerRef = useRef<number | undefined>(undefined);

  const isRegisterMode = mode === 'register';
  const { hotkeysEnabled } = useHotkeys();
  const codeRef = useRef<HTMLInputElement>(null);
  // Имя живёт в двух формах (вход и шаг имени регистрации) — у каждой своё
  // поле и свой реф.
  const loginNameRef = useRef<HTMLInputElement>(null);
  const stepNameRef = useRef<HTMLInputElement>(null);

  // Имя активной формы: тряска и фокус всегда работают с видимым полем.
  const nameRefOf = () => (isRegisterMode ? stepNameRef : loginNameRef);

  // Фокус всегда на активном поле шага: при запуске экрана и при любой смене
  // режима и шага. Вход — поле имени («Логин»), шаги регистрации — имя,
  // затем пароль. Ограничения «только десктоп» тут нет: это страница, а не
  // модалка; мобильные браузеры не открывают клавиатуру от фокуса сами.
  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      const target = step === 'code' && isRegisterMode ? codeRef.current : nameRefOf().current;
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(timer);
  }, [step, isRegisterMode]);

  // Дебаг/разработка: F3 сбрасывает данные и возвращает первый шаг.
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'F3') {
        event.preventDefault();
        localStorage.clear();
        setCode('');
        setCodeShaking(false);
        setName('');
        setNameShaking(false);
        setNamePlaceholder(pickNamePlaceholder());
        setError(null);
        // Обратный переход: от второго шага назад к первому.
        setDirection('back');
        setEnterReady(true);
        setStep(isRegisterMode ? 'name' : 'code');
        requestAnimationFrame(() => {
          nameRefOf().current?.focus({ preventScroll: true });
        });
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [hotkeysEnabled, isRegisterMode]);

  const goTo = (next: Step, dir: Direction) => {
    setDirection(dir);
    setEnterReady(false);
    setStep(next);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setEnterReady(true)),
    );
  };

  // Переключение вход ↔ регистрация: направление как у карусели —
  // к регистрации (шаг вперёд) форма «Войти» уезжает влево, а форма
  // регистрации приезжает справа; назад — зеркально. Переход делает
  // тот же вылет/въезд, что и шаги регистрации (goTo).
  const switchMode = (next: Mode) => {
    if (next === mode) return;
    // Каждое открытие регистрации перебирает случайное имя в плейсхолдере.
    if (next === 'register') setNamePlaceholder(pickNamePlaceholder());
    // Контент уходящей формы замораживается до конца анимации.
    setExitingMode(mode);
    if (exitTimerRef.current !== undefined) window.clearTimeout(exitTimerRef.current);
    exitTimerRef.current = window.setTimeout(() => setExitingMode(null), 700);
    setMode(next);
    setCode('');
    setCodeShaking(false);
    setName('');
    setNameShaking(false);
    setError(null);
    goTo(next === 'register' ? 'name' : 'code', next === 'register' ? 'fwd' : 'back');
  };

  const shakeName = () => {
    setNameShaking(true);
    nameRefOf().current?.focus({ preventScroll: true });
  };

  const shakeCode = () => {
    setCodeShaking(true);
    codeRef.current?.focus({ preventScroll: true });
  };

  // Поднять единственную ошибку: тряска и достаются фокусом именно то поле,
  // которому она принадлежит.
  const raise = (problem: FormError) => {
    setError(problem);
    if (problem.field === 'name') shakeName();
    else shakeCode();
  };

  // Валидация формы: ошибка всегда у первого невалидного поля (имя важнее).
  const problemOf = (nameValue: string, codeValue: string): FormError | null => {
    if (!nameValue.trim()) return { field: 'name', text: t('auth.nameError') };
    if (!codeValue.trim()) {
      return { field: 'code', text: t('auth.errors.code_required') };
    }
    return null;
  };

  // Ошибка живёт только со своим полем и никогда не переходит на другое.
  // Первый же ввод в любое поле (включая полное стирание) выключает текущую
  // ошибку: пользователь начал править — раньше времени его не пилит.
  // Повторная проверка — только при следующем сабмите.
  const clearError = () => setError(null);

  // Пофилдовая ошибка сервера ложится в своё поле.
  const serverProblem = (submitError: unknown, fallback: TranslationKey): FormError => {
    const nameField =
      submitError instanceof ApiError ? submitError.fieldCode('name') : undefined;
    const codeField =
      submitError instanceof ApiError ? submitError.fieldCode('code') : undefined;
    const code = nameField ?? codeField;
    const text: TranslationKey = code
      ? (`auth.errors.${code}` as TranslationKey)
      : fallback;
    return { field: nameField ? 'name' : 'code', text: t(text) };
  };

  const submitLogin = async () => {
    const problem = problemOf(name, code);
    if (problem) {
      raise(problem);
      return;
    }
    try {
      await onLogin(name.trim(), code.trim());
    } catch (submitError) {
      // Неверное имя или код: общая ошибка сервера живёт на поле кода.
      raise(serverProblem(submitError, 'auth.errors.invalid_credentials'));
    }
  };

  // Шаг имени в регистрации: имя проверяется сразу, пароль придумывается
  // следующим шагом. Enter в поле делает то же, что кнопка «Далее».
  const submitNameStep = () => {
    if (!name.trim()) {
      raise({ field: 'name', text: t('auth.nameError') });
      return;
    }
    setError(null);
    goTo('code', 'fwd');
  };

  // Шаг кода-пароля: при входе это сабмит формы, в регистрации — финал:
  // имя уже известно с первого шага.
  const submitCodeStep = async () => {
    if (!isRegisterMode) {
      await submitLogin();
      return;
    }
    const problem = problemOf(name, code);
    if (problem) {
      if (problem.field === 'name') {
        // Имя пропало (например, сброшено дебагом): возвращаем к первому шагу.
        goTo('name', 'back');
      }
      raise(problem);
      return;
    }
    try {
      await onRegister(name.trim(), code.trim());
    } catch (submitError) {
      // Занятое имя возвращает к первому шагу, код остаётся здесь.
      const serverErr = serverProblem(submitError, 'auth.errors.server');
      if (serverErr.field === 'name') goTo('name', 'back');
      raise(serverErr);
    }
  };

  // Класс шага: активный виден; входящий стартует со «своей» стороны
  // (по направлению перехода), уходящий улетает в противоположную.
  // Классическая карусель: вперёд — уходящая форма уезжает влево, а новая
  // приезжает справа; назад — зеркально.
  const stepClass = (own: Step): string => {
    if (own === step) {
      const side = direction === 'fwd' ? 'right' : 'left';
      return enterReady
        ? 'auth-step--active'
        : `auth-step--pre auth-step--${side}`;
    }
    return `auth-step--exit auth-step--${direction === 'fwd' ? 'left' : 'right'}`;
  };

  const renderField = (options: FieldRender) => (
    <div className="auth-field">
      <div
        className={[
          'auth-field__box',
          'field-fade',
          options.invalid ? 'auth-field__box--invalid' : '',
          options.shaking ? 'auth-field__box--shake' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onAnimationEnd={options.onShakeEnd}
      >
        <input
          ref={options.inputRef}
          className="auth-field__input"
          type={options.masked ? 'password' : 'text'}
          autoComplete="off"
          placeholder={options.placeholder}
          aria-label={t(options.ariaLabel)}
          value={options.value}
          onChange={(event) => options.onChange(event.target.value)}
          onKeyDown={(event) => {
            // На этих полях Enter отправляет шаг — в отличие от остальных
            // форм приложения.
            if (event.key === 'Enter') {
              event.preventDefault();
              options.onSubmit();
            }
          }}
        />
      </div>
      {options.error && (
        <p className="auth-field__error" role="alert">
          {options.error}
        </p>
      )}
    </div>
  );

  // Тряска ведёт только само поле, ошибка под ним остаётся неподвижной.
  const shakeEnd = (clear: () => void) => (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    clear();
  };

  interface FieldOptions {
    onSubmit?: () => void;
    placeholder?: string;
    invalid: boolean;
    error: string;
  }

  const nameField = (
    inputRef: RefObject<HTMLInputElement>,
    { onSubmit, placeholder, invalid, error }: FieldOptions,
  ) =>
    renderField({
      inputRef,
      value: name,
      onChange: (next) => {
        setName(next);
        clearError();
      },
      onSubmit: onSubmit ?? (() => {}),
      ariaLabel: 'auth.nameAria',
      placeholder,
      invalid,
      error,
      shaking: nameShaking,
      onShakeEnd: shakeEnd(() => setNameShaking(false)),
    });

  const codeField = ({ placeholder, invalid, error }: FieldOptions) =>
    renderField({
      inputRef: codeRef,
      value: code,
      onChange: (next) => {
        setCode(next);
        clearError();
      },
      onSubmit: () => void submitCodeStep(),
      ariaLabel: 'auth.codeAria',
      placeholder,
      invalid,
      error,
      shaking: codeShaking,
      onShakeEnd: shakeEnd(() => setCodeShaking(false)),
      masked: true,
    });

  // Контент шага кода: активная форма показывает контент своего режима,
  // уходящая долетает своей (заморозка exitingMode до конца анимации).
  const codeContentMode: Mode =
    mode === 'login' || step === 'code' ? mode : (exitingMode ?? mode);
  // Шаг имени живёт в регистрации; вылетая, он тоже сохраняет свой контент.
  const showNameStep = isRegisterMode || exitingMode === 'register';

  return (
    <div className="auth">
      <Logo className="auth__logo" />

      <div className={`auth-steps ${!isRegisterMode ? 'auth-steps--tall' : ''}`}>
        {/* Первый шаг регистрации — представление (имя). В режиме входа шаг
            пуст: форма живёт в шаге кода. */}
        <div className={`auth-step ${stepClass('name')}`}>
          {showNameStep && (
            <div className="auth-form">
              <h1 className="auth-title">{t('auth.nameTitle')}</h1>
              {nameField(stepNameRef, {
                onSubmit: submitNameStep,
                placeholder: namePlaceholder,
                invalid: error?.field === 'name',
                error: error?.field === 'name' ? error.text : '',
              })}
              <Button
                className="auth-submit"
                type="button"
                onClick={submitNameStep}
              >
                {t('auth.nextStep')}
              </Button>
            </div>
          )}
        </div>

        {/* Шаг кода-пароля: при входе — оба поля и кнопка входа, в
            регистрации — второй шаг после имени. У входа оба поля делят одну
            точку ошибок под вторым полем: текст выводится там, обводкой
            отмечается невалидное поле. */}
        <div className={`auth-step ${stepClass('code')}`}>
          <div className="auth-form">
            <h1 className="auth-title">
              {t(codeContentMode === 'register' ? 'auth.registerTitle' : 'auth.loginTitle')}
            </h1>
            {codeContentMode === 'login' && nameField(loginNameRef, {
              onSubmit: () => void submitLogin(),
              placeholder: t('auth.loginPlaceholder'),
              invalid: error?.field === 'name',
              // На входе оба поля делят одну точку ошибок — под вторым полем.
              error: '',
            })}
            {codeField(
              codeContentMode === 'register'
                ? {
                    invalid: error?.field === 'code',
                    error: error?.field === 'code' ? error.text : '',
                  }
                : {
                    placeholder: t('auth.passwordPlaceholder'),
                    invalid: error?.field === 'code',
                    error: error?.text ?? '',
                  },
            )}
            <Button
              className="auth-submit"
              type="button"
              onClick={() => void submitCodeStep()}
            >
              {t(codeContentMode === 'register' ? 'auth.registerSubmit' : 'auth.loginSubmit')}
            </Button>
          </div>
        </div>
      </div>

      {/* Ссылка-переключатель — под кнопкой шага. */}
      <button
        className="auth__toggle"
        type="button"
        onClick={() => switchMode(isRegisterMode ? 'login' : 'register')}
      >
        {t(isRegisterMode ? 'auth.hasAccount' : 'auth.createAccount')}
      </button>
    </div>
  );
}
