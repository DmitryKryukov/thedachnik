import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { IType } from '../../types/type';
import { useTranslation } from '../../i18n/LangContext';

interface TypeModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, color?: IType['color'], icon?: IType['icon'], completeOnAdd?: boolean) => void;
  onSaveKeepOpen: (name: string, color?: IType['color'], icon?: IType['icon'], completeOnAdd?: boolean) => void;
}

// Создание типа — зеркало тег-модалки: имя и внешний вид на первом этаже,
// «Автоматизация» со свитчем завершения на втором. Флаг — часть черновика
// создания.
export function TypeModal({ open, onClose, onSubmit, onSaveKeepOpen }: TypeModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [color, setColor] = useState<IType['color']>(undefined);
  const [icon, setIcon] = useState<IType['icon']>(undefined);
  const [completeOnAdd, setCompleteOnAdd] = useState(false);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName('');
      setColor(undefined);
      setIcon(undefined);
      setCompleteOnAdd(false);
    }
    prevOpenRef.current = open;
  }, [open]);

  const handleSubmit = () => {
    onSubmit(name.trim(), color, icon, completeOnAdd);
  };

  const handleSaveKeepOpen = () => {
    onSaveKeepOpen(name.trim(), color, icon, completeOnAdd);
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('typeModal.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        {/* Секция 1 — имя и внешний вид типа, как в тег-модалке. */}
        <section className="settings-floor hotkeys-floor--first">
          <FormField>
            <input
              ref={nameInputRef}
              className="input input--track"
              placeholder={t('type.namePlaceholder')}
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>

          <TrackAppearance
            color={color}
            icon={icon}
            onColorChange={setColor}
            onIconChange={setIcon}
          />
        </section>

        {/* Секция 2 — «Автоматизация»: единственный свитч — завершение
            задачи при установке типа; флаг уходит на тип кнопкой создания. */}
        <section className="settings-floor hotkeys-floor--last">
          <p className="settings-caption">{t('type.sectionAutomation')}</p>

          <div className="settings-row">
            <label className="settings-row__label" htmlFor="js-switch-type-complete">
              {t('type.completeOnAdd')}
            </label>
            <input
              id="js-switch-type-complete"
              type="checkbox"
              className="settings-switch"
              name="js-switch-type-complete"
              checked={completeOnAdd}
              onChange={(event) => setCompleteOnAdd(event.target.checked)}
            />
          </div>
        </section>

        <ModalFooter>
          <Button type="submit" showShortcut>
            {t('typeModal.create')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}