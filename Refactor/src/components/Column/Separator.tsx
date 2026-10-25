import type { MouseEvent as ReactMouseEvent, PointerEvent } from 'react';
import { useColumnMenu } from '../../hooks/useColumnMenu';
import { useTranslation } from '../../i18n/LangContext';
import { IconDotsVertical, IconPencilFill } from '../Icons';

interface SeparatorProps {
  /** Id линии: у сепараторов может повторяться имя, идентичность — id. */
  id: string;
  /** Имя как введено; на линию не рендерится — доступно в title. */
  name: string;
  isDragSource?: boolean;
  dropGapClass?: string;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

/**
 * Линия-сепаратор в общем потоке колонок: 48px чёрная колонка без
 * контента. Задач и значений не имеет: дроп карточек на линию — no-op,
 * граб — из любой точки линии (pointerdown на кнопке-троеточии отсекается
 * общим правилом драга), клик по линии открывает модалку правки сущности,
 * ПКМ — меню у курсора. Точки меню появляются мгновенно по ховеру и
 * плавно растворяются при уходе (и остаются, пока меню открыто).
 */
export function Separator({
  id, name, isDragSource = false, dropGapClass = '',
  onEdit, onDuplicate, onDelete, onPointerDown,
}: SeparatorProps) {
  const { t } = useTranslation();
  const menu = useColumnMenu();
  const handleHeaderClick = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.separator-menu')) return;
    onEdit();
  };
  const handleContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.separator-menu')) return;
    menu.openContextMenu(event);
  };
  const className = [
    'track',
    'track--separator',
    menu.isOpen ? 'track--separator-menu-open' : '',
    isDragSource ? 'track--drag-source' : '',
    dropGapClass,
  ].filter(Boolean).join(' ');
  return (
    <section
      className={className}
      data-separator-id={id}
      title={name}
      onClick={handleHeaderClick}
      onContextMenu={handleContextMenu}
      onPointerDown={onPointerDown}
    >
      <header
        className="track__header track__header--separator"
      >
        <div className="separator-menu" ref={menu.rootRef}
          onMouseEnter={menu.handleMouseEnter} onMouseLeave={menu.handleMouseLeave}>
          <button
            ref={menu.triggerRef}
            type="button"
            className="separator-menu__btn"
            aria-label={t('separator.menuAria')}
            aria-haspopup="menu"
            aria-expanded={menu.isOpen}
            onClick={menu.handleTriggerClick}
          ><IconDotsVertical className="icon-16" /></button>
          {menu.isOpen && (
            <>
              {!menu.isContextMenu && <div className="track-menu__bridge" aria-hidden="true" />}
              <div
                ref={menu.targetRef}
                className={menu.isContextMenu ? 'track-context-menu' : 'track-menu__popover'}
                role="menu"
                style={menu.style ?? { left: -9999, top: -9999 }}
                onScroll={menu.closeSortMenu}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
                onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
              >
                <button
                  type="button"
                  className="track-menu__item"
                  onClick={() => { menu.close(); onEdit(); }}
                >
                  <span className="track-menu__item-label">{t('separator.edit')}</span>
                  <IconPencilFill className="track-menu__item-icon icon-16" />
                </button>
                <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
                <button
                  type="button"
                  className="track-menu__item"
                  onClick={() => { menu.close(); onDuplicate(); }}
                >
                  <span className="track-menu__item-label">{t('separator.duplicate')}</span>
                </button>
                <div className="track-menu__divider" aria-hidden="true" />
                <button
                  type="button"
                  className="track-menu__item track-menu__item--danger"
                  onClick={() => { menu.close(); onDelete(); }}
                >
                  <span className="track-menu__item-label">{t('separator.delete')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>
    </section>
  );
}
