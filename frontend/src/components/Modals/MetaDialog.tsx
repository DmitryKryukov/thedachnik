import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { ConfirmModal } from './ConfirmModal';
import { IconTrash } from '../Icons';
import type { TrackColor, TrackIcon } from '../../types/track';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';
import { Tooltip } from '../Tooltip/Tooltip';

export interface MetaDialogValue {
  name: string;
  icon?: TrackIcon;
  color?: TrackColor;
}

interface MetaDialogProps {
  open: boolean;
  /** Правка существующей сущности: показывается кнопка удаления. */
  editing?: MetaDialogValue & { id: string };
  titleKey: TranslationKey;
  placeholderKey: TranslationKey;
  errorKey: TranslationKey;
  submitKey: TranslationKey;
  /** Удаление: подтверждение и ограничения (например, «нельзя удалить последнюю доску»). */
  confirmTitleKey: TranslationKey;
  confirmTextKey: TranslationKey;
  deleteAriaKey: TranslationKey;
  /** Удаление заблокировано (последняя доска) — вместо действия тултип. */
  deleteDisabled?: boolean;
  disabledDeleteTooltipKey?: TranslationKey;
  /** Пустое имя разрешено (создание выборки) — фолбэк имени задаёт вызывающий. */
  allowEmptyName?: boolean;
  onDelete?: () => void;
  onSubmit: (value: MetaDialogValue) => void;
  onClose: () => void;
}

// Общий диалог меты доски/выборки (эталон ноябрьской сборки): имя +
// пикер иконки и цвета (тот же, что в модалке трека), футер с
// единственной кнопкой; в правке — удаление с подтверждением.
export function MetaDialog({
  open,
  editing,
  titleKey,
  placeholderKey,
  errorKey,
  submitKey,
  confirmTitleKey,
  confirmTextKey,
  deleteAriaKey,
  deleteDisabled = false,
  disabledDeleteTooltipKey,
  allowEmptyName = false,
  onDelete,
  onSubmit,
  onClose,
}: MetaDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [color, setColor] = useState<TrackColor | undefined>(undefined);
  const [icon, setIcon] = useState<TrackIcon | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName(editing?.name ?? '');
      setColor(editing?.color);
      setIcon(editing?.icon);
      setNameError('');
      setConfirmDelete(false);
    }
    prevOpenRef.current = open;
  }, [open, editing?.name, editing?.color, editing?.icon]);

  const applySave = () => {
    const nextName = name.trim();
    // Пустое имя: обычно ошибка, но для создания выборки разрешено —
    // фолбэк «Новая выборка» подставляет вызывающий (эталон).
    if (!nextName && !allowEmptyName) {
      setNameError(t(errorKey));
      nameInputRef.current?.focus({ preventScroll: true });
      return false;
    }
    onSubmit({ name: nextName, icon, color });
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
  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <>
      <ModalShell firstFieldRef={nameInputRef} open={open} title={t(titleKey)} onClose={onClose} divider className="modal--track">
        <form className="modal-content" autoComplete="off" onSubmit={handleFormSubmit} ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}>
          <section className="settings-floor hotkeys-floor--first">
            <FormField error={nameError}>
              <div className="field-fade">
                <input
                  ref={nameInputRef}
                  className={`input input--track${nameError ? ' input--error' : ''}`}
                  placeholder={t(placeholderKey)}
                  autoComplete="off"
                  maxLength={40}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (nameError) setNameError('');
                  }}
                />
              </div>
            </FormField>
            <TrackAppearance color={color} icon={icon} onColorChange={setColor} onIconChange={setIcon} />
          </section>

          <ModalFooter className={editing ? 'modal-footer--edit' : undefined}>
            {editing && (
              deleteDisabled
                ? (
                  <Tooltip label={t(disabledDeleteTooltipKey ?? 'board.lastBoardTooltip')}>
                    <button
                      type="button"
                      className="modal-footer__delete"
                      disabled
                      aria-label={t(deleteAriaKey)}
                    >
                      <IconTrash className="icon-24" />
                    </button>
                  </Tooltip>
                )
                : (
                  <button
                    type="button"
                    className="modal-footer__delete"
                    aria-label={t(deleteAriaKey)}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <IconTrash className="icon-24" />
                  </button>
                )
            )}
            <Button type="submit" showShortcut>
              {editing ? t('common.save') : t(submitKey)}
            </Button>
          </ModalFooter>
        </form>
      </ModalShell>

      {editing && onDelete && (
        <ConfirmModal
          open={confirmDelete}
          title={t(confirmTitleKey)}
          text={t(confirmTextKey, { name: editing.name })}
          confirmLabel={t('common.delete')}
          onConfirm={() => {
            setConfirmDelete(false);
            onDelete();
            onClose();
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
