import type {
  ClipboardEvent,
  FocusEvent,
  FormEvent,
  KeyboardEvent,
} from 'react';
import { useEffect, useRef, useState } from 'react';
import { FormField } from '../FormField/FormField';
import { Button } from '../Button/Button';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { Avatar } from '../Graphics';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';
import {
  AVATAR_EMOTIONS,
  AvatarEmotion,
  UI_COLORS,
  UiColor,
} from '../../types/uiColor';

const CODE_LENGTH = 6;

const COLOR_LABEL_KEYS: Record<UiColor, TranslationKey> = {
  gray: 'account.colorGray',
  pink: 'account.colorPink',
  orange: 'account.colorOrange',
  yellow: 'account.colorYellow',
  green: 'account.colorGreen',
  cyan: 'account.colorCyan',
  blue: 'account.colorBlue',
  violet: 'account.colorViolet',
  magenta: 'account.colorMagenta',
};

const EMOTION_LABEL_KEYS: Record<AvatarEmotion, TranslationKey> = {
  smile: 'account.emotionSmile',
  joy: 'account.emotionJoy',
  wink: 'account.emotionWink',
  wow: 'account.emotionWow',
  smug: 'account.emotionSmug',
};

interface AccountModalProps {
  open: boolean;
  userName: string;
  uiColor: UiColor;
  avatarEmotion: AvatarEmotion;
  onUiColorChange: (color: UiColor) => void;
  onAvatarEmotionChange: (emotion: AvatarEmotion) => void;
  onSave: (name: string, password?: string) => void;
  onClose: () => void;
}

const emptyCode = (): string[] =>
  Array.from({ length: CODE_LENGTH }, () => '');

