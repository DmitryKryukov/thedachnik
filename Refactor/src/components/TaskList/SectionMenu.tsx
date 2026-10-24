import type { MouseEvent } from 'react';
import { useTranslation } from '../../i18n/LangContext';
import { IconChevronRight, IconPlusBold } from '../Icons';

interface SectionMenuProps {
  canSort: boolean;
  onAddTask: () => void;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
}

export function SectionMenu({ canSort, onAddTask, onClose, onOpenSort }: SectionMenuProps) {
  const { t } = useTranslation();
  return (
    <>
      <button type="button" className="track-menu__item" onClick={() => { onClose(); onAddTask(); }}>
        <span className="track-menu__item-label">{t('track.addTask')}</span>
        <IconPlusBold className="track-menu__item-icon icon-16" />
      </button>
      {canSort && (
        <>
          <div className="track-menu__divider" aria-hidden="true" />
          <button type="button" className="track-menu__item" onMouseEnter={onOpenSort} onClick={onOpenSort}>
            <span className="track-menu__item-label">{t('track.sort')}</span>
            <IconChevronRight className="track-menu__item-icon icon-16" />
          </button>
        </>
      )}
    </>
  );
}
