import { UiColor } from '../types/uiColor';

// Пары значений акцента для фавикона: sRGB-фолбэк + P3 (компоненты совпадают
// с sRGB — та же конвенция, что у треков и палитры интерфейса). Зелёный —
// дефолтный акцент: статичный favicon.svg несёт свою пару со встроенным
// prefers-color-scheme и продолжает следовать за темой сам.
const FAVICON_ACCENTS: Record<Exclude<UiColor, 'green'>, { srgb: string; p3: string }> = {
  gray: { srgb: '#808080', p3: '0.502 0.502 0.502' },
  pink: { srgb: '#f4b6c0', p3: '0.9569 0.7137 0.7529' },
  orange: { srgb: '#f5c289', p3: '0.9608 0.7608 0.5373' },
  yellow: { srgb: '#f2ea4d', p3: '0.949 0.9176 0.302' },
  cyan: { srgb: '#8dfbfd', p3: '0.5529 0.9843 0.9922' },
  blue: { srgb: '#b7cbfb', p3: '0.7176 0.7961 0.9843' },
  violet: { srgb: '#d8b4fa', p3: '0.8471 0.7059 0.9804' },
  magenta: { srgb: '#f5c3fb', p3: '0.9608 0.7647 0.9843' },
};

const FAVICON_URL = new URL('favicon.svg', document.baseURI).href;

let templatePromise: Promise<string> | null = null;

function loadTemplate(): Promise<string> {
  templatePromise ??= fetch(FAVICON_URL).then((response) => response.text());
  return templatePromise;
}

// Фавикон перекрашивается выбором цвета интерфейса: в <link rel="icon">
// подставляется тот же SVG из public/favicon.svg с заменой блока акцента
// на пару значений выбранного цвета (data-URI). Зелёный возвращает
// статичный шаблон без замен.
export function setFavicon(color: UiColor): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) return;

  if (color === 'green') {
    link.href = FAVICON_URL;
    return;
  }

  const { srgb, p3 } = FAVICON_ACCENTS[color];
  loadTemplate()
    .then((template) => {
      const accent = `:root {\n    --accent-primary: ${srgb};\n    --accent-primary: color(display-p3 ${p3});\n}`;
      const svg = template.replace(/:root {[\s\S]*}\n<\/style>/, `${accent}\n</style>`);
      link.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    })
    .catch(() => {});
}
