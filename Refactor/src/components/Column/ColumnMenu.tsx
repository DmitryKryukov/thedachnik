import type { ReactNode } from 'react';
import type { TrackSort } from '../../types/track';
import type { ColumnMenuController } from '../../hooks/useColumnMenu';
import { useTranslation } from '../../i18n/LangContext';
import { IconDotsVertical } from '../Icons';
import { SectionSortMenu } from '../TaskList/SectionSortMenu';

interface ColumnMenuProps {
  controller: ColumnMenuController;
  children: ReactNode;
  isSection?: boolean;
  hiddenSorts?: TrackSort[];
  onSort: (sort: TrackSort) => void;
}

export function ColumnMenu({ controller: menu, children, isSection = false, hiddenSorts, onSort }: ColumnMenuProps) {
  const { t } = useTranslation();
  return (
    <div
      className={isSection ? 'task-section__menu' : 'track-menu'}
      ref={menu.rootRef}
      onMouseEnter={menu.handleMouseEnter}
      onMouseLeave={menu.handleMouseLeave}
    >
      <button
        ref={menu.triggerRef}
        type="button"
        className="track-header__menu-btn"
        aria-label={t('track.menuAria')}
        aria-haspopup="menu"
        aria-expanded={menu.isOpen}
        onClick={menu.handleTriggerClick}
      ><IconDotsVertical className="icon-16" /></button>
      {menu.isOpen && (
        <>
          {!menu.isContextMenu && <div className="track-menu__bridge" aria-hidden="true" />}
          <div
            ref={menu.targetRef}
            className={menu.isContextMenu ? 'track-context-menu' : 'track-menu__popover'}
            role="menu"
            style={menu.style ?? { left: -9999, top: -9999 }}
            onScroll={menu.closeSortMenu}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
          >{children}</div>
          {menu.sortAnchor && (
            <SectionSortMenu
              anchor={menu.sortAnchor}
              hiddenSorts={hiddenSorts}
              onApply={(sort) => { onSort(sort); menu.close(); }}
              onClose={menu.close}
            />
          )}
        </>
      )}
    </div>
  );
}
