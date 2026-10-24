import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { ASSIGNEES, Assignee } from '../../types/task';
import { IconChevronDown } from '../Icons';
import { assigneeAvatars, assigneeColorClass, assigneeRotate } from '../../utils/assigneeAvatars';
import { useCheckboxGroupModifiers } from '../../hooks/useCheckboxGroupModifiers';
import { useDropdownAnchor } from '../../hooks/useDropdownAnchor';
import { useTranslation } from '../../i18n/LangContext';

interface TaskAssigneeSelectProps {
  value: string[];
  onChange: (value: string[]) => void;
}

export function TaskAssigneeSelect({ value, onChange }: TaskAssigneeSelectProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  // Imported names remain selectable and participate in the same modifier rules.
  const items = [...new Set<string>([...ASSIGNEES, ...value])];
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

  // Порядок исполнителей фиксируем порядком справочника: подпись в селекте и
  // портреты в задаче не зависят от того, в каком порядке ставились галочки.
  const handleToggle = (assignee: string) => {
    onChange(
      value.includes(assignee)
        ? value.filter((name) => name !== assignee)
        : items.filter((name) => value.includes(name) || name === assignee),
    );
  };

  // Alt+клик — эксклюзив, Alt+Shift+клик — инверсия остальных,
  // Shift+клик — диапазон; обычный клик тогглит галочку.
  const { handleOptionClick, handleCheckboxChange } = useCheckboxGroupModifiers({
    items,
    value,
    onChange,
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  // Вход нового портрета: только что добавленный исполнитель помечается
  // классом входной анимации (приезжает снизу из блюра); класс снимается
  // по окончании анимации, чтобы она переигралась при следующем добавлении.
  const [enteringName, setEnteringName] = useState<string | null>(null);
  const prevValueRef = useRef(value);

  useLayoutEffect(() => {
    const added = value.find((name) => !prevValueRef.current.includes(name));
    if (added) setEnteringName(added);
    prevValueRef.current = value;
  }, [value]);

  // Пирамида портретов: портреты лежат друг на друге, относительный сдвиг
  // каждого — 4px вниз за позицию, а перекрытый портрет меньше на 10% за
  // каждый уровень перекрытия. Компенсация размера пирамиды — сдвигом
  // контейнера вверх на половину добавленной высоты (4px × уровень ÷ 2)
  // с довеском 0.5px за уровень: при добавлении старые портреты не
  // переезжают, пирамида целиком поднимается и остаётся по центру селекта.
  const stackStyle = (index: number): CSSProperties => {
    const level = value.length - 1 - index;
    return {
      ...assigneeRotate(value[index]),
      scale: `${1 - 0.1 * level}`,
      transform: `translateY(${4 * index}px)`,
    };
  };

  const stackOffset = -2.5 * (value.length - 1);

  return (
    <div className="assignee-select" ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        type="button"
        className={`assignee-select__trigger${isOpen ? ' assignee-select__trigger--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        {value.length === 0 && (
          // Пустое состояние триггера выглядит как до мультивыбора:
          // пустой держатель портрета (плашка на --background-raised)
          // и заглушка «Не назначен».
          <span className="assignee-select__avatar" aria-hidden="true" />
        )}
        {value.length > 0 && (
          <span
            className="assignee-select__stack"
            style={{ transform: `translateY(${stackOffset}px)` }}
            aria-hidden="true"
          >
            {value.map((name, index) => (
              <span
                key={name}
                className={`assignee-select__avatar${
                  assigneeColorClass[name as Assignee]
                    ? ` ${assigneeColorClass[name as Assignee]}`
                    : ''
                }${name === enteringName ? ' assignee-select__avatar--enter' : ''}`}
                style={stackStyle(index)}
                onAnimationEnd={
                  name === enteringName ? () => setEnteringName(null) : undefined
                }
              >
                {assigneeAvatars[name as Assignee] ? (
                  <img src={assigneeAvatars[name as Assignee]} alt="" />
                ) : (
                  name.charAt(0)
                )}
              </span>
            ))}
          </span>
        )}
        <span
          className={`assignee-select__label${
            value.length ? '' : ' assignee-select__label--empty'
          }`}
        >
          {value.length ? value.join(', ') : t('assignee.unassigned')}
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
          aria-multiselectable="true"
          style={maxHeight !== null ? { maxHeight } : undefined}
        >
          {items.map((name) => {
            const isSelected = value.includes(name);
            return (
              <li
                key={name}
                className="assignee-select__item"
                role="option"
                aria-selected={isSelected}
              >
                <button
                  type="button"
                  className="assignee-select__option"
                  onClick={(event) => {
                    if (!handleOptionClick(event, name)) handleToggle(name);
                  }}
                >
                  <span
                    className={`assignee-select__option-avatar${assigneeColorClass[name as Assignee] ? ` ${assigneeColorClass[name as Assignee]}` : ''}`}
                    style={assigneeRotate(name)}
                    aria-hidden="true"
                  >
                    {assigneeAvatars[name as Assignee] ? (
                      <img src={assigneeAvatars[name as Assignee]} alt="" />
                    ) : (
                      name.charAt(0)
                    )}
                  </span>
                  <span className="assignee-select__option-name">{name}</span>
                </button>
                <input
                  className="checkbox assignee-select__checkbox"
                  type="checkbox"
                  checked={isSelected}
                  onChange={(event) => handleCheckboxChange(event, name)}
                  aria-label={name}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
