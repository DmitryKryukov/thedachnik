import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { TrackColor, TrackIcon } from '../../types/track';
import { useTranslation } from '../../i18n/LangContext';

interface TrackModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, color?: TrackColor, icon?: TrackIcon) => void;
  onSaveKeepOpen: (name: string, color?: TrackColor, icon?: TrackIcon) => void;
}

export function TrackModal({ open, onClose, onSubmit, onSaveKeepOpen }: TrackModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [color, setColor] = useState<TrackColor | undefined>(undefined);
  const [icon, setIcon] = useState<TrackIcon | undefined>(undefined);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useModalFocus({ open, onClose, firstFieldRef: nameInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName('');
      setColor(undefined);
      setIcon(undefined);
    }
    prevOpenRef.current = open;
  }, [open]);

  const handleSubmit = () => {
    onSubmit(name.trim(), color, icon);
  };

  const handleSaveKeepOpen = () => {
    onSaveKeepOpen(name.trim(), color, icon);
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell open={open} title={t('trackModal.title')} onClose={onClose} divider>
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <fieldset className="modal-content-group">
          <FormField>
            <input
              ref={nameInputRef}
              className="input input--track"
              placeholder={t('track.namePlaceholder')}
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
        </fieldset>

        <TrackAppearance
          color={color}
          icon={icon}
          onColorChange={setColor}
          onIconChange={setIcon}
        />

        <ModalFooter>
          <Button type="submit" showShortcut>
            {t('trackModal.create')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}