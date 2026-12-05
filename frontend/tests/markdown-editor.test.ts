import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditor, $createParagraphNode, $createTextNode, $getRoot, $getSelection, $isRangeSelection } from 'lexical';
import { HeadingNode, QuoteNode, $createHeadingNode, $createQuoteNode } from '@lexical/rich-text';
import { ListNode, ListItemNode, $createListNode, $createListItemNode, $isListItemNode, $isListNode } from '@lexical/list';
import { LinkNode, $createLinkNode } from '@lexical/link';
import { FormattedCodeNode, $createFormattedCodeNode } from '../src/components/MarkdownEditor/FormattedCodeNode';
import { $runAction, $toolState, $insertEditorParagraph, $removeEmptyCodeBlock, actionForKey } from '../src/components/MarkdownEditor/editorCommands';
import { sourceEdit } from '../src/components/MarkdownEditor/sourceCommands';
import type { ElementNode, TextNode } from 'lexical';

function scenario(run: (text: TextNode, paragraph: ElementNode) => void) {
  const editor = createEditor({ namespace: 'regression', nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, FormattedCodeNode], onError: (error) => { throw error; } });
  editor.update(() => {
    const text = $createTextNode('Example');
    const paragraph = $createParagraphNode().append(text);
    $getRoot().append(paragraph);
    text.select(3, 3);
    run(text, paragraph);
  }, { discrete: true });
}

test('quote → code → todo → heading → combined styles → link preserves every container', () => scenario((text) => {
  $runAction('quote'); $runAction('code'); $runAction('check'); $runAction('h1');
  for (const format of ['bold', 'italic', 'strikethrough'] as const) $runAction(format);
  assert.deepEqual($toolState(), { block: 'h1', list: 'check', quote: true, code: true, format: 7 });
  const link = $createLinkNode('https://example.com');
  text.replace(link); link.append(text); text.select(3, 3);
  assert.equal($getRoot().getFirstChild()?.getType(), 'quote');
  assert.equal(link.getParent()?.getType(), 'heading');
  assert.equal(link.getParent()?.getParent()?.getType(), 'listitem');
  assert.equal(link.getParent()?.getParent()?.getParent()?.getParent()?.getType(), 'formatted-code');
  assert.equal($getRoot().getTextContent(), 'Example');
}));

test('individual toggles preserve the rest of a complex block and caret', () => scenario((text) => {
  for (const action of ['quote', 'code', 'check', 'h1', 'bold', 'italic', 'strikethrough'] as const) $runAction(action);
  $runAction('bold'); assert.equal(text.hasFormat('bold'), false); assert.equal(text.hasFormat('italic'), true);
  $runAction('h1'); assert.equal($toolState().block, 'paragraph'); assert.equal($toolState().list, 'check');
  $runAction('check'); assert.equal($toolState().list, ''); assert.equal($toolState().code, true);
  $runAction('code'); assert.equal($toolState().code, false); assert.equal($toolState().quote, true);
  $runAction('quote'); assert.equal($toolState().quote, false);
  assert.equal($getRoot().getTextContent(), 'Example');
  const selection = $getSelection(); assert.ok($isRangeSelection(selection)); assert.ok(selection.isCollapsed());
  assert.equal(selection.anchor.offset, 3);
}));

test('heading survives adding and removing each list kind, inside a quote', () => {
  for (const kind of ['bullet', 'number', 'check'] as const) scenario(() => {
    $runAction('h2'); $runAction('quote'); $runAction(kind);
    assert.equal($toolState().block, 'h2'); assert.equal($toolState().list, kind);
    $runAction(kind); assert.equal($toolState().block, 'h2'); assert.equal($toolState().quote, true);
  });
});

