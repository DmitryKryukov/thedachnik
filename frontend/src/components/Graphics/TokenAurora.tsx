import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useMotion } from '../../hooks/useMotion';

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  uv = vec2(p.x, 1. - p.y);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

// Браузер сам переводит OKLCH и Display P3 в sRGB. Читаем всего четыре
// пикселя с отдельной CPU-палитры при запуске и смене оформления.
function readPalette(canvas: HTMLCanvasElement) {
  const swatch = document.createElement('canvas');
  swatch.width = 4;
  swatch.height = 1;
  const ctx = swatch.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const css = getComputedStyle(canvas);
  const stops = ['--aurora-left', '--aurora-center', '--aurora-right', '--accent-primary'];
  stops.forEach((stop, i) => {
    ctx.fillStyle = css.getPropertyValue(stop).trim();
    ctx.fillRect(i, 0, 1, 1);
  });
  return Float32Array.from(ctx.getImageData(0, 0, 4, 1).data, (v) => v / 255);
}

interface Ripples {
  starts: number[];
  x: number;
  y: number;
  aspect: number;
}

// За 800 мс фронт волны проходит высоту окна. Этот же радиус
// определяет положение искажения на тексте.
const waveRadius = (now: number, start: number) => Math.max(0, now - start) / 800;
const endRadius = 1.2;
const frameMs = 1000 / 60;

