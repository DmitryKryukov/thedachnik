import { useEffect, useRef, useState } from 'react';
import type { ComponentType, SVGProps } from 'react';
import {
  IS_BOLD, IS_ITALIC, IS_STRIKETHROUGH, MDXEditor,
  codeBlockPlugin, codeMirrorPlugin, diffSourcePlugin, headingsPlugin, imagePlugin,
  linkDialogPlugin, linkPlugin, listsPlugin, markdownShortcutPlugin, quotePlugin,
  thematicBreakPlugin, toolbarPlugin, rootEditor$, editorWrapperElementRef$, viewMode$,
} from '@mdxeditor/editor';
import type { MDXEditorMethods } from '@mdxeditor/editor';
import { useCellValue, usePublisher } from '@mdxeditor/gurx';
import { EditorSelection, EditorState, Prec } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { insertNewlineAndIndent } from '@codemirror/commands';
import '@mdxeditor/editor/style.css';
import { LinkDialog } from './LinkDialog';
import { isValidHref, normalizeHref } from './links';
import { EditorUIContext } from './EditorUIContext';
import { editorAction$, editorBehaviorPlugin, editorTools$, exitLiteralCode, syncSourceTools } from './editorBehavior';
import { formattedCodePlugin } from './FormattedCodeNode';
import { markdownCompatibilityPlugin } from './markdownCompatibility';
import type { BlockKind, EditorAction } from './editorCommands';
import { Tooltip } from '../Tooltip/Tooltip';
import { useTranslation } from '../../i18n/LangContext';
import {
  IconBold, IconCodeMarkdown, IconH1, IconH2, IconH3, IconItalic, IconLinkMarkdown,
  IconListMarker, IconListNumbered, IconMagicWand, IconQuote, IconStrikethrough,
  IconTaskCheckbox, IconTextMarkdown,
} from '../Icons';

type ListKind = 'bullet' | 'number' | 'check';
type ToolIcon = ComponentType<SVGProps<SVGSVGElement>>;

/**
 * В исходном режиме CodeMirror из basicSetup автоматически закрывает скобки
 * и кавычки — старый textarea этого не делал. Пустой набор скобок в languageData
 * (регистрируется раньше базовых расширений, поэтому побеждает) отключает пару.
 */
const plainSourceExtensions: Extension[] = [
  EditorState.languageData.of(() => [{ closeBrackets: { brackets: [] } }]),
  EditorView.updateListener.of(({ view }) => syncSourceTools(view)),
];

// В код-блоке Shift+Enter должен вставлять перенос строки внутри блока, а не
// закрывать его. Библиотека не биндит Shift-Enter в кеймапе CodeMirror (в
// defaultKeymap его нет), поэтому событие уходило в дефолт браузера и вело себя
// нестабильно (в т.ч. могло закрывать блок). Явно вешаем на Shift+Enter
// вставку новой строки.
const codeBlockExtensions: Extension[] = [
  Prec.highest(keymap.of([
    { key: 'Shift-Enter', run: insertNewlineAndIndent },
    { key: 'Enter', run: exitLiteralCode },
  ])),
];

function EditorTool({ action, label, icon: Icon }: { action: EditorAction; label: string; icon: ToolIcon }) {
  const run = usePublisher(editorAction$);
  const state = useCellValue(editorTools$);
  const active = action === 'code' ? state.code : action === 'quote' ? state.quote
    : action === 'bold' ? (state.format & IS_BOLD) !== 0
    : action === 'italic' ? (state.format & IS_ITALIC) !== 0
    : action === 'strikethrough' ? (state.format & IS_STRIKETHROUGH) !== 0
    : action === 'bullet' || action === 'number' || action === 'check' ? state.list === action
    : state.block === action;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={action === 'link' ? undefined : active}
      className={`md-editor__tool${active ? ' md-editor__tool--active' : ''}`}
      disabled={state.literalCode && action !== 'code'}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => run(action)}
    >
      <Icon className="md-editor__tool-icon" />
    </button>
  );
}
function BlockTool({ kind, ...props }: { kind: BlockKind; label: string; icon: ToolIcon }) {
  return <EditorTool action={kind} {...props} />;
}
function ListTool({ kind, ...props }: { kind: ListKind; label: string; icon: ToolIcon }) {
  return <EditorTool action={kind} {...props} />;
}
function FormatTool({ format, ...props }: { format: 'bold' | 'italic' | 'strikethrough'; label: string; icon: ToolIcon }) {
  return <EditorTool action={format} {...props} />;
}
function CodeTool(props: { label: string; icon: ToolIcon }) { return <EditorTool action="code" {...props} />; }
function QuoteTool(props: { label: string; icon: ToolIcon }) { return <EditorTool action="quote" {...props} />; }
function LinkTool(props: { label: string; icon: ToolIcon }) { return <EditorTool action="link" {...props} />; }

