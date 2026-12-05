import type { MouseEvent } from 'react';
import type { ITrack } from '../../types/track';
import { useTranslation } from '../../i18n/LangContext';
import { ScopeMenuButton } from '../Track/TrackScopeMenu';
import { IconChevronRight, IconPencilFill, IconPlusBold } from '../Icons';

interface TrackMenuProps {
  track: ITrack;
  taskCount: number;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
  onOpenEditTasks: (event: MouseEvent<HTMLElement>) => void;
  onOpenMoveTasks: (event: MouseEvent<HTMLElement>) => void;
  onAddTask: () => void;
  onEditTrack: (track: ITrack) => void;
  onDuplicateTrack: (track: ITrack) => void;
  onExportColumn: (track: ITrack) => void;
  onArchiveTrack: (trackId: string) => void;
  onArchiveTasks: (trackId: string) => void;
}

export function TrackMenu({
  track, taskCount, onClose, onOpenSort, onOpenEditTasks, onOpenMoveTasks, onAddTask, onEditTrack,
  onDuplicateTrack, onExportColumn, onArchiveTrack, onArchiveTasks,
}: TrackMenuProps) {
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
      <div className="track-menu__divider" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onEditTrack(track);
        }}
      >
        <span className="track-menu__item-label">{t('track.editTrack')}</span>
        <IconPencilFill className="track-menu__item-icon icon-16" />
      </button>
      <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onDuplicateTrack(track);
        }}
      >
        <span className="track-menu__item-label">{t('track.duplicateTrack')}</span>
      </button>
      <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
      <button
        type="button"
        className="track-menu__item"
        onClick={() => {
          onClose();
          onExportColumn(track);
        }}
      >
        <span className="track-menu__item-label">{t('menu.exportColumn')}</span>
      </button>
      {isEmpty ? (
        <>
          <div className="track-menu__divider" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveTrack(track.id);
            }}
          >
            <span className="track-menu__item-label">{t('track.archiveTrack')}</span>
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
                onMouseEnter={onOpenSort} data-menu-cascade="sort"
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
              onArchiveTasks(track.id);
            }}
          >
            <span className="track-menu__item-label">{t('track.archiveTasks')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="track-menu__item track-menu__item--danger"
            onClick={() => {
              onClose();
              onArchiveTrack(track.id);
            }}
          >
            <span className="track-menu__item-label">{t('track.archiveTrack')}</span>
          </button>
        </>
      )}
    </>
  );
}