test('list type switches retain heading, marks and other list items', () => scenario((text, paragraph) => {
  const list = $createListNode('bullet'); paragraph.replace(list);
  const first = $createListItemNode().append($createHeadingNode('h1').append(text));
  const second = $createListItemNode().append($createTextNode('second'));
  list.append(first, second); text.select(2, 2);
  $runAction('check'); assert.equal(list.getListType(), 'check'); assert.equal(first.getFirstChild()?.getType(), 'heading');
  $runAction('check'); assert.equal($getRoot().getChildrenSize(), 2); assert.equal($getRoot().getFirstChild()?.getType(), 'heading');
  assert.equal($getRoot().getLastChild()?.getTextContent(), 'second');
}));

test('formatting collapsed caret affects this block and restores selection', () => scenario((text) => {
  $runAction('bold'); assert.equal(text.hasFormat('bold'), true);
  const selection = $getSelection(); assert.ok($isRangeSelection(selection)); assert.equal(selection.anchor.offset, 3); assert.ok(selection.isCollapsed());
}));

test('formatting an explicit range leaves unselected text unchanged', () => scenario((text) => {
  text.select(1, 4); $runAction('italic');
  const children = $getRoot().getFirstChild<ElementNode>()!.getChildren<TextNode>();
  assert.equal(children[0].hasFormat('italic'), false); assert.equal(children[1].getTextContent(), 'xam'); assert.equal(children[1].hasFormat('italic'), true);
}));

test('Enter exits heading, quote, rich code and inline styles; keeps trailing content', () => scenario((text) => {
  $runAction('quote'); $runAction('code'); $runAction('h1'); $runAction('bold');
  text.select(3, 3); $insertEditorParagraph();
  const roots = $getRoot().getChildren();
  assert.equal(roots[0].getTextContent(), 'Exa');
  assert.equal(roots[1].getType(), 'paragraph'); assert.equal(roots[1].getTextContent(), 'mple');
  assert.deepEqual($toolState(), { block: 'paragraph', list: '', code: false, quote: false, format: 0 });
}));

test('Backspace removes an empty code block and leaves a usable paragraph between its siblings', () => scenario((text, paragraph) => {
  paragraph.insertBefore($createParagraphNode().append($createTextNode('before')));
  paragraph.insertAfter($createParagraphNode().append($createTextNode('after')));
  text.remove(); paragraph.select(); $runAction('code');
  assert.equal($removeEmptyCodeBlock(), true);
  assert.deepEqual($getRoot().getChildren().map((node) => node.getType()), ['paragraph', 'paragraph', 'paragraph']);
  const selection = $getSelection(); assert.ok($isRangeSelection(selection));
  selection.insertText('plain');
  assert.deepEqual($getRoot().getChildren().map((node) => node.getTextContent()), ['before', 'plain', 'after']);
  assert.equal($toolState().code, false);
}));

test('Backspace removes only the empty code container inside a quote', () => scenario((text, paragraph) => {
  text.remove(); paragraph.select(); $runAction('quote'); $runAction('code');
  assert.equal($removeEmptyCodeBlock(), true);
  assert.equal($getRoot().getFirstChild()?.getType(), 'quote');
  assert.equal($getRoot().getFirstChild<ElementNode>()?.getFirstChild()?.getType(), 'paragraph');
  assert.equal($toolState().code, false); assert.equal($toolState().quote, true);
}));

test('empty-code Backspace handler leaves text, whitespace, ranges and ordinary paragraphs to native deletion', () => {
  scenario((text) => {
    $runAction('code'); text.select(0, 0);
    assert.equal($removeEmptyCodeBlock(), false);
    text.setTextContent(' '); text.selectEnd();
    assert.equal($removeEmptyCodeBlock(), false);
    text.select(0, 1);
    assert.equal($removeEmptyCodeBlock(), false);
    assert.equal($getRoot().getFirstChild()?.getType(), 'formatted-code');
    assert.equal($getRoot().getTextContent(), ' ');
  });
  scenario((text, paragraph) => {
    text.remove(); paragraph.select();
    assert.equal($removeEmptyCodeBlock(), false);
    assert.equal($getRoot().getFirstChild()?.getType(), 'paragraph');
  });
});

