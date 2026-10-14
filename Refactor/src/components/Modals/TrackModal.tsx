import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { TrackAppearance } from '../Track/TrackAppearance';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { TrackColor, TrackIcon } from '../../types/track';

interface TrackModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, color?: TrackColor, icon?: TrackIcon) => void;
}

export function TrackModal({ open, onClose, onSubmit }: TrackModalProps) {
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

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit);

  return (
    <ModalShell open={open} title="Новый трек" onClose={onClose} divider>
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
              placeholder="Название трека"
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

        <footer className="modal-footer">
          <Button type="submit" showShortcut>
            Создать трек
          </Button>
        </footer>
      </form>
    </ModalShell>
  );
}