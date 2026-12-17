export type ModalCloseReason = 'escape' | 'closeButton' | 'overlay' | 'headerDrag';

export interface ModalLayer {
  root: HTMLElement;
  portals: Set<HTMLElement>;
  onEscape: () => void;
  previousFocus: HTMLElement | null;
}

const layers: ModalLayer[] = [];
const inertBefore = new Map<HTMLElement, boolean>();
const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]';
const topLayer = () => layers[layers.length - 1];
const contains = (layer: ModalLayer, node: Node) =>
  layer.root.contains(node) || [...layer.portals].some((portal) => portal.contains(node));

function focusable(layer: ModalLayer): HTMLElement[] {
  return [layer.root, ...layer.portals].flatMap((root) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)])
    .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') &&
      !element.closest('[inert], [aria-hidden="true"]') && element.getClientRects().length > 0);
}

function focusBoundary(layer: ModalLayer, last = false) {
  const controls = focusable(layer);
  (controls[last ? controls.length - 1 : 0] ?? layer.root).focus({ preventScroll: true });
}

function syncInert() {
  inertBefore.forEach((value, element) => { element.inert = element.matches('[data-modal-layer][aria-hidden="true"]') || value; });
  inertBefore.clear();
  const layer = topLayer();
  if (!layer) return;
  const roots = [layer.root, ...layer.portals].filter((root) => root.isConnected);
  const visit = (container: HTMLElement) => {
    for (const child of container.children) {
      if (!(child instanceof HTMLElement) || roots.includes(child)) continue;
      if (roots.some((root) => child.contains(root))) visit(child);
      else if (!child.inert) {
        inertBefore.set(child, child.inert);
        child.inert = true;
      }
    }
  };
  visit(document.body);
}

function handleKeyDown(event: KeyboardEvent) {
  const layer = topLayer();
  if (!layer || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    layer.onEscape();
  } else if (event.key === 'Tab') {
    const controls = focusable(layer);
    const active = document.activeElement;
    if (!active || !contains(layer, active) || active === layer.root ||
        active === controls[event.shiftKey ? 0 : controls.length - 1]) {
      event.preventDefault();
      focusBoundary(layer, event.shiftKey);
    }
  }
}

function handleFocusIn(event: FocusEvent) {
  const layer = topLayer();
  if (layer && event.target instanceof Node && !contains(layer, event.target)) focusBoundary(layer);
}

export function isTopModal(root: HTMLElement | null): boolean {
  return !!root && topLayer()?.root === root;
}

export function addModalLayer(layer: ModalLayer): () => void {
  layers.push(layer);
  if (layers.length === 1) {
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);
  }
  syncInert();
  return () => {
    const index = layers.indexOf(layer);
    if (index < 0) return;
    const wasTop = layer === topLayer();
    layers.splice(index, 1);
    syncInert();
    if (!layers.length) {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
    }
    if (wasTop) queueMicrotask(() => {
      const previous = layer.previousFocus;
      if (previous?.isConnected && !previous.closest('[inert], [aria-hidden="true"]') &&
          (!topLayer() || contains(topLayer(), previous))) previous.focus({ preventScroll: true });
      else if (topLayer()) focusBoundary(topLayer());
      // Меню, из которого открыли настройки, могло уже исчезнуть. Снимаем
      // фокус до следующего события клавиатуры, пока браузер обрабатывает inert.
      const active = document.activeElement;
      if (active instanceof HTMLElement && layer.root.contains(active) && layer.root.inert) active.blur();
    });
  };
}

export function addModalPortal(layer: ModalLayer, portal: HTMLElement): () => void {
  layer.portals.add(portal);
  syncInert();
  return () => {
    layer.portals.delete(portal);
    syncInert();
  };
}