test('Enter on todo heading creates an unchecked plain item, second Enter exits list', () => scenario((text) => {
  $runAction('quote'); $runAction('code'); $runAction('check'); $runAction('h1'); $runAction('bold');
  text.selectEnd(); $insertEditorParagraph();
  let selection = $getSelection(); assert.ok($isRangeSelection(selection));
  let item = selection.anchor.getNode(); assert.ok($isListItemNode(item));
  assert.equal(item.getChecked(), false); assert.equal(item.getTextContent(), '');
  assert.equal($toolState().block, 'paragraph'); assert.equal($toolState().format, 0);
  $insertEditorParagraph();
  assert.equal($getRoot().getLastChild()?.getType(), 'paragraph');
  assert.equal($toolState().list, ''); assert.equal($toolState().quote, false); assert.equal($toolState().code, false);
}));

test('Enter in middle of list retains following items when leaving an empty item', () => scenario((text, paragraph) => {
  const quote = $createQuoteNode(); paragraph.replace(quote);
  const code = $createFormattedCodeNode(); quote.append(code);
  const list = $createListNode('bullet'); code.append(list);
  const first = $createListItemNode().append(text); const empty = $createListItemNode();
  const last = $createListItemNode().append($createTextNode('last'));
  list.append(first, empty, last); empty.select(); $insertEditorParagraph();
  assert.equal($getRoot().getTextContent().includes('last'), true);
  assert.equal($getRoot().getChildrenSize(), 3);
  assert.ok($isListNode(code.getFirstChild()));
}));

test('physical key codes work for both command modifiers and match toolbar toggles', () => {
  for (const modifier of ['ctrlKey', 'metaKey'] as const) {
    const base = { code: 'KeyB', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, [modifier]: true };
    assert.equal(actionForKey(base), 'bold');
    assert.equal(actionForKey({ ...base, altKey: true, code: 'Digit1' }), 'h1');
    assert.equal(actionForKey({ ...base, shiftKey: true, code: 'Digit9' }), 'check');
    assert.equal(actionForKey({ ...base, code: 'KeyK' }), 'link');
  }
});

test('source commands preserve quote/list prefixes when changing heading or style', () => {
  const text = '> * [ ]\n>   ## Example';
  let edit = sourceEdit(text, text.length, text.length, 'h1'); assert.equal(edit.insert, '> * [ ]\n>   # Example');
  edit = sourceEdit(text, text.length, text.length, 'bold'); assert.equal(edit.insert, '**Example**');
  edit = sourceEdit('**Example**', 2, 9, 'bold'); assert.equal(edit.insert, 'Example');
  edit = sourceEdit('Example', 0, 7, 'link'); assert.equal(edit.insert, '[Example](https://)');
});

import { toMarkdown } from 'mdast-util-to-markdown';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmTaskListItem } from 'micromark-extension-gfm-task-list-item';
import { gfmTaskListItemFromMarkdown, gfmTaskListItemToMarkdown } from 'mdast-util-gfm-task-list-item';
import { blockTaskMarkdown, restoreBlockTaskItems, markdownJoinExtension } from '../src/components/MarkdownEditor/markdownCompatibility';
import type { Root, List } from 'mdast';

test('checked/unchecked headings and empty todos survive Markdown export/import', () => {
  for (const checked of [false, true]) for (const heading of [false, true]) {
    const root: Root = { type: 'root', children: [{ type: 'list', ordered: false, spread: false, children: [
      { type: 'listItem', checked, spread: false, children: heading ? [{ type: 'heading', depth: 1, children: [{ type: 'text', value: 'Heading' }] }] : [] },
    ] }] };
    const text = toMarkdown(root, { extensions: [gfmTaskListItemToMarkdown(), blockTaskMarkdown] });
    const parsed = fromMarkdown(text, { extensions: [gfmTaskListItem()], mdastExtensions: [gfmTaskListItemFromMarkdown(), { transforms: [restoreBlockTaskItems] }] });
    const item = (parsed.children[0] as List).children[0];
    assert.equal(item.checked, checked); assert.equal(item.children[0]?.type, heading ? 'heading' : undefined);
  }
});

