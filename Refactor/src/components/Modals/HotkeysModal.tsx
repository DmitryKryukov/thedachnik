import { useEffect, useRef } from 'react';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { Button } from '../Button/Button';
import { ShortcutBadge, type ShortcutKey } from '../Graphics';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';
import { useIsDesktop } from '../../hooks/useIsDesktop';

interface HotkeyRow {
  labelKey: TranslationKey;
  keys: ShortcutKey[];
}

interface HotkeySection {
  titleKey: TranslationKey;
  rows: HotkeyRow[];
}

// Справочник сочетаний. Подписи секций и строк — из словаря; ключи клавиш
// используют тот же формат ShortcutKey, что и кейкапы в кнопках и тултипах.
const HOTKEY_SECTIONS: HotkeySection[] = [
  {
    titleKey: 'hotkeys.board',
    rows: [
      { labelKey: 'hotkeys.newTrack', keys: ['shift', 't'] },
      { labelKey: 'hotkeys.newTask', keys: ['shift', 'n'] },
      { labelKey: 'hotkeys.search', keys: ['/'] },
      { labelKey: 'hotkeys.exportReserve', keys: ['shift', 's'] },
      { labelKey: 'hotkeys.undo', keys: ['command', 'z'] },
      { labelKey: 'hotkeys.redo', keys: ['command', 'shift', 'z'] },
      { labelKey: 'hotkeys.altDuplicate', keys: ['option'] },
    ],
  },
  {
    titleKey: 'hotkeys.forms',
    rows: [
      { labelKey: 'hotkeys.saveClose', keys: ['shift', 's'] },
      { labelKey: 'hotkeys.saveKeepOpen', keys: ['command', 'shift', 's'] },
    ],
  },
  {
    titleKey: 'hotkeys.editor',
    rows: [
      { labelKey: 'md.text', keys: ['command', 'option', '4'] },
      { labelKey: 'md.h1', keys: ['command', 'option', '1'] },
      { labelKey: 'md.h2', keys: ['command', 'option', '2'] },
      { labelKey: 'md.h3', keys: ['command', 'option', '3'] },
      { labelKey: 'md.quote', keys: ['command', 'option', '8'] },
      { labelKey: 'md.code', keys: ['command', 'e'] },
      { labelKey: 'md.link', keys: ['command', 'k'] },
      { labelKey: 'md.bold', keys: ['command', 'b'] },
      { labelKey: 'md.italic', keys: ['command', 'i'] },
      { labelKey: 'md.strikethrough', keys: ['shift', 'command', 'x'] },
      { labelKey: 'md.bullet', keys: ['command', 'shift', '7'] },
      { labelKey: 'md.number', keys: ['command', 'shift', '8'] },
      { labelKey: 'md.todo', keys: ['command', 'shift', '9'] },
    ],
  },
];

interface HotkeysModalProps {
  open: boolean;
  onClose: () => void;
}

// Информационная модалка со справочником горячих клавиш. Открывается по пункту
// «Горячие клавиши» в поп-апе пользователя. Без полей ввода: на десктопе фокус
// уходит на единственную кнопку «Понятно».
export function HotkeysModal({ open, onClose }: HotkeysModalProps) {
  const { t } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!open || !isDesktop) return;
    const focusTimer = requestAnimationFrame(() => {
      closeRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(focusTimer);
  }, [open, isDesktop]);

  return (
    <ModalShell open={open} title={t('hotkeys.title')} onClose={onClose}>
      <div className="modal-content hotkeys-modal">
        {HOTKEY_SECTIONS.map((section) => (
          <section key={section.titleKey} className="hotkeys-modal__section">
            <p className="hotkeys-modal__section-title">
              {t(section.titleKey)}
            </p>
            {section.rows.map((row) => (
              <div key={row.labelKey} className="hotkeys-modal__row">
                <span className="hotkeys-modal__label">{t(row.labelKey)}</span>
                <ShortcutBadge keys={row.keys} className="hotkeys-modal__keys" />
              </div>
            ))}
          </section>
        ))}
        <ModalFooter>
          <Button ref={closeRef} type="button" onClick={onClose}>
            {t('common.close')}
          </Button>
        </ModalFooter>
      </div>
    </ModalShell>
  );
}