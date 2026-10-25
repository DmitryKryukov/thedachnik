import type { MouseEvent } from 'react';
import type { IType } from '../../types/type';
import { useTranslation } from '../../i18n/LangContext';
import { IconChevronRight, IconPencilFill, IconPlusBold } from '../Icons';

interface TypeMenuProps {
  type: IType;
  taskCount: number;
  canPaste: boolean;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
  onAddTask: () => void;
  onEditType: (type: IType) => void;
  onDuplicateType: (type: IType) => void;
  onStripTypeTasks: (type: IType) => void;
  onCutTypeTasks: (type: IType) => void;
  onCopyTypeTasks: (type: IType) => void;
  onPasteTypeTasks: (type: IType) => void;
  onArchiveType: (typeName: string) => void;
  onArchiveTypeTasks: (typeName: string) => void;
}

// Меню шапки колонки типа — зеркало меню тега: буфер обмена, правка,
// дубль, сортировка и архив. Операции «все задачи типа» глобальны, поэтому
// пункты зависят от счётчика видимых инстансов, а действуют на весь тип.
export function TypeMenu({
  type, taskCount, canPaste, onClose, onOpenSort, onAddTask, onEditType,
  onDuplicateType, onStripTypeTasks, onCutTypeTasks, onCopyTypeTasks, onPasteTypeTasks,
  onArchiveType, onArchiveTypeTasks,
}: TypeMenuProps) {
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
              onCutTypeTasks(type);
            }}
          >
            <span className="track-menu__item-label">{t('type.cutTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onCopyTypeTasks(type);
            }}
          >
            <span className="track-menu__item-label">{t('type.copyTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onPasteTypeTasks(type);
        }}
        disabled={!canPaste}
      >
        <span className="track-menu__item-label">{t('type.pasteTasks')}</span>
      </button>
      <div className="track-menu__divider" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onEditType(type);
        }}
      >
        <span className="track-menu__item-label">{t('type.editType')}</span>
        <IconPencilFill className="track-menu__item-icon icon-16" />
      </button>
      <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onDuplicateType(type);
        }}
      >
        <span className="track-menu__item-label">{t('type.duplicateType')}</span>
      </button>
      {!isEmpty && (
        <>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onStripTypeTasks(type);
            }}
          >
            <span className="track-menu__item-label">{t('type.stripTasks')}</span>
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
              onArchiveType(type.name);
            }}
          >
            <span className="track-menu__item-label">{t('type.archiveType')}</span>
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
              onArchiveTypeTasks(type.name);
            }}
          >
            <span className="track-menu__item-label">{t('type.archiveTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveType(type.name);
            }}
          >
            <span className="track-menu__item-label">{t('type.archiveType')}</span>
          </button>
        </>
      )}
    </>
  );
}