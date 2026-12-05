import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { IconTrash } from '../Icons';
import { ITag } from '../../types/tag';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation } from '../../i18n/LangContext';

interface TagEditModalProps {
  open: boolean;
  tag?: ITag;
  onClose: () => void;
  /** Сохранение имени и внешнего вида; предыдущее имя — идентичность. */
  onSave: (tagName: string, name: string, color?: ITag['color'], icon?: ITag['icon'], tagId?: string) => void;
  onArchive: (tagName: string, tagId?: string) => void;
  /** Свитч «Завершать задачу при добавлении тега» применяется сразу. */
  onToggleCompleteOnAdd: (tagName: string, enabled: boolean, tagId?: string) => void;
}

// Правка тега — зеркало модалки трека: имя/иконка/цвет по «Сохранить»,
// свитч автоматизации применяется сразу (семантика свитчей настроек),
// в футере — кнопка-архив.
export function TagEditModal({
  open,
  tag,
  onClose,
  onSave,
  onArchive,
  onToggleCompleteOnAdd,
}: TagEditModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [color, setColor] = useState<ITag['color']>(undefined);
  const [icon, setIcon] = useState<ITag['icon']>(undefined);
  const [completeOnAdd, setCompleteOnAdd] = useState(false);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && tag && !prevOpenRef.current) {
      setName(tag.name);
      setColor(tag.color);
      setIcon(tag.icon);
      setCompleteOnAdd(tag.completeOnAdd ?? false);
      setNameError('');
    }
    prevOpenRef.current = open;
  }, [open, tag?.name, tag?.completeOnAdd]);

  const handleCompleteOnAddChange = (next: boolean) => {
    if (!tag) return;
    setCompleteOnAdd(next);
    // Идентичность линии — id: имена у сепараторов могут повторяться.
    onToggleCompleteOnAdd(tag.name, next, tag.id);
  };

  const applySave = () => {
    if (!tag) return false;
    const nextName = name.trim();
    if (!nextName) {
      setNameError(t('tag.nameError'));
      nameInputRef.current?.focus({ preventScroll: true });
      return false;
    }
    onSave(tag.name, nextName, color, icon, tag.id);
    return true;
  };

  const handleSubmit = () => {
    if (applySave()) onClose();
  };

  const handleSaveKeepOpen = () => {
    applySave();
  };

  const handleArchive = () => {
    if (!tag) return;
    onArchive(tag.name, tag.id);
    onClose();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('tagEdit.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        {/* Секция 1 — имя и внешний вид тега. */}
        <section className="settings-floor hotkeys-floor--first">
          <FormField error={nameError}>
            <div className="field-fade">
              <input
                ref={nameInputRef}
                className={`input input--track${nameError ? ' input--error' : ''}`}
                placeholder={t('tag.namePlaceholder')}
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
          <p className="settings-caption">{t('tag.sectionAutomation')}</p>

          <div className="settings-row">
            <label className="settings-row__label" htmlFor="js-switch-tag-edit-complete">
              {t('tag.completeOnAdd')}
            </label>
            <input
              id="js-switch-tag-edit-complete"
              type="checkbox"
              className="settings-switch"
              name="js-switch-tag-edit-complete"
              checked={completeOnAdd}
              onChange={(event) => handleCompleteOnAddChange(event.target.checked)}
            />
          </div>
        </section>

        <ModalFooter className="modal-footer--edit">
          <button
            type="button"
            className="modal-footer__delete"
            aria-label={tag?.separator ? t('separator.delete') : t('tag.archiveTag')}
            title={tag?.separator ? t('separator.delete') : t('tag.archiveTag')}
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
