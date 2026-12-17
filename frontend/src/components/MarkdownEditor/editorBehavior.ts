import { Cell, Signal } from '@mdxeditor/gurx';
import {
  createRootEditorSubscription$, editorWrapperElementRef$, openLinkEditDialog$, realmPlugin, viewMode$,
} from '@mdxeditor/editor';
import {
  $getNearestNodeFromDOMNode, $getNodeByKey, $getSelection, $isRangeSelection,
  $createParagraphNode, $createTextNode, COMMAND_PRIORITY_HIGH,
  $addUpdateTag, PASTE_COMMAND, DELETE_CHARACTER_COMMAND, HISTORY_PUSH_TAG, INSERT_PARAGRAPH_COMMAND, KEY_DOWN_COMMAND, KEY_TAB_COMMAND,
} from 'lexical';
import type { LexicalEditor } from 'lexical';
import { $isCodeBlockNode } from '@mdxeditor/editor';
import { $isLinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import { normalizeHref, pastedHref } from './links';
import { EditorView } from '@codemirror/view';
import { $exitContainers, $indentListSelection, $insertEditorParagraph, $removeEmptyCodeBlock, $runAction, $toolState, actionForKey, EMPTY_TOOLS } from './editorCommands';
import type { EditorAction } from './editorCommands';
import { applySourceAction, sourceToolState } from './sourceCommands';

export const editorTools$ = Cell({ ...EMPTY_TOOLS, literalCode: false });
export const editorAction$ = Signal<EditorAction>();
const editors = new WeakMap<HTMLElement, LexicalEditor>();
const sourceListeners = new WeakMap<HTMLElement, (view: EditorView) => void>();
export function syncSourceTools(view: EditorView): void {
  const owner = view.dom.closest<HTMLElement>('.md-editor');
  if (owner) sourceListeners.get(owner)?.(view);
}

function $literalNode(dom: HTMLElement) {
  const decorator = dom.closest<HTMLElement>('[data-lexical-decorator]');
  return decorator ? $getNearestNodeFromDOMNode(decorator) : null;
}
/** CodeMirror owns literal text; never send its toolbar actions to a stale Lexical selection. */
export function exitLiteralCode(view: EditorView): boolean {
  const owner = view.dom.closest<HTMLElement>('.md-editor');
  const editor = owner ? editors.get(owner) : null;
  if (!editor) return false;
  const { from, to } = view.state.selection.main;
  const before = view.state.doc.sliceString(0, from);
  const after = view.state.doc.sliceString(to);
  let paragraphKey: string | null = null;
  editor.update(() => {
    const node = $literalNode(view.dom);
    if (!$isCodeBlockNode(node)) return;
    node.setCode(before);
    const paragraph = $createParagraphNode();
    if (after) paragraph.append($createTextNode(after));
    node.insertAfter(paragraph);
    $exitContainers(paragraph);
    paragraphKey = paragraph.getKey();
    paragraph.selectStart();
  }, { tag: HISTORY_PUSH_TAG, onUpdate: () => {
    // CodeMirror completes its key event after this update; transfer DOM focus afterwards.
    setTimeout(() => {
      const root = editor.getRootElement();
      if (!root?.isConnected || !paragraphKey) return;
      root.focus({ preventScroll: true });
      editor.update(() => {
        const paragraph = $getNodeByKey(paragraphKey!);
        if (paragraph?.isAttached()) paragraph.selectStart();
      });
    }, 0);
  } });
  return true;
}
export const editorBehaviorPlugin = realmPlugin({
  init(realm) {
    let editor: LexicalEditor | null = null;
    let literalKey: string | null = null;
    realm.sub(editorAction$, (action) => {
      if (!editor) return;
      const owner = realm.getValue(editorWrapperElementRef$)?.current?.closest<HTMLElement>('.md-editor');
      if (realm.getValue(viewMode$) === 'source') {
        const dom = owner?.querySelector<HTMLElement>('.cm-sourceView .cm-editor');
        const view = dom ? EditorView.findFromDOM(dom) : null;
        if (view) applySourceAction(view, action);
        return;
      }
      if (literalKey) {
        if (action !== 'code') return;
        editor.update(() => {
          const node = $getNodeByKey(literalKey!);
          if (!$isCodeBlockNode(node)) return;
          const paragraph = $createParagraphNode().append($createTextNode(node.getCode()));
          node.replace(paragraph);
          paragraph.selectEnd();
          literalKey = null;
        }, { tag: HISTORY_PUSH_TAG });
      } else if (action === 'link') { realm.pub(openLinkEditDialog$, undefined); return; }
      else editor.update(() => $runAction(action), { tag: HISTORY_PUSH_TAG });
      editor.focus();
    });
    realm.pub(createRootEditorSubscription$, (rootEditor) => {
      editor = rootEditor;
      const sync = () => rootEditor.read(() => {
        for (const list of rootEditor.getRootElement()?.querySelectorAll<HTMLOListElement>('ol') ?? []) {
          list.style.counterReset = `md-item ${Math.max((Number(list.getAttribute('start')) || 1) - 1, 0)}`;
          for (const item of Array.from(list.children)) {
            if (!(item instanceof HTMLElement) || item.tagName !== 'LI') continue;
            const markers: string[] = [];
            let current: HTMLElement | null = item;
            while (current) {
              if (current.tagName === 'LI' && current.parentElement?.tagName === 'OL') markers.unshift(current.getAttribute('value') ?? '1');
              current = current.parentElement?.closest<HTMLElement>('li') ?? null;
            }
            item.style.setProperty('--md-list-marker-columns', String(markers.join('.').length + 1));
          }
        }
        for (const anchor of rootEditor.getRootElement()?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? []) {
          const node = $getNearestNodeFromDOMNode(anchor);
          const href = $isLinkNode(node) ? normalizeHref(node.getURL()) : null;
          if (href && anchor.getAttribute('href') !== href) anchor.setAttribute('href', href);
        }
        const selection = $getSelection();
        if ($isRangeSelection(selection)) {
          literalKey = null;
          realm.pub(editorTools$, { ...$toolState(), literalCode: false });
        }
      });
      const removeUpdate = rootEditor.registerUpdateListener(sync);
      const removePaste = rootEditor.registerCommand(PASTE_COMMAND, (event) => {
        if (!(event instanceof ClipboardEvent) || event.defaultPrevented || literalKey) return false;
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || selection.isCollapsed() || !selection.getTextContent().trim()) return false;
        const href = pastedHref(event.clipboardData);
        if (!href || !rootEditor.dispatchCommand(TOGGLE_LINK_COMMAND, href)) return false;
        $addUpdateTag(HISTORY_PUSH_TAG);
        event.preventDefault();
        return true;
      }, COMMAND_PRIORITY_HIGH);
      const removeKeys = rootEditor.registerCommand(KEY_DOWN_COMMAND, (event) => {
        if (event.isComposing) return false;
        const action = actionForKey(event);
        if (!action) return false;
        event.preventDefault();
        realm.pub(editorAction$, action);
        return true;
      }, COMMAND_PRIORITY_HIGH);
      const removeTab = rootEditor.registerCommand(KEY_TAB_COMMAND, (event) => {
        if (!$indentListSelection(event.shiftKey)) return false;
        event.preventDefault();
        return true;
      }, COMMAND_PRIORITY_HIGH);
      const removeEnter = rootEditor.registerCommand(INSERT_PARAGRAPH_COMMAND, $insertEditorParagraph, COMMAND_PRIORITY_HIGH);
      const removeBackspace = rootEditor.registerCommand(DELETE_CHARACTER_COMMAND, (backward) => backward && $removeEmptyCodeBlock(), COMMAND_PRIORITY_HIGH);
      let removeDOM = () => {};
      const removeRoot = rootEditor.registerRootListener((root) => {
        if (!root) return;
        removeDOM();
        const owner = root?.closest<HTMLElement>('.md-editor');
        if (!owner) return;
        editors.set(owner, rootEditor);
        sourceListeners.set(owner, (view) => realm.pub(editorTools$, { ...sourceToolState(view.state.doc.toString(), view.state.selection.main.head), literalCode: false }));
        const focus = (event: FocusEvent) => {
          const target = event.target;
          if (!(target instanceof HTMLElement)) return;
          if (target.closest('.cm-sourceView')) {
            const dom = target.closest<HTMLElement>('.cm-editor');
            const view = dom ? EditorView.findFromDOM(dom) : null;
            if (view) syncSourceTools(view);
          } else if (target.closest('.cm-editor')) {
            rootEditor.read(() => {
              const node = $literalNode(target);
              if ($isCodeBlockNode(node)) {
                literalKey = node.getKey();
                realm.pub(editorTools$, { ...EMPTY_TOOLS, code: true, literalCode: true });
              }
            });
          }
        };
        const sourceKeys = (event: KeyboardEvent) => {
          if (event.isComposing || !(event.target instanceof HTMLElement)) return;
          const source = realm.getValue(viewMode$) === 'source';
          if (!event.target.closest(source ? '.cm-sourceView' : '.cm-editor')) return;
          const action = actionForKey(event);
          if (!action) return;
          event.preventDefault();
          event.stopPropagation();
          if (source || action === 'code') realm.pub(editorAction$, action);
        };
        owner.addEventListener('focusin', focus);
        owner.addEventListener('keydown', sourceKeys, true);
        removeDOM = () => {
          owner.removeEventListener('focusin', focus);
          owner.removeEventListener('keydown', sourceKeys, true);
          editors.delete(owner);
          sourceListeners.delete(owner);
        };
      });
      return () => { removeUpdate(); removePaste(); removeKeys(); removeTab(); removeEnter(); removeBackspace(); removeRoot(); removeDOM(); editor = null; };
    });
  },
});
