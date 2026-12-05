import {
  $addUpdateTag, $createParagraphNode, $createTextNode, $getNodeByKey, $getSelection, $isElementNode, $isParagraphNode,
  $isRangeSelection, $isRootNode, $isTextNode, $setSelection, HISTORY_PUSH_TAG,
} from 'lexical';
import type { ElementNode, LexicalNode, RangeSelection, TextFormatType } from 'lexical';
import { $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode } from '@lexical/rich-text';
import { $createListItemNode, $createListNode, $isListItemNode, $isListNode } from '@lexical/list';
import { $isLinkNode } from '@lexical/link';
import type { ListItemNode, ListType } from '@lexical/list';
import { $createFormattedCodeNode, $isFormattedCodeNode } from './FormattedCodeNode';

export type BlockKind = 'paragraph' | 'h1' | 'h2' | 'h3';
export type EditorAction = BlockKind | ListType | 'quote' | 'code' | 'bold' | 'italic' | 'strikethrough' | 'link';
export interface ToolState { block: string; list: string; quote: boolean; code: boolean; format: number }
export const EMPTY_TOOLS: ToolState = { block: 'paragraph', list: '', quote: false, code: false, format: 0 };

export function $ancestor<T extends LexicalNode>(node: LexicalNode | null, test: (n: LexicalNode) => n is T): T | null {
  while (node) {
    if (test(node)) return node;
    node = node.getParent();
  }
  return null;
}
export function $textBlock(node: LexicalNode): ElementNode | null {
  return $ancestor(node, (n): n is ElementNode => $isParagraphNode(n) || $isHeadingNode(n) || $isListItemNode(n));
}
export function $toolState(): ToolState {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return EMPTY_TOOLS;
  const node = selection.anchor.getNode();
  const block = $textBlock(node);
  return {
    block: $isHeadingNode(block) ? block.getTag() : 'paragraph',
    list: $ancestor(node, $isListNode)?.getListType() ?? '',
    quote: !!$ancestor(node, $isQuoteNode),
    code: !!$ancestor(node, $isFormattedCodeNode),
    format: selection.format,
  };
}
function $selectedBlocks(selection: RangeSelection): ElementNode[] {
  const blocks = new Map<string, ElementNode>();
  for (const node of [selection.anchor.getNode(), ...selection.getNodes(), selection.focus.getNode()]) {
    const block = $textBlock(node);
    if (block) blocks.set(block.getKey(), block);
  }
  return [...blocks.values()].filter((block, _, all) => !all.some((other) => other !== block && block.isParentOf(other)));
}
function $unwrap(container: ElementNode): void {
  for (const child of container.getChildren()) container.insertBefore(child);
  container.remove();
}
function $toggleContainer(kind: 'quote' | 'code', selection: RangeSelection): void {
  const test = (node: LexicalNode): node is ElementNode => kind === 'quote' ? $isQuoteNode(node) : $isFormattedCodeNode(node);
  const existing = $ancestor(selection.anchor.getNode(), test);
  if (existing) { $unwrap(existing); return; }
  // Quote is outermost, code is inside a quote and outside lists. Never move inline nodes.
  const blocks = new Map<string, LexicalNode>();
  for (let block of $selectedBlocks(selection)) {
    let parent = block.getParent();
    while (parent && !$isRootNode(parent) && !(kind === 'code' && $isQuoteNode(parent))) {
      block = parent;
      parent = block.getParent();
    }
    blocks.set(block.getKey(), block);
  }
  const nodes = [...blocks.values()];
  if (!nodes.length) return;
  const container = kind === 'quote' ? $createQuoteNode() : $createFormattedCodeNode();
  nodes[0].insertBefore(container);
  container.append(...nodes);
}
function $setBlock(kind: BlockKind, selection: RangeSelection): void {
  const active = $toolState().block === kind;
  const target = active ? 'paragraph' : kind;
  for (const block of $selectedBlocks(selection)) {
    if ($isListItemNode(block)) {
      if (target !== 'paragraph') {
        const heading = $createHeadingNode(target);
        const inline = block.getChildren().filter((child) => !$isElementNode(child) || child.isInline());
        block.splice(0, 0, [heading]);
        heading.append(...inline);
        if (!inline.length) heading.select();
      }
    } else if (target === 'paragraph' && $isListItemNode(block.getParent())) {
      $unwrap(block);
    } else {
      const replacement = target === 'paragraph' ? $createParagraphNode() : $createHeadingNode(target);
      replacement.append(...block.getChildren());
      block.replace(replacement);
    }
  }
}
function $unwrapListItem(item: ListItemNode): void {
  // ListItem.replace splits a list around this item, preserving preceding/following items.
  const children = item.getChildren();
  const list = item.getParent();
  const nextStart = $isListNode(list) ? list.getStart() + item.getIndexWithinParent() + 1 : 1;
  const paragraph = $createParagraphNode();
  item.replace(paragraph);
  const following = paragraph.getNextSibling();
  if ($isListNode(following) && following.getListType() === 'number') following.setStart(nextStart);
  let inline: LexicalNode[] = [];
  const flush = () => {
    if (inline.length) { paragraph.insertBefore($createParagraphNode().append(...inline)); inline = []; }
  };
  for (const child of children) {
    if ($isElementNode(child) && !child.isInline()) { flush(); paragraph.insertBefore(child); }
    else inline.push(child);
  }
  flush();
  if (children.length) paragraph.remove();
  else paragraph.select();
}
function $toggleList(kind: ListType, selection: RangeSelection): void {
  const blocks = $selectedBlocks(selection);
  const active = $toolState().list === kind;
  const processed = new Set<string>();
  for (const block of blocks) {
    const item = $ancestor(block, $isListItemNode);
    if (item) {
      if (active) {
        if (!processed.has(item.getKey())) { processed.add(item.getKey()); $unwrapListItem(item); }
      } else {
        const list = item.getParent();
        if ($isListNode(list) && !processed.has(list.getKey())) {
          processed.add(list.getKey());
          list.setListType(kind);
          for (const child of list.getChildren()) if ($isListItemNode(child)) child.setChecked(kind === 'check' ? false : undefined);
        }
      }
    } else {
      const list = $createListNode(kind);
      const newItem = $createListItemNode(kind === 'check' ? false : undefined);
      block.insertBefore(list);
      list.append(newItem);
      // Paragraphs merge into the item; headings and containers retain their identity.
      newItem.append(block);
      if (newItem.isEmpty()) newItem.select();
    }
  }
}
function $formatText(format: TextFormatType, selection: RangeSelection): void {
  const saved = selection.clone();
  if (selection.isCollapsed()) {
    const block = $textBlock(selection.anchor.getNode());
    if (block && !block.isEmpty()) {
      const inline = block.getChildren().filter((node) => !$isElementNode(node) || node.isInline());
      const first = inline[0];
      const last = inline[inline.length - 1];
      if (first && last) {
        const start = $isElementNode(first) ? first.getFirstDescendant() ?? first : first;
        const end = $isElementNode(last) ? last.getLastDescendant() ?? last : last;
        selection.anchor.set(start.getKey(), 0, $isTextNode(start) ? 'text' : 'element');
        selection.focus.set(end.getKey(), $isTextNode(end) ? end.getTextContentSize() : 0, $isTextNode(end) ? 'text' : 'element');
      }
    }
    selection.formatText(format);
    saved.format = selection.format;
    $setSelection(saved);
  } else selection.formatText(format);
}
/** Runs inside one Lexical update; toolbar and keyboard share this exact path. */
export function $runAction(action: Exclude<EditorAction, 'link'>): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  const saved = selection.clone();
  if (action === 'quote' || action === 'code') $toggleContainer(action, selection);
  else if (action === 'bullet' || action === 'number' || action === 'check') $toggleList(action, selection);
  else if (action === 'bold' || action === 'italic' || action === 'strikethrough') $formatText(action, selection);
  else $setBlock(action, selection);
  const anchor = $getNodeByKey(saved.anchor.key);
  const movedIntoHeading = $isListItemNode(anchor) && anchor.getChildren().some($isHeadingNode);
  if (!['bold', 'italic', 'strikethrough'].includes(action) && !movedIntoHeading &&
      anchor?.isAttached() && $getNodeByKey(saved.focus.key)?.isAttached()) {
    $setSelection(saved);
  }
}
function $clearTypingFormat(): void {
  const selection = $getSelection();
  if ($isRangeSelection(selection)) {
    selection.setFormat(0);
    selection.setStyle('');
    const block = $textBlock(selection.anchor.getNode());
    block?.setTextFormat(0).setTextStyle('');
    const link = $ancestor(selection.anchor.getNode(), $isLinkNode);
    if (link) {
      const text = $createTextNode('');
      link.insertBefore(text);
      text.select();
    }
  }
}
export function $exitContainers(paragraph: ElementNode): void {
  // Split each enclosing container after the new paragraph so trailing content stays formatted.
  let parent = paragraph.getParent();
  while (parent && !$isRootNode(parent)) {
    const tail = paragraph.getNextSiblings();
    parent.insertAfter(paragraph);
    if (tail.length) {
      const clone = $isQuoteNode(parent) ? $createQuoteNode() : $isFormattedCodeNode(parent) ? $createFormattedCodeNode() : $isListNode(parent) ? $createListNode(parent.getListType(), parent.getStart() + (tail[0]?.getIndexWithinParent() ?? 0)) : null;
      if (clone) { paragraph.insertAfter(clone); clone.append(...tail); }
    }
    if (parent.isEmpty()) parent.remove();
    parent = paragraph.getParent();
  }
}
/** Empty code becomes a paragraph in place; keep surrounding containers and siblings. */
export function $removeEmptyCodeBlock(): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
  const code = $ancestor(selection.anchor.getNode(), $isFormattedCodeNode);
  const onlyEmptyBlocks = (node: LexicalNode): boolean => $isTextNode(node)
    ? node.getTextContentSize() === 0
    : $isElementNode(node) && node.getChildren().every(onlyEmptyBlocks);
  if (!code || code.getTextContentSize() !== 0 || !onlyEmptyBlocks(code)) return false;
  const paragraph = $createParagraphNode();
  code.replace(paragraph);
  paragraph.select();
  $addUpdateTag(HISTORY_PUSH_TAG);
  return true;
}
export function $insertEditorParagraph(): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return false;
  if (!selection.isCollapsed()) selection.removeText();
  const item = $ancestor(selection.anchor.getNode(), $isListItemNode);
  if (item) {
    if (!item.getTextContent().trim() && !item.getChildren().some($isListNode)) {
      const paragraph = $createParagraphNode();
      item.replace(paragraph);
      $exitContainers(paragraph);
      paragraph.select();
    } else {
      selection.insertParagraph();
      const nextSelection = $getSelection();
      if ($isRangeSelection(nextSelection)) {
        const nextBlock = $textBlock(nextSelection.anchor.getNode());
        const nextItem = $ancestor(nextSelection.anchor.getNode(), $isListItemNode);
        if (nextItem?.is(item) && nextBlock && !nextBlock.is(item)) {
          const newItem = $createListItemNode(item.getChecked() === undefined ? undefined : false);
          item.insertAfter(newItem);
          const tail = nextBlock.getNextSiblings();
          newItem.append(...nextBlock.getChildren(), ...tail);
          nextBlock.remove();
          newItem.selectStart();
        } else if (nextItem) nextItem.setChecked(item.getChecked() === undefined ? undefined : false);
      }
    }
  } else {
    selection.insertParagraph();
    const next = $getSelection();
    if ($isRangeSelection(next)) {
      let paragraph = $textBlock(next.anchor.getNode());
      if (paragraph && !$isParagraphNode(paragraph)) {
        const replacement = $createParagraphNode().append(...paragraph.getChildren());
        paragraph.replace(replacement);
        paragraph = replacement;
      }
      if (paragraph) $exitContainers(paragraph);
    }
  }
  $clearTypingFormat();
  return true;
}
/** Tab indents a list item from any caret position, including headings inside it. */
export function $indentListSelection(outdent: boolean): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return false;
  const items = new Map<string, ListItemNode>();
  for (const node of [selection.anchor.getNode(), ...selection.getNodes()]) {
    const item = $ancestor(node, $isListItemNode);
    if (item) items.set(item.getKey(), item);
  }
  if (!items.size) return false;
  const saved = selection.clone();
  for (const item of items.values()) {
    const depth = item.getIndent();
    if (outdent) item.setIndent(Math.max(0, depth - 1));
    else if (depth < 7 && item.getPreviousSibling()) {
      item.setIndent(depth + 1);
      const list = item.getParent();
      if ($isListNode(list) && list.getListType() === 'number' && list.getChildrenSize() === 1) list.setStart(1);
    }
  }
  if ($getNodeByKey(saved.anchor.key)?.isAttached() && $getNodeByKey(saved.focus.key)?.isAttached()) $setSelection(saved);
  return true;
}
/** Toolbar labels, displayed keycaps and actual matching share one command declaration. */
export const EDITOR_COMMANDS = [
  { action: 'h1', label: 'md.h1', code: 'Digit1', modifier: 'alt', group: 'blocks', keys: ['command', 'option', '1'] },
  { action: 'h2', label: 'md.h2', code: 'Digit2', modifier: 'alt', group: 'blocks', keys: ['command', 'option', '2'] },
  { action: 'h3', label: 'md.h3', code: 'Digit3', modifier: 'alt', group: 'blocks', keys: ['command', 'option', '3'] },
  { action: 'paragraph', label: 'md.text', code: 'Digit4', modifier: 'alt', group: 'blocks', keys: ['command', 'option', '4'] },
  { action: 'quote', label: 'md.quote', code: 'Digit8', modifier: 'alt', group: 'containers', keys: ['command', 'option', '8'] },
  { action: 'code', label: 'md.code', code: 'KeyE', modifier: '', group: 'containers', keys: ['command', 'e'] },
  { action: 'link', label: 'md.link', code: 'KeyK', modifier: '', group: 'containers', keys: ['command', 'k'] },
  { action: 'bullet', label: 'md.bullet', code: 'Digit7', modifier: 'shift', group: 'lists', keys: ['command', 'shift', '7'] },
  { action: 'number', label: 'md.number', code: 'Digit8', modifier: 'shift', group: 'lists', keys: ['command', 'shift', '8'] },
  { action: 'check', label: 'md.todo', code: 'Digit9', modifier: 'shift', group: 'lists', keys: ['command', 'shift', '9'] },
  { action: 'bold', label: 'md.bold', code: 'KeyB', modifier: '', group: 'formats', keys: ['command', 'b'] },
  { action: 'italic', label: 'md.italic', code: 'KeyI', modifier: '', group: 'formats', keys: ['command', 'i'] },
  { action: 'strikethrough', label: 'md.strikethrough', code: 'KeyX', modifier: 'shift', group: 'formats', keys: ['shift', 'command', 'x'] },
] as const;

export function actionForKey(event: Pick<KeyboardEvent, 'code' | 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey'>): EditorAction | null {
  if (!(event.metaKey || event.ctrlKey) || (event.altKey && event.shiftKey)) return null;
  // Preserve the existing paragraph alias in addition to the displayed shortcut.
  if (event.altKey && event.code === 'Digit0') return 'paragraph';
  const modifier = event.altKey ? 'alt' : event.shiftKey ? 'shift' : '';
  return EDITOR_COMMANDS.find((command) => command.code === event.code && command.modifier === modifier)?.action ?? null;
}
