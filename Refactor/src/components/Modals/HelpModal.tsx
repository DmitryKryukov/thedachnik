import { useEffect, useRef } from 'react';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { Button } from '../Button/Button';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';

// Айтем справочника: либо заголовок с одним текстом, либо заголовок с
// несколькими абзацами (макет Help: «Множественный поиск.» — три абзаца
// с зазором 8px).
interface HelpTextItem {
  titleKey: TranslationKey;
  textKey: TranslationKey;
}

interface HelpParagraphsItem {
  titleKey: TranslationKey;
  paragraphKeys: TranslationKey[];
}

type HelpItem = HelpTextItem | HelpParagraphsItem;

interface HelpSection {
  titleKey: TranslationKey;
  items: HelpItem[];
}

const HELP_SECTIONS: HelpSection[] = [
  {
    titleKey: 'help.tasks',
    items: [
      { titleKey: 'help.duplicateTask.title', textKey: 'help.duplicateTask.text' },
      { titleKey: 'help.duplicateTrack.title', textKey: 'help.duplicateTrack.text' },
      { titleKey: 'help.merge.title', textKey: 'help.merge.text' },
    ],
  },
  {
    titleKey: 'help.search',
    items: [
      { titleKey: 'help.searchFields.title', textKey: 'help.searchFields.text' },
      {
        titleKey: 'help.multi.title',
        paragraphKeys: ['help.multi.plus', 'help.multi.bar', 'help.multi.combine'],
      },
    ],
  },
  {
    titleKey: 'help.board',
    items: [
      { titleKey: 'help.transfer.title', textKey: 'help.transfer.text' },
      { titleKey: 'help.history.title', textKey: 'help.history.text' },
    ],
  },
  {
    titleKey: 'help.editing',
    items: [
      { titleKey: 'help.tags.title', textKey: 'help.tags.text' },
      { titleKey: 'help.save.title', textKey: 'help.save.text' },
    ],
  },
];

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function HelpModal({ open, onClose }: HelpModalProps) {
  const { t } = useTranslation();
  const { hotkeysEnabled } = useHotkeys();
  const closeRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useModalFocus({ open, onClose, firstFieldRef: closeRef });

  useEffect(() => {
    if (open) contentRef.current?.scrollTo(0, 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Tab') {
        const modal = closeRef.current?.closest('.modal');
        const buttons = modal?.querySelectorAll<HTMLButtonElement>('button');
        const first = buttons?.[0];
        const last = buttons?.[buttons.length - 1];
        if (first && last && (!modal?.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last))) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus({ preventScroll: true });
        }
      }
      if (hotkeysEnabled && event.shiftKey && event.code === 'KeyS' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, hotkeysEnabled, onClose]);

  return (
    <ModalShell open={open} title={t('userMenu.help')} divider className="modal--hotkeys modal--help" onClose={onClose}>
      <div ref={contentRef} className="modal-content hotkeys-modal help-modal">
        {HELP_SECTIONS.map((section, sectionIndex) => (
          <section
            key={section.titleKey}
            aria-labelledby={section.titleKey}
            className={`settings-floor${sectionIndex === 0 ? ' hotkeys-floor--first' : ''}${sectionIndex === HELP_SECTIONS.length - 1 ? ' hotkeys-floor--last' : ''}`}
          >
            <h3 id={section.titleKey} className="settings-caption">{t(section.titleKey)}</h3>
            <ul className="help-modal__list">
              {section.items.map((item, index) => (
                <li key={item.titleKey}>
                  {index > 0 && <div className="settings-divider" aria-hidden="true" />}
                  <article className="settings-row help-modal__item">
                    <h4 className="settings-row__label help-modal__title">{t(item.titleKey)}</h4>
                    {'textKey' in item ? (
                      <p className="help-modal__text">{t(item.textKey)}</p>
                    ) : (
                      <div className="help-modal__paragraphs">
                        {item.paragraphKeys.map((paragraphKey) => (
                          <p key={paragraphKey} className="help-modal__text">{t(paragraphKey)}</p>
                        ))}
                      </div>
                    )}
                  </article>
                </li>
              ))}
            </ul>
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
