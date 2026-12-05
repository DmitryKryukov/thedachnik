import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TrackAppearance } from '../Track/TrackAppearance';
import { IconTrash } from '../Icons';
import { ITrack, TrackColor, TrackIcon } from '../../types/track';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation } from '../../i18n/LangContext';

interface TrackEditModalProps {
  open: boolean;
  track?: ITrack;
  onClose: () => void;
  onSave: (
    trackId: string,
    name: string,
    color?: TrackColor,
    icon?: TrackIcon,
  ) => void;
  onArchive: (trackId: string) => void;
  /** Тумблер «Исключить из разрезов»: применяется сразу при переключении. */
  onToggleTrackCutsExclusion: (trackId: string, excluded: boolean) => void;
  /** Тумблер «Завершать задачу при переносе в трек»: применяется сразу. */
  onToggleTrackCompleteOnMove: (trackId: string, enabled: boolean) => void;
}

export function TrackEditModal({
  open,
  track,
  onClose,
  onSave,
  onArchive,
  onToggleTrackCutsExclusion,
  onToggleTrackCompleteOnMove,
}: TrackEditModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [color, setColor] = useState<TrackColor | undefined>(undefined);
  const [icon, setIcon] = useState<TrackIcon | undefined>(undefined);
  // Трековые тумблеры применяются сразу при переключении (семантика
  // свитчей настроек: отдельного сохранения нет, закрытие модалки не
  // откатывает уже применённое). Значения пересчитываются с трека при
  // каждом открытии.
  const [excludedFromCuts, setExcludedFromCuts] = useState(false);
  const [completeOnMove, setCompleteOnMove] = useState(false);

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);


  useEffect(() => {
    if (open && track && !prevOpenRef.current) {
      setName(track.name);
      setColor(track.color);
      setIcon(track.icon);
      setExcludedFromCuts(track.excludedFromCuts ?? false);
      setCompleteOnMove(track.completeOnMove ?? false);
      setNameError('');
    }
    prevOpenRef.current = open;
  }, [open, track?.name, track?.excludedFromCuts, track?.completeOnMove]);

  const handleExclusionChange = (next: boolean) => {
    if (!track) return;
    setExcludedFromCuts(next);
    onToggleTrackCutsExclusion(track.id, next);
  };

  const handleCompleteOnMoveChange = (next: boolean) => {
    if (!track) return;
    setCompleteOnMove(next);
    onToggleTrackCompleteOnMove(track.id, next);
  };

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

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <ModalShell firstFieldRef={nameInputRef} open={open} title={t('trackEdit.title')} onClose={onClose} divider className="modal--track">
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
      >
        {/* Секция 1 — имя и внешний вид трека, как в модалке аккаунта. */}
        <section className="settings-floor hotkeys-floor--first">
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

          <TrackAppearance
            color={color}
            icon={icon}
            onColorChange={setColor}
            onIconChange={setIcon}
          />
        </section>

        {/* Секция 2 — «Автоматизация»: порядок и подпись-пояснение «Исключить
            из разрезов» — по макету трек-модалки; оба свитча применяются сразу
            (семантика свитчей настроек), без отдельного сохранения. */}
        <section className="settings-floor hotkeys-floor--last">
          <p className="settings-caption">{t('track.sectionAutomation')}</p>

          <div className="settings-row">
            <label className="settings-row__label" htmlFor="js-switch-track-edit-complete">
              {t('track.completeOnMove')}
            </label>
            <input
              id="js-switch-track-edit-complete"
              type="checkbox"
              className="settings-switch"
              name="js-switch-track-edit-complete"
              checked={completeOnMove}
              onChange={(event) => handleCompleteOnMoveChange(event.target.checked)}
            />
          </div>

          <div className="settings-divider" />

          <div className="settings-row settings-row--stack">
            <div className="settings-row__line">
              <label className="settings-row__label" htmlFor="js-switch-track-edit-exclude">
                {t('track.excludeFromCuts')}
              </label>
              <input
                id="js-switch-track-edit-exclude"
                type="checkbox"
                className="settings-switch"
                name="js-switch-track-edit-exclude"
                checked={excludedFromCuts}
                onChange={(event) => handleExclusionChange(event.target.checked)}
              />
            </div>
            <p className="settings-row__desc">{t('track.excludeFromCutsDesc')}</p>
          </div>
        </section>

        <ModalFooter className="modal-footer--edit">
          <button
            type="button"
            className="modal-footer__delete"
            aria-label={track?.separator ? t('separator.delete') : t('track.archiveTrack')}
            title={track?.separator ? t('separator.delete') : t('track.archiveTrack')}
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