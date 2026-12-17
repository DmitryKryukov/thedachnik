import type { ComponentProps, HTMLAttributes, ReactNode } from 'react';
import { useTranslation } from '../../i18n/LangContext';
import { IconPlus } from '../Icons';
import { TaskList } from '../TaskList/TaskList';

type ColumnShellProps = ComponentProps<typeof TaskList> & {
  className: string;
  title: string;
  icon?: ReactNode;
  menu: ReactNode;
  taskCount: number;
  trackId?: string;
  sectionId?: string;
  headerProps?: HTMLAttributes<HTMLElement>;
  onColumnContextMenu?: HTMLAttributes<HTMLElement>['onContextMenu'];
  onAddTask: () => void;
};

/** Shared column geometry; track and section commands stay with their owners. */
export function ColumnShell({
  className, title, icon, menu, taskCount, trackId, sectionId,
  headerProps, onColumnContextMenu, onAddTask, ...taskListProps
}: ColumnShellProps) {
  const { t } = useTranslation();
  return (
    <section
      className={className}
      data-track-id={trackId}
      data-section-id={sectionId}
      onContextMenu={onColumnContextMenu}
    >
      <header {...headerProps} className={`track__header${sectionId ? ' task-section__header' : ''}`}>
        <div className="track__header-name">
          {icon}
          <h2 className="track__name">{title}</h2>
        </div>
        <div className="track__header-aside">
          {taskCount > 0 && <span className="track-header__count">{taskCount}</span>}
          {menu}
        </div>
      </header>
      <div className="track__header-divider" aria-hidden="true" />
      <TaskList {...taskListProps} />
      <div className="track__footer">
        <div className="track__footer-divider" aria-hidden="true" />
        <button type="button" className="track__add-task" onClick={onAddTask}>
          <span className="track__add-task-label">{t('track.addTask')}</span>
          <span className="track__add-task-aside">
            <span className="track__add-task-icon-btn"><IconPlus className="icon-20" /></span>
          </span>
        </button>
      </div>
    </section>
  );
}
