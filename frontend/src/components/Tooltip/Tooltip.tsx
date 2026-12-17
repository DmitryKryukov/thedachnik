import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode, SVGProps } from 'react';
import { createPortal } from 'react-dom';
import type { ShortcutKey } from '../Graphics/ShortcutBadge';
import { IconCommand, IconEnter, IconOption } from '../Icons';

/**
 * Универсальный тултип по макету Tooltips: балун с подписью и кейкапами
 * клавиш (`keys` — тот же формат `ShortcutKey`, что у `ShortcutBadge`) +
 * хвостик-капля. По умолчанию выводится по центру триггера сверху;
 * `placement="bottom"` — снизу, хвостиком вверх. Расстояние 4px отсчитывается
 * от кончика хвостика до края триггера. Появляется мгновенно, исчезает плавно
 * (см. AGENTS.md). Рендерится порталом в <body> (position: fixed): триггеры
 * могут жить внутри контейнеров с overflow: hidden и mix-blend-mode
 * (тулбар markdown-редактора), где абсолютное позиционирование обрезалось бы.
 *
 * <Tooltip label="Жирный" keys={['command', 'b']}>
 *   <button ... />
 * </Tooltip>
 */

const TRIGGER_GAP = 4;
const TAIL_HEIGHT = 7;
const VIEWPORT_MARGIN = 8;
const HIDE_ANIMATION_MS = 250;

interface TooltipProps {
  label: string;
  contrast?: boolean;
  keys?: ShortcutKey[];
  /** Сторона триггера: 'top' (по умолчанию) или 'bottom' (хвост смотрит вверх). */
  placement?: 'top' | 'bottom';
  /** Смещение по горизонтали от центра триггера в px (вправо при плюсе). */
  offsetX?: number;
  /** Задержка показа в ms; по умолчанию тултип появляется мгновенно. */
  delayMs?: number;
  children: ReactElement;
}

const KEY_ICONS: Record<string, ReactNode> = {
  command: <IconCommand />,
  option: <IconOption />,
  enter: <IconEnter />,
};

