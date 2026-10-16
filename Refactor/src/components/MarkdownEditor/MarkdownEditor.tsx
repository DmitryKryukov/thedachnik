import { ComponentType, Fragment, useEffect, useRef, useState } from 'react';
import type { SVGProps } from 'react';
import {
  IconH1,
  IconH2,
  IconH3,
  IconTextMarkdown,
  IconQuote,
  IconCodeMarkdown,
  IconLinkMarkdown,
  IconListMarker,
  IconListNumbered,
  IconTaskCheckbox,
  IconBold,
  IconItalic,
  IconStrikethrough,
  IconMagicWand,
} from '../Icons';

type TransformResult = { value: string; start: number; end: number };
type Transform = (value: string, start: number, end: number) => TransformResult;
type EditorMode = 'styled' | 'plain';
type StyledAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'text'
  | 'quote'
  | 'code'
  | 'ul'
  | 'ol'
  | 'task'
  | 'link';

// --- Трансформации плейн-режима (работают по выделению textarea) ---

// Префикс блочной разметки в начале строки: заголовки, цитата, списки.
const BLOCK_PATTERN = /^(#{1,3}|>|[-*+]\s\[[ xX]\]|[-*+]|\d{1,3}\.)\s+/;

/** Обёртка выделения парным маркером (**bold**, *italic*, ~~strike~~, `code`). */
function wrapTransform(marker: string): Transform {
  return (value, selStart, selEnd) => {
    const selected = value.slice(selStart, selEnd);
    const before = value.slice(Math.max(0, selStart - marker.length), selStart);
    const after = value.slice(selEnd, selEnd + marker.length);

    // Маркер уже стоит вплотную снаружи — снять.
    if (before === marker && after === marker) {
      const nextValue =
        value.slice(0, selStart - marker.length) +
        selected +
        value.slice(selEnd + marker.length);
      return {
        value: nextValue,
        start: selStart - marker.length,
        end: selEnd - marker.length,
      };
    }

    // Внутри выделения уже есть обёртка — снять её.
    if (
      selected.length >= marker.length * 2 &&
      selected.startsWith(marker) &&
      selected.endsWith(marker)
    ) {
      const inner = selected.slice(marker.length, selected.length - marker.length);
      return {
        value: value.slice(0, selStart) + inner + value.slice(selEnd),
        start: selStart,
        end: selStart + inner.length,
      };
    }

    const nextValue =
      value.slice(0, selStart) + marker + selected + marker + value.slice(selEnd);
    const start = selStart + marker.length;
    return { value: nextValue, start, end: start + selected.length };
  };
}

/** Сдвиг каретки к началу строки (после блочного префикса — заголовка/цитаты/списка). */
function lineWrapTransform(marker: string): Transform {
  return (value, selStart, selEnd) => {
    // Есть выделение — обычная обёртка выделенного фрагмента.
    if (selStart !== selEnd) return wrapTransform(marker)(value, selStart, selEnd);

    const lineStart = value.lastIndexOf('\n', selStart - 1) + 1;
    const nextNl = value.indexOf('\n', selStart);
    const lineEnd = nextNl === -1 ? value.length : nextNl;
    const line = value.slice(lineStart, lineEnd);

    // Префикс строки (заголовок/цитата/список + отступ) остаётся слева от маркеров.
    const indent = /^\s*/.exec(line)?.[0] ?? '';
    const rest = line.slice(indent.length);
    const blockLen = rest.match(BLOCK_PATTERN)?.[0].length ?? 0;
    const inlineStart = lineStart + indent.length + blockLen;

    const content = line.slice(indent.length + blockLen);
    if (!content.trim()) return wrapTransform(marker)(value, selStart, selEnd);

    const caretInContent = Math.max(0, selStart - inlineStart);

    // Вся текстовая часть уже обёрнута — снимаем маркеры.
    if (content.startsWith(marker) && content.endsWith(marker) && content.length >= marker.length * 2) {
      const inner = content.slice(marker.length, content.length - marker.length);
      const nextValue = value.slice(0, inlineStart) + inner + value.slice(lineEnd);
      const caret = inlineStart + Math.max(0, caretInContent - marker.length);
      return { value: nextValue, start: caret, end: caret };
    }

    const nextValue = value.slice(0, inlineStart) + marker + content + marker + value.slice(lineEnd);
    const caret = inlineStart + caretInContent + marker.length;
    return { value: nextValue, start: caret, end: caret };
  };
}

/**
 * Блочные префиксы (# , > , списки). Переключает префикс на каждой строке
 * выделения: если у всех строк уже он стоит — снимает, иначе ставит вместо
 * любого другого блочного префикса. null — снять разметку (обычный текст).
 */
function blockTransform(prefix: string | null): Transform {
  return (value, selStart, selEnd) => {
    const lineStart = value.lastIndexOf('\n', selStart - 1) + 1;
    const nextNl = value.indexOf('\n', selEnd);
    const lineEnd = nextNl === -1 ? value.length : nextNl;
    const lines = value.slice(lineStart, lineEnd).split('\n');

    const matches = lines.map((line) => line.match(BLOCK_PATTERN)?.[0] ?? null);
    const isTarget = (match: string | null) => {
      if (!match || prefix === null) return false;
      if (prefix === '- [ ] ') return match === '- [ ] ' || match === '- [x] ';
      if (/^\d{1,3}\. $/.test(prefix)) return /^\d{1,3}\. $/.test(match);
      return match === prefix;
    };
    const removeAll = prefix === null || lines.every((_, i) => isTarget(matches[i]));

    let counter = 0;
    const nextLines = lines.map((line) => {
      const match = line.match(BLOCK_PATTERN);
      const indent = /^\s*/.exec(line)?.[0] ?? '';
      const rest = match ? line.slice(match[0].length) : line;
      if (removeAll) return indent + rest;
      if (/^\d{1,3}\. $/.test(prefix)) {
        counter += 1;
        return `${indent}${counter}. ${rest}`;
      }
      return `${indent}${prefix}${rest}`;
    });

    const nextBlock = nextLines.join('\n');
    return {
      value: value.slice(0, lineStart) + nextBlock + value.slice(lineEnd),
      start: lineStart,
      end: lineStart + nextBlock.length,
    };
  };
}

/** Код: одна строка — инлайн `код`, несколько — ограждённый блок ``` */
function codeTransform(value: string, selStart: number, selEnd: number): TransformResult {
  const selected = value.slice(selStart, selEnd);

  if (!selected) {
    const insert = '```\n\n```';
    return {
      value: value.slice(0, selStart) + insert + value.slice(selEnd),
      start: selStart + 4,
      end: selStart + 4,
    };
  }

  if (selected.includes('\n')) {
    const fence = '```\n';
    const before = value.slice(Math.max(0, selStart - fence.length), selStart);
    if (before === fence && value.slice(selEnd, selEnd + 4) === '\n```') {
      return {
        value: value.slice(0, selStart - fence.length) + selected + value.slice(selEnd + 4),
        start: selStart - fence.length,
        end: selStart - fence.length + selected.length,
      };
    }
    return {
      value: value.slice(0, selStart) + fence + selected + '\n```' + value.slice(selEnd),
      start: selStart + fence.length,
      end: selStart + fence.length + selected.length,
    };
  }

  return wrapTransform('`')(value, selStart, selEnd);
}

/** Ссылка: выделенный текст становится подписью, курсор — на URL. */
function linkTransform(value: string, selStart: number, selEnd: number): TransformResult {
  const selected = value.slice(selStart, selEnd);
  const label = selected || 'ссылка';
  const insert = `[${label}](https://)`;
  const urlStart = selStart + label.length + 3;
  return {
    value: value.slice(0, selStart) + insert + value.slice(selEnd),
    start: selected ? urlStart : selStart + 1,
    end: selected ? urlStart + 'https://'.length : selStart + 1 + label.length,
  };
}

// --- Markdown → HTML (отрисовка стилизованного режима) ---

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineToHtml(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]\n]*)\]\(([^)\n]*)\)/g, '<a href="$2">$1</a>');
}

