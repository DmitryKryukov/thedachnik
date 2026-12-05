import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { useTranslation } from '../../i18n/LangContext';
import { normalizeTagList, parseTagText, resolveTagDraft } from '../../utils/tags';

interface TagInputProps {
  value: string[];
  onChange: (value: string[]) => void;
  onDraftChange?: (value: string[]) => void;
}

interface TagEdit {
  index: number;
  text: string;
}

type Caret = 'start' | 'end';

function isSameTagList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

export function TagInput({ value, onChange, onDraftChange }: TagInputProps) {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [edit, setEdit] = useState<TagEdit | null>(null);
  // Хвостовой сепаратор появляется после ввода/вставки запятой.
  // Подтверждение через Enter и стирание влево его снимают.
  const [trailingSeparator, setTrailingSeparator] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const lastDraft = useRef<string[] | null>(null);
  // Фокус в инпут ввода после закрытия правки: на момент обработчика инпут
  // ещё не смонтирован (setEdit отложен), фокус восстанавливается эффектом.
  const pendingTrailingFocus = useRef<Caret | null>(null);
  const pendingEditFocus = useRef<Caret | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  // Правый фейд показываем только у переполненного тэга в режиме просмотра.
  // Ввод/правка используют нативный скролл текста к каретке без оверлеев.
  // Класс tag--overflow добавляем напрямую
  // в DOM — className в JSX стабилен, React его не переписывает.
  const syncOverflow = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.querySelectorAll<HTMLElement>('.tag').forEach((chip) => {
      const overflow = chip.tagName === 'BUTTON' && chip.scrollWidth > chip.clientWidth + 1;
      chip.classList.toggle('tag--overflow', overflow);
    });
  }, []);

  useLayoutEffect(() => {
    syncOverflow();
  }, [value, edit, input, syncOverflow]);

  useLayoutEffect(() => {
    const draft = resolveTagDraft(value, input, edit);
    if (lastDraft.current === null || !isSameTagList(lastDraft.current, draft)) {
      lastDraft.current = draft;
      onDraftChange?.(draft);
    }
  }, [value, input, edit, onDraftChange]);

  useEffect(() => {
    window.addEventListener('resize', syncOverflow);
    // Шрифт подгружается асинхронно — после него мерки меняются.
    document.fonts?.ready.then(syncOverflow);
    return () => window.removeEventListener('resize', syncOverflow);
  }, [syncOverflow]);

  useLayoutEffect(() => {
    if (edit === null || pendingEditFocus.current === null) return;
    const el = editInputRef.current;
    if (!el) return;
    const caret = pendingEditFocus.current;
    pendingEditFocus.current = null;
    el.focus();
    // Без выделения текста: Backspace должен удалять по букве.
    const position = caret === 'start' ? 0 : el.value.length;
    el.setSelectionRange(position, position);
  });

  const focusTrailing = (caret: Caret) => {
    const el = inputRef.current;
    if (!el) {
      pendingTrailingFocus.current = caret;
      return;
    }
    el.focus();
    const position = caret === 'start' ? 0 : el.value.length;
    el.setSelectionRange(position, position);
  };

  useLayoutEffect(() => {
    if (edit !== null || pendingTrailingFocus.current === null) return;
    const caret = pendingTrailingFocus.current;
    pendingTrailingFocus.current = null;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const position = caret === 'end' ? el.value.length : 0;
    el.setSelectionRange(position, position);
  }, [edit]);

  const commitInput = (): string[] => {
    const next = normalizeTagList([...value, ...parseTagText(input)]);
    if (!isSameTagList(next, value)) onChange(next);
    setInput('');
    setTrailingSeparator(false);
    return next;
  };

  const commitEdit = (text = edit?.text): string[] => {
    if (edit === null || text === undefined) return value;
    const next = resolveTagDraft(value, '', { ...edit, text });
    if (!isSameTagList(next, value)) onChange(next);
    setEdit(null);
    return next;
  };

  const openEdit = (index: number, caret: Caret, tags = value) => {
    if (index < 0 || index >= tags.length) {
      focusTrailing(caret);
      return;
    }
    pendingEditFocus.current = caret;
    setEdit({ index, text: tags[index] });
  };

  const handleInputChange = (text: string) => {
    const separator = text.lastIndexOf(',');
    if (composing.current || separator < 0) {
      setInput(text);
      return;
    }
    const next = normalizeTagList([
      ...value,
      ...parseTagText(text.slice(0, separator)),
    ]);
    if (!isSameTagList(next, value)) onChange(next);
    setInput(text.slice(separator + 1).trimStart());
    setTrailingSeparator(true);
  };

  const handleEditChange = (text: string) => {
    if (edit === null) return;
    if (composing.current || !text.includes(',')) {
      setEdit({ ...edit, text });
      return;
    }
    commitEdit(text);
    setTrailingSeparator(true);
    focusTrailing('end');
  };

  const handleTagClick = (tag: string) => {
    const next = edit === null ? commitInput() : commitEdit();
    // После трима/схлопывания дублей индексы меняются. Ищем сам тэг.
    openEdit(next.indexOf(tag), 'end', next);
  };

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === ',') {
      event.preventDefault();
      const { selectionStart, selectionEnd } = event.currentTarget;
      handleInputChange(
        `${input.slice(0, selectionStart ?? input.length)},${input.slice(selectionEnd ?? input.length)}`,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitInput();
    } else if (
      event.key === 'Backspace' &&
      !event.altKey && !event.metaKey && !event.ctrlKey &&
      !input && value.length > 0
    ) {
      event.preventDefault();
      // Вместо удаления тэга — фокус в его правку со стёртой последней буквой
      // (по кодпоинтам, чтобы не разрезать эмодзи); пустая правка — легальное
      // состояние: следующим бэкспейсом тэг удалится.
      setTrailingSeparator(false);
      const lastIndex = value.length - 1;
      const chars = Array.from(value[lastIndex]);
      setEdit({
        index: lastIndex,
        text: chars.slice(0, -1).join(''),
      });
      pendingEditFocus.current = 'end';
    } else if (
      event.key === 'ArrowLeft' &&
      !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey &&
      event.currentTarget.selectionStart === 0 &&
      event.currentTarget.selectionEnd === 0
    ) {
      event.preventDefault();
      if (value.length > 0) {
        const lastTag = value[value.length - 1];
        const next = commitInput();
        openEdit(next.indexOf(lastTag), 'end', next);
      }
    }
  };

  const handleEditKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (edit === null) return;
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    const el = event.currentTarget;
    const caretStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const caretEnd =
      el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
    if (event.key === ',' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === ',') {
        const before = edit.text.slice(0, el.selectionStart ?? edit.text.length);
        const after = edit.text.slice(el.selectionEnd ?? edit.text.length);
        commitEdit(`${before},${after}`);
      } else {
        commitEdit();
      }
      // Нажатая запятая — конец тэга и разделение: в конце ряда появляется
      // «, » (Enter коммитит без хвостовой запятой).
      setTrailingSeparator(event.key === ',');
      focusTrailing('end');
    } else if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) {
      // С выделением/модификаторами сохраняем нативную навигацию в тексте.
      return;
    } else if (event.key === 'ArrowLeft' && caretStart) {
      // Из тэга влево: коммит правки, курсор в конец текста предыдущего.
      event.preventDefault();
      const { index } = edit;
      if (index === 0) return;
      const previous = value[index - 1];
      const next = commitEdit();
      openEdit(next.indexOf(previous), 'end', next);
    } else if (event.key === 'ArrowRight' && caretEnd) {
      // Из тэга вправо: коммит правки, курсор в начало следующего,
      // после последнего — в инпут ввода.
      event.preventDefault();
      const { index } = edit;
      const following = value[index + 1];
      const next = commitEdit();
      if (following !== undefined) openEdit(next.indexOf(following), 'start', next);
      else focusTrailing('start');
    } else if (event.key === 'Backspace' && caretStart) {
      // Выйти из тэга влево: непустая правка коммитится, пустая удаляет тэг.
      event.preventDefault();
      const { index } = edit;
      if (!edit.text) {
        const next = commitEdit();
        if (index > 0) openEdit(next.indexOf(value[index - 1]), 'end', next);
        else focusTrailing('end');
      } else if (index > 0) {
        const next = commitEdit();
        openEdit(next.indexOf(value[index - 1]), 'end', next);
      }
    }
  };

  // Клик по свободному месту поля фокусирует ввод, не уводя фокус с поля.
  const handleFieldMouseDown = (event: ReactMouseEvent) => {
    const target = event.target as HTMLElement;
    if (!target.closest('input, button, .tag-input__chip')) {
      event.preventDefault();
      if (edit !== null) commitEdit();
      focusTrailing('end');
    }
  };

  return (
    <div
      ref={fieldRef}
      className="tag-input field-fade"
      onMouseDown={handleFieldMouseDown}
    >
      {value.map((tag, index) => (
        <Fragment key={`${index}:${tag}`}>
          {index > 0 && (
            // Между подтверждёнными тэгами — запятая и неразрывный пробел.
            <span className="tag-input__separator" aria-hidden="true">
              ,{'\u00A0'}
            </span>
          )}
          {edit?.index === index ? (
            // Правка на месте: ширину чипа держит невидимый текст-призрак,
            // инпут лежит поверх и совпадает по ширине с чипом без правки.
            <span className="tag tag-input__chip">
              <span className="tag-input__ghost" aria-hidden="true">
                {edit.text}
              </span>
              <input
                ref={editInputRef}
                className="tag-input__edit"
                value={edit.text}
                aria-label={t('taskModal.tags')}
                onChange={(event) => handleEditChange(event.target.value)}
                onCompositionStart={() => { composing.current = true; }}
                onCompositionEnd={(event) => {
                  composing.current = false;
                  handleEditChange(event.currentTarget.value);
                }}
                onKeyDown={handleEditKeyDown}
                onBlur={() => commitEdit()}
                autoComplete="off"
                spellCheck={false}
              />
            </span>
          ) : (
            <button
              type="button"
              className="tag"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => handleTagClick(tag)}
            >
              {tag}
            </button>
          )}
        </Fragment>
      ))}
      {edit === null && (
        // Оболочка ввода нового тэга: появляется сразу при наборе, а не по
        // запятой. Структура стабильна при «пусто ↔ текст» (инпут не
        // пересоздаётся и не теряет фокус); пустая оболочка — без вида,
        // инпут растянут на остаток ряда. Сепаратор «, » перед ней стоит
        // только после ввода/вставки запятой; при наборе без запятой
        // тэг идёт без разделителя, в конце ряда хвостовой запятой нет.
        <Fragment>
          {trailingSeparator && value.length > 0 && (
            // Хвостовая запятая появляется после ввода/вставки разделителя;
            // Enter-коммит и стирание влево снимают её. Пробел неразрывный —
            // не отбрасывается.
            <span className="tag-input__separator" aria-hidden="true">
              ,{'\u00A0'}
            </span>
          )}
          <span
            className={`tag tag-input__chip${input ? '' : ' tag-input__chip--empty'}`}
          >
            <span className="tag-input__ghost" aria-hidden="true">
              {input}
            </span>
            <input
              ref={inputRef}
              className="tag-input__edit"
              value={input}
              aria-label={t('taskModal.tags')}
              placeholder={
                value.length === 0 && !input ? t('taskModal.tagsPlaceholder') : ''
              }
              onChange={(event) => handleInputChange(event.target.value)}
              onCompositionStart={() => { composing.current = true; }}
              onCompositionEnd={(event) => {
                composing.current = false;
                handleInputChange(event.currentTarget.value);
              }}
              onKeyDown={handleInputKeyDown}
              onBlur={commitInput}
              autoComplete="off"
              spellCheck={false}
            />
          </span>
        </Fragment>
      )}
    </div>
  );
}
