import type { ReactNode } from 'react';
import { useSmartAnchor, AnchorRect } from '../../hooks/useSmartAnchor';

/** Колонка-цель каскада «Перенести задачи»: имя + иконка/индикатор справа. */
export interface MoveColumn {
  key: string;
  title: string;
  /** Иконка сущности или мини-индикатор исполнителя (справа в строке). */
  icon: ReactNode;
  /** Цвет колонки (палитра треков) для тинта текста пункта. */
  color?: string;
  /** Текущая колонка: показана в списке, но задизейблена (перенос в себя — no-op). */
  disabled?: boolean;
  onMove: () => void;
}

/** Линейка-дивайдер в позиции линии-сепаратора панели. */
export type MoveEntry =
  | { kind: 'column'; column: MoveColumn }
  | { kind: 'divider'; key: string };

export interface MoveTasks {
  entries: MoveEntry[];
}

interface SectionMoveMenuProps {
  /** Якорь пункта «Перенести задачи» (getBoundingClientRect() строки). */
  anchor: AnchorRect;
  entries: MoveEntry[];
  onClose: () => void;
}

// Каскад «Перенести задачи»: флайаут со списком колонок разреза. Текущая
// колонка исключена; линии-сепараторы не кликабельны, но отражаются
// постоянной линейкой-дивайдером в своей позиции. Текст пункта слегка
// тинтуется цветом колонки-цели. Выбор колонки переносит все задачи
// текущей секции в неё одной undo-точкой. Располагается справа от якоря
// (с переворотом), как меню сортировки и «Правка задач».
export function SectionMoveMenu({ anchor, entries, onClose }: SectionMoveMenuProps) {
  const { targetRef, style, side } = useSmartAnchor({
    anchor,
    placement: { side: 'right', align: 'start' },
    offset: 6,
    constrainSize: false,
  });

  const run = (onMove: () => void) => () => {
    onClose();
    onMove();
  };

  return (
    <div
      ref={targetRef}
      className="track-move-menu"
      role="menu"
      style={style ? { left: style.left, top: style.top } : { left: -9999, top: -9999 }}
      onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <div
        className={`track-move-menu__bridge track-move-menu__bridge--${side}`}
        aria-hidden="true"
      />
      <div className="track-move-menu__box">
        {entries.map((entry) => {
          if (entry.kind === 'divider') {
            return <div key={entry.key} className="track-menu__divider" aria-hidden="true" />;
          }
          const target = entry.column;
          const tinted = Boolean(target.color) && !target.disabled;
          return (
            <button
              type="button"
              disabled={target.disabled}
              className={`track-menu__item track-move-menu__item${
                tinted ? ' track-move-menu__item--tinted' : ''
              }`}
              key={target.key}
              style={tinted ? { ['--track-color' as string]: `var(--track-${target.color})` } : undefined}
              onClick={target.disabled ? undefined : run(target.onMove)}
            >
              <span className="track-menu__item-label">{target.title}</span>
              {target.icon}
            </button>
          );
        })}
      </div>
    </div>
  );
}