function markdownToHtml(value: string): string {
  const lines = value.split('\n');
  const blocks: string[] = [];
  let ulItems: string[] = [];
  let olItems: string[] = [];

  const flushLists = () => {
    if (ulItems.length) {
      blocks.push(`<ul>${ulItems.map((item) => `<li>${item}</li>`).join('')}</ul>`);
      ulItems = [];
    }
    if (olItems.length) {
      blocks.push(`<ol>${olItems.map((item) => `<li>${item}</li>`).join('')}</ol>`);
      olItems = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      flushLists();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushLists();
      const level = heading[1].length;
      blocks.push(`<h${level}>${inlineToHtml(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flushLists();
      const quoteLines: string[] = [quote[1]];
      while (i + 1 < lines.length && /^>\s?/.test(lines[i + 1])) {
        i += 1;
        quoteLines.push(/^>\s?(.*)$/.exec(lines[i])?.[1] ?? '');
      }
      // Пустая строка цитаты (`>`) разделяет объекты внутри неё: группа строк
      // между пустыми — отдельный блок (заголовок или абзац). Так сохраняется
      // блочная структура при нескольких объектах под одной цитатой.
      const groups: string[][] = [];
      let group: string[] = [];
      quoteLines.forEach((quoteLine) => {
        if (quoteLine.trim() === '') {
          if (group.length) groups.push(group);
          group = [];
        } else {
          group.push(quoteLine);
        }
      });
      if (group.length) groups.push(group);
      const inner = (groups.length ? groups : [[]]).map((lines) => {
        const innerHeading =
          lines.length === 1 ? /^(#{1,3})\s+(.*)$/.exec(lines[0]) : null;
        return innerHeading
          ? `<h${innerHeading[1].length}>${inlineToHtml(innerHeading[2])}</h${innerHeading[1].length}>`
          : `<p>${lines.map((quoteLine) => inlineToHtml(quoteLine)).join('<br>')}</p>`;
      }).join('');
      blocks.push(`<blockquote>${inner}</blockquote>`);
      i += 1;
      continue;
    }

    const task = /^[-*+]\s\[([ xX])\]\s+(.*)$/.exec(line);
    if (task) {
      if (olItems.length) flushLists();
      ulItems.push(
        `<li data-done="${task[1] === ' ' ? 'false' : 'true'}">${inlineToHtml(task[2])}</li>`,
      );
      i += 1;
      continue;
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      if (olItems.length) flushLists();
      ulItems.push(inlineToHtml(bullet[1]));
      i += 1;
      continue;
    }

    const ordered = /^\d{1,3}\.\s+(.*)$/.exec(line);
    if (ordered) {
      if (ulItems.length) flushLists();
      olItems.push(inlineToHtml(ordered[1]));
      i += 1;
      continue;
    }

    flushLists();
    if (line.trim() === '') {
      blocks.push('<p><br></p>');
    } else {
      blocks.push(`<p>${inlineToHtml(line)}</p>`);
    }
    i += 1;
  }

  flushLists();
  return blocks.join('');
}

// --- DOM → Markdown (сериализация стилизованного режима) ---

function serializeInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  const inner = Array.from(el.childNodes).map(serializeInlineNode).join('');
  switch (el.tagName.toLowerCase()) {
    case 'br':
      return '\n';
    case 'pre':
      return inner;
    case 'strong':
    case 'b':
      return inner ? `**${inner}**` : '';
    case 'em':
    case 'i':
      return inner ? `*${inner}*` : '';
    case 's':
    case 'del':
    case 'strike':
      return inner ? `~~${inner}~~` : '';
    case 'code':
      return inner ? `\`${inner}\`` : '';
    case 'a':
      return `[${inner}](${el.getAttribute('href') ?? ''})`;
    default:
      return inner;
  }
}

function serializeBlocks(container: HTMLElement): string {
  const out: string[] = [];

  Array.from(container.childNodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').trim();
      if (text) out.push(text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    switch (tag) {
      case 'h1':
      case 'h2':
      case 'h3': {
        const level = Number(tag[1]);
        out.push(`${'#'.repeat(level)} ${serializeInlineNode(el)}`.trimEnd());
        break;
      }
      case 'blockquote': {
        // Каждый блочный потомок — отдельный объект цитаты: отделяем их пустой
        // строкой цитаты (`>`), чтобы несколько абзацев не сливались в один.
        const children = Array.from(el.children);
        if (!children.length) {
          serializeBlocks(el)
            .split('\n')
            .forEach((line) => out.push(line ? `> ${line}` : '>'));
        } else {
          children.forEach((child, index) => {
            serializeBlocks(child as HTMLElement)
              .split('\n')
              .forEach((line) => out.push(line ? `> ${line}` : '>'));
            if (index < children.length - 1) out.push('>');
          });
        }
        break;
      }
      case 'ul': {
        Array.from(el.children).forEach((li) => {
          if ((li as HTMLElement).dataset.done !== undefined) {
            const done = (li as HTMLElement).dataset.done === 'true';
            out.push(`${done ? '- [x] ' : '- [ ] '}${serializeInlineNode(li)}`);
          } else {
            out.push(`- ${serializeInlineNode(li)}`);
          }
        });
        break;
      }
      case 'ol': {
        let counter = 0;
        Array.from(el.children).forEach((li) => {
          counter += 1;
          out.push(`${counter}. ${serializeInlineNode(li)}`);
        });
        break;
      }
      case 'pre': {
        out.push('```');
        serializeInlineNode(el)
          .split('\n')
          .forEach((line) => out.push(line));
        out.push('```');
        break;
      }
      case 'p':
      case 'div': {
        const onlyBr =
          el.childNodes.length === 1 &&
          (el.firstChild as HTMLElement | null)?.tagName?.toLowerCase() === 'br';
        const text = onlyBr ? '' : serializeInlineNode(el);
        if (text === '') out.push('');
        else text.split('\n').forEach((line) => out.push(line));
        break;
      }
      default:
        out.push(serializeInlineNode(el));
    }
  });

  return out.join('\n');
}

// --- Тулбар ---

interface Tool {
  title: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  transform: Transform;
  styled: StyledAction;
}

const TOOLS: Tool[] = [
  {
    title: 'Заголовок 1',
    icon: IconH1,
    transform: blockTransform('# '),
    styled: 'h1',
  },
  {
    title: 'Заголовок 2',
    icon: IconH2,
    transform: blockTransform('## '),
    styled: 'h2',
  },
  {
    title: 'Заголовок 3',
    icon: IconH3,
    transform: blockTransform('### '),
    styled: 'h3',
  },
  {
    title: 'Обычный текст',
    icon: IconTextMarkdown,
    transform: blockTransform(null),
    styled: 'text',
  },
  {
    title: 'Цитата',
    icon: IconQuote,
    transform: blockTransform('> '),
    styled: 'quote',
  },
  {
    title: 'Код',
    icon: IconCodeMarkdown,
    transform: codeTransform,
    styled: 'code',
  },
  {
    title: 'Ссылка',
    icon: IconLinkMarkdown,
    transform: linkTransform,
    styled: 'link',
  },
  {
    title: 'Маркированный список',
    icon: IconListMarker,
    transform: blockTransform('- '),
    styled: 'ul',
  },
  {
    title: 'Нумерованный список',
    icon: IconListNumbered,
    transform: blockTransform('1. '),
    styled: 'ol',
  },
  {
    title: 'Список задач',
    icon: IconTaskCheckbox,
    transform: blockTransform('- [ ] '),
    styled: 'task',
  },
  {
    title: 'Полужирный',
    icon: IconBold,
    transform: lineWrapTransform('**'),
    styled: 'bold',
  },
  {
    title: 'Курсив',
    icon: IconItalic,
    transform: lineWrapTransform('*'),
    styled: 'italic',
  },
  {
    title: 'Зачёркнутый',
    icon: IconStrikethrough,
    transform: lineWrapTransform('~~'),
    styled: 'strike',
  },
];

// Индексы, перед которыми рисуется вертикальный разделитель.
const GROUP_BREAKS = new Set([4, 7, 10]);

// --- Редактор ---

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
}

export function MarkdownEditor({ value, onChange, placeholder, rows }: MarkdownEditorProps) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const serializedRef = useRef(value);
  const [mode, setMode] = useState<EditorMode>('styled');

  // Стилизованный режим редактируется напрямую в contenteditable; React
  // перерисовывает его HTML только когда узел ещё не гидратирован (маунт,
  // переключение режима) либо value изменился снаружи (открытие задачи,
  // отмена), иначе курсор сбрасывался бы на каждом вводе.
  useEffect(() => {
    if (mode !== 'styled') return;
    const el = editorRef.current;
    if (!el) return;
    const isHydrated = el.dataset.hydrated === 'true';
    if (isHydrated && value === serializedRef.current) return;
    el.innerHTML = markdownToHtml(value);
    el.dataset.hydrated = 'true';
    serializedRef.current = value;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [mode, value]);

  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p');
  }, []);

  const getSelectionBlock = (tag: string): HTMLElement | null => {
    let node = window.getSelection()?.anchorNode;
    while (node && node !== editorRef.current) {
      if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName.toLowerCase() === tag) {
        return node as HTMLElement;
      }
      node = node.parentNode;
    }
    return null;
  };

  const formatBlockToggle = (tag: string) => {
    if (getSelectionBlock(tag)) document.execCommand('formatBlock', false, 'p');
    else document.execCommand('formatBlock', false, tag);
  };

  // Цитата — обёртка над блоком (или над всеми выделенными объектами), а не
  // замена его: внутри сохраняется обычная структура (заголовок, жирный текст,
  // список) и её оформление. execCommand('formatBlock', 'blockquote') сбрасывает
  // тег блока, поэтому оборачиваем/разворачиваем вручную.
  const isBlockTag = (tag: string) =>
    tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'li';

  const toggleBlockquote = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);

    // Блочные объекты (абзац/заголовок/пункт списка), задетые выделением —
    // их соберём по границам, чтобы обработать сразу несколько объектов.
    let start: HTMLElement | null = null;
    let end: HTMLElement | null = null;
    let node: Node | null = range.startContainer;
    while (node && node !== el) {
      if (node.nodeType === Node.ELEMENT_NODE && isBlockTag((node as HTMLElement).tagName.toLowerCase())) {
        start = node as HTMLElement;
        break;
      }
      node = node.parentNode;
    }
    node = range.endContainer;
    while (node && node !== el) {
      if (node.nodeType === Node.ELEMENT_NODE && isBlockTag((node as HTMLElement).tagName.toLowerCase())) {
        end = node as HTMLElement;
        break;
      }
      node = node.parentNode;
    }
    if (!start || !end) return;

    // Все объекты между start и end (в порядке документа).
    const blocks: HTMLElement[] = [];
    const walkerRoot = start.parentElement ?? el;
    const walker = document.createTreeWalker(walkerRoot, NodeFilter.SHOW_ELEMENT, {
      acceptNode(n) {
        const t = (n as HTMLElement).tagName.toLowerCase();
        return isBlockTag(t) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    walker.currentNode = start;
    let cursor: Node | null = start;
    while (cursor) {
      if (cursor.nodeType === Node.ELEMENT_NODE && isBlockTag((cursor as HTMLElement).tagName.toLowerCase())) {
        blocks.push(cursor as HTMLElement);
      }
      if (cursor === end) break;
      const next = walker.nextNode();
      if (!next) break;
      cursor = next;
    }
    if (!blocks.length || !blocks.every((b) => walkerRoot.contains(b))) return;

    // Если все объекты уже внутри одной цитаты — снимаем её целиком.
    const quote = start.closest('blockquote') as HTMLElement | null;
    if (quote && blocks.every((b) => quote.contains(b))) {
      quote.replaceWith(...Array.from(quote.childNodes));
      const rangeAfter = document.createRange();
      rangeAfter.selectNodeContents(blocks[0]);
      rangeAfter.collapse(false);
      selection.removeAllRanges();
      selection.addRange(rangeAfter);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    // Иначе оборачиваем все выделенные объекты в одну новую цитату.
    const wrap = document.createElement('blockquote');
    const parent = blocks[0].parentNode;
    if (!parent) return;
    parent.insertBefore(wrap, blocks[0]);
    blocks.forEach((b) => wrap.appendChild(b));
    const rangeAfter = document.createRange();
    rangeAfter.selectNodeContents(blocks[0]);
    rangeAfter.collapse(false);
    selection.removeAllRanges();
    selection.addRange(rangeAfter);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // Инлайн-форматирование (bold/italic/strike) на весь блок, когда каретка
  // стоит внутри элемента без выделения — как у заголовков и цитат: стиль
  // применяется к содержимому блока, а не только к выделенному тексту.
  const applyInlineBlock = (tagName: string) => {
    const el = editorRef.current;
    if (!el) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const anchor = selection.anchorNode;
    if (!anchor) return;

    let block: HTMLElement | null = null;
    let node: Node | null = anchor;
    while (node && node !== el) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = (node as HTMLElement).tagName.toLowerCase();
        if (tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'blockquote' || tag === 'li') {
          block = node as HTMLElement;
          break;
        }
      }
      node = node.parentNode;
    }
    if (!block) return;

    const caretNode = selection.anchorNode;
    const caretOffset = selection.anchorOffset;

    // Узлы мы переносим, а не пересоздаём, поэтому текстовый узел каретки
    // сохраняется. После перестройки ставим каретку прямо на него, либо на сам
    // блок, если каретка была на нём (пустой блок).
    const placeCaret = () => {
      const range = document.createRange();
      if (caretNode && block.contains(caretNode)) {
        range.setStart(caretNode, caretOffset);
      } else {
        range.selectNodeContents(block);
        range.collapse(false);
      }
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    };

    // Полностью снять инлайн-тег tagName внутри блока — распаковываем и вложенные
    // локальные «болды/курсивы» (например, выделенный кусок), чтобы глобальное
    // форматирование не оставляло после себя локальные остатки.
    const unwrapInline = (scope: HTMLElement) => {
      Array.from(scope.querySelectorAll(tagName)).forEach((elTag) => {
        elTag.replaceWith(...Array.from(elTag.childNodes));
      });
    };

    const nonEmpty = Array.from(block.childNodes).filter(
      (child) => !(child.nodeType === Node.TEXT_NODE && !(child.textContent ?? '').trim())
    );
    const sole =
      nonEmpty.length === 1 &&
      nonEmpty[0].nodeType === Node.ELEMENT_NODE &&
      (nonEmpty[0] as HTMLElement).tagName.toLowerCase() === tagName;

    if (sole) {
      // Весь блок уже целиком в этом теге — снимаем формат, включая локальные
      // вложенные (остатки от точечного форматирования).
      unwrapInline(block);
      placeCaret();
    } else {
      // Применяем на весь блок: сначала распаковываем локальные того же тега,
      // чтобы не получить вложенность, затем оборачиваем содержимое одним тегом.
      unwrapInline(block);
      const wrapper = document.createElement(tagName);
      while (block.firstChild) wrapper.appendChild(block.firstChild);
      block.appendChild(wrapper);
      placeCaret();
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const applyTaskList = () => {
    const el = editorRef.current;
    if (!el) return;
    let li = getSelectionBlock('li');
    if (!li) {
      document.execCommand('insertUnorderedList');
      li = getSelectionBlock('li');
      if (li && li.dataset.done === undefined) li.dataset.done = 'false';
    } else if (li.dataset.done === undefined) {
      li.dataset.done = 'false';
    } else if (li.dataset.done === 'false') {
      li.dataset.done = 'true';
    } else {
      delete li.dataset.done;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const applyStyled = (action: StyledAction) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const selectedText = window.getSelection()?.toString() ?? '';

    switch (action) {
      case 'bold':
        applyInlineCommand('bold');
        break;
      case 'italic':
        applyInlineCommand('italic');
        break;
      case 'strike':
        applyInlineCommand('strike');
        break;
      case 'h1':
        formatBlockToggle('h1');
        break;
      case 'h2':
        formatBlockToggle('h2');
        break;
      case 'h3':
        formatBlockToggle('h3');
        break;
      case 'text':
        document.execCommand('formatBlock', false, 'p');
        break;
      case 'quote':
        toggleBlockquote();
        break;
      case 'ul':
        document.execCommand('insertUnorderedList');
        break;
      case 'ol':
        document.execCommand('insertOrderedList');
        break;
      case 'code': {
        const pre = getSelectionBlock('pre');
        if (selectedText.includes('\n')) {
          document.execCommand('insertHTML', false, `<pre><code>${escapeHtml(selectedText)}</code></pre>`);
        } else if (selectedText) {
          document.execCommand('insertHTML', false, `<code>${escapeHtml(selectedText)}</code>`);
        } else if (pre) {
          const code = pre.querySelector('code') ?? pre;
          const paragraph = document.createElement('p');
          paragraph.innerHTML = code.innerHTML;
          pre.replaceWith(paragraph);
          const caret = document.createRange();
          caret.selectNodeContents(paragraph);
          caret.collapse(false);
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(caret);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          document.execCommand('formatBlock', false, 'pre');
        }
        break;
      }
      case 'link':
        if (selectedText) document.execCommand('createLink', false, 'https://');
        else document.execCommand('insertHTML', false, '<a href="https://">ссылка</a>');
        break;
      case 'task':
        applyTaskList();
        break;
    }
  };

  // Общая точка входа для Cmd/Ctrl+B, Cmd/Ctrl+I (и тулбара): с выделением —
  // нативное execCommand, без выделения внутри блока — оформление всего блока.
  const applyInlineCommand = (action: 'bold' | 'italic' | 'strike') => {
    const selectedText = window.getSelection()?.toString() ?? '';
    if (selectedText) {
      if (action === 'bold') document.execCommand('bold');
      else if (action === 'italic') document.execCommand('italic');
      else document.execCommand('strikeThrough');
    } else {
      const tag = action === 'bold' ? 'strong' : action === 'italic' ? 'em' : 's';
      applyInlineBlock(tag);
    }
  };

  const handleStyledInput = () => {
    const el = editorRef.current;
    if (!el) return;
    const markdown = serializeBlocks(el);
    serializedRef.current = markdown;
    onChange(markdown);
  };

  const handleStyledPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  };

  // Enter в заголовке начинает обычный абзац, а не продолжение заголовка:
  // часть строки после каретки переезжает в новый <p>. Пустой заголовок
  // целиком превращается в абзац. В код-блоке и цитате Enter вставляет
  // перенос строки, а на пустой строке в конце блока — закрывает блок
  // (как в списках). Списки — нативное поведение.
  const handleStyledKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.metaKey || event.ctrlKey) && (event.code === 'KeyB' || event.code === 'KeyI')) {
      // Без выделения Cmd/Ctrl+B и Cmd/Ctrl+I форматируют весь блок, а не
      // только выделение. С выделением оставляем нативное поведение (execCommand).
      const action = event.code === 'KeyB' ? 'bold' : 'italic';
      const selectedText = window.getSelection()?.toString() ?? '';
      if (!selectedText) {
        event.preventDefault();
        applyInlineCommand(action);
        return;
      }
    }
    if (event.key !== 'Enter' || event.shiftKey) return;
    const el = editorRef.current;
    if (!el) return;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);

    const placeCaretIn = (target: HTMLElement) => {
      const caret = document.createRange();
      caret.setStart(target, 0);
      caret.collapse(true);
      selection.removeAllRanges();
      selection.addRange(caret);
    };

    const makeParagraph = () => {
      const paragraph = document.createElement('p');
      paragraph.appendChild(document.createElement('br'));
      return paragraph;
    };

    // Каретка в самом конце блока (после неё только текст пусто/переносы).
    const caretAtEnd = (container: HTMLElement) => {
      const tail = range.cloneRange();
      tail.selectNodeContents(container);
      tail.setStart(range.endContainer, range.endOffset);
      const fragment = tail.cloneContents();
      const children = Array.from(fragment.childNodes);
      const onlyBr =
        children.length > 0 &&
        children.every((node) => (node as HTMLElement).tagName === 'BR');
      return fragment.textContent === '' && (children.length === 0 || onlyBr);
    };

    // Убрать все пустые строки в конце блока (источник последнего переноса).
    // Chrome вкладывает и лишний <br>, и реальный перевод строки, поэтому
    // снимаем весь «хвост» из переносов, пока блок не закончится контентом.
    const dropTrailingEmptyLine = (container: HTMLElement) => {
      for (let last = container.lastChild; last; last = container.lastChild) {
        if ((last as HTMLElement).tagName === 'BR') {
          last.remove();
          continue;
        }
        if (last.nodeType === Node.TEXT_NODE && /^[\n\r]*$/.test(last.textContent ?? '')) {
          last.remove();
          continue;
        }
        break;
      }
    };

    const finishExit = (block: HTMLElement, replaceBlock = false) => {
      const paragraph = makeParagraph();
      if (replaceBlock) block.replaceWith(paragraph);
      else block.after(paragraph);
      placeCaretIn(paragraph);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    // --- Заголовок → абзац ---
    const heading = (['h1', 'h2', 'h3'] as const)
      .map((tag) => getSelectionBlock(tag))
      .find(Boolean);
    if (heading) {
      event.preventDefault();
      const rest = range.cloneRange();
      rest.selectNodeContents(heading);
      rest.setStart(range.endContainer, range.endOffset);
      const paragraph = document.createElement('p');
      paragraph.appendChild(rest.extractContents());
      if (heading.textContent?.trim()) heading.after(paragraph);
      else heading.replaceWith(paragraph);
      placeCaretIn(paragraph);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    // --- Код-блок ---
    const pre = getSelectionBlock('pre');
    if (pre) {
      const code = pre.querySelector('code') ?? pre;
      const text = code.textContent ?? '';
      const content = code.innerText;
      if (caretAtEnd(code) && (text === '' || content.endsWith('\n'))) {
        event.preventDefault();
        dropTrailingEmptyLine(code);
        finishExit(pre, text === '');
        return;
      }
      event.preventDefault();
      document.execCommand('insertLineBreak');
      return;
    }

    // --- Цитата ---
    const quote = getSelectionBlock('blockquote');
    if (quote) {
      // Ближайший блочный объект под кареткой: абзац/заголовок/пункт списка.
      const inner =
        getSelectionBlock('p') ??
        (['h1', 'h2', 'h3'] as const).map((tag) => getSelectionBlock(tag)).find(Boolean) ??
        getSelectionBlock('li') ??
        quote;

      // Каретка в пустом блочном объекте цитаты (пустой строке) — закрываем
      // цитату: снизу добавляем обычный абзац, а сам пустой объект-цитату
      // оставляем на месте (не удаляем). Повторный Enter не должен «съедать»
      // пустую строку цитаты.
      const innerIsEmpty = inner !== quote && !inner.textContent?.trim();
      if (innerIsEmpty && caretAtEnd(inner)) {
        event.preventDefault();
        const paragraph = makeParagraph();
        quote.after(paragraph);
        placeCaretIn(paragraph);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }

      // Иначе расширяем цитату: создаём новый блочный объект (абзац) внутри неё.
      // insertParagraph корректно разрывает текущий блок даже на стыке двух
      // объектов, поэтому одиночный Enter увеличивает цитату в любом месте.
      event.preventDefault();
      document.execCommand('insertParagraph');
    }
  };

  const switchMode = (next: EditorMode) => {
    setMode(next);
    if (next === 'plain') {
      requestAnimationFrame(() => {
        const el = areaRef.current;
        el?.focus();
        el?.setSelectionRange(value.length, value.length);
      });
    }
  };

  const applyTransform = (transform: Transform) => {
    const el = areaRef.current;
    if (!el) return;
    const result = transform(el.value, el.selectionStart, el.selectionEnd);
    onChange(result.value);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(result.start, result.end);
    });
  };

  return (
    <div className="md-editor">
      <div className="md-editor__surface">
        {mode === 'styled' ? (
          <div
            ref={editorRef}
            className="md-editor__styled"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={placeholder}
            data-placeholder={placeholder}
            onInput={handleStyledInput}
            onPaste={handleStyledPaste}
            onKeyDown={handleStyledKeyDown}
          />
        ) : (
          <textarea
            ref={areaRef}
            className="md-editor__area"
            placeholder={placeholder}
            rows={rows}
            autoComplete="off"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </div>
      <div
        className="md-editor__toolbar"
        role="toolbar"
        aria-label="Форматирование описания"
        onMouseDown={(event) => event.preventDefault()}
      >
        <div className="md-editor__tools">
          {TOOLS.map((tool, index) => {
            const Icon = tool.icon;
            return (
              <Fragment key={tool.title}>
                {GROUP_BREAKS.has(index) && (
                  <span className="md-editor__divider" aria-hidden="true" />
                )}
                <button
                  type="button"
                  title={tool.title}
                  aria-label={tool.title}
                  className="md-editor__tool"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (mode === 'plain') applyTransform(tool.transform);
                    else applyStyled(tool.styled);
                  }}
                >
                  <Icon className="md-editor__tool-icon" />
                </button>
              </Fragment>
            );
          })}
        </div>
        <label
          className="md-switch"
          title="Оформление Markdown"
          onMouseDown={(event) => event.preventDefault()}
        >
          <IconMagicWand className="md-switch__wand" />
          <input
            type="checkbox"
            className="md-switch__input"
            checked={mode === 'styled'}
            onChange={(event) => switchMode(event.target.checked ? 'styled' : 'plain')}
          />
          <span className="md-switch__track">
            <span className="md-switch__knob" />
          </span>
        </label>
      </div>
    </div>
  );
}
