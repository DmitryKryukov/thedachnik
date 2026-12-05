import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { AssigneePortraitUpload } from '../AssigneePortraitUpload/AssigneePortraitUpload';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useAssigneePortraitDnd } from '../../hooks/useAssigneePortraitDnd';
import { fileToAvatarDataUrl } from '../../utils/assigneeAvatars';
import { TRACK_COLORS, type TrackColor } from '../../types/track';
import { useTranslation } from '../../i18n/LangContext';

interface AssigneeModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, color?: TrackColor, avatar?: string) => void;
  onSaveKeepOpen: (name: string, color?: TrackColor, avatar?: string) => void;
}

// Создание исполнителя — зеркало трек/тег-модалок: имя, портрет и цвет
// на одном этаже (по макету узла 540-11267). Секции «Автоматизация» нет —
// автозавершения у исполнителей не существует. Имя — единственное
// обязательное поле; уникальности имён нет (два «Ася» допустимы).
export function AssigneeModal({ open, onClose, onSubmit, onSaveKeepOpen }: AssigneeModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [color, setColor] = useState<TrackColor | undefined>(undefined);
  const [avatar, setAvatar] = useState<string | undefined>(undefined);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Драг файла с картинкой в любое место окна молча заполняет загрузчик
  // (замещая текущий выбор): реагируем только на image-файлы, остальное
  // браузеру — по умолчанию.
  useAssigneePortraitDnd(open, fileInputRef, setAvatar);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName('');
      setColor(undefined);
      setAvatar(undefined);
    }
    prevOpenRef.current = open;
  }, [open]);

  const handleSubmit = () => {
    onSubmit(name.trim(), color, avatar);
  };

  const handleSaveKeepOpen = () => {
    onSaveKeepOpen(name.trim(), color, avatar);
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('assigneeModal.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        <section className="settings-floor hotkeys-floor--first">
          <FormField>
            <div className="field-fade">
              <input
                ref={nameInputRef}
                className="input input--track"
                placeholder={t('assignee.namePlaceholder')}
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value)}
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

        <ModalFooter>
          <Button type="submit" showShortcut>
            {t('assigneeModal.create')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
