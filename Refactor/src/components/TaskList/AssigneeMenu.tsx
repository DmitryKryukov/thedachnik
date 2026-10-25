import type { MouseEvent } from 'react';
import type { IAssignee } from '../../types/assignee';
import { useTranslation } from '../../i18n/LangContext';
import { IconChevronRight, IconPencilFill, IconPlusBold } from '../Icons';

interface AssigneeMenuProps {
  assignee: IAssignee;
  taskCount: number;
  canPaste: boolean;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
  onAddTask: () => void;
  onEditAssignee: (assignee: IAssignee) => void;
  onDuplicateAssignee: (assignee: IAssignee) => void;
  onStripAssigneeTasks: (assignee: IAssignee) => void;
  onCutAssigneeTasks: (assignee: IAssignee) => void;
  onCopyAssigneeTasks: (assignee: IAssignee) => void;
  onPasteAssigneeTasks: (assignee: IAssignee) => void;
  onArchiveAssignee: (id: string) => void;
  onArchiveAssigneeTasks: (id: string) => void;
}

// Меню шапки колонки исполнителя — зеркало меню тега и трека: буфер
// обмена, правка, дубль, сортировка и архив. Операции «все задачи
// исполнителя» глобальны, поэтому пункты зависят от счётчика видимых
// инстансов, а действуют на всю сущность (по id).
export function AssigneeMenu({
  assignee, taskCount, canPaste, onClose, onOpenSort, onAddTask, onEditAssignee,
  onDuplicateAssignee, onStripAssigneeTasks, onCutAssigneeTasks, onCopyAssigneeTasks, onPasteAssigneeTasks,
  onArchiveAssignee, onArchiveAssigneeTasks,
}: AssigneeMenuProps) {
  const { t } = useTranslation();
  const isEmpty = taskCount === 0;
  return (
    <>
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onAddTask();
        }}
      >
        <span className="track-menu__item-label">{t('track.addTask')}</span>
        <IconPlusBold className="track-menu__item-icon icon-16" />
      </button>
      <div className="track-menu__divider" aria-hidden="true" />
      {!isEmpty && (
        <>
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onCutAssigneeTasks(assignee);
            }}
          >
            <span className="track-menu__item-label">{t('assignee.cutTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onCopyAssigneeTasks(assignee);
            }}
          >
            <span className="track-menu__item-label">{t('assignee.copyTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onPasteAssigneeTasks(assignee);
        }}
        disabled={!canPaste}
      >
        <span className="track-menu__item-label">{t('assignee.pasteTasks')}</span>
      </button>
      <div className="track-menu__divider" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onEditAssignee(assignee);
        }}
      >
        <span className="track-menu__item-label">{t('assignee.editAssignee')}</span>
        <IconPencilFill className="track-menu__item-icon icon-16" />
      </button>
      <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onDuplicateAssignee(assignee);
        }}
      >
        <span className="track-menu__item-label">{t('assignee.duplicateAssignee')}</span>
      </button>
      {!isEmpty && (
        <>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onStripAssigneeTasks(assignee);
            }}
          >
            <span className="track-menu__item-label">{t('assignee.stripTasks')}</span>
          </button>
        </>
      )}
      {isEmpty ? (
        <>
          <div className="track-menu__divider" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveAssignee(assignee.id);
            }}
          >
            <span className="track-menu__item-label">{t('assignee.archiveAssignee')}</span>
          </button>
        </>
      ) : (
        <>
          {taskCount > 1 && (
            <>
              <div className="track-menu__divider" aria-hidden="true" />
              <button
                type="button"
                className="track-menu__item"
                onMouseEnter={onOpenSort}
                onClick={onOpenSort}
              >
                <span className="track-menu__item-label">{t('track.sort')}</span>
                <IconChevronRight className="track-menu__item-icon icon-16" />
              </button>
            </>
          )}
          <div className="track-menu__divider" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveAssigneeTasks(assignee.id);
            }}
          >
            <span className="track-menu__item-label">{t('assignee.archiveTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveAssignee(assignee.id);
            }}
          >
            <span className="track-menu__item-label">{t('assignee.archiveAssignee')}</span>
          </button>
        </>
      )}
    </>
  );
}
