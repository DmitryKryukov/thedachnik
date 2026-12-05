import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { ITag } from '../../types/tag';
import { useTranslation } from '../../i18n/LangContext';

interface TagModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, color?: ITag['color'], icon?: ITag['icon'], completeOnAdd?: boolean) => void;
  onSaveKeepOpen: (name: string, color?: ITag['color'], icon?: ITag['icon'], completeOnAdd?: boolean) => void;
}

// Создание тега — зеркало трек-модалки: имя и внешний вид на первом этаже,
// «Автоматизация» со свитчем завершения на втором. Свитча «исключить из
// разрезов» у тегов нет. Флаг — часть черновика создания.
export function TagModal({ open, onClose, onSubmit, onSaveKeepOpen }: TagModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [color, setColor] = useState<ITag['color']>(undefined);
  const [icon, setIcon] = useState<ITag['icon']>(undefined);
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
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('tagModal.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        {/* Секция 1 — имя и внешний вид тега, как в трек-модалке. */}
        <section className="settings-floor hotkeys-floor--first">
          <FormField>
            <input
              ref={nameInputRef}
              className="input input--track"
              placeholder={t('tag.namePlaceholder')}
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
            задачи при добавлении тега; флаг уходит на тег кнопкой создания. */}
        <section className="settings-floor hotkeys-floor--last">
          <p className="settings-caption">{t('tag.sectionAutomation')}</p>

          <div className="settings-row">
            <label className="settings-row__label" htmlFor="js-switch-tag-complete">
              {t('tag.completeOnAdd')}
            </label>
            <input
              id="js-switch-tag-complete"
              type="checkbox"
              className="settings-switch"
              name="js-switch-tag-complete"
              checked={completeOnAdd}
              onChange={(event) => setCompleteOnAdd(event.target.checked)}
            />
          </div>
        </section>

        <ModalFooter>
          <Button type="submit" showShortcut>
            {t('tagModal.create')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
