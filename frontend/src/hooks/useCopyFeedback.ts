import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useMotion } from './useMotion';

// Сохраняем узел кнопки и фокус. При повторном клике перезапускается
// только прыжок, уже показанная галочка остаётся на месте.
export function useCopyFeedback(button: RefObject<HTMLButtonElement>, active = true) {
  const { motionEnabled } = useMotion();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();
  const flight = useRef<Animation>();

  useLayoutEffect(() => {
    setCopied(false);
    return () => {
      window.clearTimeout(timer.current);
      flight.current?.cancel();
    };
  }, [active, motionEnabled]);

  const confirmCopy = () => {
    const node = button.current;
    if (!node || !active) return;
    window.clearTimeout(timer.current);
    setCopied(true);
    timer.current = window.setTimeout(() => setCopied(false), 1500);
    if (!motionEnabled) return;
    flight.current?.cancel();
    const easing = getComputedStyle(node).getPropertyValue('--ease-out-quint').trim();
    // Сохраняем высоту прыжка и ограничиваем отклонение краёв широкой кнопки.
    const width = node.offsetWidth;
    const angle = (Math.random() < 0.5 ? -1 : 1) * Math.min(8 + Math.random() * 10, 520 / width);
    const scale = 1 + Math.min(0.06, 5 / width);
    flight.current = node.animate([
      { transform: 'none', easing },
      { transform: `translateY(-13px) rotate(${angle}deg) scale(${scale})`, easing },
      { transform: 'none' },
    ], { duration: 400, id: 'copy-bounce' });
  };

  return { copied, confirmCopy };
}
