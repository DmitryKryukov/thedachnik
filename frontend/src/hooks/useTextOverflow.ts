import { useLayoutEffect, useRef, useState } from 'react';

// Изменение текста может менять scrollWidth без изменения ширины самого span.
export function useTextOverflow(text: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setOverflow(node.scrollWidth > node.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text]);
  return { ref, overflow };
}
