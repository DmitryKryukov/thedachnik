import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { ITrack } from '../../types/track';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { IconChevronDown, IconTrackPlaceholder } from '../Icons';
import { useDropdownAnchor } from '../../hooks/useDropdownAnchor';

interface TaskTrackSelectProps {
  value: string;
  tracks: ITrack[];
  onChange: (value: string) => void;
}

export function TaskTrackSelect({ value, tracks, onChange }: TaskTrackSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { targetRef: listRef, side, maxHeight } = useDropdownAnchor({
    open: isOpen,
    anchorRef: rootRef,
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const handleSelect = (trackId: string) => {
    onChange(trackId);
    setIsOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  const selected = tracks.find((track) => track.id === value);
  const SelectedIcon = selected?.icon ? trackIconComponents[selected.icon] : undefined;

  return (
    <div className="task-track" ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        type="button"
        className={`task-track__trigger${isOpen ? ' task-track__trigger--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        {SelectedIcon
          ? <SelectedIcon className="task-track__trigger-icon" />
          : <IconTrackPlaceholder className="task-track__trigger-icon task-track__trigger-icon--placeholder" />}
        <span className="task-track__trigger-label">{selected?.name ?? ''}</span>
        <IconChevronDown className="task-track__chevron" />
      </button>

      {isOpen && (
        <ul
          ref={listRef}
          className={`task-track__list${
            side === 'top' ? ' task-track__list--up' : ''
          }`}
          role="listbox"
          style={maxHeight !== null ? { maxHeight } : undefined}
        >
          {tracks.map((track) => {
            const Icon = track.icon ? trackIconComponents[track.icon] : undefined;
            return (
              <li
                key={track.id}
                className="task-track__item"
                role="option"
                aria-selected={track.id === value}
                style={track.color ? { ['--track-color' as string]: `var(--track-${track.color})` } : undefined}
              >
                <button
                  type="button"
                  className={`task-track__option${
                    track.id === value ? ' task-track__option--selected' : ''
                  }`}
                  onClick={() => handleSelect(track.id)}
                >
                  {Icon
                    ? <Icon className="task-track__option-icon" />
                    : <span className="task-track__option-icon" />}
                  <span className="task-track__option-label">
                    {track.name}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
