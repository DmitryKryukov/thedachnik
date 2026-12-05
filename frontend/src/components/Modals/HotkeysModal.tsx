import { useEffect, useRef } from 'react';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { Button } from '../Button/Button';
import { ShortcutBadge, type ShortcutKey } from '../Graphics';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';
import { useHotkeys } from '../../hooks/useHotkeys';
import { IconGrabDuo } from '../Icons';

// Элемент этажа справочника: обычный ряд («подпись + кейкапы»), ряд с иконкой
// жеста перед кейкапом («Дублировать ⌐ ⌥»), разделитель или вертикальный
// отступ между логическими группами.
type HotkeyItem =
  | { type: 'row'; labelKey: TranslationKey; keys: ShortcutKey[]; dim?: boolean }
  | {
      type: 'row-drag';
      labelKey: TranslationKey;
      keys: ShortcutKey[];
      dim?: boolean;
    }
  | { type: 'divider' }
  | { type: 'spacer' };

interface HotkeySection {
  titleKey: TranslationKey;
  variant?: 'first' | 'last';
  items: HotkeyItem[];
}

// Справочник сочетаний. Подписи секций и строк — из словаря; ключи клавиш
// используют тот же формат ShortcutKey, что и кейкапы в кнопках и тултипах.
// Раскладка повторяет этажи модалки настроек: карточка-этаж на секцию, внутри
// ряды с дивайдерами, между группами — отступ 16px.
const HOTKEY_SECTIONS: HotkeySection[] = [
  {
    titleKey: 'hotkeys.general',
    variant: 'first',
    items: [
      { type: 'row', labelKey: 'hotkeys.undo', keys: ['command', 'z'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'hotkeys.redo', keys: ['command', 'shift', 'z'] },
    ],
  },
  {
    titleKey: 'hotkeys.board',
    items: [
      { type: 'row', labelKey: 'hotkeys.newTask', keys: ['shift', 'n'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'hotkeys.search', keys: ['/'] },
      { type: 'divider' },
{
        type: 'row-drag',
        labelKey: 'hotkeys.altDuplicateLabel',
        keys: ['option'],
        dim: true,
      },
      { type: 'divider' },
      {
        type: 'row-drag',
        labelKey: 'hotkeys.shiftMergeLabel',
        keys: ['shift'],
        dim: true,
      },
    ],
  },
  {
    // Разрезы: переключение видов, скрытие завершённых, команд-драг,
    // добавляющий значение секции к задаче в разрезах исполнителей/тегов,
    // и контекстный Shift+T — новая колонка активного разреза.
    titleKey: 'hotkeys.cuts',
    items: [
      { type: 'row', labelKey: 'hotkeys.cutCycle', keys: ['shift', 'c'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'hotkeys.newCutColumn', keys: ['shift', 't'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'hotkeys.hideCompleted', keys: ['shift', 'h'] },
      { type: 'divider' },
      {
        type: 'row-drag',
        labelKey: 'hotkeys.cmdAddLabel',
        keys: ['command'],
        dim: true,
      },
    ],
  },
  {
    titleKey: 'hotkeys.forms',
    items: [
      { type: 'row', labelKey: 'hotkeys.saveClose', keys: ['shift', 's'] },
      { type: 'divider' },
      {
        type: 'row',
        labelKey: 'hotkeys.saveKeepOpen',
        keys: ['command', 'shift', 's'],
      },
      { type: 'divider' },
      { type: 'row', labelKey: 'hotkeys.closeDiscard', keys: ['esc'] },
    ],
  },
  {
    titleKey: 'hotkeys.editor',
    variant: 'last',
    items: [
      { type: 'row', labelKey: 'md.h1', keys: ['command', 'option', '1'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.h2', keys: ['command', 'option', '2'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.h3', keys: ['command', 'option', '3'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.text', keys: ['command', 'option', '4'] },
      { type: 'spacer' },
      { type: 'row', labelKey: 'md.quote', keys: ['command', 'option', '8'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.code', keys: ['command', 'e'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.link', keys: ['command', 'k'] },
      { type: 'spacer' },
      { type: 'row', labelKey: 'md.bold', keys: ['command', 'b'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.italic', keys: ['command', 'i'] },
      { type: 'divider' },
      {
        type: 'row',
        labelKey: 'md.strikethrough',
        keys: ['command', 'shift', 'x'],
      },
      { type: 'spacer' },
      { type: 'row', labelKey: 'md.bullet', keys: ['command', 'shift', '7'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.number', keys: ['command', 'shift', '8'] },
      { type: 'divider' },
      { type: 'row', labelKey: 'md.todo', keys: ['command', 'shift', '9'] },
    ],
  },
];

interface HotkeysModalProps {
  open: boolean;
  onClose: () => void;
}

function sectionClassName(section: HotkeySection) {
  if (section.variant === 'first') return 'settings-floor hotkeys-floor--first';
  if (section.variant === 'last') return 'settings-floor hotkeys-floor--last';
  return 'settings-floor';
}

// Информационная модалка со справочником горячих клавиш. Открывается по пункту
// «Горячие клавиши» в поп-апе пользователя. Без полей ввода: на десктопе фокус
// уходит на единственную кнопку «Закрыть».
export function HotkeysModal({ open, onClose }: HotkeysModalProps) {
  const { t } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  const { hotkeysEnabled } = useHotkeys();

  // Закрытие справочника: Escape или Shift+S (по event.code — работает на любой
  // раскладке). Внутри нет полей ввода и формы, поэтому Shift+S не конфликтует
  // с сохранением форм и с Shift+S экспорта «Резерва» (тот отключён при
  // открытой модалке).
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (hotkeysEnabled && !event.isComposing && event.shiftKey && event.code === 'KeyS' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, hotkeysEnabled]);

  return (
    <ModalShell
      firstFieldRef={closeRef}
      open={open}
      title={t('hotkeys.title')}
      divider
      className="modal--hotkeys"
      onClose={onClose}
    >
      <div className="modal-content hotkeys-modal">
        {HOTKEY_SECTIONS.map((section) => (
          <section key={section.titleKey} className={sectionClassName(section)}>
            <p className="settings-caption">{t(section.titleKey)}</p>
            {section.items.map((item, index) => {
              if (item.type === 'divider') {
                return <div key={index} className="settings-divider" />;
              }
              if (item.type === 'spacer') {
                return <div key={index} className="hotkeys-spacer" />;
              }
const rowClass = `settings-row${item.dim ? ' settings-row--dim' : ''}`;
              if (item.type === 'row-drag') {
                return (
                  <div key={index} className={rowClass}>
                    <span className="settings-row__label">{t(item.labelKey)}</span>
                    <span className="hotkeys-row__keys">
                      <IconGrabDuo className="hotkeys-row__grab" />
                      <span className="hotkeys-row__plus">+</span>
                      <ShortcutBadge keys={item.keys} />
                    </span>
                  </div>
                );
              }
              return (
                <div key={index} className={rowClass}>
                  <span className="settings-row__label">{t(item.labelKey)}</span>
                  <ShortcutBadge
                    keys={item.keys}
                    className="hotkeys-modal__keys"
                  />
                </div>
              );
            })}
          </section>
        ))}
        <ModalFooter>
          <Button ref={closeRef} type="button" onClick={onClose} showShortcut shortcut={['esc']}>
            {t('common.close')}
          </Button>
        </ModalFooter>
      </div>
    </ModalShell>
  );
}