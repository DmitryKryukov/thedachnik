import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  activeEditor$,
  cancelLinkEdit$,
  editorRootElementRef$,
  linkDialogState$,
  removeLink$,
  switchFromPreviewToLinkEdit$,
  updateLink$,
} from '@mdxeditor/editor';
import type { EditLinkDialog, PreviewLinkDialog } from '@mdxeditor/editor';
import { useCellValues, usePublisher } from '@mdxeditor/gurx';
import type { LexicalEditor } from 'lexical';
import { $getSelection, $isRangeSelection } from 'lexical';
import { IconCheck, IconCopy, IconLinkOff, IconLinkOpen, IconPencilSmall } from '../Icons';
import { isValidHref, normalizeHref } from './links';
import { EditorUIContext } from './EditorUIContext';
import { ModalLayerContext } from '../ModalShell/ModalLayerContext';
import { useToast } from '../Toast/ToastContext';
import { useTranslation } from '../../i18n/LangContext';

type ActiveLinkDialog = EditLinkDialog | PreviewLinkDialog;

/** Зазор между ссылкой и плашкой (включает хвост 7px). */
const BALLOON_GAP = 8;
/** Отступ плашки от краёв вьюпорта. */
const VIEWPORT_MARGIN = 8;

/**
 * Предок с transform/perspective/filter и т.п. создаёт containing block для
 * position: fixed — прямоугольник из состояния библиотеки в этом случае
 * относительный, и для позиционирования его нужно сместить на контейнер.
 */
const WILL_CHANGE_CONTAINING_BLOCK_PROPS = ['transform', 'perspective', 'filter', 'backdrop-filter'];
const CONTAIN_VALUES_CREATING_CONTAINING_BLOCK = ['strict', 'content', 'size', 'inline-size', 'layout', 'paint'];

function getFixedContainingBlock(rootElement: HTMLElement): HTMLElement | null {
  let current: HTMLElement | null = rootElement.parentElement;
  while (current) {
    const style = window.getComputedStyle(current);
    const hasRelevantWillChange = style.willChange
      .split(',')
      .map((value) => value.trim())
      .some((value) => WILL_CHANGE_CONTAINING_BLOCK_PROPS.includes(value));
    const createsContainingBlock =
      style.transform !== 'none' ||
      style.perspective !== 'none' ||
      style.filter !== 'none' ||
      style.backdropFilter !== 'none' ||
      CONTAIN_VALUES_CREATING_CONTAINING_BLOCK.includes(style.contain) ||
      style.containerType !== 'normal' ||
      style.contentVisibility === 'auto' ||
      hasRelevantWillChange;
    if (createsContainingBlock) return current;
    current = current.parentElement;
  }
  return null;
}

interface AnchorRect {
  left: number;
  top: number;
  width: number;
  height: number;
  bottom: number;
}

/**
 * Прямоугольник ссылки во вьюпорте. Штатный rectangle библиотеки при
 * свёрнутом курсоре имеет нулевую ширину у левого края ссылки (из-за него
 * плашка всплывала сбоку), поэтому якоримся на DOM-узел: полная ширина
 * элемента — плашка центрируется на всей ссылке.
 */
function getAnchorRect(state: ActiveLinkDialog, editor: LexicalEditor | null): AnchorRect | null {
  for (const key of [state.linkNodeKey, state.decoratorNodeKey]) {
    if (!key) continue;
    const element = editor?.getElementByKey(key);
    if (element) return element.getBoundingClientRect();
  }
  // Новая ссылка из тулбара — узла ещё нет, якорим по каретке. Берём DOM-узел
  // выделения Lexical: нативное window.getSelection() к моменту открытия диалога
  // может быть не синхронизировано — тогда прежде попадали в «слепой» fallback
  // и плашка прижималась к углу экрана.
  const lexicalNode = editor?.getEditorState().read(() => {
    const selection = $getSelection();
    return $isRangeSelection(selection) ? selection.anchor.getNode() : null;
  });
  const lexicalElement = lexicalNode ? editor?.getElementByKey(lexicalNode.getKey()) : null;
  if (lexicalElement) return lexicalElement.getBoundingClientRect();
  const rootElement = editor?.getRootElement() ?? null;
  const selection = window.getSelection();
  if (
    rootElement &&
    selection &&
    selection.rangeCount > 0 &&
    selection.anchorNode &&
    rootElement.contains(selection.anchorNode)
  ) {
    return selection.getRangeAt(0).getBoundingClientRect();
  }
  // Fallback: прямоугольник из состояния библиотеки (может быть относительным
  // к containing block — см. getFixedContainingBlock).
  const rect = state.rectangle;
  const container = rootElement ? getFixedContainingBlock(rootElement) : null;
  if (container) {
    const containerRect = container.getBoundingClientRect();
    return {
      left: containerRect.left + rect.left,
      top: containerRect.top + rect.top,
      width: rect.width,
      height: rect.height,
      bottom: containerRect.top + rect.top + rect.height,
    };
  }
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, bottom: rect.top + rect.height };
}

