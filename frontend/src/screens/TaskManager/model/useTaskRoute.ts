// Deep links досок, выборок и задач: адрес (URL) — источник истины для
// модалки задачи и для «какой вид сейчас показан», состояние приложения —
// источник истины адреса после создания/импорт/удаления досок, выборки
// вкладки и переименований. Разбор и построение адресов — utils/deepLink.ts:
//   /{boardKey}-{boardSlug}                   — доска целиком;
//   /{boardKey}-{boardSlug}/{selId}-{selectionSlug} — режим «Задачи» активной
//                                               выборки (короткий идентификатор
//                                               и слаг; имена выборок не
//                                               уникальны, резолв — по id);
//   /{boardKey}-{boardSlug}/…/{taskKey}-{slug} — задача.
// Ключи (code/number/key) назначает сервер и присылает эхом PUT
// (см. boardRepository.applyDocumentKeys); слаги игнорируются при резолве.
import { useEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ITask } from '../../../types/task';
import type { BoardEntry, SelectionData } from '../../../utils/registryCodec';
import {
  boardPathOf,
  canonicalPath,
  parseDeepLinkPath,
  selectionPathOf,
  selectionShortId,
  selectionSlugOf,
  taskPathOf,
  type DeepLink,
  type DeepLinkSelection,
} from '../../../utils/deepLink';
import type { BoardApi } from './useBoard';
import type { BoardDialogsApi } from './useBoardDialogs';
import { useToast } from '../../../components/Toast/ToastContext';
import { useTranslation } from '../../../i18n/LangContext';

/** Вид выборки: вкладка «Задачи» добавляет слаг выборки в адрес. */
export interface TaskRouteSelection {
  tab: 'scope' | 'tasks';
  /** deep link ведёт в «Задачи» выборки: показать её и сделать активной. */
  showSelectionTasks: (selectionId: string) => void;
  /** deep link на доску без выборки: показать «Вся доска». */
  showWholeBoard: () => void;
}

export interface TaskRouteApi {
  /** Клик по задаче или её правка из фокус-меню: push адреса задачи. */
  onEditTaskOpened: (task: ITask) => void;
  /** Закрытие модалки задачи пользователем: адрес покидает задачу. */
  onEditTaskClosed: () => void;
}

