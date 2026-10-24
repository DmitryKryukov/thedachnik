import type { MouseEvent } from 'react';
import type { ITrack } from '../../types/track';
import { useTranslation } from '../../i18n/LangContext';
import { IconChevronRight, IconPencilFill, IconPlusBold } from '../Icons';

interface TrackMenuProps {
  track: ITrack;
  taskCount: number;
  canPaste: boolean;
  onClose: () => void;
  onOpenSort: (event: MouseEvent<HTMLElement>) => void;
  onAddTask: () => void;
  onEditTrack: (track: ITrack) => void;
  onDuplicateTrack: (track: ITrack) => void;
  onCutTrackTasks: (track: ITrack) => void;
  onCopyTrackTasks: (track: ITrack) => void;
  onPasteTrackTasks: (track: ITrack) => void;
  onArchiveTrack: (trackId: string) => void;
  onArchiveTasks: (trackId: string) => void;
}

export function TrackMenu({
  track, taskCount, canPaste, onClose, onOpenSort, onAddTask, onEditTrack,
  onDuplicateTrack, onCutTrackTasks, onCopyTrackTasks, onPasteTrackTasks,
  onArchiveTrack, onArchiveTasks,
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
      {!isEmpty && (
        <>
          <button
            type="button"
            className="track-menu__item"
            onClick={() => {
              onClose();
              onCutTrackTasks(track);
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
              onCopyTrackTasks(track);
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
          onPasteTrackTasks(track);
        }}
        disabled={!canPaste}
      >
        <span className="track-menu__item-label">{t('track.pasteTasks')}</span>
      </button>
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
              onArchiveTrack(track.id);
            }}
          >
            <span className="track-menu__item-label">{t('track.archiveTrack')}</span>
          </button>
          <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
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
        </>
      )}
    </>
  );
}