/** Хвостик-баллон из макета: остриё вверх (плашка под ссылкой) либо вниз. */
function BalloonTail({ below }: { below: boolean }) {
  return (
    <svg
      className={`md-link-balloon__tail${below ? '' : ' md-link-balloon__tail--above'}`}
      width="20"
      height="7"
      viewBox="0 0 20 7"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M10 0C10.8989 0 11.5458 0.529371 12.069 1.05531C12.4292 1.41753 13.0489 2.11525 13.4614 2.57976C13.5251 2.65159 13.584 2.71784 13.6361 2.77641C13.6963 2.84401 13.7645 2.92077 13.8387 3.00434C14.3506 3.58073 15.1505 4.48126 15.5849 4.93378C16.2766 5.65416 16.9616 6.26628 17.998 6.61637C18.9579 6.93953 20 7 20 7L0 7C0 7 1.04211 6.93953 2.00205 6.61637C3.03837 6.26628 3.72343 5.65416 4.41512 4.93378C4.84954 4.48125 5.64939 3.58072 6.16133 3.00432C6.23556 2.92076 6.30373 2.844 6.36386 2.77641C6.41601 2.71784 6.47485 2.65159 6.53863 2.57977C6.95113 2.11526 7.57076 1.41753 7.93097 1.05531C8.45424 0.529371 9.10111 0 10 0Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Превью ссылки: URL с затуханием справа и кнопки открыть/изменить/копировать/убрать. */
function LinkPreview({ state }: { state: PreviewLinkDialog }) {
  const { t } = useTranslation();
  const switchToEdit = usePublisher(switchFromPreviewToLinkEdit$);
  const removeLink = usePublisher(removeLink$);
  const { showToast } = useToast();
  const urlRef = useRef<HTMLAnchorElement>(null);
  const [copied, setCopied] = useState(false);
  // Инкремент на каждый клик: меняем `key` кнопки, чтобы CSS-анимация
  // перезапускалась при повторном нажатии (один и тот же класс `--copied`
  // не перезапускает анимацию).
  const [bump, setBump] = useState(0);
  // Смена «копия → галочка» анимируется только в момент первого перехода
  // на скопированное состояние (`swapping`). При повторном нажатии (галочка
  // уже показана) кнопка только подпрыгивает, иконки не меняются.
  const [swapping, setSwapping] = useState(false);
  // Случайный угол поворота кнопки на каждый клик.
  const [bounceRotate, setBounceRotate] = useState(14);
  const copiedTimer = useRef<number | null>(null);
  const [overflow, setOverflow] = useState(false);
  const href = normalizeHref(state.url) ?? undefined;
  const external = href?.startsWith('http');

  // Затухание включаем только при реальном переполнении, чтобы короткая
  // ссылка не растворялась у своего правого края.
  useLayoutEffect(() => {
    const element = urlRef.current;
    if (element) setOverflow(element.scrollWidth > element.clientWidth);
  }, [state.url]);

  const copyUrl = () => {
    if (typeof navigator.clipboard?.writeText !== 'function') return;
    navigator.clipboard
      .writeText(href ?? state.url)
      .then(() => {
        // Если галочка ещё не показана — анимируем смену «копия → галочка»;
        // если уже показана — только подпрыгиваем, иконка не меняется.
        setSwapping(!copied);
        // Случайный угол поворота: направление случайное, магнитуда 8..18°.
        const dir = Math.random() < 0.5 ? -1 : 1;
        setBounceRotate(Math.round(dir * (8 + Math.random() * 10)));
        setCopied(true);
        setBump((n) => n + 1);
        showToast(t('link.copiedToast'), { kind: 'copied' });
        // Сбрасываем предыдущий таймер, чтобы повторные клики не «отламывали»
        // анимацию ранним сбросом галочки.
        if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
        copiedTimer.current = window.setTimeout(() => setCopied(false), 1000);
      })
      .catch(() => {});
  };

  return (
    <>
      <a
        ref={urlRef}
        className={`md-link-balloon__url${overflow ? ' md-link-balloon__url--fade' : ''}`}
        href={href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noreferrer' : undefined}
        title={state.url}
      >
        {state.url}
      </a>
      <div className="md-link-balloon__actions">
        <a
          className="md-link-balloon__button md-link-balloon__button--accent"
          href={href}
          target={external ? '_blank' : undefined}
          rel={external ? 'noreferrer' : undefined}
          title={t('link.open')}
          aria-label={t('link.open')}
        >
          <IconLinkOpen />
        </a>
        <button
          type="button"
          className="md-link-balloon__button"
          title={t('link.edit')}
          aria-label={t('link.edit')}
          onClick={() => switchToEdit()}
        >
          <IconPencilSmall />
        </button>
        <button
          key={bump}
          type="button"
          className={`md-link-balloon__button${copied ? ' md-link-balloon__button--copied' : ''}${swapping ? ' md-link-balloon__button--swapping' : ''}`}
          style={{ '--bounce-rotate': `${bounceRotate}deg` } as React.CSSProperties}
          title={t('link.copy')}
          aria-label={t('link.copy')}
          onClick={copyUrl}
        >
          <span className="md-link-balloon__copy-icon" aria-hidden="true">
            <IconCopy className="md-link-balloon__copy-icon-copy" />
            <IconCheck className="md-link-balloon__copy-icon-check" />
          </span>
        </button>
        <button
          type="button"
          className="md-link-balloon__button"
          title={t('link.remove')}
          aria-label={t('link.remove')}
          onClick={() => removeLink()}
        >
          <IconLinkOff />
        </button>
      </div>
    </>
  );
}

/**
 * Форма ссылки: URL и текст (когда ссылка получает собственный текст — у новой
 * ссылки с курсором или у ссылки с простым текстовым содержимым). Поля title
 * нет: при сохранении title ссылки равен тексту ссылки — под капотом.
 */
function LinkEditForm({ state }: { state: EditLinkDialog }) {
  const { t } = useTranslation();
  const [editor] = useCellValues(activeEditor$);
  const updateLink = usePublisher(updateLink$);
  const cancelLinkEdit = usePublisher(cancelLinkEdit$);
  const [url, setUrl] = useState(state.url);
  const [text, setText] = useState(state.text);
  const [urlError, setUrlError] = useState('');
  const urlErrorId = useId();
  const urlInput = useRef<HTMLInputElement>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (url.trim() && !isValidHref(url)) {
      setUrlError(t('link.urlError'));
      urlInput.current?.focus();
      return;
    }
    // Когда поле «Текст» скрыто, текстом ссылки становится выделение.
    const anchorText = (
      state.withAnchorText
        ? text
        : editor?.read(() => {
            const selection = $getSelection();
            return $isRangeSelection(selection) ? selection.getTextContent() : '';
          })
    )?.trim();
    updateLink({ url: url.trim(), text: state.withAnchorText ? text : '', title: anchorText ?? '' });
  };

  const handleReset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    cancelLinkEdit();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLFormElement>) => {
    // Shift+Enter — сохранить ссылку (обычный Enter сохраняет нативной
    // отправкой формы).
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.requestSubmit();
      return;
    }
    if (event.key === 'Escape') {
      event.stopPropagation();
      cancelLinkEdit();
    }
  };

  return (
    <form className="md-link-balloon__form" autoComplete="off" onSubmit={handleSubmit} onReset={handleReset} onKeyDown={handleKeyDown}>
      <label className="md-link-balloon__field">
        <span className="md-link-balloon__label">{t('link.urlLabel')}</span>
        <input
          className="md-link-balloon__input"
          name="url"
          ref={urlInput}
          aria-label={t('link.urlLabel')}
          aria-invalid={!!urlError}
          aria-describedby={urlError ? urlErrorId : undefined}
          value={url}
          onChange={(event) => { setUrl(event.target.value); setUrlError(''); }}
          autoComplete="off"
          spellCheck={false}
          autoFocus
        />
        {urlError && <span id={urlErrorId} className="md-editor__error" role="alert">{urlError}</span>}
      </label>
      {state.withAnchorText && (
        <label className="md-link-balloon__field">
          <span className="md-link-balloon__label">{t('link.textLabel')}</span>
          <input
            className="md-link-balloon__input"
            name="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoComplete="off"
          />
        </label>
      )}
      <div className="md-link-balloon__footer">
        <button type="submit" className="md-link-balloon__save">
          {t('common.save')}
        </button>
        <button type="reset" className="md-link-balloon__cancel">
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

/**
 * Всплывающая плашка ссылки markdown-редактора (замена штатного диалога
 * linkDialogPlugin). Состояния и логика — на сигналах библиотеки, вид и
 * позиционирование — свои: баллон по макету, центрированный на ссылке,
 * по умолчанию под ней (хвост вверх), с флипом вверх у нижнего края.
 */
export function LinkDialog() {
  const [dialogState, editor, rootRef] = useCellValues(linkDialogState$, activeEditor$, editorRootElementRef$);
  const publishLinkDialogState = usePublisher(linkDialogState$);
  const { onLinkOpen } = useContext(EditorUIContext);
  const modalLayer = useContext(ModalLayerContext);
  useLayoutEffect(() => {
    if (rootRef?.current) return modalLayer?.registerPortal(rootRef.current);
  }, [rootRef, modalLayer]);
  useLayoutEffect(() => {
    onLinkOpen(dialogState.type !== 'inactive');
    return () => onLinkOpen(false);
  }, [dialogState.type, onLinkOpen]);
  const balloonRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; below: boolean } | null>(null);

  useLayoutEffect(() => {
    if (dialogState.type === 'inactive') return;
    const measure = () => {
      const balloon = balloonRef.current;
      if (!balloon) return;
      const anchor = getAnchorRect(dialogState, editor);
      if (!anchor) return;
      const width = balloon.offsetWidth;
      const height = balloon.offsetHeight;
      if (width === 0 || height === 0) return;
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      // Центр — на середине ссылки; у краёв экрана прижимаем внутрь.
      const left = Math.min(
        Math.max(anchor.left + anchor.width / 2 - width / 2, VIEWPORT_MARGIN),
        Math.max(viewportWidth - width - VIEWPORT_MARGIN, VIEWPORT_MARGIN),
      );
      const fitsBelow = anchor.bottom + BALLOON_GAP + height <= viewportHeight - VIEWPORT_MARGIN;
      const fitsAbove = anchor.top - BALLOON_GAP - height >= VIEWPORT_MARGIN;
      const below = fitsBelow || !fitsAbove;
      const top = below
        ? Math.min(anchor.bottom + BALLOON_GAP, viewportHeight - height - VIEWPORT_MARGIN)
        : Math.max(anchor.top - BALLOON_GAP - height, VIEWPORT_MARGIN);
      setPosition((prev) =>
        prev && prev.left === left && prev.top === top && prev.below === below ? prev : { left, top, below },
      );
    };
    measure();
    // Плашка приклеена к ссылке: пересчитываем только на ресайзе. Скролл же
    // гасит плашку — как и остальные всплывающие меню: иначе fixed-плашка
    // «прилипает» к вьюпорту, пока ссылка уезжает вместе со скроллом.
    const dismissOnScroll = () => publishLinkDialogState({ type: 'inactive' });
    // Расфокус поля описания тоже закрывает плашку. Плашка живёт в портале на
    // body (вне .md-editor), поэтому ловим focusout и оставляем плашку, только
    // если фокус уходит внутрь самого поля или плашки (кнопки и её поля ввода).
    const dismissOnFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      const field = editor?.getRootElement()?.closest<HTMLElement>('.md-editor');
      if (next && ((field?.contains(next) ?? false) || (rootRef?.current?.contains(next) ?? false))) return;
      publishLinkDialogState({ type: 'inactive' });
    };
    window.addEventListener('resize', measure);
    document.addEventListener('scroll', dismissOnScroll, true);
    document.addEventListener('focusout', dismissOnFocusOut);
    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('scroll', dismissOnScroll, true);
      document.removeEventListener('focusout', dismissOnFocusOut);
    };
  }, [dialogState, editor, publishLinkDialogState, rootRef]);

  // Плагин ждёт компонент, всегда возвращающий JSX.Element: когда диалог
  // неактивен, рисуем пустой фрагмент.
  if (dialogState.type === 'inactive' || !rootRef?.current) return <></>;

  return createPortal(
    <div
      ref={balloonRef}
      className="md-link-balloon"
      data-hidden={position === null ? true : undefined}
      style={position ? { left: position.left, top: position.top } : undefined}
    >
      {dialogState.type === 'preview' && <LinkPreview key={dialogState.linkNodeKey} state={dialogState} />}
      {dialogState.type === 'edit' && (
        <LinkEditForm key={`${dialogState.linkNodeKey}-${dialogState.decoratorNodeKey ?? ''}`} state={dialogState} />
      )}
      <BalloonTail below={position?.below ?? true} />
    </div>,
    rootRef.current,
  );
}
