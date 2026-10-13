import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';

interface TrackModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void;
}

export function TrackModal({ open, onClose, onSubmit }: TrackModalProps) {
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useModalFocus({ open, onClose, firstFieldRef: nameInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName('');
      setNameError('');
    }
    prevOpenRef.current = open;
  }, [open]);

  const handleSubmit = () => {
    if (!name.trim()) {
      setNameError('Введите название');
      nameInputRef.current?.focus({ preventScroll: true });
      return;
    }
    onSubmit(name.trim());
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit);

  return (
    <ModalShell open={open} title="Новый трек" onClose={onClose}>
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <fieldset className="modal-content-group">
          <FormField error={nameError}>
            <input
              ref={nameInputRef}
              className="input"
              placeholder="Название"
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError('');
              }}
            />
          </FormField>
        </fieldset>

        <footer className="modal-footer">
          <Button type="submit" showShortcut>
            Создать трек
          </Button>
        </footer>
      </form>
    </ModalShell>
  );
}
