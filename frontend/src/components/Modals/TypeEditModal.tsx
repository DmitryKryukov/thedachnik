import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { IconTrash } from '../Icons';
import { IType } from '../../types/type';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation } from '../../i18n/LangContext';

interface TypeEditModalProps {
  open: boolean;
  type?: IType;
  onClose: () => void;
  /** Сохранение имени и внешнего вида; предыдущее имя — идентичность. */
  onSave: (typeName: string, name: string, color?: IType['color'], icon?: IType['icon'], typeId?: string) => void;
  onArchive: (typeName: string, typeId?: string) => void;
  /** Свитч «Завершать задачу при установке типа» применяется сразу. */
  onToggleCompleteOnAdd: (typeName: string, enabled: boolean, typeId?: string) => void;
}

// Правка типа — зеркало модалки тега: имя/иконка/цвет по «Сохранить»,
// свитч автоматизации применяется сразу (семантика свитчей настроек),
// в футере — кнопка-архив.
export function TypeEditModal({
  open,
  type,
  onClose,
  onSave,
  onArchive,
  onToggleCompleteOnAdd,
}: TypeEditModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [color, setColor] = useState<IType['color']>(undefined);
  const [icon, setIcon] = useState<IType['icon']>(undefined);
  const [completeOnAdd, setCompleteOnAdd] = useState(false);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && type && !prevOpenRef.current) {
      setName(type.name);
      setColor(type.color);
      setIcon(type.icon);
      setCompleteOnAdd(type.completeOnAdd ?? false);
      setNameError('');
    }
    prevOpenRef.current = open;
  }, [open, type?.name, type?.completeOnAdd]);

  const handleCompleteOnAddChange = (next: boolean) => {
    if (!type) return;
    setCompleteOnAdd(next);
    // Идентичность линии — id: имена у сепараторов могут повторяться.
    onToggleCompleteOnAdd(type.name, next, type.id);
  };

  const applySave = () => {
    if (!type) return false;
    const nextName = name.trim();
    if (!nextName) {
      setNameError(t('type.nameError'));
      nameInputRef.current?.focus({ preventScroll: true });
      return false;
    }
    onSave(type.name, nextName, color, icon, type.id);
    return true;
  };

  const handleSubmit = () => {
    if (applySave()) onClose();
  };

  const handleSaveKeepOpen = () => {
    applySave();
  };

  const handleArchive = () => {
    if (!type) return;
    onArchive(type.name, type.id);
    onClose();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('typeEdit.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        {/* Секция 1 — имя и внешний вид типа. */}
        <section className="settings-floor hotkeys-floor--first">
          <FormField error={nameError}>
            <div className="field-fade">
              <input
                ref={nameInputRef}
                className={`input input--track${nameError ? ' input--error' : ''}`}
                placeholder={t('type.namePlaceholder')}
                autoComplete="off"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError('');
                }}
              />
            </div>
          </FormField>

          <TrackAppearance
            color={color}
            icon={icon}
            onColorChange={setColor}
            onIconChange={setIcon}
          />
        </section>

        {/* Секция 2 — «Автоматизация»: свитч применяется сразу, без
            отдельного сохранения; закрытие модалки не откатывает его. */}
        <section className="settings-floor hotkeys-floor--last">
          <p className="settings-caption">{t('type.sectionAutomation')}</p>

          <div className="settings-row">
            <label className="settings-row__label" htmlFor="js-switch-type-edit-complete">
              {t('type.completeOnAdd')}
            </label>
            <input
              id="js-switch-type-edit-complete"
              type="checkbox"
              className="settings-switch"
              name="js-switch-type-edit-complete"
              checked={completeOnAdd}
              onChange={(event) => handleCompleteOnAddChange(event.target.checked)}
            />
          </div>
        </section>

        <ModalFooter className="modal-footer--edit">
          <button
            type="button"
            className="modal-footer__delete"
            aria-label={type?.separator ? t('separator.delete') : t('type.archiveType')}
            title={type?.separator ? t('separator.delete') : t('type.archiveType')}
            onClick={handleArchive}
          >
            <IconTrash className="icon-24" />
          </button>
          <Button type="submit" showShortcut>
            {t('common.save')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}