/**
 * Переключатель режимов «визуальный / Markdown» — прежний тумблер с палочкой.
 * Кнопка, а не label + скрытый чекбокс: Chromium не активирует чекбокс через
 * label, если в contenteditable рядом есть активное выделение (после клика
 * по кнопке тулбара переключатель переставал работать).
 */
/**
 * Позиция каретки (символьный сдвиг от начала контента) и контейнеры редактора.
 * Нужны, чтобы сохранять положение курсора при переключении режимов: MDXEditor
 * сам ведёт позицию при «оформление → исходник», но теряет её при обратном
 * переключении и на круг-трипе «исходник → оформление → исходник» (каретка
 * уезжает в начало, скролл сбрасывается в 0). Ловим сдвиг до смены режима и
 * возвращаем после.
 */
type Mode = 'rich-text' | 'source';

function modeContainers(root: HTMLElement | null, mode: Mode) {
  const caret =
    mode === 'rich-text'
      ? root?.querySelector<HTMLElement>('.md-editor__styled') ?? null
      : root?.querySelector<HTMLElement>('.cm-sourceView .cm-content') ?? null;
  const scroller =
    mode === 'rich-text'
      ? root?.querySelector<HTMLElement>('.md-editor__styled') ?? null
      : root?.querySelector<HTMLElement>('.mdxeditor-source-editor') ?? null;
  return { caret, scroller };
}

function caretOffsetIn(container: HTMLElement | null): number {
  if (!container) return 0;
  const sel = window.getSelection();
  if (!sel || !sel.anchorNode || !container.contains(sel.anchorNode)) return 0;
  const range = document.createRange();
  range.selectNodeContents(container);
  range.setEnd(sel.anchorNode, sel.anchorOffset);
  return range.toString().length;
}

function placeCaretAt(container: HTMLElement | null, offset: number): void {
  if (!container) return;
  const sel = window.getSelection();
  if (!sel) return;
  let remaining = offset;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    const len = node.textContent?.length ?? 0;
    if (remaining <= len) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    remaining -= len;
    node = walker.nextNode();
  }
  const range = document.createRange();
  range.selectNodeContents(container);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

function ModeSwitch() {
  const { t } = useTranslation();
  const changeViewMode = usePublisher(viewMode$);
  const viewMode = useCellValue(viewMode$);
  const editor = useCellValue(rootEditor$);
  const rootRef = useCellValue(editorWrapperElementRef$);
  const positions = useRef<Partial<Record<Mode, { anchor: number; head: number; scrollTop: number }>>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const checked = viewMode === 'rich-text';
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={t('md.sourceMode')} className="md-switch"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const root = rootRef?.current?.closest<HTMLElement>('.md-editor') ?? null;
        const mode: Mode = checked ? 'rich-text' : 'source';
        const nextMode: Mode = checked ? 'source' : 'rich-text';
        const leaving = modeContainers(root, mode);
        const sourceDOM = root?.querySelector<HTMLElement>('.cm-sourceView .cm-editor');
        const source = sourceDOM ? EditorView.findFromDOM(sourceDOM) : null;
        const offset = caretOffsetIn(leaving.caret);
        positions.current[mode] = {
          anchor: mode === 'source' && source ? source.state.selection.main.anchor : offset,
          head: mode === 'source' && source ? source.state.selection.main.head : offset,
          scrollTop: leaving.scroller?.scrollTop ?? 0,
        };
        const position = positions.current[nextMode] ?? positions.current[mode]!;
        changeViewMode(nextMode);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          if (!root?.isConnected) return;
          const target = modeContainers(root, nextMode);
          if (nextMode === 'rich-text') {
            editor?.focus(() => placeCaretAt(target.caret, position.anchor));
          } else {
            const dom = root.querySelector<HTMLElement>('.cm-sourceView .cm-editor');
            const view = dom ? EditorView.findFromDOM(dom) : null;
            if (view) {
              const length = view.state.doc.length;
              view.dispatch({ selection: EditorSelection.range(Math.min(position.anchor, length), Math.min(position.head, length)) });
              view.focus();
            }
          }
          if (target.scroller) target.scroller.scrollTop = position.scrollTop;
        }, 0);
      }}
    >
      <IconMagicWand className="md-switch__wand" />
      <span className="md-switch__track"><span className="md-switch__knob" /></span>
    </button>
  );
}