test('switching to source mode does not insert blank lines between top-level blocks', () => {
  for (const src of ['# Title\nSome text\n- item one\n- item two', '# h\npara\n* list', 'para\n* item', 'para\n```\ncode\n```']) {
    const parsed = fromMarkdown(src, { extensions: [gfmTaskListItem()], mdastExtensions: [gfmTaskListItemFromMarkdown()] });
    const out = toMarkdown(parsed, { extensions: [gfmTaskListItemToMarkdown(), blockTaskMarkdown, markdownJoinExtension] });
    assert.equal(out.includes('\n\n'), false, out);
    const round = fromMarkdown(out, { extensions: [gfmTaskListItem()], mdastExtensions: [gfmTaskListItemFromMarkdown()] });
    assert.deepEqual(round.children.map((node) => node.type), parsed.children.map((node) => node.type));
  }
});

test('joining bottom blocks keeps a blank line where a single newline would merge them', () => {
  const needsBlank = [
    'para one\npara two',
    'para one\n---',
    '* item\npara',
    '> q\npara',
    '* a\n* b\n\n* c\n* d',
  ];
  for (const src of needsBlank) {
    const parsed = fromMarkdown(src, { extensions: [gfmTaskListItem()], mdastExtensions: [gfmTaskListItemFromMarkdown()] });
    const out = toMarkdown(parsed, { extensions: [gfmTaskListItemToMarkdown(), blockTaskMarkdown, markdownJoinExtension] });
    const round = fromMarkdown(out, { extensions: [gfmTaskListItem()], mdastExtensions: [gfmTaskListItemFromMarkdown()] });
    assert.deepEqual(round.children.map((node) => node.type), parsed.children.map((node) => node.type), out);
  }
});

import { sourceToolState } from '../src/components/MarkdownEditor/sourceCommands';
import { isValidHref } from '../src/components/MarkdownEditor/links';

test('all structural source tools toggle without losing nested data', () => {
  let source = '> :::code\n> * [ ]\n>   # ***~~Example~~***\n> :::';
  for (const action of ['h1', 'check', 'code', 'quote'] as const) {
    const offset = source.indexOf('Example');
    source = sourceEdit(source, offset, offset, action).insert;
    assert.ok(source.includes('Example'));
  }
  assert.equal(source, '***~~Example~~***');
});

test('source order is independent of command order', () => {
  let source = '# Example';
  for (const action of ['check', 'code', 'quote'] as const) {
    const offset = source.indexOf('Example');
    source = sourceEdit(source, offset, offset, action).insert;
  }
  assert.equal(source, '> :::code\n> * [ ]\n>   # Example\n> :::');
  assert.deepEqual(sourceToolState(source, source.indexOf('Example') + 2), { block: 'h1', list: 'check', code: true, quote: true, format: 0 });
});

test('creating nested blocks in an empty todo leaves caret inside the heading', () => scenario((text) => {
  text.remove();
  $getRoot().getFirstChild<ElementNode>()!.select();
  for (const action of ['quote', 'code', 'check', 'h1'] as const) $runAction(action);
  assert.equal($toolState().block, 'h1');
  const selection = $getSelection(); assert.ok($isRangeSelection(selection));
  selection.insertText('Heading');
  assert.equal($getRoot().getTextContent(), 'Heading');
  assert.equal($toolState().block, 'h1');
}));

test('Enter in a link leaves linked suffix intact and new typing outside the link', () => scenario((text) => {
  const link = $createLinkNode('https://example.com'); text.replace(link); link.append(text); text.select(3, 3);
  $insertEditorParagraph();
  const selection = $getSelection(); assert.ok($isRangeSelection(selection));
  selection.insertText('plain');
  const paragraph = $getRoot().getChildren<ElementNode>()[1];
  assert.equal(paragraph.getFirstChild()?.getType(), 'text');
  assert.equal(paragraph.getFirstChild()?.getTextContent(), 'plain');
  assert.equal(paragraph.getLastChild()?.getType(), 'link');
  assert.equal(paragraph.getLastChild()?.getTextContent(), 'mple');
}));

