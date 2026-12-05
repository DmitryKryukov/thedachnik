import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { TrackColor, TrackIcon } from '../../types/track';
import { useTranslation } from '../../i18n/LangContext';

interface TrackModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (
    name: string,
    color?: TrackColor,
    icon?: TrackIcon,
    excludedFromCuts?: boolean,
    completeOnMove?: boolean,
  ) => void;
  onSaveKeepOpen: (
    name: string,
    color?: TrackColor,
    icon?: TrackIcon,
    excludedFromCuts?: boolean,
    completeOnMove?: boolean,
  ) => void;
}

export function TrackModal({ open, onClose, onSubmit, onSaveKeepOpen }: TrackModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [color, setColor] = useState<TrackColor | undefined>(undefined);
  const [icon, setIcon] = useState<TrackIcon | undefined>(undefined);
  // Трековые тумблеры — часть черновика создания: флаги уходят на трек
  // кнопкой создания (Shift+S / Cmd/Ctrl+Shift+S), состояние сбрасывается
  // при следующем открытии.
  const [excludedFromCuts, setExcludedFromCuts] = useState(false);
  const [completeOnMove, setCompleteOnMove] = useState(false);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);


  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName('');
      setColor(undefined);
      setIcon(undefined);
      setExcludedFromCuts(false);
      setCompleteOnMove(false);
    }
    prevOpenRef.current = open;
  }, [open]);

  const handleSubmit = () => {
    onSubmit(name.trim(), color, icon, excludedFromCuts, completeOnMove);
  };

  const handleSaveKeepOpen = () => {
    onSaveKeepOpen(name.trim(), color, icon, excludedFromCuts, completeOnMove);
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('trackModal.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        {/* Секция 1 — имя и внешний вид трека, как в модалке аккаунта. */}
        <section className="settings-floor hotkeys-floor--first">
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

          <TrackAppearance
            color={color}
            icon={icon}
            onColorChange={setColor}
            onIconChange={setIcon}
          />
        </section>

        {/* Секция 2 — «Автоматизация»: порядок и подпись-пояснение «Исключить
            из разрезов» — по макету трек-модалки; свитчи применяются сразу
            (семантика свитчей настроек), черновик создания уходит кнопкой. */}
        <section className="settings-floor hotkeys-floor--last">
          <p className="settings-caption">{t('track.sectionAutomation')}</p>

          <div className="settings-row">
            <label className="settings-row__label" htmlFor="js-switch-track-complete">
              {t('track.completeOnMove')}
            </label>
            <input
              id="js-switch-track-complete"
              type="checkbox"
              className="settings-switch"
              name="js-switch-track-complete"
              checked={completeOnMove}
              onChange={(event) => setCompleteOnMove(event.target.checked)}
            />
          </div>

          <div className="settings-divider" />

          <div className="settings-row settings-row--stack">
            <div className="settings-row__line">
              <label className="settings-row__label" htmlFor="js-switch-track-exclude">
                {t('track.excludeFromCuts')}
              </label>
              <input
                id="js-switch-track-exclude"
                type="checkbox"
                className="settings-switch"
                name="js-switch-track-exclude"
                checked={excludedFromCuts}
                onChange={(event) => setExcludedFromCuts(event.target.checked)}
              />
            </div>
            <p className="settings-row__desc">{t('track.excludeFromCutsDesc')}</p>
          </div>
        </section>

        <ModalFooter>
          <Button type="submit" showShortcut>
            {t('trackModal.create')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}