function EditorToolbar() {
  const { t } = useTranslation();
  // Both views share the same controls and command dispatch.
  // Внутренности тулбара обёрнуты в .md-editor__toolbar-inner: mix-blend-mode
  // живёт на нём (см. _controls.scss), а не на самой панели — панель покрывает
  // текст фоном --background-ghost, а кнопки смешиваются уже с ней, а не с
  // контентом, который скроллится под тулбаром.
  return (
    <div className="md-editor__toolbar-inner">
      <div className="md-editor__tools">
        <Tooltip label={t('md.h1')} keys={['command', 'option', '1']}>
          <BlockTool kind="h1" label={t('md.h1')} icon={IconH1} />
        </Tooltip>
        <Tooltip label={t('md.h2')} keys={['command', 'option', '2']}>
          <BlockTool kind="h2" label={t('md.h2')} icon={IconH2} />
        </Tooltip>
        <Tooltip label={t('md.h3')} keys={['command', 'option', '3']}>
          <BlockTool kind="h3" label={t('md.h3')} icon={IconH3} />
        </Tooltip>
        <Tooltip label={t('md.text')} keys={['command', 'option', '4']}>
          <BlockTool kind="paragraph" label={t('md.text')} icon={IconTextMarkdown} />
        </Tooltip>
        <span className="md-editor__divider" aria-hidden="true" />
        <Tooltip label={t('md.quote')} keys={['command', 'option', '8']}>
          <QuoteTool label={t('md.quote')} icon={IconQuote} />
        </Tooltip>
        <Tooltip label={t('md.code')} keys={['command', 'e']}>
          <CodeTool label={t('md.code')} icon={IconCodeMarkdown} />
        </Tooltip>
        <Tooltip label={t('md.link')} keys={['command', 'k']}>
          <LinkTool label={t('md.link')} icon={IconLinkMarkdown} />
        </Tooltip>
        <span className="md-editor__divider" aria-hidden="true" />
        <Tooltip label={t('md.bullet')} keys={['command', 'shift', '7']}>
          <ListTool kind="bullet" label={t('md.bullet')} icon={IconListMarker} />
        </Tooltip>
        <Tooltip label={t('md.number')} keys={['command', 'shift', '8']}>
          <ListTool kind="number" label={t('md.number')} icon={IconListNumbered} />
        </Tooltip>
        <Tooltip label={t('md.todo')} keys={['command', 'shift', '9']}>
          <ListTool kind="check" label={t('md.todo')} icon={IconTaskCheckbox} />
        </Tooltip>
        <span className="md-editor__divider" aria-hidden="true" />
        <Tooltip label={t('md.bold')} keys={['command', 'b']}>
          <FormatTool format="bold" label={t('md.bold')} icon={IconBold} />
        </Tooltip>
        <Tooltip label={t('md.italic')} keys={['command', 'i']}>
          <FormatTool format="italic" label={t('md.italic')} icon={IconItalic} />
        </Tooltip>
        <Tooltip label={t('md.strikethrough')} keys={['shift', 'command', 'x']}>
          <FormatTool
            format="strikethrough"
            label={t('md.strikethrough')}
            icon={IconStrikethrough}
          />
        </Tooltip>
      </div>
      <Tooltip label={t('md.sourceMode')}>
        <ModeSwitch />
      </Tooltip>
    </div>
  );
}

// --- Плагины ---