test('navigation accepts supported links and rejects executable schemes and control characters', () => {
  for (const href of ['https://example.com', 'http://example.com', 'mailto:editor@example.com', '/tasks/1', '#heading']) assert.equal(isValidHref(href), true);
  for (const href of ['javascript:alert(1)', 'data:text/html,test', 'java\nscript:alert(1)', 'https://example.com\u0000']) assert.equal(isValidHref(href), false);
});

test('source fenced code can be removed without parsing its literal Markdown content', () => {
  const source = '```\n# literal\n```';
  const edit = sourceEdit(source, source.indexOf('literal'), source.indexOf('literal'), 'code');
  assert.equal(edit.insert, '\\# literal');
  assert.equal(sourceToolState(source, source.indexOf('literal')).code, true);
});

test('source heading command applies to every selected paragraph', () => {
  const source = '> first\n>\n> second';
  assert.equal(sourceEdit(source, 0, source.length, 'h2').insert, '> ## first\n>\n> ## second');
});

test('source list command covers a multiline selection and can unwrap the whole selection', () => {
  const source = '> first\n>\n> second';
  const list = sourceEdit(source, 0, source.length, 'bullet').insert;
  assert.equal(list, '> * first\n> * second');
  assert.equal(sourceEdit(list, 0, list.length, 'bullet').insert, '> first\n>\n> second');
});

test('unwrapping the first numbered item preserves the following start number', () => scenario((text, paragraph) => {
  const list = $createListNode('number', 7); paragraph.replace(list);
  list.append($createListItemNode().append(text), $createListItemNode().append($createTextNode('next')));
  text.select(2, 2); $runAction('number');
  const remaining = $getRoot().getLastChild(); assert.ok($isListNode(remaining)); assert.equal(remaining.getStart(), 8);
}));

import { $indentListSelection } from '../src/components/MarkdownEditor/editorCommands';

test('Tab/Shift+Tab indent a heading list item from its end and preserve formatting', () => scenario((text, paragraph) => {
  const list = $createListNode('bullet'); paragraph.replace(list);
  const first = $createListItemNode().append($createTextNode('parent'));
  const item = $createListItemNode().append($createHeadingNode('h2').append(text));
  list.append(first, item); text.setFormat('bold'); text.selectEnd();
  assert.equal($indentListSelection(false), true); assert.equal(item.getIndent(), 1);
  assert.equal($toolState().block, 'h2'); assert.equal(text.hasFormat('bold'), true);
  assert.equal($indentListSelection(true), true); assert.equal(item.getIndent(), 0);
  assert.equal($toolState().block, 'h2'); assert.equal(text.getTextContent(), 'Example');
}));

import { normalizeHref } from '../src/components/MarkdownEditor/links';

test('bare website addresses resolve to HTTPS and www without changing the entered text', () => {
  for (const address of ['google.com', 'www.google.com', '  google.com  ']) {
    assert.equal(isValidHref(address), true);
    assert.equal(normalizeHref(address), 'https://www.google.com');
  }
  assert.equal(normalizeHref('google.com/search?q=editor#results'), 'https://www.google.com/search?q=editor#results');
  assert.equal(normalizeHref('bbc.co.uk'), 'https://www.bbc.co.uk');
});

test('URL normalization preserves explicit protocols, subdomains and local links', () => {
  for (const address of ['https://google.com', 'http://google.com/path', 'mailto:editor@example.com', '/tasks/1', '#heading']) assert.equal(normalizeHref(address), address);
  assert.equal(normalizeHref('docs.google.com/document/1'), 'https://docs.google.com/document/1');
  assert.equal(normalizeHref('//example.com/path'), 'https://example.com/path');
  assert.equal(normalizeHref('localhost:5173'), 'https://localhost:5173');
});

test('bare-domain support still rejects invalid addresses, credentials and unsafe schemes', () => {
  for (const address of ['not a website', 'javascript:alert(1)', 'javascript://example.com', 'data:text/html,test', 'ftp://example.com', 'https://', 'https://google.com\n', 'google.com@evil.com', 'https://example.com\\@evil.com']) assert.equal(normalizeHref(address), null);
});

