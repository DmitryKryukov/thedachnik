import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { FormField } from '../FormField/FormField';
import { Button } from '../Button/Button';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { Avatar } from '../Graphics';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';
import { ApiError } from '../../utils/api';
import {
  AVATAR_EMOTIONS,
  AvatarEmotion,
  UI_COLORS,
  UiColor,
} from '../../types/uiColor';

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

/** Маска пароля в поле модалки аккаунта (unreadable по определению bcrypt). */
const CODE_MASK = '••••••••';

interface AccountModalProps {
  open: boolean;
  userName: string;
  uiColor: UiColor;
  avatarEmotion: AvatarEmotion;
  onUiColorChange: (color: UiColor) => void;
  onAvatarEmotionChange: (emotion: AvatarEmotion) => void;
  onSave: (name: string, code?: string) => Promise<void>;
  onClose: () => void;
}

// Модалка «Управление аккаунтом»: этажи по раскладке справочника горячих
// клавиш. Первый этаж — поля (имя без лейбла по макету, плейсхолдер «Ваше
// имя», и маскированное поле пароля — как на экране входа); второй —
// кастомизация цвета интерфейса
// и эмоции аватара. Цвет и эмоция применяются сразу при выборе (как тумблеры
// настроек), «Сохранить» применяет имя и пароль. Escape закрывает без
// сохранения; Shift+S — сохранить и закрыть, Cmd/Ctrl+Shift+S — без закрытия.
//
// Поле пароля всегда выглядит заполненным маской CODE_MASK: текущий пароль
// не знает ни клиент, ни сервер (только bcrypt), поэтому показать его
// нельзя. Не тронутая маска — «пароль не меняется»; фокус выделяет маску,
// чтобы новый пароль набирался целиком; очищенное поле возвращает маску
// при потере фокуса.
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
  const [code, setCode] = useState(CODE_MASK);
  const [codeDirty, setCodeDirty] = useState(false);
  const [codeError, setCodeError] = useState('');

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);


  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName(userName);
      setNameError('');
      setCode(CODE_MASK);
      setCodeDirty(false);
      setCodeError('');
    }
    prevOpenRef.current = open;
  }, [open, userName]);

  const applySave = async (): Promise<boolean> => {
    if (!name.trim()) {
      setNameError(t('account.nameError'));
      nameInputRef.current?.focus();
      return false;
    }
    setNameError('');
    // Не тронутая маска и пустой код — «не менять»: на сервер уходит только
    // реальный новый пароль.
    const nextCode = codeDirty ? code.trim() : '';
    setCodeError('');
    try {
      // Сервер проверяет уникальность имени; пофилдовая ошибка прилетает
      // кодом и ложится в своё поле, как локальная валидация.
      await onSave(name.trim(), nextCode || undefined);
    } catch (error) {
      const nameFieldCode =
        error instanceof ApiError ? error.fieldCode('name') : undefined;
      const codeFieldCode =
        error instanceof ApiError ? error.fieldCode('code') : undefined;
      if (nameFieldCode) {
        setNameError(t(`auth.errors.${nameFieldCode}` as TranslationKey));
        nameInputRef.current?.focus();
      } else if (codeFieldCode) {
        setCodeError(t(`auth.errors.${codeFieldCode}` as TranslationKey));
        codeInputRef.current?.focus();
      } else {
        setCodeError(t('account.codeError'));
        codeInputRef.current?.focus();
      }
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (await applySave()) onClose();
  };

  const handleSaveKeepOpen = () => {
    void applySave();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell
      firstFieldRef={nameInputRef}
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
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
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
              <input
                ref={codeInputRef}
                className="input input--track"
                type="password"
                aria-label={t('auth.codeAria')}
                autoComplete="off"
                value={code}
                onFocus={(event) => {
                  // Маска выделяется целиком: новый пароль набирается сразу,
                  // без ручной чистки точек.
                  if (!codeDirty) event.target.select();
                }}
                onChange={(event) => {
                  setCode(event.target.value);
                  setCodeDirty(true);
                  if (codeError) setCodeError('');
                }}
                onBlur={() => {
                  // Ничего не набрано — возвращаем заполненный вид маской.
                  if (codeDirty && !code.trim()) {
                    setCode(CODE_MASK);
                    setCodeDirty(false);
                  }
                }}
              />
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
