import type { ReactNode } from 'react';
import type { TrackSort } from '../../types/track';
import type { ColumnMenuController } from '../../hooks/useColumnMenu';
import { useTranslation } from '../../i18n/LangContext';
import { IconDotsVertical } from '../Icons';
import { SectionSortMenu } from '../TaskList/SectionSortMenu';
import { SectionEditTasksMenu } from '../TaskList/SectionEditTasksMenu';
import { SectionMoveMenu, type MoveTasks } from '../TaskList/SectionMoveMenu';

/** Буферные операции каскада «Правка задач» для текущей колонки. */
export interface EditTasks {
  canPaste: boolean;
  isEmpty: boolean;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
}

interface ColumnMenuProps {
  controller: ColumnMenuController;
  children: ReactNode;
  isSection?: boolean;
  hiddenSorts?: TrackSort[];
  /** Каскад «Правка задач» (вырезать/копировать/вставить). */
  editTasks?: EditTasks;
  /** Каскад «Перенести задачи» (список колонок-целей разреза). */
  moveTasks?: MoveTasks;
  onSort: (sort: TrackSort) => void;
}

export function ColumnMenu({ controller: menu, children, isSection = false, hiddenSorts, editTasks, moveTasks, onSort }: ColumnMenuProps) {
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
            onScroll={menu.closeSubmenu}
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
          {menu.editAnchor && editTasks && (
            <SectionEditTasksMenu
              anchor={menu.editAnchor}
              canPaste={editTasks.canPaste}
              isEmpty={editTasks.isEmpty}
              onCut={editTasks.onCut}
              onCopy={editTasks.onCopy}
              onPaste={editTasks.onPaste}
              onClose={menu.close}
            />
          )}
          {menu.moveAnchor && moveTasks && (
            <SectionMoveMenu
              anchor={menu.moveAnchor}
              entries={moveTasks.entries}
              onClose={menu.close}
            />
          )}
        </>
      )}
    </div>
  );
}
