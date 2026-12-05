import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { usePopover } from './usePopover';
import { AnchorRect, useSmartAnchor } from './useSmartAnchor';

const EMPTY_ANCHOR: AnchorRect = { top: 0, left: 0, bottom: 0, right: 0 };

/** Допуск по краям безопасных зон (px), чтобы курсор на границе не ронял подменю. */
const AIM_TOLERANCE_PX = 2;

type Point = { x: number; y: number };

function isInsideRect(
  x: number,
  y: number,
  rect: { left: number; right: number; top: number; bottom: number },
): boolean {
  return (
    x >= rect.left - AIM_TOLERANCE_PX &&
    x <= rect.right + AIM_TOLERANCE_PX &&
    y >= rect.top - AIM_TOLERANCE_PX &&
    y <= rect.bottom + AIM_TOLERANCE_PX
  );
}

/**
 * «Треугольник прицеливания» (паттерн Amazon): треугольник из последней
 * позиции курсора и двух углов ближнего к пункту края подменю. Пока курсор
 * движется внутри него, он идёт «к подменю» — закрытие и переключение на
 * соседние пункты блокируются; выход из треугольника переключает меню
 * мгновенно. Диагональ от пункта к подменю любого наклона остаётся внутри
 * треугольника, строго вниз — сразу outside.
 */
