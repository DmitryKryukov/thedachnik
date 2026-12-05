import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Хвостовая иконка сегмента (шеврон меню выборок). */
  trailingIcon?: ReactNode;
  /**
   * Клик по сегменту целиком открывает каскадное меню (сегмент выборки):
   * радио-семантика при этом не срабатывает (эталон ноябрьской версии).
   */
  openMenu?: (anchor: DOMRect) => void;
}

export interface SegmentActivation { metaKey: boolean }

interface SegmentedControlProps<T extends string> {
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T, activation?: SegmentActivation) => void;
  label: string;
  className?: string;
  disabled?: boolean;
}

interface IndicatorRect { x: number; y: number; width: number; height: number }

/** Native radio navigation with a shared indicator that follows layout and font changes. */
export function SegmentedControl<T extends string>({ value, options, onChange, label, className = '', disabled }: SegmentedControlProps<T>) {
  const name = useId();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [indicator, setIndicator] = useState<IndicatorRect | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      const option = root.querySelector<HTMLInputElement>('input:checked')?.parentElement;
      if (!option) { setIndicator(null); return; }
      const next = { x: option.offsetLeft, y: option.offsetTop, width: option.offsetWidth, height: option.offsetHeight };
      setIndicator((prev) => prev && prev.x === next.x && prev.y === next.y &&
        prev.width === next.width && prev.height === next.height ? prev : next);
      // Активный чип доскролливается в зону видимости: группа чипов может
      // скроллиться горизонтально (без видимой полосы), и выбранный разрез
      // обязан оставаться видимым. Прокрутка только если чип за краем.
      const pad = 4;
      if (next.x - pad < root.scrollLeft) {
        root.scrollLeft = Math.max(0, next.x - pad);
      } else if (next.x + next.width + pad > root.scrollLeft + root.clientWidth) {
        root.scrollLeft = next.x + next.width + pad - root.clientWidth;
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    root.querySelectorAll('label').forEach((option) => observer.observe(option));
    void document.fonts.ready.then(measure);
    return () => { active = false; observer.disconnect(); };
  }, [value, options]);

  return <fieldset ref={rootRef} className={`segmented-control ${className}`} aria-label={label} disabled={disabled}>
    {indicator && <span className="segmented-control__indicator" aria-hidden="true" style={{
      transform: `translate(${indicator.x}px, ${indicator.y}px)`, width: indicator.width, height: indicator.height,
    }} />}
    {options.map((option) => <label className="segmented-control__option" key={option.value} onClick={(event) => {
      // Сегмент с меню (выборки) открывает меню при любом клике — в том
      // числе по уже выбранному: радио-события нет, путь один.
      if (option.openMenu) {
        event.preventDefault();
        option.openMenu(event.currentTarget.getBoundingClientRect());
        return;
      }
      // A selected radio has no change event. Handle reactivation and Meta
      // here, suppressing the label's forwarded click to avoid toggling twice.
      if (disabled || (!event.metaKey && option.value !== value)) return;
      event.preventDefault();
      // focus({focusVisible: false}) — мышиная реактивация/мета-клик не должны
      // показывать обводку фокуса (focusVisible: false поддерживают все
      // актуальные браузеры, в старых опция игнорируется — обводка остаётся
      // прежней). Клавиатурная навигация (Tab/стрелки) обводку сохраняет.
      // focusVisible пока отсутствует в lib.dom — типизируем расширением.
      const focusOptions: FocusOptions & { focusVisible?: boolean } = {
        preventScroll: true,
        focusVisible: false,
      };
      event.currentTarget.querySelector('input')?.focus(focusOptions);
      onChange(option.value, { metaKey: event.metaKey });
    }}>
      <input className="segmented-control__input" type="radio" autoComplete="off" name={name} value={option.value}
        checked={value === option.value} onChange={(event) => {
          if (!event.nativeEvent.defaultPrevented) onChange(option.value);
        }} />
      {option.icon && <span className="segmented-control__icon" aria-hidden="true">{option.icon}</span>}
      <span className="segmented-control__text">{option.label}</span>
      {option.trailingIcon && <span className="segmented-control__trailing" aria-hidden="true">{option.trailingIcon}</span>}
    </label>)}
  </fieldset>;
}
