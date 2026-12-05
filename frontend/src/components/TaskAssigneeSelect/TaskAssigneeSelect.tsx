import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { IAssignee } from '../../types/assignee';
import { IconChevronDown } from '../Icons';
import { assigneePortrait, assigneeRotate, assigneeLetterColor } from '../../utils/assigneeAvatars';
import { useCheckboxGroupModifiers } from '../../hooks/useCheckboxGroupModifiers';
import { useDropdownAnchor } from '../../hooks/useDropdownAnchor';
import { useTranslation } from '../../i18n/LangContext';

interface TaskAssigneeSelectProps {
  /** Справочник исполнителей: неархивные в порядке ленты + текущие
      архивные значения задачи (обычными опциями). */
  assignees: IAssignee[];
  value: string[];
  onChange: (value: string[]) => void;
}

export function TaskAssigneeSelect({ assignees, value, onChange }: TaskAssigneeSelectProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  // Опции — сущности справочника по id; задачи ссылаются идентификаторами,
  // а не именами.
  const items = assignees;
  const byId = new Map(items.map((item) => [item.id, item]));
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
  const handleToggle = (id: string) => {
    onChange(
      value.includes(id)
        ? value.filter((item) => item !== id)
        : items.map((item) => item.id).filter((item) => value.includes(item) || item === id),
    );
  };

  // Alt+клик — эксклюзив, Alt+Shift+клик — инверсия остальных,
  // Shift+клик — диапазон; обычный клик тогглит галочку.
  const { handleOptionClick, handleCheckboxChange } = useCheckboxGroupModifiers({
    items: items.map((item) => item.id),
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
  const [enteringId, setEnteringId] = useState<string | null>(null);
  const prevValueRef = useRef(value);

  useLayoutEffect(() => {
    const added = value.find((id) => !prevValueRef.current.includes(id));
    if (added) setEnteringId(added);
    prevValueRef.current = value;
  }, [value]);

  // Пирамида портретов: портреты лежат друг на друге, относительный сдвиг
  // каждого — 4px вниз за позицию, а перекрытый портрет меньше на 10% за
  // каждый уровень перекрытия. Компенсация размера пирамиды — сдвигом
  // контейнера вверх на половину добавленной высоты (4px × уровень ÷ 2)
  // с довеском 0.5px за уровень: при добавлении старые портреты не
  // переезжают, пирамида целиком поднимается и остаётся по центру селекта.
  const avatarStyle = (entity: IAssignee | undefined): CSSProperties => ({
    ...(entity?.color ? { ['--assignee-color' as string]: `var(--track-${entity.color})` } : {}),
    ...assigneeRotate(entity),
  });

  const stackStyle = (index: number): CSSProperties => {
    const level = value.length - 1 - index;
    const entity = byId.get(value[index]);
    return {
      ...avatarStyle(entity),
      // Тон буквы — тот же контраст по яркости фона, что в дропдауне.
      color: assigneeLetterColor(entity?.color),
      scale: `${1 - 0.1 * level}`,
      transform: `translateY(${4 * index}px)`,
    };
  };

  const stackOffset = -2.5 * (value.length - 1);

  // Подпись триггера: имена выбранных в порядке значения; у длинного
  // списка она затухает справа (field-fade), не заходя в шеврон.
  const selectedNames = value.map((id) => byId.get(id)?.name ?? '').filter(Boolean);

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
          // и заглушка «Не назначен». Модификатор --empty отличает его от
          // портретов исполнителей: у тех без цвета подложка #808080,
          // как на карточке задачи.
          <span
            className="assignee-select__avatar assignee-select__avatar--empty"
            aria-hidden="true"
          />
        )}
        {value.length > 0 && (
          <span
            className="assignee-select__stack"
            style={{ transform: `translateY(${stackOffset}px)` }}
            aria-hidden="true"
          >
            {value.map((id, index) => {
              const entity = byId.get(id);
              const portrait = entity ? assigneePortrait(entity) : undefined;
              return (
                <span
                  key={id}
                  className={`assignee-select__avatar${
                    id === enteringId ? ' assignee-select__avatar--enter' : ''
                  }`}
                  style={stackStyle(index)}
                  onAnimationEnd={
                    id === enteringId ? () => setEnteringId(null) : undefined
                  }
                >
                  {portrait ? <img src={portrait} alt="" /> : entity?.name.charAt(0)}
                </span>
              );
            })}
          </span>
        )}
        <span
          className={`field-fade assignee-select__label-fade${value.length ? '' : ' assignee-select__label--empty'}`}
        >
          <span className={`assignee-select__label${value.length ? '' : ' assignee-select__label--empty'}`}>
            {value.length ? selectedNames.join(', ') : t('assignee.unassigned')}
          </span>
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
          {items.map((entity) => {
            const isSelected = value.includes(entity.id);
            const portrait = assigneePortrait(entity);
            return (
              <li
                key={entity.id}
                className="assignee-select__item"
                role="option"
                aria-selected={isSelected}
              >
                <button
                  type="button"
                  className="assignee-select__option"
                  onClick={(event) => {
                    if (!handleOptionClick(event, entity.id)) handleToggle(entity.id);
                  }}
                >
                  <span
                    className="assignee-select__option-avatar"
                    style={{ ...avatarStyle(entity), color: assigneeLetterColor(entity.color) }}
                    aria-hidden="true"
                  >
                    {portrait ? <img src={portrait} alt="" /> : entity.name.charAt(0)}
                  </span>
                  <span className="assignee-select__option-name">{entity.name}</span>
                </button>
                <input
                  className="checkbox assignee-select__checkbox"
                  type="checkbox"
                  checked={isSelected}
                  onChange={(event) => handleCheckboxChange(event, entity.id)}
                  aria-label={entity.name}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
