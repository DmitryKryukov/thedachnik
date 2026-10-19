import { ElementDOMSlot, ElementNode, $applyNodeReplacement } from 'lexical';
import type { EditorConfig, LexicalNode, NodeKey, SerializedElementNode } from 'lexical';
import type { ContainerDirective } from 'mdast-util-directive';
import {
  addExportVisitor$, addImportVisitor$, addLexicalNode$, addMdastExtension$,
  addSyntaxExtension$, addToMarkdownExtension$, realmPlugin,
} from '@mdxeditor/editor';
import type { LexicalExportVisitor, MdastImportVisitor } from '@mdxeditor/editor';
import { directive } from 'micromark-extension-directive';
import { directiveFromMarkdown, directiveToMarkdown } from 'mdast-util-directive';

/** Rich code surface. Fenced code remains literal; :::code explicitly stores rich content. */
export class FormattedCodeNode extends ElementNode {
  static getType(): string { return 'formatted-code'; }
  static clone(node: FormattedCodeNode): FormattedCodeNode { return new FormattedCodeNode(node.__key); }
  constructor(key?: NodeKey) { super(key); }
  createDOM(_config: EditorConfig): HTMLElement {
    const element = document.createElement('div');
    element.className = 'md-editor__code-block';
    const surface = document.createElement('div');
    surface.className = 'md-editor__code-surface';
    element.append(surface);
    return element;
  }
  getDOMSlot(element: HTMLElement): ElementDOMSlot {
    return super.getDOMSlot(element).withElement(element.firstElementChild as HTMLElement);
  }
  updateDOM(): boolean { return false; }
  static importJSON(serialized: SerializedElementNode): FormattedCodeNode {
    return $createFormattedCodeNode().updateFromJSON(serialized);
  }
  exportJSON(): SerializedElementNode { return { ...super.exportJSON(), type: 'formatted-code', version: 1 }; }
}
export function $createFormattedCodeNode(): FormattedCodeNode {
  return $applyNodeReplacement(new FormattedCodeNode());
}
export function $isFormattedCodeNode(node: LexicalNode | null | undefined): node is FormattedCodeNode {
  return node instanceof FormattedCodeNode;
}
const importVisitor: MdastImportVisitor<ContainerDirective> = {
  priority: 100,
  testNode: (node) => node.type === 'containerDirective' && node.name === 'code',
  visitNode: ({ actions }) => actions.addAndStepInto($createFormattedCodeNode()),
};
const exportVisitor: LexicalExportVisitor<FormattedCodeNode, ContainerDirective> = {
  testLexicalNode: $isFormattedCodeNode,
  visitLexicalNode: ({ actions }) => actions.addAndStepInto('containerDirective', { name: 'code', attributes: {} }),
};
export const formattedCodePlugin = realmPlugin({
  init(realm) {
    realm.pubIn({
      [addLexicalNode$]: FormattedCodeNode,
      [addImportVisitor$]: importVisitor,
      [addExportVisitor$]: exportVisitor,
      [addSyntaxExtension$]: directive(),
      [addMdastExtension$]: directiveFromMarkdown(),
      [addToMarkdownExtension$]: directiveToMarkdown(),
    });
  },
});
