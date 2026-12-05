import type { ElementNode, LexicalNode } from 'lexical';
import { addExportVisitor$, addImportVisitor$, addMdastExtension$, addToMarkdownExtension$, realmPlugin } from '@mdxeditor/editor';
import { $createListItemNode, $createListNode, $isListItemNode, $isListNode } from '@lexical/list';
import type { ListNode } from '@lexical/list';
import type { LexicalExportVisitor, MdastImportVisitor } from '@mdxeditor/editor';
import { defaultHandlers } from 'mdast-util-to-markdown';
import { gfmTaskListItemToMarkdown } from 'mdast-util-gfm-task-list-item';
import type { Join, Options } from 'mdast-util-to-markdown';
import type { List, Root, Nodes } from 'mdast';

/** GFM's stock serializer drops checked state if the first child is a heading/code/quote.
 * A separate checkbox line keeps the block structure; restore that marker on import. */
export function restoreBlockTaskItems(root: Root): void {
  function visit(node: Nodes): void {
    if (node.type === 'listItem') {
      const first = node.children[0];
      if (first?.type === 'paragraph' && first.children.length === 1 && first.children[0].type === 'text') {
        const match = /^\[([ xX])\]$/.exec(first.children[0].value);
        if (match && node.checked == null) {
          node.checked = match[1].toLowerCase() === 'x';
          node.children.shift();
        }
      }
    }
    if ('children' in node) for (const child of node.children) visit(child);
  }
  visit(root);
}
const gfmHandler = gfmTaskListItemToMarkdown().handlers!.listItem!;
export const blockTaskMarkdown: Options = {
  handlers: {
    listItem(node, parent, state, info) {
      const head = node.children[0];
      if (typeof node.checked !== 'boolean' || (head?.type === 'paragraph' && head.children.length)) {
        return gfmHandler(node, parent, state, info);
      }
      const marker = 'MDXEDITOR_TASK_MARKER';
      const children = head?.type === 'paragraph' ? node.children.slice(1) : node.children;
      const value = defaultHandlers.listItem({ ...node, checked: null, children: [
        { type: 'paragraph', children: [{ type: 'text', value: marker }] }, ...children,
      ] }, parent, state, info);
      return value.replace(marker, node.checked ? '[x]' : '[ ]');
    },
  },
};

/**
 * Между соседними блоками верхнего уровня `toMarkdown` по умолчанию вставляет
 * пустую строку (`\n\n`), поэтому компактная разметка вроде `# Заголовок\nТекст`
 * при переключении в исходный режим превращалась в `# Заголовок\n\nТекст`.
 * Убираем эти пустые строки, но оставляем там, где без них блоки сольются в один
 * при обратном импорте: текст после текста (lazy continuation), `---` после
 * абзаца (setext-заголовок), два соседних списка или цитаты.
 */
const compactBlockJoin: Join = (left, right, parent) => {
  if (parent?.type !== 'root') return undefined;
  if ((left.type === 'paragraph' || left.type === 'blockquote' || left.type === 'list') && right.type === 'paragraph') return undefined;
  if (left.type === 'paragraph' && right.type === 'thematicBreak') return undefined;
  if (left.type === right.type && (left.type === 'list' || left.type === 'blockquote')) return undefined;
  return 0;
};
export const markdownJoinExtension: Options = { join: [compactBlockJoin] };
// MDXEditor's insertMarkdown import point also implements append without being an ElementNode.
function canAppend(node: LexicalNode): node is LexicalNode & Pick<ElementNode, 'append'> {
  return 'append' in node && typeof node.append === 'function';
}
const listImportVisitor: MdastImportVisitor<List> = {
  priority: 50,
  testNode: 'list',
  visitNode({ mdastNode, lexicalParent, actions }) {
    const kind = mdastNode.children.some((item) => typeof item.checked === 'boolean') ? 'check' : mdastNode.ordered ? 'number' : 'bullet';
    const list = $createListNode(kind, mdastNode.start ?? 1);
    if ($isListItemNode(lexicalParent)) {
      lexicalParent.insertAfter($createListItemNode().append(list));
    } else if (canAppend(lexicalParent)) {
      lexicalParent.append(list);
    }
    actions.visitChildren(mdastNode, list);
  },
};
const listExportVisitor: LexicalExportVisitor<ListNode, List> = {
  priority: 50,
  testLexicalNode: $isListNode,
  visitLexicalNode: ({ lexicalNode, actions }) => actions.addAndStepInto('list', {
    ordered: lexicalNode.getListType() === 'number',
    start: lexicalNode.getListType() === 'number' ? lexicalNode.getStart() : undefined,
    spread: false,
  }),
};
export const markdownCompatibilityPlugin = realmPlugin({
  init(realm) {
    realm.pubIn({
      [addImportVisitor$]: listImportVisitor,
      [addExportVisitor$]: listExportVisitor,
      [addMdastExtension$]: { transforms: [restoreBlockTaskItems] },
      [addToMarkdownExtension$]: [blockTaskMarkdown, markdownJoinExtension],
    });
  },
});