export function useTaskRoute(
  board: BoardApi,
  dialogsRef: RefObject<BoardDialogsApi | null>,
  selection: TaskRouteSelection,
): TaskRouteApi {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const { t } = useTranslation();

  const activeBoardEntry = (): BoardEntry | null =>
    board.boards.find((entry) => entry.id === board.activeBoardId) ?? board.boards[0] ?? null;
  const activeSelectionEntry = (): SelectionData | null =>
    board.selections.find((item) => item.id === board.activeSelectionId) ?? null;

  // Сегмент выборки появляется в адресе только у режима «Задачи» активной
  // выборки: из «Плана» и «Вся доска» задача адресуется через доску.
  const selectionForUrl = (): { id: string; name: string } | null =>
    selection.tab === 'tasks' ? activeSelectionEntry() : null;

  // Адреса строятся по карте ключей (useBoard.keys): у задачи в состоянии её
  // может не быть — ключ назначает сервер и приходит в отдельное хранилище.
  const boardAddress = (entry: BoardEntry | null): string | null =>
    entry ? boardPathOf({ name: entry.name, key: board.keys.boardKeyById.get(entry.id) ?? entry.key }) : null;
  const taskAddress = (
    entry: BoardEntry | null,
    task: Pick<ITask, 'id' | 'title' | 'key'>,
  ): string | null =>
    entry ? taskPathOf(
      { name: entry.name, key: board.keys.boardKeyById.get(entry.id) ?? entry.key },
      { title: task.title, key: board.keys.taskKeyById.get(task.id) ?? task.key },
      selectionForUrl(),
    ) : null;
  // Адрес без задачи: доска целиком или режим «Задачи» активной выборки.
  const stateAddress = (entry: BoardEntry | null): string | null => {
    const chosen = selectionForUrl();
    return chosen && entry ? selectionPathOf({ name: entry.name, key: board.keys.boardKeyById.get(entry.id) ?? entry.key }, chosen) : boardAddress(entry);
  };

  // Первый заход на адрес (ссылка, перезагрузка, логин по deep link) —
  // модалка задачи появляется без анимации появления. Стартовая запись
  // истории имеет ключ location.key === 'default'.
  const directEntryRef = useRef(location.key === 'default');
  const instantUsedRef = useRef(false);
  // Задача, которую считает открытой роутер: guard от повторного открытия и
  // от транзиентов «модалка ещё не догнала адрес».
  const openTaskIdRef = useRef<string | null>(null);
  // Закрытие модалки по Back: адрес уже правильный, состояние его догоняет —
  // писать адрес из состояния в этот момент нельзя.
  const suppressRouteWriteRef = useRef(false);
  // Адрес, из которого была открыта задача: закрытие модалки возвращает
  // историю на эту запись (navigate(-1)), и её адрес мог быть порождён
  // состоянием — «План» выборки живёт по адресу доски. Переразбор такого
  // адреса как deep link включал «Вся доска» и гасил выборку, а вместе с ней
  // панель скоупа и планирование при закрытии модалки.
  const returnToRef = useRef<string | null>(null);
  // Адрес, который роутер уже разобрал: на каждый новый pathname работает
  // шаг «адрес → состояние», на прочие обновления — «состояние → адрес».
  const appliedUrlRef = useRef<string | null>(null);

  // Навигация «состояние → адрес» ведёт к адресу, порождённому самим
  // состоянием. Такой адрес не должен переразбираться шагом «адрес →
  // состояние»: иначе канонизация «Плана» выборки в адрес доски трактуется
  // как приказ показать «Вся доска», и выборка выключается (тот же эффект
  // даёт закрытие задачи, открытой из «Плана»).
  const writeAddress = (path: string, options?: { replace?: boolean }) => {
    appliedUrlRef.current = path;
    navigate(path, options);
  };

  const onEditTaskOpened = (task: ITask) => {
    openTaskIdRef.current = task.id;
    const path = taskAddress(activeBoardEntry(), task);
    // Ключ мог ещё не приехать (новая задача до первого сохранения, офлайн):
    // задача открывается без адреса, URL догонит её в applyState.
    if (path) {
      returnToRef.current = location.pathname;
      navigate(path, { state: { taskEntry: true } });
    }
  };

  const onEditTaskClosed = () => {
    openTaskIdRef.current = null;
    const parsed = parseDeepLinkPath(location.pathname);
    // Адрес задачи не держался (новая задача без ключа) — закрытие без адреса.
    if (parsed.kind !== 'task') {
      returnToRef.current = null;
      return;
    }
    const state = location.state as { taskEntry?: boolean } | null;
    // Клик внутри приложения — назад по истории; прямой заход — replace на
    // адрес доски/выборки (история не растёт). Вид при закрытии не меняется:
    // возврат по истории «свой» (поверхность задачи — запись, из которой её
    // открыли), а replace-адрес помечен состоянием через writeAddress.
    if (state?.taskEntry) navigate(-1);
    else {
      returnToRef.current = null;
      writeAddress(stateAddress(activeBoardEntry()) ?? '/', { replace: true });
    }
  };

  // Сегмент выборки (идентификатор и слаг) → выборка целевой доски.
  const findSelection = (boardEntry: BoardEntry, segment: DeepLinkSelection | null): SelectionData | null => {
    if (!segment) return null;
    // Резолв по идентификатору — как у ключей досок и задач: имена выборок не
    // уникальны. Слаг уточняет идентификатор при его редком совпадении; старые
    // адреса без идентификатора догоняются матчем по слагу имени.
    const byId = segment.id
      ? boardEntry.selections.filter((item) => selectionShortId(item.id) === segment.id)
      : [];
    return byId.find((item) => selectionSlugOf(item.name) === segment.slug)
      ?? byId[0]
      ?? boardEntry.selections.find((item) => selectionSlugOf(item.name) === segment.segment)
      ?? null;
  };

  // Шаг «адрес → состояние»: deep link резолвится только по ключам (и по
  // слагу выборки — у выборки нет ключа); слаги канонизируются тихо через
  // replace. «Не найдено» объявляется лишь когда сервер подтвердил документ
  // (AC-006), поэтому на медленной сети, в офлайне и на первом входе нового
  // пользователя (у его только что созданной доски ключи ещё не выданы)
  // ложных тостов нет. Возвращаемое значение — «адрес решён»: пока ключ
  // может появиться в ближайшем ответе, резолв откладывается и повторяется
  // после прихода ключей — так /ZAD-1-… нового аккаунта не шлёпается в
  // «не найдено», а открывает свою же доску. `preserveView` — адрес порождён
  // состоянием (возврат на запись, из которой была открыта задача): команда
  // вида («Вся доска»/«Задачи» выборки) из него не читается, всё остальное
  // (канонизация, «не найдено», закрытие висящей модалки) работает как обычно.
  const applyUrl = (pathname: string, parsed: DeepLink, preserveView = false): boolean => {
    const activeBoard = activeBoardEntry();

    if (parsed.kind === 'root') {
      // Корень превращается в адрес активной доски, как только есть ключ.
      const path = stateAddress(activeBoard);
      if (path) navigate(path, { replace: true });
      return true;
    }

    const boardEntry = parsed.kind === 'invalid'
      ? undefined
      : board.keys.boardByKey.get(parsed.board.key);

    if (!boardEntry) {
      if (!board.serverSynced) return false;
      showToast(t('toast.boardNotFound'), { kind: 'error' });
      navigate(stateAddress(activeBoard) ?? '/', { replace: true });
      return true;
    }

    // Задача/выборка лежит не на активной доске: показываем её доску
    // (персистентно) и оставшуюся часть адреса разбираем уже для неё.
    if (boardEntry.id !== board.activeBoardId) board.switchBoard(boardEntry.id);

    // Сегмент выборки: режим «Задачи» этой выборки (резолв по идентификатору).
    const selectionSegment = parsed.kind === 'selection'
      ? parsed.selection
      : (parsed.kind === 'task' ? parsed.selection : null);
    const selectionEntry = findSelection(boardEntry, selectionSegment);
    if (selectionSegment && !selectionEntry) {
      if (!board.serverSynced) return false;
      showToast(t('toast.selectionNotFound'), { kind: 'error' });
      navigate(boardAddress(boardEntry) ?? '/', { replace: true });
      return true;
    }

    // Синхронизация вида: слаг выборки в адресе (список или задача внутри
    // выборки) показывает её «Задачи» — закрытие модалки задачи вернёт на
    // список выборки; адрес доски без выборки уводит в «Вся доска». Задача
    // без слага выборки вид не трогает: она может быть открыта и из «Плана».
    // Из адреса, порождённого состоянием (preserveView), команда вида не
    // читается: «План» выборки живёт по адресу доски, и его переразбор
    // трактовался бы как приказ показать «Вся доска».
    if (preserveView) {
      // Вид остаётся за состоянием.
    } else if (selectionEntry && (board.activeSelectionId !== selectionEntry.id || selection.tab !== 'tasks')) {
      selection.showSelectionTasks(selectionEntry.id);
    } else if (!selectionEntry && board.activeSelectionId && parsed.kind === 'board') {
      selection.showWholeBoard();
    }

    const boardPath = boardAddress(boardEntry) ?? '/';
    if (parsed.kind !== 'task') {
      const path = (selectionEntry ? selectionPathOf(boardEntry, selectionEntry) : boardPath) ?? boardPath;
      if (!canonicalPath(pathname, path)) navigate(path, { replace: true });
      // Back/Forward на список закрывает висящую модалку задачи.
      if (dialogsRef.current?.entity.kind === 'editTask') {
        suppressRouteWriteRef.current = true;
        openTaskIdRef.current = null;
        dialogsRef.current.closeTaskSilently();
      }
      return true;
    }

    const found = board.keys.taskByKey.get(parsed.task.key);
    const task = found && found.boardId === boardEntry.id ? found.task : null;
    if (!task) {
      if (!board.serverSynced) return false;
      showToast(t('toast.taskNotFound'), { kind: 'error' });
      navigate(selectionEntry ? selectionPathOf(boardEntry, selectionEntry) ?? boardPath : boardPath, { replace: true });
      return true;
    }

    if (task.archived) {
      showToast(t('toast.taskArchivedLink'), { kind: 'error' });
      navigate(selectionEntry ? selectionPathOf(boardEntry, selectionEntry) ?? boardPath : boardPath, { replace: true });
      return true;
    }

    const taskPath = taskPathOf(boardEntry, { title: task.title, key: board.keys.taskKeyById.get(task.id) ?? task.key },
      selectionEntry) ?? boardPath;
    if (!canonicalPath(pathname, taskPath)) navigate(taskPath, { replace: true });

    if (openTaskIdRef.current !== task.id) {
      openTaskIdRef.current = task.id;
      // Прямой заход (или «логин → сразу задача») — без анимации появления;
      // Back/Forward и клики внутри — обычная анимация.
      const instant = directEntryRef.current && !instantUsedRef.current;
      instantUsedRef.current = true;
      dialogsRef.current?.openTaskFromRoute(task.id, instant);
    }
    return true;
  };

  // Шаг «состояние → адрес»: адрес догоняет то, что сделало приложение
  // (смена выборки или её вкладки «План»/«Задачи», создание/импорт/удаление
  // досок, появление ключей, переименование задачи в открытой модалке).
  const applyState = (parsed: DeepLink) => {
    const activeBoard = activeBoardEntry();
    const entity = dialogsRef.current?.entity;

    if (suppressRouteWriteRef.current) {
      if (entity?.kind !== 'editTask') suppressRouteWriteRef.current = false;
      return;
    }

    // Открытая модалка задачи сама держит адрес: ключ мог только что приехать
    // (создание → «сохранить и остаться»), слаг мог смениться (переименование),
    // вид мог переключиться в «Задачи» выборки.
    if (entity?.kind === 'editTask') {
      const task = board.state.tasks.find((item) => item.id === entity.taskId) ?? null;
      const path = task ? taskAddress(activeBoard, task) : null;
      if (path && normalizePath(location.pathname) !== normalizePath(path)) {
        // Replace: запись истории не растёт — закрытие уведёт на список.
        writeAddress(path, { replace: true });
      }
      return;
    }

    // Создание задачи и служебные модалки адресом не управляют.
    if (entity?.kind !== 'closed') return;

    if (parsed.kind === 'root') {
      const path = stateAddress(activeBoard);
      if (path) writeAddress(path, { replace: true });
      return;
    }
    // Адрес задачи без открытой модалки — транзиент её открытия.
    if (parsed.kind === 'task') return;

    // Адрес списка должен совпадать с видимым состоянием: «Задачи» выборки
    // добавляют слаг выборки, «План» и «Вся доска» убирают его. Переход
    // «Задачи → План» внутри выборки только меняет адрес: выборка остаётся
    // открытой (адрес пишется состоянием и не разбирается как новый deep
    // link).
    const path = stateAddress(activeBoard);
    if (path && !canonicalPath(location.pathname, path)) writeAddress(path);
  };

  useEffect(() => {
    const pathname = location.pathname;
    // Пока доска грузится: никаких решений и ни одного тоста «не найдено».
    if (board.loading) return;

    const parsed = parseDeepLinkPath(pathname);
    // Возврат на запись, из которой была открыта задача (закрытие модалки по
    // X/Escape/«Сохранить» зовёт navigate(-1), Back браузера — pop сам): это
    // «свой» адрес, команда вида из него не читается — закрытие задачи не
    // гасит выборку, панель скоупа и планирование. Одноразово: следующие
    // переходы по этому адресу сами решают себя как обычно.
    const ownReturn = returnToRef.current !== null
      && normalizePath(pathname) === normalizePath(returnToRef.current);
    if (ownReturn) returnToRef.current = null;
    // Новый адрес решает сам себя (резолв по ключам и слагам выборок);
    // прочие обновления — состояние догоняет адрес правками replace (ключи
    // из PUT, переименования, смена вида выборки, создание и удаление досок).
    if (appliedUrlRef.current !== pathname) {
      // Нерешённый адрес (ключ неизвестен, а документ ещё не подтверждён)
      // не «съедается»: резолв повторится следующим эффектом после прихода
      // ключей или подтверждения документа (AC-006). До тех пор он не мешает
      // шагу «состояние → адрес»: на пустом аккаунте у состояния ещё нет
      // адреса (ключи не выданы), а офлайн-кэш продолжает держать адрес
      // за видом, как и прежде.
      appliedUrlRef.current = applyUrl(pathname, parsed, ownReturn) ? pathname : null;
      if (appliedUrlRef.current === pathname) return;
    }
    applyState(parsed);
    // Намеренно без списка зависимостей: шаг сравнивает прошлые значения сам,
    // реагируя и на ключи из PUT, и на правки состояния.
  });

  return { onEditTaskOpened, onEditTaskClosed };
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/u, '') || '/';
}
