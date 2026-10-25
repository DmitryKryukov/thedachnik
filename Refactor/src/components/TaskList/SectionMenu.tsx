import type { MouseEvent } from 'react';
import { useTranslation } from '../../i18n/LangContext';
import { IconChevronRight, IconPlusBold } from '../Icons';

interface SectionMenuProps {
  taskCount: number;
  canPaste: boolean;
  onAddTask: () => void;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
  onCutTasks: () => void;
  onCopyTasks: () => void;
  onPasteTasks: () => void;
  onArchiveTasks: () => void;
}

// Меню шапки секции «Без …» — зеркало сущностных меню по буферу обмена:
// вырезать/копировать/вставить задачи, сортировка и архив задач.
// Вырезание убирает задачи из колонки (архив, как у трека), вставка
// кладёт копии без значения разреза. Архив сущности здесь невозможен —
// последним пунктом стоит «Архивировать задачи».
export function SectionMenu({
  taskCount, canPaste, onAddTask, onClose, onOpenSort,
  onCutTasks, onCopyTasks, onPasteTasks, onArchiveTasks,
}: SectionMenuProps) {
  const { t } = useTranslation();
  const isEmpty = taskCount === 0;
  return (
    <>
      <button type="button" className="track-menu__item" onClick={() => { onClose(); onAddTask(); }}>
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
              onCutTasks();
            }}
          >
            <span className="track-menu__item-label">{t('track.cutTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onCopyTasks();
            }}
          >
            <span className="track-menu__item-label">{t('track.copyTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onPasteTasks();
        }}
        disabled={!canPaste}
      >
        <span className="track-menu__item-label">{t('track.pasteTasks')}</span>
      </button>
      {!isEmpty && taskCount > 1 && (
        <>
          <div className="track-menu__divider" aria-hidden="true" />
          <button type="button" className="track-menu__item" onMouseEnter={onOpenSort} onClick={onOpenSort}>
            <span className="track-menu__item-label">{t('track.sort')}</span>
            <IconChevronRight className="track-menu__item-icon icon-16" />
          </button>
        </>
      )}
      {!isEmpty && (
        <>
          <div className="track-menu__divider" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveTasks();
            }}
          >
            <span className="track-menu__item-label">{t('track.archiveTasks')}</span>
          </button>
        </>
      )}
    </>
  );
}
