import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { AssigneePortraitUpload } from '../AssigneePortraitUpload/AssigneePortraitUpload';
import { IconTrash } from '../Icons';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useAssigneePortraitDnd } from '../../hooks/useAssigneePortraitDnd';
import { fileToAvatarDataUrl, assigneeAvatarAssets, assigneeAvatarCopySource, seedAvatarRef } from '../../utils/assigneeAvatars';
import type { IAssignee } from '../../types/assignee';
import { TRACK_COLORS, type TrackColor } from '../../types/track';
import { useTranslation } from '../../i18n/LangContext';

interface AssigneeEditModalProps {
  open: boolean;
  assignee?: IAssignee;
  onClose: () => void;
  /** Сохранение имени/цвета/портрета; идентичность — id, задачи не
      переписываются, повтор имени не блокируется. */
  onSave: (id: string, name: string, color?: TrackColor, avatar?: string) => void;
  onArchive: (id: string) => void;
}

// Правка исполнителя — зеркало модалки тега: имя/портрет/цвет по
// «Сохранить», в футере — кнопка-архив. Секции «Автоматизация» нет.
export function AssigneeEditModal({
  open,
  assignee,
  onClose,
  onSave,
  onArchive,
}: AssigneeEditModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [color, setColor] = useState<TrackColor | undefined>(undefined);
  const [avatar, setAvatar] = useState<string | undefined>(undefined);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Драг файла с картинкой в любое место окна молча заменяет портрет.
  useAssigneePortraitDnd(open, fileInputRef, setAvatar);

  useEffect(() => {
    if (open && assignee && !prevOpenRef.current) {
      setName(assignee.name);
      setColor(assignee.color);
      // Портрет сида предустановлен, как будто добавлен вручную: показываем
      // бандл-ассет (через ссылку `seed:<id>`), не записывая его в снимок.
      setAvatar(assigneeAvatarCopySource(assignee));
      setNameError('');
    }
    prevOpenRef.current = open;
  }, [open, assignee?.name, assignee?.color, assignee?.avatar]);

  const applySave = () => {
    if (!assignee) return false;
    const nextName = name.trim();
    if (!nextName) {
      setNameError(t('assignee.nameError'));
      nameInputRef.current?.focus({ preventScroll: true });
      return false;
    }
    // Нетронутый сидовый портрет правкой не считается: ссылка на ассет
    // пишется в снимок только явными путями (загрузка, дубль).
    const seedRef = assigneeAvatarAssets[assignee.id] ? seedAvatarRef(assignee.id) : undefined;
    const nextAvatar = avatar === seedRef && assignee.avatar === undefined ? undefined : avatar;
    onSave(assignee.id, nextName, color, nextAvatar);
    return true;
  };

  const handleSubmit = () => {
    if (applySave()) onClose();
  };

  const handleSaveKeepOpen = () => {
    applySave();
  };

  const handleArchive = () => {
    if (!assignee) return;
    onArchive(assignee.id);
    onClose();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('assigneeEdit.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        <section className="settings-floor hotkeys-floor--first">
          <FormField error={nameError}>
            <div className="field-fade">
              <input
                ref={nameInputRef}
                className={`input input--track${nameError ? ' input--error' : ''}`}
                placeholder={t('assignee.namePlaceholder')}
                autoComplete="off"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError('');
                }}
              />
            </div>
          </FormField>

          {/* Секции «Аватар» и «Цвет» — тот же вертикальный ритм 28px,
              что у «Иконки» и «Цвета» трек-модалки. */}
          <div className="track-appearance">
            <div className="track-appearance__section">
              <span className="track-appearance__label">{t('assignee.avatarCaption')}</span>
              <AssigneePortraitUpload
                avatar={avatar}
                color={color}
                inputRef={fileInputRef}
                onFileChange={(file) => {
                  if (!file) return;
                  fileToAvatarDataUrl(file).then(setAvatar).catch(() => undefined);
                }}
                onClear={() => setAvatar(undefined)}
              />
            </div>

            <div className="track-appearance__section">
              <span className="track-appearance__label">{t('appearance.color')}</span>
              <div className="track-appearance__row">
                <button
                  type="button"
                  aria-pressed={color === undefined}
                  className={`track-appearance__chip track-appearance__chip--color${
                    color === undefined ? ' track-appearance__chip--selected' : ''
                  }`}
                  onClick={() => setColor(undefined)}
                >
                  <span
                    className="track-appearance__chip-swatch track-appearance__chip-swatch--default"
                    aria-hidden="true"
                  />
                </button>
                {TRACK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={color === c}
                    className={`track-appearance__chip track-appearance__chip--color${
                      color === c ? ' track-appearance__chip--selected' : ''
                    }`}
                    onClick={() => setColor(c)}
                  >
                    <span
                      className="track-appearance__chip-swatch"
                      style={{ background: `var(--track-${c})` }}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <ModalFooter className="modal-footer--edit">
          <button
            type="button"
            className="modal-footer__delete"
            aria-label={assignee?.separator ? t('separator.delete') : t('assignee.archiveAssignee')}
            title={assignee?.separator ? t('separator.delete') : t('assignee.archiveAssignee')}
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