import { gfmStrikethrough } from 'micromark-extension-gfm-strikethrough';
import { gfmStrikethroughFromMarkdown } from 'mdast-util-gfm-strikethrough';
import type { Nodes } from 'mdast';

function inlineCharacters(source: string) {
  const chars: { character: string; styles: string[] }[] = [];
  const visit = (node: Nodes, styles: string[] = []) => {
    if (['strong', 'emphasis', 'delete'].includes(node.type)) styles = [...styles, node.type];
    if (node.type === 'text') for (const character of node.value) chars.push({ character, styles });
    else if ('children' in node) node.children.forEach((child) => visit(child, styles));
  };
  visit(fromMarkdown(source, { extensions: [gfmStrikethrough()], mdastExtensions: [gfmStrikethroughFromMarkdown()] }));
  return chars;
}

for (const [action, marker, style] of [['bold', '**', 'strong'], ['italic', '*', 'emphasis'], ['strikethrough', '~~', 'delete']] as const) {
  test(`source ${action} removes only an explicitly selected substring`, () => {
    const source = `${marker}abcdef${marker}`;
    const edit = sourceEdit(source, marker.length + 1, marker.length + 3, action);
    const output = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
    const chars = inlineCharacters(output);
    assert.equal(chars.map(({ character }) => character).join(''), 'abcdef');
    assert.deepEqual(chars.map(({ styles }) => styles.includes(style)), [true, false, false, true, true, true]);
    assert.equal(output.slice(edit.anchor, edit.head), 'bc');
  });
}

test('partial source unformatting preserves nested italic and escaped characters', () => {
  const source = '**a*bcde*f\\*g&amp;h**';
  const from = source.indexOf('c'), to = source.indexOf('e');
  const edit = sourceEdit(source, from, to, 'bold');
  const output = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
  const chars = inlineCharacters(output);
  assert.equal(chars.map(({ character }) => character).join(''), 'abcdef*g&h');
  assert.deepEqual(chars.map(({ styles }) => styles.includes('strong')), [true, true, false, false, true, true, true, true, true, true]);
  assert.deepEqual(chars.map(({ styles }) => styles.includes('emphasis')), [false, true, true, true, true, false, false, false, false, false]);
});

test('partial unformatting maps selection after entities and escapes to decoded text', () => {
  const source = '**a&amp;b\\*cdef**';
  const edit = sourceEdit(source, source.indexOf('c'), source.indexOf('e'), 'bold');
  const output = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
  const chars = inlineCharacters(output);
  assert.equal(chars.map(({ character }) => character).join(''), 'a&b*cdef');
  assert.deepEqual(chars.map(({ styles }) => styles.includes('strong')), [true, true, true, true, false, false, true, true]);
});

for (const action of ['bold', 'italic'] as const) {
  test(`partial ${action} removal preserves the other mark in a nested source span`, () => {
    const source = '***abcdef***';
    const edit = sourceEdit(source, source.indexOf('c'), source.indexOf('d'), action);
    const output = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
    const chars = inlineCharacters(output);
    assert.equal(chars.map(({ character }) => character).join(''), 'abcdef');
    const removed = action === 'bold' ? 'strong' : 'emphasis';
    const kept = action === 'bold' ? 'emphasis' : 'strong';
    assert.deepEqual(chars.map(({ styles }) => styles.includes(removed)), [true, true, false, true, true, true]);
    assert.ok(chars.every(({ styles }) => styles.includes(kept)));
  });
}

test('source selection inside an escape/entity does not duplicate its decoded character', () => {
  const source = '**a&amp;b**';
  const edit = sourceEdit(source, source.indexOf('m'), source.indexOf('p'), 'bold');
  const output = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
  const chars = inlineCharacters(output);
  assert.equal(chars.map(({ character }) => character).join(''), 'a&b');
  assert.deepEqual(chars.map(({ styles }) => styles.includes('strong')), [true, false, true]);
});
