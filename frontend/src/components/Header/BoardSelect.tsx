import { useLayoutEffect, useRef, useState } from 'react';
import { usePopover } from '../../hooks/usePopover';
import { useSmartAnchor } from '../../hooks/useSmartAnchor';
import { useTranslation } from '../../i18n/LangContext';
import type { BoardEntry } from '../../utils/registryCodec';
import { boardRowVars, boardTriggerVars } from '../../utils/boardTint';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import type { TrackIcon } from '../../types/track';
import { IconChevronDownSmall, IconPencil, IconPlus } from '../Icons';

interface BoardSelectProps {
  boards: BoardEntry[];
  activeBoardId: string;
  onSwitchBoard: (id: string) => void;
  onEditBoard: (id: string) => void;
  onCreateBoard: () => void;
}

/** Иконка доски/строки по имени (белый список иконок реестра). */
function NamedIcon({ icon, className }: { icon?: string; className?: string }) {
  if (!icon) return null;
  const Component = trackIconComponents[icon as TrackIcon];
  return Component ? <Component className={className} /> : null;
}

// «Меню досок» (эталон ноябрьской сборки): активная доска с тинтом цвета в
// шапке, попап со списком досок (правка — по наведению) и добавление новой.
export function BoardSelect({ boards, activeBoardId, onSwitchBoard, onEditBoard, onCreateBoard }: BoardSelectProps) {
  const { t } = useTranslation();
  const {
    isOpen,
    close,
    handleMouseEnter,
    handleMouseLeave,
    handleClick,
    rootRef,
  } = usePopover({ hoverDelayMs: 500 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const { targetRef: popoverRef, style: popoverStyle } = useSmartAnchor({
    anchor: isOpen
      ? triggerRef.current?.getBoundingClientRect() ?? { top: 0, left: 0, bottom: 0, right: 0 }
      : { top: 0, left: 0, bottom: 0, right: 0 },
    placement: { side: 'bottom', align: 'end' },
    offset: 6,
    constrainSize: false,
  });

  const active = boards.find((board) => board.id === activeBoardId) ?? boards[0];
  // Плашка имени: если имя шире плашки — правый край тает (как в эталоне).
  const labelRef = useRef<HTMLSpanElement>(null);
  const [labelFaded, setLabelFaded] = useState(false);
  useLayoutEffect(() => {
    const label = labelRef.current;
    if (!label) return;
    let alive = true;
    const measure = () => { if (alive) setLabelFaded(label.scrollWidth > label.clientWidth + 1); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(label);
    return () => { alive = false; observer.disconnect(); };
  }, [active?.name]);

  const someIcon = boards.some((board) => board.icon);

  return (
    <div className="board-select" ref={rootRef} onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
      <button
        ref={triggerRef}
        type="button"
        className="board-select__trigger"
        style={boardTriggerVars(active?.color)}
        aria-label={t('board.selectAria')}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={handleClick}
      >
        <NamedIcon icon={active?.icon} className="board-select__trigger-icon" />
        <span ref={labelRef} className={`board-select__trigger-label${labelFaded ? ' board-select__trigger-label--fade' : ''}`}>
          {active?.name ?? ''}
        </span>
        <IconChevronDownSmall className="board-select__trigger-chevron" />
      </button>

      {isOpen && (
        <>
          <div className="board-select__bridge" aria-hidden="true" />
          <div
            ref={popoverRef}
            className="board-select__popover"
            role="menu"
            style={popoverStyle ? { left: popoverStyle.left, top: popoverStyle.top } : undefined}
          >
            {boards.map((board) => (
              <div
                key={board.id}
                className={`board-select__row${board.color ? ' board-select__row--tinted' : ''}`}
                style={board.color ? boardRowVars(board.color) : undefined}
              >
                <button
                  type="button"
                  className="board-select__switch"
                  role="menuitem"
                  onClick={() => {
                    close();
                    onSwitchBoard(board.id);
                  }}
                >
                  {board.icon
                    ? <NamedIcon icon={board.icon} className="board-select__row-icon" />
                    : someIcon
                      ? <span className="board-select__row-icon" aria-hidden="true" />
                      : null}
                  <span className="board-select__row-label">{board.name}</span>
                </button>
                <button
                  type="button"
                  className="board-select__edit"
                  aria-label={t('board.editBoard')}
                  onClick={() => {
                    close();
                    onEditBoard(board.id);
                  }}
                >
                  <IconPencil className="icon-16" />
                </button>
              </div>
            ))}
            <div className="user-menu__divider board-select__divider" aria-hidden="true" />
            <button
              type="button"
              className="board-select__add"
              role="menuitem"
              onClick={() => {
                close();
                onCreateBoard();
              }}
            >
              <span className="board-select__row-label">{t('board.addBoard')}</span>
              <IconPlus className="board-select__add-icon icon-16" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
