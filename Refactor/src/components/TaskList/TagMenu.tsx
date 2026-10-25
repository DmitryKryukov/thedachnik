import type { MouseEvent } from 'react';
import type { ITag } from '../../types/tag';
import { useTranslation } from '../../i18n/LangContext';
import { IconChevronRight, IconPencilFill, IconPlusBold } from '../Icons';

interface TagMenuProps {
  tag: ITag;
  taskCount: number;
  canPaste: boolean;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
  onAddTask: () => void;
  onEditTag: (tag: ITag) => void;
  onDuplicateTag: (tag: ITag) => void;
  onStripTagTasks: (tag: ITag) => void;
  onCutTagTasks: (tag: ITag) => void;
  onCopyTagTasks: (tag: ITag) => void;
  onPasteTagTasks: (tag: ITag) => void;
  onArchiveTag: (tagName: string) => void;
  onArchiveTagTasks: (tagName: string) => void;
}

// Меню шапки колонки тега — зеркало меню трека: буфер обмена, правка,
// дубль, сортировка и архив. Операции «все задачи тега» глобальны, поэтому
// пункты зависят от счётчика видимых инстансов, а действуют на весь тег.
export function TagMenu({
  tag, taskCount, canPaste, onClose, onOpenSort, onAddTask, onEditTag,
  onDuplicateTag, onStripTagTasks, onCutTagTasks, onCopyTagTasks, onPasteTagTasks,
  onArchiveTag, onArchiveTagTasks,
}: TagMenuProps) {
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
              onCutTagTasks(tag);
            }}
          >
            <span className="track-menu__item-label">{t('tag.cutTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onCopyTagTasks(tag);
            }}
          >
            <span className="track-menu__item-label">{t('tag.copyTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onPasteTagTasks(tag);
        }}
        disabled={!canPaste}
      >
        <span className="track-menu__item-label">{t('tag.pasteTasks')}</span>
      </button>
      <div className="track-menu__divider" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onEditTag(tag);
        }}
      >
        <span className="track-menu__item-label">{t('tag.editTag')}</span>
        <IconPencilFill className="track-menu__item-icon icon-16" />
      </button>
      <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onDuplicateTag(tag);
        }}
      >
        <span className="track-menu__item-label">{t('tag.duplicateTag')}</span>
      </button>
      {!isEmpty && (
        <>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onStripTagTasks(tag);
            }}
          >
            <span className="track-menu__item-label">{t('tag.stripTasks')}</span>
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
              onArchiveTag(tag.name);
            }}
          >
            <span className="track-menu__item-label">{t('tag.archiveTag')}</span>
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
              onArchiveTagTasks(tag.name);
            }}
          >
            <span className="track-menu__item-label">{t('tag.archiveTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveTag(tag.name);
            }}
          >
            <span className="track-menu__item-label">{t('tag.archiveTag')}</span>
          </button>
        </>
      )}
    </>
  );
}
