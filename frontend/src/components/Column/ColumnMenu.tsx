import type { ReactNode } from 'react';
import type { TrackSort } from '../../types/track';
import type { ColumnMenuController } from '../../hooks/useColumnMenu';
import { useTranslation } from '../../i18n/LangContext';
import { IconDotsVertical } from '../Icons';
import { SectionSortMenu } from '../TaskList/SectionSortMenu';
import { SectionEditTasksMenu } from '../TaskList/SectionEditTasksMenu';
import { SectionMoveMenu, type MoveTasks } from '../TaskList/SectionMoveMenu';
import { ScopeMenuContext, TrackScopeMenu, type ScopeMenuPlanning } from '../Track/TrackScopeMenu';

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
  /** Пункт «Планирование скоупа» (состав активной выборки). */
  scopePlanning?: ScopeMenuPlanning;
  onSort: (sort: TrackSort) => void;
}

export function ColumnMenu({ controller: menu, children, isSection = false, hiddenSorts, editTasks, moveTasks, scopePlanning, onSort }: ColumnMenuProps) {
  const { t } = useTranslation();
  // Меню скоупа достаёт действия из контекста — как и прочие пункты меню
  // колонки/секции, они общие для всех пяти разрезов.
  const scopeContext = {
    openScopeMenu: menu.openScopeMenu,
    closeMenu: menu.close,
    planning: scopePlanning ?? null,
  };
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
          ><ScopeMenuContext.Provider value={scopeContext}>{children}</ScopeMenuContext.Provider></div>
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
          {menu.scopeAnchor && scopePlanning?.onAddAll && (
            <TrackScopeMenu
              anchor={menu.scopeAnchor}
              onAddAll={scopePlanning.onAddAll}
              onRemoveAll={scopePlanning.onRemoveAll}
              onClose={menu.close}
            />
          )}
        </>
      )}
    </div>
  );
}
