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
import { normalizeTagList, parseTagText } from '../../utils/tags';

interface TagInputProps {
  value: string[];
  onChange: (value: string[]) => void;
}

interface TagEdit {
  index: number;
  text: string;
  // Куда поставить курсор при входе в правку: «start» — при движении вправо,
  // «end» — при движении влево и клике по чипу.
  caret: Caret;
}

type Caret = 'start' | 'end';

function isSameTagList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

export function TagInput({ value, onChange }: TagInputProps) {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [edit, setEdit] = useState<TagEdit | null>(null);
  // Хвостовой сепаратор «, » в конце ряда: появляется только когда
  // пользователь ввёл запятую с клавиатуры — нажатием в инпуте ввода или
  // в правке тэга. Enter-коммит и стирание влево его снимают.
  const [trailingSeparator, setTrailingSeparator] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  // Фокус в инпут ввода после закрытия правки: на момент обработчика инпут
  // ещё не смонтирован (setEdit отложен), фокус восстанавливается эффектом.
  const pendingTrailingFocus = useRef<Caret | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  // Фейд по бокам чипа показываем, только когда текст реально не вмещается
  // (чип упёрся в max-width): измеряем переполнение по scrollWidth и вешаем
  // класс tag--overflow, который включает оверлеи. Класс добавляем напрямую
  // в DOM — className в JSX стабилен, React его не переписывает.
  const syncOverflow = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.querySelectorAll<HTMLElement>('.tag').forEach((chip) => {
      const overflow = chip.scrollWidth > chip.clientWidth + 1;
      chip.classList.toggle('tag--overflow', overflow);
    });
  }, []);

  useLayoutEffect(() => {
    syncOverflow();
  }, [value, edit, input, syncOverflow]);

  useEffect(() => {
    window.addEventListener('resize', syncOverflow);
    // Шрифт подгружается асинхронно — после него мерки меняются.
    document.fonts?.ready.then(syncOverflow);
    return () => window.removeEventListener('resize', syncOverflow);
  }, [syncOverflow]);

  const editIndex = edit?.index;
  const editCaret = edit?.caret;
  useEffect(() => {
    if (editIndex === undefined) return;
    const el = editInputRef.current;
    if (!el) return;
    el.focus();
    // Без выделения текста: Backspace должен удалять по букве.
    const position = editCaret === 'start' ? 0 : el.value.length;
    el.setSelectionRange(position, position);
  }, [editIndex, editCaret]);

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

  useEffect(() => {
    if (edit !== null || pendingTrailingFocus.current === null) return;
    const caret = pendingTrailingFocus.current;
    pendingTrailingFocus.current = null;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const position = caret === 'end' ? el.value.length : 0;
    el.setSelectionRange(position, position);
  }, [edit]);

  const commitInput = () => {
    if (!input.trim()) return;
    const next = normalizeTagList([...value, ...parseTagText(input)]);
    if (!isSameTagList(next, value)) onChange(next);
    setInput('');
    setTrailingSeparator(false);
  };

  // Коммит правки; возвращает число тэгов, в которое развернулась правка
  // (запятая вставляет блок), — нужно для сдвига индекса при перекидывании
  // курсора стрелками.
  const commitEdit = (): number => {
    if (edit === null) return 0;
    const parts = parseTagText(edit.text);
    const rest = value.filter((_, index) => index !== edit.index);
    const next =
      parts.length > 0
        ? normalizeTagList([
            ...rest.slice(0, edit.index),
            ...parts,
            ...rest.slice(edit.index),
          ])
        : rest;
    if (!isSameTagList(next, value)) onChange(next);
    setEdit(null);
    return parts.length;
  };

  const openEdit = (index: number, caret: Caret) =>
    setEdit({ index, caret, text: value[index] });

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === ',') {
      event.preventDefault();
      // Сепаратор «, » ставится только нажатием запятой: тэг коммитится,
      // после него появляется «, » и курсор встаёт сразу после пробела.
      // Запятая вставляется и на пустом инпуте — после введённых тэгов
      // (commitInput без текста ничего не коммитит, остаётся только «, »).
      commitInput();
      setTrailingSeparator(true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitInput();
    } else if (event.key === 'Backspace' && !input && value.length > 0) {
      event.preventDefault();
      // Вместо удаления тэга — фокус в его правку со стёртой последней буквой
      // (по кодпоинтам, чтобы не разрезать эмодзи); пустая правка — легальное
      // состояние: следующим бэкспейсом тэг удалится.
      setTrailingSeparator(false);
      const lastIndex = value.length - 1;
      const chars = Array.from(value[lastIndex]);
      setEdit({
        index: lastIndex,
        caret: 'end',
        text: chars.slice(0, -1).join(''),
      });
    } else if (
      event.key === 'ArrowLeft' &&
      event.currentTarget.selectionStart === 0 &&
      event.currentTarget.selectionEnd === 0
    ) {
      // Курсор перекидывается внутрь последнего тэга; набранный текст
      // остаётся в инпуте и коммитится при расфокусе.
      event.preventDefault();
      if (value.length > 0) openEdit(value.length - 1, 'end');
    }
  };

  const handleEditKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (edit === null) return;
    const el = event.currentTarget;
    const caretStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const caretEnd =
      el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
    if (event.key === ',' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitEdit();
      // Нажатая запятая — конец тэга и разделение: в конце ряда появляется
      // «, » (Enter коммитит без хвостовой запятой).
      if (event.key === ',') setTrailingSeparator(true);
      focusTrailing('end');
    } else if (event.key === 'Escape') {
      // Нативное всплытие останавливаем: synthetic stopPropagation не доходит
      // до document-листенера useModalFocus — иначе Escape закроет модалку.
      event.nativeEvent.stopPropagation();
      setEdit(null);
      focusTrailing('end');
    } else if (event.key === 'ArrowLeft' && caretStart) {
      // Из тэга влево: коммит правки, курсор в конец текста предыдущего.
      event.preventDefault();
      const { index } = edit;
      if (index === 0) return;
      commitEdit();
      openEdit(index - 1, 'end');
    } else if (event.key === 'ArrowRight' && caretEnd) {
      // Из тэга вправо: коммит правки, курсор в начало следующего,
      // после последнего — в инпут ввода.
      event.preventDefault();
      const { index } = edit;
      const parts = commitEdit();
      // Перекидываемся только при обычной правке (один тэг): при блоке из
      // запятой или очистке индексы соседа в старом списке ненадёжны.
      if (parts === 1 && index < value.length - 1) openEdit(index + 1, 'start');
      else focusTrailing('start');
    } else if (event.key === 'Backspace' && caretStart) {
      // Выйти из тэга влево: непустая правка коммитится, пустая удаляет тэг.
      event.preventDefault();
      const { index } = edit;
      if (!edit.text) {
        onChange(value.filter((_, i) => i !== index));
        setEdit(null);
        if (index > 0) openEdit(index - 1, 'end');
        else focusTrailing('end');
      } else if (index > 0) {
        commitEdit();
        openEdit(index - 1, 'end');
      }
    }
  };

  // Клик по свободному месту поля фокусирует ввод, не уводя фокус с поля.
  const handleFieldMouseDown = (event: ReactMouseEvent) => {
    const target = event.target as HTMLElement;
    if (!target.closest('input, button, .tag-input__chip')) {
      event.preventDefault();
      if (edit === null) focusTrailing('end');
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
            // Запятая между тэгами существует, только когда она реально
            // вставлена (коммит по нажатой запятой или блок из правки);
            // пробел после неё неразрывный — не отбрасывается при рендере.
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
                onChange={(event) =>
                  setEdit({ index, caret: edit.caret, text: event.target.value })
                }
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
              onClick={() => openEdit(index, 'end')}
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
        // только после нажатия запятой пользователем; при наборе без запятой
        // тэг идёт без разделителя, в конце ряда хвостовой запятой нет.
        <Fragment>
          {trailingSeparator && value.length > 0 && (
            // Хвостовая запятая появляется в конце только по нажатию запятой
            // с клавиатуры (в инпуте ввода или в правке); Enter-коммит и
            // стирание влево снимают её. Пробел после запятой неразрывный —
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
              placeholder={
                value.length === 0 && !input ? t('taskModal.tagsPlaceholder') : ''
              }
              onChange={(event) => setInput(event.target.value)}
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