function aimTriangleFor(prev: Point, submenu: DOMRect, anchor: AnchorRect) {
  // Ближний к пункту-триггеру край подменю: левый (справа) или правый (слева).
  if (submenu.left >= anchor.right) {
    return {
      a: prev,
      b: { x: submenu.left, y: submenu.top },
      c: { x: submenu.left, y: submenu.bottom },
    };
  }
  if (submenu.right <= anchor.left) {
    return {
      a: prev,
      b: { x: submenu.right, y: submenu.top },
      c: { x: submenu.right, y: submenu.bottom },
    };
  }
  return null; // подменю перекрывает якорь по горизонтали — треугольника нет
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function isInTriangle(x: number, y: number, t: { a: Point; b: Point; c: Point } | null): boolean {
  if (!t) return false;
  const p = { x, y };
  const d1 = cross(t.a, t.b, p);
  const d2 = cross(t.b, t.c, p);
  const d3 = cross(t.c, t.a, p);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/** Hover, context and nested sort menus share one popup owner and dismissal. */
export function useColumnMenu() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Последняя позиция курсора, для которой разрешено оставаться открытым:
  // вершина «треугольника прицеливания» (обновляется на каждый pointermove).
  const aimPointRef = useRef<Point | null>(null);
  const [contextAnchor, setContextAnchor] = useState<AnchorRect | null>(null);
  const [sortAnchor, setSortAnchor] = useState<AnchorRect | null>(null);
  const [editAnchor, setEditAnchor] = useState<AnchorRect | null>(null);
  const [moveAnchor, setMoveAnchor] = useState<AnchorRect | null>(null);
  const [scopeAnchor, setScopeAnchor] = useState<AnchorRect | null>(null);
  const reset = useCallback(() => {
    setContextAnchor(null);
    setSortAnchor(null);
    setEditAnchor(null);
    setMoveAnchor(null);
    setScopeAnchor(null);
  }, []);
  const popover = usePopover({ hoverDelayMs: 500, onClose: reset });
  const { targetRef, style } = useSmartAnchor({
    anchor: popover.isOpen
      ? contextAnchor ?? triggerRef.current?.getBoundingClientRect() ?? EMPTY_ANCHOR
      : EMPTY_ANCHOR,
    placement: { side: 'bottom', align: contextAnchor ? 'start' : 'end' },
    offset: contextAnchor ? 0 : 6,
  });

  const openContextMenu = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    popover.handleMouseLeave();
    setContextAnchor({
      top: event.clientY, bottom: event.clientY,
      left: event.clientX, right: event.clientX,
    });
    setSortAnchor(null);
    setEditAnchor(null);
    setMoveAnchor(null);
    setScopeAnchor(null);
    popover.open();
  };

  const handleTriggerClick = () => {
    if (popover.isOpen && contextAnchor) {
      reset();
      popover.open();
      return;
    }
    popover.handleClick();
  };

  const openCascade = (
    kind: 'sort' | 'edit' | 'move' | 'scope',
    rect: AnchorRect,
    point: Point | null,
  ) => {
    aimPointRef.current = point;
    setSortAnchor(kind === 'sort' ? rect : null);
    setEditAnchor(kind === 'edit' ? rect : null);
    setMoveAnchor(kind === 'move' ? rect : null);
    setScopeAnchor(kind === 'scope' ? rect : null);
  };

  // Переключение на соседний пункт блокируется, пока курсор движется внутри
  // «треугольника прицеливания» открытого подменю (намерение — идти к нему).
  // Клик — явное намерение, треугольник его не блокирует.
  const isSwitchBlocked = (x: number, y: number, isClick: boolean): boolean => {
    if (isClick) return false;
    const anchor = sortAnchor ?? editAnchor ?? moveAnchor ?? scopeAnchor;
    if (!anchor || !aimPointRef.current) return false;
    const selector = sortAnchor
      ? '.track-sort-menu'
      : editAnchor
        ? '.track-edit-menu'
        : moveAnchor
          ? '.track-move-menu'
          : '.track-scope-menu';
    const submenu = popover.rootRef.current?.querySelector(selector);
    if (!submenu) return false;
    const triangle = aimTriangleFor(aimPointRef.current, submenu.getBoundingClientRect(), anchor);
    return isInTriangle(x, y, triangle);
  };

  // Выход из «треугольника прицеливания» мгновенно переключает меню на пункт
  // под курсором: закрытое подменю заменяется подменю каскадного пункта,
  // если он оказался под курсором (классический паттерн Amazon).
  const activateCascadeUnder = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const item = target.closest('.track-menu__item');
    if (!(item instanceof HTMLElement)) return;
    if (item.closest('.track-sort-menu, .track-edit-menu, .track-move-menu, .track-scope-menu')) return;
    const rect = item.getBoundingClientRect();
    const kind = item.dataset.menuCascade;
    if (kind === 'sort' || kind === 'edit' || kind === 'move' || kind === 'scope') {
      openCascade(kind, rect, null);
    }
  };

  // Каскадное подменю живёт, пока курсор на пункте-триггере, на самом
  // подменю (с его мостом-клином) или в «треугольнике прицеливания» от
  // последней позиции курсора к подменю. Уход из треугольника — на другой
  // пункт первого уровня, строго вниз или в сторону — закрывает подменю
  // мгновенно; родительское меню при этом остаётся открытым («меню не
  // закрывается при уводе мыши»).
  useEffect(() => {
    const anchor = sortAnchor ?? editAnchor ?? moveAnchor ?? scopeAnchor;
    if (!anchor) return;
    const submenuSelector = sortAnchor
      ? '.track-sort-menu'
      : editAnchor
        ? '.track-edit-menu'
        : moveAnchor
          ? '.track-move-menu'
          : '.track-scope-menu';
    const dismiss = sortAnchor
      ? () => setSortAnchor(null)
      : editAnchor
        ? () => setEditAnchor(null)
        : moveAnchor
          ? () => setMoveAnchor(null)
          : () => setScopeAnchor(null);
    const handlePointerMove = (event: PointerEvent) => {
      const x = event.clientX;
      const y = event.clientY;
      // Курсор на пункте-триггере — подменю остаётся открытым.
      if (isInsideRect(x, y, anchor)) {
        aimPointRef.current = { x, y };
        return;
      }
      // Курсор над подменю или его мостом-клином — остаётся открытым.
      if (event.target instanceof Element && event.target.closest(submenuSelector)) {
        aimPointRef.current = { x, y };
        return;
      }
      const submenu = popover.rootRef.current?.querySelector(submenuSelector);
      if (!submenu) {
        aimPointRef.current = null;
        dismiss();
        return;
      }
      const rect = submenu.getBoundingClientRect();
      if (isInsideRect(x, y, rect)) {
        aimPointRef.current = { x, y };
        return;
      }
      // Движение к подменю внутри «треугольника прицеливания» — открыто.
      const triangle = aimTriangleFor(aimPointRef.current ?? { x, y }, rect, anchor);
      if (aimPointRef.current && isInTriangle(x, y, triangle)) {
        aimPointRef.current = { x, y };
        return;
      }
      // Выход из треугольника: мгновенное закрытие и переключение на пункт
      // под курсором (его mouseenter мог быть заблокирован треугольником).
      aimPointRef.current = null;
      dismiss();
      activateCascadeUnder(event.target);
    };
    document.addEventListener('pointermove', handlePointerMove);
    return () => document.removeEventListener('pointermove', handlePointerMove);
  }, [sortAnchor, editAnchor, moveAnchor, scopeAnchor, popover.rootRef]);

  return {
    ...popover,
    triggerRef,
    targetRef,
    style,
    isContextMenu: contextAnchor !== null,
    sortAnchor,
    editAnchor,
    moveAnchor,
    scopeAnchor,
    openContextMenu,
    handleTriggerClick,
    openSortMenu: (event: MouseEvent<HTMLElement>) => {
      const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null;
      if (isSwitchBlocked(event.clientX, event.clientY, event.type === 'click')) return;
      openCascade('sort', event.currentTarget.getBoundingClientRect(), point);
    },
    openEditMenu: (event: MouseEvent<HTMLElement>) => {
      const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null;
      if (isSwitchBlocked(event.clientX, event.clientY, event.type === 'click')) return;
      openCascade('edit', event.currentTarget.getBoundingClientRect(), point);
    },
    openMoveMenu: (event: MouseEvent<HTMLElement>) => {
      const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null;
      if (isSwitchBlocked(event.clientX, event.clientY, event.type === 'click')) return;
      openCascade('move', event.currentTarget.getBoundingClientRect(), point);
    },
    openScopeMenu: (event: MouseEvent<HTMLElement>) => {
      const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null;
      if (isSwitchBlocked(event.clientX, event.clientY, event.type === 'click')) return;
      openCascade('scope', event.currentTarget.getBoundingClientRect(), point);
    },
    // Scrolling the parent changes its item's viewport coordinates. Dismiss
    // only the child; scrolling inside the child itself keeps both open.
    closeSortMenu: () => setSortAnchor(null),
    closeEditMenu: () => { setEditAnchor(null); setMoveAnchor(null); },
    closeMoveMenu: () => setMoveAnchor(null),
    closeScopeMenu: () => setScopeAnchor(null),
    // Any submenu (sort, edit, move or scope) closes when the popover scrolls.
    closeSubmenu: () => {
      setSortAnchor(null);
      setEditAnchor(null);
      setMoveAnchor(null);
      setScopeAnchor(null);
    },
  };
}

export type ColumnMenuController = ReturnType<typeof useColumnMenu>;
