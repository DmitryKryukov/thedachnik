import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { toMarkdown } from 'mdast-util-to-markdown';
import { directiveFromMarkdown, directiveToMarkdown } from 'mdast-util-directive';
import { directive } from 'micromark-extension-directive';
import { gfmTaskListItem } from 'micromark-extension-gfm-task-list-item';
import { gfmTaskListItemFromMarkdown, gfmTaskListItemToMarkdown } from 'mdast-util-gfm-task-list-item';
import { gfmStrikethrough } from 'micromark-extension-gfm-strikethrough';
import { gfmStrikethroughFromMarkdown, gfmStrikethroughToMarkdown } from 'mdast-util-gfm-strikethrough';
import type { Nodes, Parent, Root, RootContent, BlockContent, Paragraph, ListItem, List, PhrasingContent } from 'mdast';
import { blockTaskMarkdown, restoreBlockTaskItems } from './markdownCompatibility';
import type { EditorAction, ToolState } from './editorCommands';
import { pastedHref } from './links';
import { EMPTY_TOOLS } from './editorCommands';

export interface SourceEdit { from: number; to: number; insert: string; anchor: number; head: number }
function parse(text: string): Root {
  return fromMarkdown(text, {
    extensions: [directive(), gfmTaskListItem(), gfmStrikethrough()],
    mdastExtensions: [directiveFromMarkdown(), gfmTaskListItemFromMarkdown(), gfmStrikethroughFromMarkdown(), { transforms: [restoreBlockTaskItems] }],
  });
}
function pathAt(node: Nodes, offset: number): Nodes[] {
  if ('children' in node) for (const child of node.children) {
    const start = child.position?.start.offset ?? 0;
    const end = child.position?.end.offset ?? 0;
    if (start <= offset && offset <= end) return [node, ...pathAt(child, offset)];
  }
  return [node];
}
function isParent(node: Nodes): node is Parent & Nodes { return 'children' in node; }
function isRichCode(node: Nodes): boolean { return node.type === 'containerDirective' && node.name === 'code'; }
function listKind(list: List): string { return list.children.some((item) => typeof item.checked === 'boolean') ? 'check' : list.ordered ? 'number' : 'bullet'; }
export function sourceToolState(text: string, offset: number): ToolState {
  const path = pathAt(parse(text), offset);
  const block = [...path].reverse().find((node) => node.type === 'heading' || node.type === 'paragraph');
  const list = [...path].reverse().find((node): node is List => node.type === 'list');
  return {
    ...EMPTY_TOOLS,
    block: block?.type === 'heading' ? `h${block.depth}` : 'paragraph',
    list: list ? listKind(list) : '',
    quote: path.some((node) => node.type === 'blockquote'), code: path.some((node) => isRichCode(node) || node.type === 'code'),
    format: (path.some((node) => node.type === 'strong') ? 1 : 0) | (path.some((node) => node.type === 'emphasis') ? 2 : 0) | (path.some((node) => node.type === 'delete') ? 4 : 0),
  };
}
function replaceChildren(parent: Parent, old: Nodes, replacements: Nodes[]): void {
  const index = parent.children.indexOf(old as never);
  if (index >= 0) parent.children.splice(index, 1, ...replacements as RootContent[]);
}
/** Source units keep escapes/entities atomic while mapping to decoded Markdown text. */
function* textUnits(raw: string) {
  const plain = (node: Nodes): string => 'value' in node ? node.value : isParent(node) ? node.children.map(plain).join('') : '';
  for (let source = 0; source < raw.length;) {
    const token = /^(?:\\[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~]|&(?:#[0-9]+|#x[\da-f]+|[a-z][\da-z]+);|\r\n)/i.exec(raw.slice(source))?.[0] ?? raw[source];
    const length = token === '\r\n' ? 1 : token.length > 1 ? plain(parse(token)).length : 1;
    yield { source, size: token.length, length };
    source += token.length;
  }
}
function decodedOffset(raw: string, offset: number, end: boolean): number {
  let decoded = 0;
  for (const unit of textUnits(raw)) {
    if (unit.source >= offset) break;
    if (unit.source + unit.size > offset) return decoded + (end ? unit.length : 0);
    decoded += unit.length;
  }
  return decoded;
}
function encodedOffset(raw: string, offset: number): number {
  let decoded = 0;
  for (const unit of textUnits(raw)) {
    if (decoded >= offset) return unit.source;
    decoded += unit.length;
    if (decoded >= offset) return unit.source + unit.size;
  }
  return raw.length;
}

function sliceInline(nodes: Nodes[], from: number, to: number, text: string): PhrasingContent[] {
  return nodes.flatMap((node): PhrasingContent[] => {
    const start = node.position?.start.offset ?? 0, end = node.position?.end.offset ?? 0;
    if (end <= from || start >= to) return [];
    if (from <= start && to >= end) return [node as PhrasingContent];
    if (node.type === 'text') {
      const raw = text.slice(start, end);
      const value = node.value.slice(decodedOffset(raw, Math.max(0, from - start), false), decodedOffset(raw, Math.min(raw.length, to - start), true));
      return value ? [{ type: 'text', value }] : [];
    }
    if (isParent(node)) {
      const children = sliceInline(node.children, from, to, text);
      return children.length ? [{ ...node, children } as PhrasingContent] : [];
    }
    // Images and literal inline code are indivisible semantic units.
    return [node as PhrasingContent];
  });
}

function removeSelectedStyle(text: string, from: number, to: number, existing: Parent & Nodes): SourceEdit {
  const start = existing.position!.start.offset!, end = existing.position!.end.offset!;
  const expandBoundary = (node: Nodes) => {
    const nodeStart = node.position?.start.offset ?? 0, nodeEnd = node.position?.end.offset ?? 0;
    if (node.type === 'text') {
      for (const unit of textUnits(text.slice(nodeStart, nodeEnd))) {
        const unitStart = nodeStart + unit.source, unitEnd = unitStart + unit.size;
        if (from > unitStart && from < unitEnd) from = unitStart;
        if (to > unitStart && to < unitEnd) to = unitEnd;
      }
    } else if (isParent(node)) node.children.forEach(expandBoundary);
    else {
      if (from > nodeStart && from < nodeEnd) from = nodeStart;
      if (to > nodeStart && to < nodeEnd) to = nodeEnd;
    }
  };
  existing.children.forEach(expandBoundary);
  const before = sliceInline(existing.children, start, from, text);
  const selected = sliceInline(existing.children, from, to, text);
  const after = sliceInline(existing.children, to, end, text);
  const children: PhrasingContent[] = [
    ...(before.length ? [{ ...existing, children: before } as PhrasingContent] : []),
    ...selected,
    ...(after.length ? [{ ...existing, children: after } as PhrasingContent] : []),
  ];
  const insert = toMarkdown({ type: 'root', children: [{ type: 'paragraph', children }] }, {
    extensions: [gfmStrikethroughToMarkdown()],
  }).trimEnd();
  const plain = (node: Nodes): string => 'value' in node ? node.value : isParent(node) ? node.children.map(plain).join('') : '';
  const sourcePosition = (offset: number, endBoundary: boolean) => {
    const leaves: Nodes[] = [];
    const visit = (node: Nodes) => {
      if ('value' in node) leaves.push(node);
      else if (isParent(node)) node.children.forEach(visit);
    };
    visit(parse(insert));
    for (const node of leaves) {
      const length = plain(node).length;
      if (offset < length || (offset === length && endBoundary)) {
        const from = node.position!.start.offset!, to = node.position!.end.offset!;
        const raw = insert.slice(from, to);
        // A text boundary can fall after an escaped delimiter or an entity.
        return from + (node.type === 'inlineCode' ? (raw.match(/^`+/)?.[0].length ?? 0) + offset : encodedOffset(raw, offset));
      }
      offset -= length;
    }
    return insert.length;
  };
  const beforeLength = before.map(plain).join('').length;
  const selectedLength = selected.map(plain).join('').length;
  return { from: start, to: end, insert, anchor: start + sourcePosition(beforeLength, false), head: start + sourcePosition(beforeLength + selectedLength, true) };
}

function inlineEdit(text: string, from: number, to: number, action: EditorAction, path: Nodes[]): SourceEdit {
  const type = action === 'bold' ? 'strong' : action === 'italic' ? 'emphasis' : action === 'strikethrough' ? 'delete' : 'link';
  const existing = [...path].reverse().find((node) => node.type === type);
  if (existing && existing.position && isParent(existing) && action !== 'link') {
    if (from !== to) return removeSelectedStyle(text, from, to, existing);
    const start = existing.position.start.offset!;
    const end = existing.position.end.offset!;
    const first = existing.children[0]?.position?.start.offset ?? start;
    const last = existing.children[existing.children.length - 1]?.position?.end.offset ?? end;
    const insert = text.slice(first, last);
    return { from: start, to: end, insert, anchor: start, head: start + insert.length };
  }
  if (from === to) {
    const block = [...path].reverse().find((node): node is Paragraph => node.type === 'paragraph' || node.type === 'heading');
    const first = block?.children[0]?.position?.start.offset;
    const last = block?.children[block.children.length - 1]?.position?.end.offset;
    if (first !== undefined && last !== undefined) { from = first; to = last; }
  }
  const selected = text.slice(from, to);
  if (action === 'link') {
    const insert = `[${selected}](https://)`;
    return { from, to, insert, anchor: from + selected.length + 3, head: from + insert.length - 1 };
  }
  const marker = action === 'bold' ? '**' : action === 'italic' ? '*' : '~~';
  return { from, to, insert: marker + selected + marker, anchor: from + marker.length, head: to + marker.length };
}
/** Structural source actions operate on Markdown's tree, so prefixes and nesting cannot conflict. */
export function sourceEdit(text: string, from: number, to: number, action: EditorAction): SourceEdit {
  const root = parse(text);
  const path = pathAt(root, from);
  if (action === 'bold' || action === 'italic' || action === 'strikethrough' || action === 'link') return inlineEdit(text, from, to, action, path);
  let target: Nodes | undefined = [...path].reverse().find((node) => node.type === 'paragraph' || node.type === 'heading' || node.type === 'code');
  if (!target) {
    const descend = (node: Nodes): Nodes[] => {
      if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'code') return [node];
      if (isParent(node)) for (const child of node.children) {
        if ((child.position?.end.offset ?? from) < from) continue;
        const found = descend(child);
        if (found.length) return [node, ...found];
      }
      return [];
    };
    const descendants = descend(path[path.length - 1]);
    if (descendants.length) {
      path.push(...descendants.slice(1));
      target = descendants[descendants.length - 1];
    }
  }
  if (!target) {
    target = { type: 'paragraph', children: [] };
    const container = [...path].reverse().find(isParent) ?? root;
    container.children.push(target);
    path.push(target);
  }
  const oldTarget = target;
  const textContent = (node: Nodes): string => 'value' in node ? node.value : isParent(node) ? node.children.map(textContent).join('') : '';
  const needle = text.slice(from, to) || textContent(target);
  if (action === 'quote' || action === 'code') {
    const literal = action === 'code' ? path.find((node) => node.type === 'code') : null;
    const existing = [...path].reverse().find(action === 'quote' ? (node) => node.type === 'blockquote' : isRichCode);
    if (literal?.type === 'code') {
      const parent = path[path.indexOf(literal) - 1];
      if (parent && isParent(parent)) replaceChildren(parent, literal, [{ type: 'paragraph', children: [{ type: 'text', value: literal.value }] }]);
    } else if (existing && isParent(existing)) {
      const parent = path[path.indexOf(existing) - 1];
      if (parent && isParent(parent)) replaceChildren(parent, existing, existing.children);
    } else {
      const quote = action === 'code' ? [...path].reverse().find((node) => node.type === 'blockquote') : null;
      const parent = quote && isParent(quote) ? quote : root;
      const children = parent.children.filter((node) => {
        const start = node.position?.start.offset ?? 0;
        const end = node.position?.end.offset ?? text.length;
        return from === to ? start <= from && from <= end : start < to && end > from;
      });
      if (children.length) {
        const wrapper: RootContent = action === 'quote' ? { type: 'blockquote', children: children as BlockContent[] } : { type: 'containerDirective', name: 'code', attributes: {}, children: children as BlockContent[] };
        const index = parent.children.indexOf(children[0] as BlockContent);
        parent.children.splice(index, children.length, wrapper as BlockContent);
      }
    }
  } else if (action === 'bullet' || action === 'number' || action === 'check') {
    const initialList = [...path].reverse().find((node): node is List => node.type === 'list');
    const remove = !!initialList && listKind(initialList) === action;
    const targets: Nodes[] = [];
    function collect(node: Nodes): void {
      if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'code') {
        if ((node.position?.start.offset ?? from) < to && (node.position?.end.offset ?? to) > from) targets.push(node);
      } else if (isParent(node)) node.children.forEach(collect);
    }
    if (from !== to) collect(root);
    if (!targets.length) targets.push(target);
    function pathTo(node: Nodes, wanted: Nodes): Nodes[] {
      if (node === wanted) return [node];
      if (isParent(node)) for (const child of node.children) {
        const found = pathTo(child, wanted);
        if (found.length) return [node, ...found];
      }
      return [];
    }
    const processed = new Set<List>();
    for (const block of targets) {
      const currentPath = pathTo(root, block);
      const list = [...currentPath].reverse().find((node): node is List => node.type === 'list');
      const item = [...currentPath].reverse().find((node): node is ListItem => node.type === 'listItem');
      if (list && item) {
        if (remove) {
          const index = list.children.indexOf(item);
          const before = list.children.slice(0, index), after = list.children.slice(index + 1);
          const parent = currentPath[currentPath.indexOf(list) - 1];
          if (parent && isParent(parent)) replaceChildren(parent, list, [
            ...(before.length ? [{ ...list, children: before }] : []), ...item.children,
            ...(after.length ? [{ ...list, start: list.ordered ? (list.start ?? 1) + index + 1 : list.start, children: after }] : []),
          ]);
        } else if (!processed.has(list)) {
          processed.add(list);
          list.ordered = action === 'number'; list.start = action === 'number' ? 1 : null;
          for (const child of list.children) child.checked = action === 'check' ? child.checked ?? false : null;
        }
      } else {
        const parent = currentPath[currentPath.length - 2];
        if (parent && isParent(parent)) {
          const item: ListItem = { type: 'listItem', checked: action === 'check' ? false : null, spread: false, children: [block as BlockContent] };
          const previous = parent.children[parent.children.indexOf(block as never) - 1];
          if (previous?.type === 'list' && listKind(previous) === action) {
            previous.children.push(item);
            replaceChildren(parent, block, []);
          } else replaceChildren(parent, block, [{ type: 'list', ordered: action === 'number', start: action === 'number' ? 1 : null, spread: false, children: [item] }]);
        }
      }
    }
  } else {
    const remove = action === 'paragraph' || (target.type === 'heading' && action === `h${target.depth}`);
    function formatBlocks(parent: Parent): void {
      for (const child of [...parent.children]) {
        const start = child.position?.start.offset ?? from;
        const end = child.position?.end.offset ?? to;
        const selected = from === to ? child === target : start < to && end > from;
        if (selected && (child.type === 'heading' || child.type === 'paragraph')) {
          replaceChildren(parent, child, [remove ? { type: 'paragraph', children: child.children } : { type: 'heading', depth: Number(action[1]) as 1 | 2 | 3, children: child.children }]);
        } else if (isParent(child)) formatBlocks(child);
      }
    }
    formatBlocks(root);
  }
  const insert = toMarkdown(root, { extensions: [directiveToMarkdown(), gfmTaskListItemToMarkdown(), gfmStrikethroughToMarkdown(), blockTaskMarkdown] }).trimEnd();
  // Preserve the selected text across normalization; prefer the occurrence closest to its old position.
  const fallback = textContent(oldTarget);
  const search = insert.includes(needle) ? needle : fallback;
  const matches: number[] = [];
  if (search) for (let index = insert.indexOf(search); index >= 0; index = insert.indexOf(search, index + Math.max(search.length, 1))) matches.push(index);
  const anchor = matches.sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0] ?? Math.min(from, insert.length);
  return { from: 0, to: text.length, insert, anchor, head: from === to ? anchor : anchor + search.length };
}
export function applySourceAction(view: EditorView, action: EditorAction): void {
  const { from, to } = view.state.selection.main;
  const edit = sourceEdit(view.state.doc.toString(), from, to, action);
  view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, selection: EditorSelection.range(edit.anchor, edit.head), scrollIntoView: true, userEvent: 'input' });
  view.focus();
}

export function pasteSourceLink(event: ClipboardEvent, view: EditorView): boolean {
  const { main, ranges } = view.state.selection;
  if (main.empty || ranges.length !== 1) return false;
  const href = pastedHref(event.clipboardData);
  if (!href) return false;
  const { from, to } = main;
  const label = view.state.sliceDoc(from, to);
  if (!label.trim() || /[\n\[\]]/.test(label)) return false;
  const path = pathAt(parse(view.state.doc.toString()), from);
  if (path.some((node) => ['code', 'inlineCode', 'link', 'linkReference', 'image'].includes(node.type))) return false;
  const escaped = href.replace(/[<>]/g, encodeURIComponent);
  const destination = /[()]/.test(escaped) ? `<${escaped}>` : escaped;
  view.dispatch({
    changes: { from, to, insert: `[${label}](${destination})` },
    selection: EditorSelection.range(from + 1, to + 1),
    userEvent: 'input.paste',
  });
  return true;
}