// Модалка «Управление аккаунтом»: этажи по раскладке справочника горячих
// клавиш. Первый этаж — поля (имя без лейбла по макету, плейсхолдер «Ваше
// имя», и маскированный код входа); второй — кастомизация цвета интерфейса
// и эмоции аватара. Цвет и эмоция применяются сразу при выборе (как тумблеры
// настроек), «Сохранить» применяет имя и код. Escape закрывает без
// сохранения; Shift+S — сохранить и закрыть, Cmd/Ctrl+Shift+S — без закрытия.
export function AccountModal({
  open,
  userName,
  uiColor,
  avatarEmotion,
  onUiColorChange,
  onAvatarEmotionChange,
  onSave,
  onClose,
}: AccountModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [digits, setDigits] = useState<string[]>(emptyCode);
  const [codeError, setCodeError] = useState('');

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const codeRefs = useRef<(HTMLInputElement | null)[]>([]);

  useModalFocus({ open, onClose, firstFieldRef: nameInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName(userName);
      setNameError('');
      setDigits(emptyCode());
      setCodeError('');
    }
    prevOpenRef.current = open;
  }, [open, userName]);

  const handleCodeChange = (index: number, raw: string) => {
    const value = raw.replace(/\D/g, '');
    if (codeError) setCodeError('');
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
      // Заполненное поле с maxLength=1 не пропустит событие ввода, поэтому
      // цифру заменяем вручную — как на экране входа.
      const field = codeRefs.current[index];
      if (field?.value) {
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
        // Очищаемую ячейку только что стёрли — каретка должна остаться в ней,
        // поэтому прыжок к первому незаполненному на этот фокус глушим.
        const target = codeRefs.current[prev];
        if (target) {
          suppressJumpForRef.current = target;
        }
        target?.focus({ preventScroll: true });
      }
    }
  };

  // Фокус любого поля кода переводит каретку в первое незаполненное: клик по
  // заполненной или пропущенной ячейке продолжает ввод со свободной. Когда
  // свободная — само кликнутое, или ряд заполнен целиком, остаёмся на месте.
  // Заполненность читаем из DOM, а не из стейта: авто-перенос после ввода
  // фокусирует следующую ячейку до коммита setDigits, и стейт-клоужер ещё
  // пуст — прыжок по нему бьёт каретку назад. Прыжок глушится для поля,
  // которое программно сфокусировали ветки backspace и paste (они сами
  // знают, где должна быть каретка), — гвард по элементу, чтобы не
  // подавить чужой фокус, если событие не сработало.
  const suppressJumpForRef = useRef<HTMLInputElement | null>(null);

  const handleCodeFocus = (
    index: number,
    event: FocusEvent<HTMLInputElement>,
  ) => {
    if (suppressJumpForRef.current === event.target) {
      suppressJumpForRef.current = null;
      return;
    }
    const firstEmpty = codeRefs.current.findIndex(
      (field) => field && !field.value,
    );
    if (firstEmpty !== -1 && firstEmpty !== index) {
      codeRefs.current[firstEmpty]?.focus({ preventScroll: true });
    }
  };

  const handleCodePaste =
    (index: number) => (event: ClipboardEvent<HTMLInputElement>) => {
      const text = event.clipboardData.getData('text').replace(/\D/g, '');
      if (!text) return;
      event.preventDefault();
      if (codeError) setCodeError('');
      const next = [...digits];
      for (let i = 0; i < text.length && index + i < CODE_LENGTH; i += 1) {
        next[index + i] = text[i];
      }
      setDigits(next);
      const last = Math.min(index + text.length, CODE_LENGTH) - 1;
      const target = codeRefs.current[Math.max(0, last)];
      if (target && Math.max(0, last) !== index) {
        suppressJumpForRef.current = target;
      }
      target?.focus({ preventScroll: true });
    };

  const applySave = () => {
    if (!name.trim()) {
      setNameError(t('account.nameError'));
      nameInputRef.current?.focus();
      return false;
    }
    setNameError('');
    const code = digits.join('');
    if (code.length > 0 && code.length < CODE_LENGTH) {
      setCodeError(t('account.codeError'));
      const firstEmpty = digits.findIndex((digit) => digit === '');
      codeRefs.current[firstEmpty >= 0 ? firstEmpty : 0]?.focus({
        preventScroll: true,
      });
      return false;
    }
    setCodeError('');
    onSave(name.trim(), code || undefined);
    return true;
  };

  const handleSubmit = () => {
    if (applySave()) onClose();
  };

  const handleSaveKeepOpen = () => {
    applySave();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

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
              onFocus={(event) => handleCodeFocus(index, event)}
              onPaste={handleCodePaste(index)}
            />
            <span className="auth-code__dot" />
          </span>
        );
      })}
    </span>
  );

  return (
    <ModalShell
      open={open}
      title={t('account.title')}
      divider
      className="modal--hotkeys"
      onClose={onClose}
    >
      <form
        className="modal-content hotkeys-modal account-modal"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <section className="settings-floor hotkeys-floor--first">
          <FormField as="div" error={nameError}>
            <input
              ref={nameInputRef}
              className="input input--track"
              placeholder={t('account.namePlaceholder')}
              aria-label={t('account.nameAria')}
              maxLength={20}
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError('');
              }}
            />
          </FormField>

          <div className="account-modal__code">
            <FormField as="div" label={t('account.passwordLabel')} error={codeError}>
              <div className="auth-code account-code">
                <div className="auth-code__row">
                  {renderBlock(0)}
                  {renderBlock(3)}
                </div>
              </div>
            </FormField>
          </div>
        </section>

        <section className="settings-floor hotkeys-floor--last">
          <div className="track-appearance__section">
            <span className="track-appearance__label">{t('account.colorCaption')}</span>
            <div className="track-appearance__row">
              {UI_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-pressed={uiColor === color}
                  aria-label={`${t('account.colorCaption')}: ${t(COLOR_LABEL_KEYS[color])}`}
                  className={`track-appearance__chip track-appearance__chip--color${
                    uiColor === color ? ' track-appearance__chip--selected' : ''
                  }`}
                  onClick={() => onUiColorChange(color)}
                >
                  <span
                    className={`track-appearance__chip-swatch${
                      color === 'gray' ? ' track-appearance__chip-swatch--ui-gray' : ''
                    }`}
                    style={
                      color === 'gray' ? undefined : { background: `var(--ui-${color})` }
                    }
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="track-appearance__section">
            <span className="track-appearance__label">{t('account.avatarCaption')}</span>
            <div className="account-emotions">
              {AVATAR_EMOTIONS.map((emotion) => (
                <button
                  key={emotion}
                  type="button"
                  aria-pressed={avatarEmotion === emotion}
                  aria-label={t(EMOTION_LABEL_KEYS[emotion])}
                  className={`account-emotion${
                    avatarEmotion === emotion ? ' account-emotion--selected' : ''
                  }`}
                  onClick={() => onAvatarEmotionChange(emotion)}
                >
                  <Avatar emotion={emotion} className="account-emotion__avatar" />
                </button>
              ))}
            </div>
          </div>
        </section>

        <ModalFooter>
          <Button type="submit" showShortcut>
            {t('common.save')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
