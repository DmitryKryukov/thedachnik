import { createContext, useContext, type MouseEvent } from 'react';
import { useSmartAnchor, type AnchorRect } from '../../hooks/useSmartAnchor';
import { useTranslation } from '../../i18n/LangContext';
import { IconChevronRight } from '../Icons';

/** Действия скоупа для колонки/секции: все её задачи целиком. */
export interface ScopeMenuPlanning {
  /** Каскад «Планирование скоупа» (состав выборки правится стороной). */
  onAddAll?: () => void;
  onRemoveAll: () => void;
}

interface ScopeMenuContextValue {
  openScopeMenu: (event: MouseEvent<HTMLElement>) => void;
  closeMenu: () => void;
  planning: ScopeMenuPlanning | null;
}

export const ScopeMenuContext = createContext<ScopeMenuContextValue | null>(null);

/**
 * Пункт «Планирование скоупа» (эталон ноябрьской сборки): каскад с
 * «Добавить в скоуп»/«Убрать из скоупа» в режиме выборки, одноимённое
 * удаление — в режиме исключения. Вне контекста (нет выборки) не рендерится.
 */
export function ScopeMenuButton() {
  const { t } = useTranslation();
  const scope = useContext(ScopeMenuContext);
  if (!scope) return null;
  const { planning } = scope;
  if (!planning) return null;
  if (planning.onAddAll) {
    return (
      <button
        type="button"
        className="track-menu__item"
        onMouseEnter={scope.openScopeMenu}
        data-menu-cascade="scope"
        onClick={scope.openScopeMenu}
      >
        <span className="track-menu__item-label">{t('menu.scopePlanning')}</span>
        <IconChevronRight className="track-menu__item-icon icon-16" />
      </button>
    );
  }
  return (
    <button
      type="button"
      className="track-menu__item"
      onClick={() => {
        scope.closeMenu();
        planning.onRemoveAll();
      }}
    >
      <span className="track-menu__item-label">{t('menu.scopeRemove')}</span>
    </button>
  );
}

interface TrackScopeMenuProps {
  /** Якорь пункта «Планирование скоупа» (getBoundingClientRect() строки). */
  anchor: AnchorRect;
  onAddAll: () => void;
  onRemoveAll: () => void;
  onClose: () => void;
}

// Каскад «Планирование скоупа»: добавить задачи колонки в скоуп активной
// выборки или убрать их оттуда. Располагается справа от якоря (с
// переворотом), как прочие каскады меню колонки.
export function TrackScopeMenu({ anchor, onAddAll, onRemoveAll, onClose }: TrackScopeMenuProps) {
  const { t } = useTranslation();
  const { targetRef, style, side } = useSmartAnchor({
    anchor,
    placement: { side: 'right', align: 'start' },
    offset: 6,
    constrainSize: false,
  });
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <div
      ref={targetRef}
      className="track-scope-menu"
      role="menu"
      style={style ? { left: style.left, top: style.top } : { left: -9999, top: -9999 }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
    >
      <div className={`track-scope-menu__bridge track-scope-menu__bridge--${side}`} aria-hidden="true" />
      <div className="track-scope-menu__box">
        <button type="button" className="track-menu__item" onClick={run(onAddAll)}>
          <span className="track-menu__item-label">{t('menu.scopeAdd')}</span>
        </button>
        <button type="button" className="track-menu__item" onClick={run(onRemoveAll)}>
          <span className="track-menu__item-label">{t('menu.scopeRemove')}</span>
        </button>
      </div>
    </div>
  );
}