// Один треугольник без текстур, сглаживания и буферов глубины.
// Подложка не получает ни содержимое формы, ни строку токена.
function startAurora(canvas: HTMLCanvasElement, motion: boolean, waves: RefObject<Ripples>, fragment: string) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
  });
  if (!gl) return;
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const clock = gl.getUniformLocation(program, 'time');
  const origin = gl.getUniformLocation(program, 'origin');
  const count = gl.getUniformLocation(program, 'waveCount');
  const radii = gl.getUniformLocation(program, 'radii[0]');
  // Как radii[64] в шейдере. За 960 мс жизни волны проходит до 58 кадров.
  const values = new Float32Array(64);
  const colors = gl.getUniformLocation(program, 'palette[0]');
  let playing = false;
  let frame = 0;
  let last = 0;
  let elapsed = motion ? 0 : 6;

  const draw = (now: number) => {
    // При копировании продолжаем движение звёзд и лент с текущей фазы.
    const pulses = waves.current;
    const active = pulses && waveRadius(now, pulses.starts[pulses.starts.length - 1]) < endRadius;
    const interval = active ? frameMs : 1000 / 24;
    if (!last || now - last >= interval - 1) {
      if (last) elapsed += Math.min(now - last, 100) / 1000;
      last = now;
      gl.uniform1f(clock, elapsed);
      let size = 0;
      if (active) {
        for (const start of pulses.starts) {
          const radius = waveRadius(now, start);
          if (radius < endRadius) values[size++] = radius;
        }
        gl.uniform3f(origin, pulses.x, pulses.y, pulses.aspect);
        gl.uniform1fv(radii, values, 0, size);
      }
      gl.uniform1i(count, size);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!canvas.dataset.ready) canvas.dataset.ready = 'true';
    }
    if (motion && playing) frame = requestAnimationFrame(draw);
  };
  const visibility = () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (!document.hidden) frame = requestAnimationFrame(draw);
  };
  const updatePalette = () => {
    const palette = readPalette(canvas);
    if (!palette) return;
    gl.uniform4fv(colors, palette);
    visibility();
  };
  const theme = matchMedia('(prefers-color-scheme: dark)');
  const observer = new MutationObserver(updatePalette);
  const lost = () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    theme.removeEventListener('change', updatePalette);
    delete canvas.dataset.ready;
    document.removeEventListener('visibilitychange', visibility);
  };
  canvas.addEventListener('webglcontextlost', lost);
  document.addEventListener('visibilitychange', visibility);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme', 'data-ui-color'] });
  theme.addEventListener('change', updatePalette);
  updatePalette();
  return {
    setPlaying(active: boolean) {
      playing = active;
      visibility();
    },
    dispose() {
      lost();
      canvas.removeEventListener('webglcontextlost', lost);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

interface TokenAuroraProps {
  active: boolean;
  stage: RefObject<HTMLDivElement>;
  action: RefObject<HTMLButtonElement>;
  copyWave: number;
}

export function TokenAurora({ active, stage, action, copyWave }: TokenAuroraProps) {
  const { motionEnabled } = useMotion();
  const id = 'token-ripple-' + useId().replace(/:/g, '');
  const canvas = useRef<HTMLCanvasElement>(null);
  const filter = useRef<SVGFilterElement>(null);
  const waves = useRef<Ripples | null>(null);
  const [starts, setStarts] = useState<number[]>([]);

  // Скачиваем GLSL и готовим один кадр уже в форме. Пока токен не
  // выпущен, непрерывной отрисовки нет. Контекст остаётся тем же.
  const visible = useRef(active);
  const renderer = useRef<ReturnType<typeof startAurora>>();
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    let cancelled = false;
    void import('./tokenAurora.frag?raw').then(({ default: fragment }) => {
      if (cancelled) return;
      renderer.current = startAurora(surface, motionEnabled, waves, fragment);
      if (visible.current) renderer.current?.setPlaying(true);
    }).catch(() => {
      // Сбой загрузки или WebGL оставляет CSS-градиент.
    });
    return () => {
      cancelled = true;
      renderer.current?.dispose();
      renderer.current = undefined;
    };
  }, [motionEnabled]);

  useLayoutEffect(() => {
    visible.current = active;
    renderer.current?.setPlaying(active);
  }, [active]);

  // У каждой волны своё время старта. События в пределах одного кадра
  // визуально совпадают, поэтому для них достаточно одной волны.
  useLayoutEffect(() => {
    if (!active || !motionEnabled) {
      setStarts([]);
      return;
    }
    const now = performance.now();
    setStarts((previous) => {
      if (previous.length && now - previous[previous.length - 1] < frameMs) return previous;
      return [...previous.filter((start) => waveRadius(now, start) < endRadius), now];
    });
  }, [active, copyWave, motionEnabled]);

  // Общий центр следует за кнопкой при изменении высоты диалога.
  // На текст накладывается один фильтр с объединённой маской всех волн.
  useLayoutEffect(() => {
    const node = stage.current;
    const surface = canvas.current;
    const button = action.current;
    const masks = filter.current?.querySelectorAll('feFlood[height]');
    if (!motionEnabled || !node || !surface || !button || !masks || !starts.length) return;
    let height = 0;
    let origin = 0;
    const measure = () => {
      const rect = surface.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const bounds = button.getBoundingClientRect();
      const center = bounds.top + bounds.height / 2;
      height = rect.height;
      origin = center - node.getBoundingClientRect().top;
      waves.current = {
        starts,
        x: (bounds.left + bounds.width / 2 - rect.left) / rect.width,
        y: (center - rect.top) / height,
        aspect: rect.width / height,
      };
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(surface);
    let frame = 0;
    const finish = () => {
      resize.disconnect();
      node.style.removeProperty('filter');
    };
    const tick = (now: number) => {
      let visible = false;
      masks.forEach((mask, i) => {
        const y = origin - waveRadius(now, starts[i]) * height;
        if (y > -80) visible = true;
        mask.setAttribute('y', String(y - 30));
      });
      if (!height || !visible) {
        finish();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    node.style.filter = `url(#${id})`;
    tick(performance.now());
    return () => {
      cancelAnimationFrame(frame);
      finish();
      waves.current = null;
    };
  }, [motionEnabled, id, stage, action, starts]);

  return (
    <div className={`token-aurora${active ? ' token-aurora--active' : ''}`} aria-hidden="true">
      {/* Вся карточка при прежнем бюджете около 105 тысяч пикселей. */}
      <canvas ref={canvas} width="360" height="288" />
      {active && motionEnabled && (
        <svg width="0" height="0">
          <filter ref={filter} id={id} colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.011 0.025" numOctaves="1" result="wave" />
            {/* Серый в карте смещения оставляет пиксель на месте вне волны. */}
            {starts.map((start, i) => (
              <feFlood key={start} height="60" floodColor="white" result={`band-${i}`} />
            ))}
            <feMerge>
              {starts.map((start, i) => <feMergeNode key={start} in={`band-${i}`} />)}
            </feMerge>
            <feGaussianBlur y="-10%" height="120%" stdDeviation="1 16" result="band" />
            <feComposite in="wave" in2="band" operator="in" result="crest" />
            <feFlood floodColor="#808080" result="neutral" />
            <feComposite in="crest" in2="neutral" operator="over" result="sweep" />
            <feDisplacementMap in="SourceGraphic" in2="sweep"
              scale="30" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
    </div>
  );
}