/** Хвостик по макету (Balloon Tail, 20×7): заливка — цвет балуна. */
function BalloonTail(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="20" height="7" viewBox="0 0 20 7" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path
        d="M10 7C9.10111 7 8.45424 6.47063 7.93097 5.94468C7.57076 5.58247 6.95114 4.88475 6.53864 4.42024C6.47485 4.34841 6.41602 4.28216 6.36386 4.22359C6.30372 4.15599 6.23555 4.07923 6.16132 3.99566C5.64937 3.41927 4.84954 2.51874 4.41512 2.06622C3.72343 1.34584 3.03837 0.733718 2.00205 0.383628C1.04211 0.0604677 0 0 0 0L20 0C20 0 18.9579 0.0604677 17.998 0.383628C16.9616 0.733718 16.2766 1.34584 15.5849 2.06622C15.1505 2.51874 14.3506 3.41928 13.8387 3.99567C13.7644 4.07924 13.6963 4.156 13.6361 4.22359C13.584 4.28216 13.5252 4.34841 13.4614 4.42023C13.0489 4.88473 12.4292 5.58247 12.069 5.94468C11.5458 6.47063 10.8989 7 10 7Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function Tooltip({
  label,
  contrast = false,
  keys,
  placement = 'top',
  offsetX = 0,
  delayMs = 0,
  children,
}: TooltipProps) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const showTimerRef = useRef<number | undefined>(undefined);
  const hideTimerRef = useRef<number | undefined>(undefined);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const tooltipId = useId();

  // Зеркало mounted для колбэков show/hide: read во время события.
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = mounted;
  }, [mounted]);

  const show = useCallback(
    (immediate: boolean) => {
      window.clearTimeout(hideTimerRef.current);
      window.clearTimeout(showTimerRef.current);
      if (mountedRef.current) {
        // Ещё затухает после предыдущего показа: возвращаем видимость без
        // повторного монтирования и пересчёта позиции.
        setVisible(true);
        return;
      }
      if (immediate || delayMs <= 0) {
        setMounted(true);
        return;
      }
      showTimerRef.current = window.setTimeout(() => setMounted(true), delayMs);
    },
    [delayMs],
  );

  const hide = useCallback(() => {
    window.clearTimeout(showTimerRef.current);
    setVisible(false);
    hideTimerRef.current = window.setTimeout(() => setMounted(false), HIDE_ANIMATION_MS);
  }, []);

  useEffect(() => () => {
    window.clearTimeout(showTimerRef.current);
    window.clearTimeout(hideTimerRef.current);
  }, []);

  // Позиция и запуск анимации появления: считаем после монтирования,
  // когда известны размеры балуна. Снизу (placement="bottom") хвост смотрит
  // вверх, балун под триггером; зазор тот же — 4px от кончика хвостика.
  useLayoutEffect(() => {
    if (!mounted) return;
    const trigger = anchorRef.current?.firstElementChild;
    const tooltip = tooltipRef.current;
    if (!(trigger instanceof HTMLElement) || !tooltip) return;
    const rect = trigger.getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.min(
      Math.max(rect.left + rect.width / 2 - width / 2 + offsetX, VIEWPORT_MARGIN),
      window.innerWidth - width - VIEWPORT_MARGIN,
    );
    const top =
      placement === 'bottom'
        ? Math.min(
            rect.bottom + TRIGGER_GAP + TAIL_HEIGHT,
            window.innerHeight - height - VIEWPORT_MARGIN,
          )
        : Math.max(rect.top - TRIGGER_GAP - TAIL_HEIGHT - height, VIEWPORT_MARGIN);
    setPos({ left, top });
    // Появление мгновенное (transition: none в видимом состоянии),
    // исчезновение плавное — transition задаётся только в скрытом состоянии.
    setVisible(true);
  }, [mounted, placement, offsetX]);

  // Связь триггера с тултипом для скринридеров.
  useEffect(() => {
    const trigger = anchorRef.current?.firstElementChild;
    if (!(trigger instanceof HTMLElement)) return;
    if (mounted) {
      trigger.setAttribute('aria-describedby', tooltipId);
    } else {
      trigger.removeAttribute('aria-describedby');
    }
    return () => trigger.removeAttribute('aria-describedby');
  }, [mounted, tooltipId]);

  // Закрытие по скроллу: fixed-тултип «прилипает» к вьюпорту, пока триггер
  // уезжает вместе со скроллом (см. AGENTS.md).
  useEffect(() => {
    if (!mounted) return;
    const handleScroll = () => hide();
    document.addEventListener('scroll', handleScroll, true);
    return () => document.removeEventListener('scroll', handleScroll, true);
  }, [mounted, hide]);

  const handleMouseEnter = useCallback(() => show(false), [show]);
  const handleMouseLeave = useCallback(() => hide(), [hide]);
  // Фокус (Tab с клавиатуры) показывает тултип сразу, без задержки.
  const handleFocusCapture = useCallback(() => show(true), [show]);
  const handleBlurCapture = useCallback(() => hide(), [hide]);

  const hasKeys = !!keys?.length;

  return (
    <>
      <span
        ref={anchorRef}
        className="tooltip-anchor"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocusCapture={handleFocusCapture}
        onBlurCapture={handleBlurCapture}
      >
        {children}
      </span>
      {mounted &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            className={`tooltip${contrast ? ' tooltip--contrast' : ''}${placement === 'bottom' ? ' tooltip--bottom' : ''}${
              visible ? ' tooltip--visible' : ''
            }`}
            style={pos ? { left: pos.left, top: pos.top } : undefined}
          >
            <div className={`tooltip__balloon${hasKeys ? ' tooltip__balloon--keys' : ''}`}>
              <span className="tooltip__label">{label}</span>
              {keys?.length ? (
                <span className="tooltip__keys">
                  {keys.map((key, index) => {
                    const icon = KEY_ICONS[key];
                    return (
                      <Fragment key={index}>
                        {index > 0 && <span className="tooltip__plus">+</span>}
                        {icon ? (
                          <span className="tooltip__key tooltip__key--icon">{icon}</span>
                        ) : (
                          <span className="tooltip__key">{key}</span>
                        )}
                      </Fragment>
                    );
                  })}
                </span>
              ) : null}
            </div>
            <BalloonTail className="tooltip__tail" aria-hidden="true" />
          </div>,
          document.body,
        )}
    </>
  );
}
