import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { IconTrash } from '../Icons';
import { ITrack, TrackColor, TrackIcon } from '../../types/track';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation } from '../../i18n/LangContext';

interface TrackEditModalProps {
  open: boolean;
  track?: ITrack;
  onClose: () => void;
  onSave: (trackId: string, name: string, color?: TrackColor, icon?: TrackIcon) => void;
  onArchive: (trackId: string) => void;
}

export function TrackEditModal({
  open,
  track,
  onClose,
  onSave,
  onArchive,
}: TrackEditModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [color, setColor] = useState<TrackColor | undefined>(undefined);
  const [icon, setIcon] = useState<TrackIcon | undefined>(undefined);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useModalFocus({ open, onClose, firstFieldRef: nameInputRef });

  useEffect(() => {
    if (open && track && !prevOpenRef.current) {
      setName(track.name);
      setColor(track.color);
      setIcon(track.icon);
      setNameError('');
    }
    prevOpenRef.current = open;
  }, [open, track?.name]);

  const applySave = () => {
    if (!track) return false;
    const nextName = name.trim();
    if (!nextName) {
      setNameError(t('track.nameError'));
      nameInputRef.current?.focus({ preventScroll: true });
      return false;
    }
    onSave(track.id, nextName, color, icon);
    return true;
  };

  const handleSubmit = () => {
    if (applySave()) onClose();
  };

  const handleSaveKeepOpen = () => {
    applySave();
  };

  const handleArchive = () => {
    if (!track) return;
    onArchive(track.id);
    onClose();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell open={open} title={t('trackEdit.title')} onClose={onClose} divider>
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <fieldset className="modal-content-group">
          <FormField error={nameError}>
            <div className="field-fade">
              <input
                ref={nameInputRef}
                className={`input input--track${nameError ? ' input--error' : ''}`}
                placeholder={t('track.namePlaceholder')}
                autoComplete="off"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError('');
                }}
              />
            </div>
          </FormField>
        </fieldset>

        <TrackAppearance
          color={color}
          icon={icon}
          onColorChange={setColor}
          onIconChange={setIcon}
        />

        <ModalFooter className="modal-footer--edit">
          <button
            type="button"
            className="modal-footer__delete"
            aria-label={t('track.archiveTrack')}
            title={t('track.archiveTrack')}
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