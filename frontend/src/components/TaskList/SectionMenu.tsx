import type { MouseEvent } from 'react';
import { useTranslation } from '../../i18n/LangContext';
import { ScopeMenuButton } from '../Track/TrackScopeMenu';
import { IconChevronRight, IconPlusBold } from '../Icons';

interface SectionMenuProps {
  taskCount: number;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
  onOpenEditTasks: (event: MouseEvent<HTMLElement>) => void;
  onOpenMoveTasks: (event: MouseEvent<HTMLElement>) => void;
  onAddTask: () => void;
  onExportColumn?: () => void;
  onArchiveTasks: () => void;
}

// Меню шапки секции «Без …» — зеркало сущностных меню по буферу обмена:
// вырезать/копировать/вставить задачи, перенос задач, сортировка и архив
// задач. Вырезание убирает задачи из колонки (архив, как у трека), вставка
// кладёт копии без значения разреза. Архив сущности здесь невозможен —
// последним пунктом стоит «Архивировать задачи».
export function SectionMenu({
  taskCount, onClose, onOpenSort, onOpenEditTasks, onOpenMoveTasks, onAddTask, onExportColumn, onArchiveTasks,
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
      <button
        type="button"
        className="track-menu__item"
        onMouseEnter={onOpenEditTasks} data-menu-cascade="edit"
        onClick={onOpenEditTasks}
      >
        <span className="track-menu__item-label">{t('menu.editTasks')}</span>
        <IconChevronRight className="track-menu__item-icon icon-16" />
      </button>
      {!isEmpty && (
        <button
          type="button"
          className="track-menu__item"
          onMouseEnter={onOpenMoveTasks} data-menu-cascade="move"
          onClick={onOpenMoveTasks}
        >
          <span className="track-menu__item-label">{t('menu.moveTasks')}</span>
          <IconChevronRight className="track-menu__item-icon icon-16" />
        </button>
      )}
      <ScopeMenuButton />
      {!isEmpty && onExportColumn && (
        <>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onExportColumn();
            }}
          >
            <span className="track-menu__item-label">{t('menu.exportColumn')}</span>
          </button>
        </>
      )}
      {!isEmpty && taskCount > 1 && (
        <>
          <div className="track-menu__divider" aria-hidden="true" />
          <button type="button" className="track-menu__item" onMouseEnter={onOpenSort} data-menu-cascade="sort" onClick={onOpenSort}>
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
