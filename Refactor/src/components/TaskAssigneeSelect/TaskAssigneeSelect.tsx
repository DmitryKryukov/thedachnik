import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ASSIGNEES, Assignee } from '../../types/task';
import { IconChevronDown } from '../Icons';
import { assigneeAvatars, assigneeColorClass, assigneeRotate } from '../../utils/assigneeAvatars';
import { useDropdownAnchor } from '../../hooks/useDropdownAnchor';
import { useTranslation } from '../../i18n/LangContext';

interface TaskAssigneeSelectProps {
  value: string | null;
  onChange: (value: string | null) => void;
}

export function TaskAssigneeSelect({ value, onChange }: TaskAssigneeSelectProps) {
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

  const handleSelect = (assignee: string | null) => {
    onChange(assignee);
    setIsOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  return (
    <div className="assignee-select" ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        type="button"
        className={`assignee-select__trigger${isOpen ? ' assignee-select__trigger--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span
          className={`assignee-select__avatar${
            value && assigneeColorClass[value as Assignee]
              ? ` ${assigneeColorClass[value as Assignee]}`
              : ''
          }`}
          style={assigneeRotate(value)}
          aria-hidden="true"
        >
          {value ? (
            assigneeAvatars[value as Assignee] ? (
              <img src={assigneeAvatars[value as Assignee]} alt="" />
            ) : (
              value.charAt(0)
            )
          ) : (
            ''
          )}
        </span>
        <span
          className={`assignee-select__label${
            value ? '' : ' assignee-select__label--empty'
          }`}
        >
          {value ?? t('assignee.unassigned')}
        </span>
        <IconChevronDown className="assignee-select__chevron" />
      </button>

      {isOpen && (
        <ul
          ref={listRef}
          className={`assignee-select__list${
            side === 'top' ? ' assignee-select__list--up' : ''
          }`}
          role="listbox"
          style={maxHeight !== null ? { maxHeight } : undefined}
        >
          <li className="assignee-select__item" role="option" aria-selected={value === null}>
            <button
              type="button"
              className={`assignee-select__option${
                value === null ? ' assignee-select__option--selected' : ''
              }`}
              onClick={() => handleSelect(null)}
            >
              <span className="assignee-select__option-avatar" aria-hidden="true" />
              <span className="assignee-select__option-name">{t('assignee.unassigned')}</span>
            </button>
          </li>
          {ASSIGNEES.map((name) => (
            <li
              key={name}
              className="assignee-select__item"
              role="option"
              aria-selected={value === name}
            >
              <button
                type="button"
                className={`assignee-select__option${
                  value === name ? ' assignee-select__option--selected' : ''
                }`}
                onClick={() => handleSelect(name)}
              >
                <span
                  className={`assignee-select__option-avatar ${assigneeColorClass[name as Assignee]}`}
                  style={assigneeRotate(name)}
                  aria-hidden="true"
                >
                  <img src={assigneeAvatars[name as Assignee]} alt="" />
                </span>
                <span className="assignee-select__option-name">{name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
