import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { TASK_TYPES, TaskType } from '../../types/task';
import { useTranslation } from '../../i18n/LangContext';
import { taskTypeIcons } from '../Icons/taskTypeIcons';
import { IconChevronDown } from '../Icons';
import { useDropdownAnchor } from '../../hooks/useDropdownAnchor';

interface TaskTypeSelectProps {
  value: TaskType;
  onChange: (value: TaskType) => void;
}

export function TaskTypeSelect({ value, onChange }: TaskTypeSelectProps) {
  const { t } = useTranslation();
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

  const handleSelect = (type: TaskType) => {
    onChange(type);
    setIsOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  const SelectedIcon = taskTypeIcons[value];

  return (
    <div className="task-type" ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        type="button"
        className={`task-type__trigger${isOpen ? ' task-type__trigger--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <SelectedIcon className="task-type__trigger-icon" />
        <span className="task-type__trigger-label">{t(`type.${value}`)}</span>
        <IconChevronDown className="task-type__chevron" />
      </button>

      {isOpen && (
        <ul
          ref={listRef}
          className={`task-type__list${
            side === 'top' ? ' task-type__list--up' : ''
          }`}
          role="listbox"
          style={maxHeight !== null ? { maxHeight } : undefined}
        >
          {TASK_TYPES.map((type) => {
            const Icon = taskTypeIcons[type];
            return (
              <li
                key={type}
                className="task-type__item"
                role="option"
                aria-selected={type === value}
              >
                <button
                  type="button"
                  className={`task-type__option${
                    type === value ? ' task-type__option--selected' : ''
                  }`}
                  onClick={() => handleSelect(type)}
                >
                  <Icon className="task-type__option-icon" />
                  <span className="task-type__option-label">
                    {t(`type.${type}`)}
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