// Создаются один раз на уровне модуля: пересоздание на каждый рендер
// переинициализировало бы редактор.
const EDITOR_PLUGINS = [
  // Тулбар внизу поля — как в прежнем редакторе.
  toolbarPlugin({
    toolbarPosition: 'bottom',
    toolbarClassName: 'md-editor__toolbar',
    toolbarContents: () => <EditorToolbar />,
  }),
  headingsPlugin({ allowedHeadingLevels: [1, 2, 3] }),
  listsPlugin(),
  quotePlugin(),
  formattedCodePlugin(),
  markdownCompatibilityPlugin(),
  editorBehaviorPlugin(),
  // Автолинк не включён: старый редактор не превращал набранный URL в ссылку.
  linkPlugin({ disableAutoLink: true, validateUrl: isValidHref }),
  // Своя всплывашка ссылки (превью + форма) вместо штатного диалога.
  linkDialogPlugin({ LinkDialog }),
  markdownShortcutPlugin(),
  // Разделители `---` могли остаться в старых описаниях — без плагина они
  // ломали бы разбор (потеря данных вместо отображения).
  thematicBreakPlugin(),
  codeBlockPlugin(),
  codeMirrorPlugin({
    codeBlockLanguages: {},
    autoLoadLanguageSupport: false,
    codeMirrorExtensions: codeBlockExtensions,
  }),
  // Картинки могли встречаться в старых описаниях; кнопок вставки в тулбаре нет.
  imagePlugin({ disableImageResize: true, disableImageSettingsButton: true }),
  diffSourcePlugin({ viewMode: 'rich-text', codeMirrorExtensions: plainSourceExtensions }),
];

// --- Редактор ---

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function MarkdownEditor({ value, onChange, placeholder }: MarkdownEditorProps) {
  // Ошибка разбора Markdown: библиотека сохраняет исходный текст и даёт
  // исправить его в режиме исходника — показываем своё состояние ошибки.
  // Сбрасывается при первом успешном изменении содержимого (onChange).
  const [parseError, setParseError] = useState(false);
  const editorRef = useRef<MDXEditorMethods>(null);
  const ownerRef = useRef<HTMLDivElement>(null);
  const lastValue = useRef(value);
  useEffect(() => {
    if (value !== lastValue.current) {
      lastValue.current = value;
      editorRef.current?.setMarkdown(value);
    }
  }, [value]);

  const [linkOpen, setLinkOpen] = useState(false);

  // Cmd/Ctrl+клик по ссылке открывает её в новой вкладке, а при зажатом
  // Cmd/Ctrl наведение подсвечивает ссылку белым (класс is-cmd на <html>).
  useEffect(() => {
    const setCmd = (on: boolean) => document.documentElement.classList.toggle('is-cmd', on);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.metaKey || event.ctrlKey) setCmd(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Meta' || event.key === 'Control') setCmd(false);
    };
    const onBlur = () => setCmd(false);

    const onDocClick = (event: MouseEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const target = event.target as Element | null;
      const link = target?.closest?.('.md-editor__styled a[href]') as HTMLAnchorElement | null;
      if (!link || !ownerRef.current?.contains(link)) return;
      const href = normalizeHref(link.getAttribute('href') ?? '');
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      window.open(href, link.target || '_blank', 'noopener,noreferrer');
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('click', onDocClick, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('click', onDocClick, true);
      setCmd(false);
    };
  }, []);

  return (
    <div
      ref={ownerRef}
      className={`md-editor${parseError ? ' md-editor--error' : ''}${linkOpen ? ' md-editor--link-open' : ''}`}
    >
      {parseError && (
        <div className="md-editor__error" role="alert">
          Не удалось разобрать Markdown — исходный текст сохранён. Переключись в
          режим Markdown, исправь разметку и вернись в визуальный режим.
        </div>
      )}
      <EditorUIContext.Provider value={{ onLinkOpen: setLinkOpen }}>
        <MDXEditor
          ref={editorRef}
          className="md-editor__root"
          contentEditableClassName="md-editor__styled"
          markdown={value}
          onChange={(markdown) => {
            lastValue.current = markdown;
            setParseError(false);
            onChange(markdown);
          }}
          onError={() => setParseError(true)}
          placeholder={placeholder}
          plugins={EDITOR_PLUGINS}
          // Сырой HTML/JSX из пользовательского Markdown не обрабатывается:
          // разметка остаётся простым текстом и не попадает в DOM.
          suppressHtmlProcessing
        />
      </EditorUIContext.Provider>
    </div>
  );
}
