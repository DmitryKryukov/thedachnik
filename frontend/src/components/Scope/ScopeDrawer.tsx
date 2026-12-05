import { useEffect, type PointerEvent as ReactPointerEvent } from 'react';
import { TaskStatus, type ITask } from '../../types/task';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { ITrack } from '../../types/track';
import type { IAssignee } from '../../types/assignee';
import { useTranslation } from '../../i18n/LangContext';
import { IconArrowLeft, IconCross, IconScope, IconScopePlan } from '../Icons';
import { EmptyState } from '../TaskList/EmptyState';
import { ScopeTaskCard } from './ScopeTaskCard';
import { ScopePlanning, type PlanSlot } from './ScopePlanning';

export interface ScopeDropTarget {
  taskId: string;
  isEnd: boolean;
}

interface ScopeDrawerProps {
  open: boolean;
  /** Режим планирования (включая анимацию выхода). */
  planning: boolean;
  /** Панель уезжает влево после «Готово». */
  exitLeft: boolean;
  /** Задачи скоупа в порядке choice — как в списке доски. */
  tasks: ITask[];
  tags?: ITag[];
  types?: IType[];
  tracks?: ITrack[];
  assignees?: IAssignee[];
  emptyMessage?: string;
  draggingTaskId: string | null;
  taskDropTarget: ScopeDropTarget | null;
  onEdit: (task: ITask) => void;
  onCardPointerDown?: (event: ReactPointerEvent<HTMLElement>, task: ITask) => void;
  onClose: () => void;
  onEnterPlanning: () => void;
  onExitPlanning: () => void;
  planQueue: PlanSlot[];
  onPlanAssign: (task: ITask, assigneeId: string) => void;
  onPlanManual: (task: ITask) => void;
  onPlanSkip: (task: ITask) => void;
  onPlanRemove: (task: ITask) => void;
  onPlanPassRoundEnd: () => void;
  onPlanDone: () => void;
}

// Панель скоупа (эталон ноябрьской сборки): оверлей-дропзона «вернуть в
// бэклог», список состава и режим планирования; Escape закрывает без
// сохранения, «Назад» возвращает из планирования в список.
export function ScopeDrawer({
  open,
  planning,
  exitLeft,
  tasks,
  tags,
  types,
  tracks,
  assignees,
  emptyMessage,
  draggingTaskId,
  taskDropTarget,
  onEdit,
  onCardPointerDown,
  onClose,
  onEnterPlanning,
  onExitPlanning,
  planQueue,
  onPlanAssign,
  onPlanManual,
  onPlanSkip,
  onPlanRemove,
  onPlanPassRoundEnd,
  onPlanDone,
}: ScopeDrawerProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Открытая модалка важнее: её Escape не должен трогать панель.
      if (document.querySelector('[data-modal-layer][aria-hidden="false"]')) return;
      if (planning) onExitPlanning();
      else onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, planning, onExitPlanning, onClose]);

  const gapClass = (id: string) => {
    if (!taskDropTarget || taskDropTarget.taskId !== id) return '';
    return taskDropTarget.isEnd ? ' scope-drawer__task--drop-gap-end' : ' scope-drawer__task--drop-gap';
  };

  return (
    <>
      <div
        className={`scope-drawer__overlay${open ? ' scope-drawer__overlay--open' : ''}${planning ? ' scope-drawer__overlay--planned' : ''}`}
        data-scope-drop={open && !planning ? '' : undefined}
        data-section-id={open && !planning ? 'selection:backlog' : undefined}
        onContextMenu={(event) => event.preventDefault()}
        onClick={open && !planning ? onClose : undefined}
      />
      <div
        className={`scope-drawer${open ? ' scope-drawer--open' : ''}${planning ? ' scope-drawer--planning' : ''}${exitLeft ? ' scope-drawer--exit-left' : ''}`}
        data-scope-drawer
        role="dialog"
        aria-modal="true"
        aria-label={t('scope.drawerTitle')}
      >
        <header className="scope-drawer__header">
          <div className="scope-drawer__holder">
            <span className="scope-drawer__icon-holder">
              <IconScope className="scope-drawer__icon" aria-hidden="true" />
              <button
                type="button"
                className="scope-drawer__close"
                data-scope-planning-back={planning ? '' : undefined}
                onClick={planning ? onExitPlanning : onClose}
                aria-label={t(planning ? 'scope.planning.back' : 'common.close')}
              >
                <IconCross className="scope-drawer__close-icon scope-drawer__close-icon--cross" />
                <IconArrowLeft className="scope-drawer__close-icon scope-drawer__close-icon--arrow" />
              </button>
            </span>
            <h2 className="scope-drawer__title">{t('scope.drawerTitle')}</h2>
          </div>
          <div className="scope-drawer__aside">
            {tasks.length > 0 && <span className="scope-drawer__count">{tasks.length}</span>}
          </div>
        </header>

        {planning ? (
          <div className="scope-drawer__body scope-drawer__body--planning">
            <ScopePlanning
              queue={planQueue}
              tasks={tasks}
              tags={tags}
              types={types}
              tracks={tracks}
              assignees={assignees}
              onAssign={onPlanAssign}
              onManual={onPlanManual}
              onSkip={onPlanSkip}
              onRemove={onPlanRemove}
              onPassRoundEnd={onPlanPassRoundEnd}
              onDone={onPlanDone}
              onEdit={onEdit}
            />
          </div>
        ) : (
          <>
            <div
              className="scope-drawer__body"
              data-scope-drop
              data-section-id="selection:scope"
              data-scope-drawer-body
            >
              {tasks.length === 0 ? (
                <ul className="scope-drawer__empty-list">
                  <EmptyState message={emptyMessage ?? t('scope.drawerEmpty')} />
                </ul>
              ) : (
                <ul className="scope-drawer__list">
                  {tasks.map((task) => (
                    <li
                      key={task.id}
                      className={[
                        'scope-drawer__task',
                        task.status === TaskStatus.Closed ? 'scope-drawer__task--closed' : '',
                        task.id === draggingTaskId ? 'scope-drawer__task--drag-source' : '',
                        gapClass(task.id),
                      ].filter(Boolean).join(' ').trim()}
                      data-task-id={task.id}
                      onClick={(event) => {
                        if (!(event.target as Element).closest('button, input')) onEdit(task);
                      }}
                      onPointerDown={(event) => onCardPointerDown?.(event, task)}
                    >
                      <ScopeTaskCard task={task} tags={tags} types={types} assignees={assignees} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="scope-drawer__footer-divider" aria-hidden="true" />
            {tasks.length > 0 && (
              <button type="button" className="track__add-task scope-drawer__plan" onClick={onEnterPlanning}>
                <span className="track__add-task-label">{t('scope.planButton')}</span>
                <span className="track__add-task-aside">
                  <span className="track__add-task-icon-btn">
                    <IconScopePlan className="icon-20" />
                  </span>
                </span>
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}
