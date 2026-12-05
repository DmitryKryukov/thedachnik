import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { IType } from '../../types/type';
import { useTranslation } from '../../i18n/LangContext';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { IconChevronDown, IconTrackPlaceholder } from '../Icons';
import { useDropdownAnchor } from '../../hooks/useDropdownAnchor';

interface TaskTypeSelectProps {
  types: IType[];
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}

export function TaskTypeSelect({ types, value, onChange }: TaskTypeSelectProps) {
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

  const handleSelect = (type: string | undefined) => {
    onChange(type);
    setIsOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  // Опции — «Без типа» + неархивные в ручном порядке; текущее значение
  // присутствует всегда, даже если оно архивное.
  const selected = value ? types.find((type) => type.name === value) : undefined;
  const options = selected && selected.archived ? [selected, ...types.filter((type) => !type.archived)]
    : types.filter((type) => !type.archived);
  const SelectedIcon = selected?.icon ? trackIconComponents[selected.icon] : null;

  return (
    <div className="task-type" ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        type="button"
        className={`task-type__trigger${isOpen ? ' task-type__trigger--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        {SelectedIcon
          ? <SelectedIcon className="task-type__trigger-icon" />
          : <IconTrackPlaceholder className="task-type__trigger-icon task-type__trigger-icon--placeholder" />}
        <span className="task-type__trigger-label">
          {selected ? selected.name : t('cut.withoutType')}
        </span>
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
          <li
            key="cut.withoutType"
            className="task-type__item"
            role="option"
            aria-selected={value === undefined}
          >
            <button
              type="button"
              className={`task-type__option${
                value === undefined ? ' task-type__option--selected' : ''
              }`}
              onClick={() => handleSelect(undefined)}
            >
              <span className="task-type__option-icon" />
              <span className="task-type__option-label">
                {t('cut.withoutType')}
              </span>
            </button>
          </li>
          {options.map((type) => {
            const Icon = type.icon ? trackIconComponents[type.icon] : null;
            return (
              <li
                key={type.name}
                className="task-type__item"
                role="option"
                aria-selected={type.name === value}
              >
                <button
                  type="button"
                  className={`task-type__option${
                    type.name === value ? ' task-type__option--selected' : ''
                  }`}
                  onClick={() => handleSelect(type.name)}
                >
                  {Icon
                    ? <Icon className="task-type__option-icon" />
                    : <span className="task-type__option-icon" />}
                  <span className="task-type__option-label">
                    {type.name}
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
