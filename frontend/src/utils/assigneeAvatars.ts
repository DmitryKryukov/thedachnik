import type { CSSProperties } from 'react';
import type { IAssignee } from '../types/assignee';
import type { TrackColor } from '../types/track';
import asya from '../assets/asya.png';
import vlad from '../assets/vlad.png';
import olya from '../assets/olya.png';
import dima from '../assets/dima.png';

// Портреты сидовых исполнителей — бандл-ассеты приложения, привязанные
// к фиксированным идентификаторам сида. Сам файл в снимок не копируется:
// на сущности живёт короткая ссылка `seed:<id>` (и в правке портрет
// предустановлен, и дубль переносит фото), разворачиваемая в ассет только
// при показе. Загруженные портреты — data URL на сущности напрямую.
export const assigneeAvatarAssets: Record<string, string> = {
  asya,
  vlad,
  olya,
  dima,
};

/** Ссылка на сидовый портрет — формат аватара на сущности. */
export const seedAvatarRef = (id: string) => `seed:${id}`;

/** Источник картинки для показа: ссылка `seed:<id>` разворачивается в ассет. */
export function assigneeAvatarSrc(ref: string | undefined): string | undefined {
  if (!ref) return undefined;
  return ref.startsWith('seed:') ? assigneeAvatarAssets[ref.slice(5)] : ref;
}

/** Аватар сущности для копирования (дубль, предустановка в правке):
    загруженная картинка или ссылка на сидовый портрет. */
export function assigneeAvatarCopySource(assignee: IAssignee): string | undefined {
  return assignee.avatar ?? (assigneeAvatarAssets[assignee.id] ? seedAvatarRef(assignee.id) : undefined);
}

function randomRotate(): number {
  return Math.random() * 10 - 5;
}

// Лёгкое «рассыпание» аватарок — тоже часть сида: у созданных
// пользователями исполнителей ротации нет.
export const assigneeRotation: Record<string, number> = {
  asya: randomRotate(),
  vlad: -5,
  olya: randomRotate(),
  dima: randomRotate(),
};

/** Портрет исполнителя: загруженная картинка, сидовая ссылка или ассет сида. */
export function assigneePortrait(assignee: IAssignee | undefined): string | undefined {
  if (!assignee) return undefined;
  return assigneeAvatarSrc(assignee.avatar) ?? assigneeAvatarAssets[assignee.id];
}

export function assigneeRotate(assignee: IAssignee | undefined): CSSProperties | undefined {
  if (!assignee) return undefined;
  const value = assigneeRotation[assignee.id];
  if (value === undefined) return undefined;
  return { ['--assignee-rotate']: `${value}deg` } as CSSProperties;
}

// Яркость подложки буквы по Rec.601: выше 50% — чёрные чернила, ниже —
// белые. Палитра треков константна в обеих темах, поэтому тон выводится
// из статической таблицы (P3-компоненты совпадают с sRGB, как в
// _variables.scss); у исполнителя без цвета подложки нет — буква
// наследует цвет текста пункта.
const TRACK_COLOR_SRGB: Record<TrackColor, [number, number, number]> = {
  red: [0.906, 0.208, 0.208],
  orange: [0.922, 0.475, 0.196],
  yellow: [0.988, 0.957, 0.322],
  green: [0.788, 0.992, 0.314],
  cyan: [0.455, 0.969, 0.988],
  blue: [0.196, 0.376, 0.949],
  violet: [0.576, 0.263, 0.965],
  pink: [0.925, 0.396, 0.973],
};

export function assigneeLetterColor(color: TrackColor | undefined): string | undefined {
  if (!color) return undefined;
  const [r, g, b] = TRACK_COLOR_SRGB[color];
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.5 ? '#000000' : '#ffffff';
}

const AVATAR_MAX_SIZE = 1024;

// Загруженный файл пережимается в квадрат до 1024×1024 и кодируется
// в WebP (фолбэк — PNG): data URL портрета остаётся компактным и не
// выталкивает снимок доски за квоту localStorage при копированиях.
export function fileToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, AVATAR_MAX_SIZE / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('canvas-unavailable'));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/webp', 0.85));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image-decode'));
    };
    image.src = url;
  });
}
