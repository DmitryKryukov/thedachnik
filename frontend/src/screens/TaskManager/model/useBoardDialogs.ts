import { useCallback, useState } from 'react';
import type { ComponentProps } from 'react';
import type { TaskModal } from '../../../components/Modals/TaskModal';
import type { TrackModal } from '../../../components/Modals/TrackModal';
import type { TrackEditModal } from '../../../components/Modals/TrackEditModal';
import type { TagModal } from '../../../components/Modals/TagModal';
import type { TagEditModal } from '../../../components/Modals/TagEditModal';
import type { TypeModal } from '../../../components/Modals/TypeModal';
import type { TypeEditModal } from '../../../components/Modals/TypeEditModal';
import type { AssigneeModal } from '../../../components/Modals/AssigneeModal';
import type { AssigneeEditModal } from '../../../components/Modals/AssigneeEditModal';
import type { ITask, TaskCut, TaskDraft } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import type { ITag } from '../../../types/tag';
import type { IType } from '../../../types/type';
import type { IAssignee } from '../../../types/assignee';
import { cutSectionValue, CUT_NONE_KEY, type CutSection } from '../../../utils/taskCuts';
import { taskCommands, taskFromDraft } from '../../../domain/board/taskCommands';
import { trackCommands } from '../../../domain/board/trackCommands';
import { tagCommands, uniqueTagName } from '../../../domain/board/tagCommands';
import { typeCommands, uniqueTypeName } from '../../../domain/board/typeCommands';
import { assigneeCommands } from '../../../domain/board/assigneeCommands';
import { isSeparatorName } from '../../../utils/separatorName';
import { useTranslation } from '../../../i18n/LangContext';
import { useToast } from '../../../components/Toast/ToastContext';
import type { BoardApi } from './useBoard';
import type { BoardUpdate } from '../../../domain/board/types';
import type { ScopeInsert } from '../../../domain/board/selectionCommands';
import type { MetaDialogValue } from '../../../components/Modals/MetaDialog';

type EntityDialog = { kind: 'closed' }
  | { kind: 'createTask'; trackId?: string; prefill?: Partial<TaskDraft> }
  | { kind: 'editTask'; taskId: string; fromFocus: boolean; instant?: boolean }
  | { kind: 'createTrack' } | { kind: 'editTrack'; trackId: string }
  | { kind: 'createTag' } | { kind: 'editTag'; tagName: string; tagId?: string }
  | { kind: 'createType' } | { kind: 'editType'; typeName: string; typeId?: string }
  | { kind: 'createAssignee' } | { kind: 'editAssignee'; assigneeId: string }
  | { kind: 'createBoard' } | { kind: 'editBoard'; boardId: string }
  | { kind: 'createSelection' } | { kind: 'editSelection'; selectionId: string };
type UtilityDialog = 'settings' | 'account' | 'hotkeys' | 'help' | null;

/** Точки интеграции deep links (useTaskRoute): адрес задачи держит её модалку. */
export interface BoardDialogsRoute {
  /** Модалку задачи открыл пользователь — URL должен вести на задачу. */
  onEditTaskOpened?: (task: ITask) => void;
  /** Модалку задачи закрыл пользователь — URL должен покинуть задачу. */
  onEditTaskClosed?: () => void;
}

export function useBoardDialogs(board: BoardApi, saveTaskDraftOnClose: boolean,
  // Создание выборки показывает её «План» (эталон ноябрьской сборки);
  // сохранение правки выборки сразу переключает на неё.
  onSelectionCreated?: () => void, onSelectionSaved?: (id: string) => void,
  // Режим «Задачи» выборки: созданная задача сразу входит в её скоуп.
  scopeInsert?: ScopeInsert,
  // Deep links: открытие и закрытие модалки задачи двигают адрес (useTaskRoute).
  route?: BoardDialogsRoute) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [entity, setEntity] = useState<EntityDialog>({ kind: 'closed' });
  const [utility, setUtility] = useState<UtilityDialog>(null);
  const closeEntity = useCallback(() => setEntity({ kind: 'closed' }), []);
  // Закрытие модалки задачи всплывает в deep links: адрес покидает задачу.
  const closeTaskDialog = useCallback(() => {
    setEntity({ kind: 'closed' });
    route?.onEditTaskClosed?.();
  }, [route]);
  // Открытие модалки задачи по deep link: роутер сам держит адрес задачи,
  // навигация отсюда не нужна. `instant` — прямой заход: без анимации входа.
  const openTaskFromRoute = useCallback((taskId: string, instant = false) => {
    setEntity({ kind: 'editTask', taskId, fromFocus: false, instant });
  }, []);
  // Закрытие по сигналу роутера (Back/Forward): адрес уже сменился, никакой
  // навигации закрытие не должно порождать.
  const closeTaskSilently = useCallback(() => {
    setEntity((current) => (current.kind === 'editTask' ? { kind: 'closed' } : current));
  }, []);
  const closeUtility = useCallback(() => setUtility(null), []);
  const openTrack = () => setEntity({ kind: 'createTrack' });
  // Редирект пустой доски: сепараторы доску не делают непустой — диалог
  // создания задач ведёт в модалку трека, пока нет треков-колонок.
  const openTask = (trackId?: string) => {
    const tracks = board.read().tracks;
    if (trackId) {
      if (!tracks.some((track) => !track.archived && track.id === trackId)) { openTrack(); return; }
      setEntity({ kind: 'createTask', trackId });
      return;
    }
    if (!tracks.some((track) => !track.archived && !track.separator)) { openTrack(); return; }
    setEntity({ kind: 'createTask' });
  };
  const openTaskInSection = (section: CutSection, cut: TaskCut) => {
    if (!board.read().tracks.some((track) => !track.archived && !track.separator)) { openTrack(); return; }
    const value = cutSectionValue(cut, section.key);
    let prefill: Partial<TaskDraft> = {};
    if (section.key !== CUT_NONE_KEY && value !== null) {
      if (cut === 'assignee') prefill = { assignees: [value] };
      if (cut === 'tag') prefill = { tags: [section.title] };
      // Каноническое написание сущности типа — из заголовка секции.
      if (cut === 'type') prefill = { type: section.title };
    }
    setEntity({ kind: 'createTask', prefill });
  };
  const editTask = (task: ITask, fromFocus = false) => {
    setEntity({ kind: 'editTask', taskId: task.id, fromFocus });
    // Клик/фокус-меню: deep link толкает адрес задачи вперёд (push) —
    // Back вернёт на доску (useTaskRoute).
    route?.onEditTaskOpened?.(task);
  };
  const editTrack = (track: ITrack) => setEntity({ kind: 'editTrack', trackId: track.id });
  const openTag = () => setEntity({ kind: 'createTag' });
  // Правка по id: у сепараторов может повторяться имя — линии сравниваются
  // по id, у обычных тегов id нет (идентичность — имя).
  const editTag = (tag: ITag) => setEntity({ kind: 'editTag', tagName: tag.name, tagId: tag.id });
  const openType = () => setEntity({ kind: 'createType' });
  const editType = (type: IType) => setEntity({ kind: 'editType', typeName: type.name, typeId: type.id });
  const openAssignee = () => setEntity({ kind: 'createAssignee' });
  const editAssignee = (assignee: IAssignee) => setEntity({ kind: 'editAssignee', assigneeId: assignee.id });

  const saveTask = (draft: TaskDraft, keepOpen: boolean) => {
    if (entity.kind === 'createTask') {
      const trackId = draft.trackId || entity.trackId
        || board.read().tracks.find((track) => !track.archived)?.id || '';
      const task = taskFromDraft(draft, trackId, crypto.randomUUID(), new Date(), t('taskModal.titleNew'));
      const created: BoardUpdate = taskCommands.create(task);
      if (!board.execute(scopeInsert ? scopeInsert(created, [task.id]) : created, 'createTask')) return;
      showToast(t('toast.taskCreated', { name: task.title }), { kind: 'created' });
      if (keepOpen) setEntity({ kind: 'editTask', taskId: task.id, fromFocus: false });
      else closeEntity();
    } else if (entity.kind === 'editTask') {
      if (board.execute(taskCommands.update(entity.taskId, draft), 'updateTask')) showToast(t('toast.taskSaved', { name: draft.title }), { kind: 'saved' });
      if (!keepOpen) closeTaskDialog();
    }
  };
  const createTrack: ComponentProps<typeof TrackModal>['onSubmit'] = (name, color, icon, excludedFromCuts, completeOnMove) => {
    const track: ITrack = { id: crypto.randomUUID(), name: name.trim() || t('track.new'), color, icon,
      excludedFromCuts: excludedFromCuts || undefined, completeOnMove: completeOnMove || undefined };
    board.execute(trackCommands.create(track), 'createTrack');
    if (isSeparatorName(track.name)) showToast(t('toast.separatorCreated'), { kind: 'created' });
    else showToast(t('toast.trackCreated', { name: track.name }), { kind: 'created' });
    return track;
  };
  // Настраиваемое удаление линии: trash-иконка в модалке правки и пункт
  // меню «Удалить» ведут сюда. Задач у линии нет (инвариант правила).
  const deleteTrack = (id: string) => {
    if (board.execute(trackCommands.remove(id), 'deleteTrack')) showToast(t('toast.separatorDeleted'), { kind: 'archived' });
  };
  const deleteTagById = (id: string) => {
    const tag = board.read().tags.find((item) => item.id === id);
    if (tag && board.execute(tagCommands.remove(tag), 'deleteTag')) showToast(t('toast.separatorDeleted'), { kind: 'archived' });
  };
  const deleteTypeById = (id: string) => {
    const type = board.read().types.find((item) => item.id === id);
    if (type && board.execute(typeCommands.remove(type), 'deleteType')) showToast(t('toast.separatorDeleted'), { kind: 'archived' });
  };
  const deleteAssigneeById = (id: string) => {
    if (board.execute(assigneeCommands.remove(id), 'deleteAssignee')) showToast(t('toast.separatorDeleted'), { kind: 'archived' });
  };
  const taskProps: ComponentProps<typeof TaskModal> = {
    open: entity.kind === 'createTask' || entity.kind === 'editTask',
    boardId: board.activeBoardId,
    task: entity.kind === 'editTask' ? board.state.tasks.find((task) => task.id === entity.taskId) ?? null : null,
    tracks: board.state.tracks,
    targetTrackId: entity.kind === 'createTask' ? entity.trackId : undefined,
    prefill: entity.kind === 'createTask' ? entity.prefill : undefined,
    instantOverlay: entity.kind === 'editTask' && entity.fromFocus,
    // Прямой заход по deep link: модалка появляется без анимации входа.
    instant: entity.kind === 'editTask' ? entity.instant : undefined,
    saveTaskDraftOnClose,
    onClose: entity.kind === 'editTask' ? closeTaskDialog : closeEntity,
    types: board.state.types,
    assigneeList: (board.state.assignees ?? []).filter((item) => !item.archived),
    onSubmit: (draft) => saveTask(draft, false), onSaveKeepOpen: (draft) => saveTask(draft, true),
    // Закрытие остаётся за модалкой (handleArchive зовёт onClose — как и
    // остальные модалки правки). Повторное закрытие отсюда давало второй
    // onEditTaskClosed → второй navigate(-1) → «внезапный» прыжок по истории
    // на лишнюю запись назад после удаления задачи.
    onArchive: (id) => {
      if (board.execute(taskCommands.archive(id), 'archiveTask')) {
        showToast(t('toast.taskArchived', { name: board.state.tasks.find((task) => task.id === id)?.title ?? '' }), { kind: 'archived' });
      }
    },
  };
  const trackProps: ComponentProps<typeof TrackModal> = {
    open: entity.kind === 'createTrack', onClose: closeEntity,
    onSubmit: (...args) => { createTrack(...args); closeEntity(); },
    onSaveKeepOpen: (name, color, icon, excludedFromCuts, completeOnMove) => {
      const track: ITrack = { id: crypto.randomUUID(), name: name.trim() || t('track.new'), color, icon, excludedFromCuts, completeOnMove };
      board.execute(trackCommands.create(track), 'createTrack');
      if (isSeparatorName(track.name)) showToast(t('toast.separatorCreated'), { kind: 'created' });
      else showToast(t('toast.trackCreated', { name: track.name }), { kind: 'created' });
      setEntity({ kind: 'editTrack', trackId: track.id });
    },
  };
  const trackEditProps: ComponentProps<typeof TrackEditModal> = {
    open: entity.kind === 'editTrack',
    track: entity.kind === 'editTrack' ? board.state.tracks.find((track) => track.id === entity.trackId) : undefined,
    onClose: closeEntity,
    onSave: (id, name, color, icon) => {
      if (board.execute(trackCommands.update(id, { name, color, icon }), 'renameTrack')) showToast(t('toast.trackSaved', { name }), { kind: 'saved' });
    },
    onArchive: (id) => {
      // Trash-иконка модалки правки: у линии она удаляет сепаратор,
      // у трека-колонки — архивирует.
      const track = board.read().tracks.find((item) => item.id === id);
      if (track?.separator) deleteTrack(id);
      else if (board.execute(trackCommands.archive(id), 'archiveTrack')) showToast(t('toast.trackArchived', { name: track?.name ?? '' }), { kind: 'archived' });
    },
    onToggleTrackCutsExclusion: (id, enabled) => { board.execute(trackCommands.update(id, { excludedFromCuts: enabled || undefined }), 'excludeTrackFromCuts'); },
    onToggleTrackCompleteOnMove: (id, enabled) => { board.execute(trackCommands.update(id, { completeOnMove: enabled || undefined }), 'completeOnMove'); },
  };
  const createTag = (name: string, color: ITag['color'], icon: ITag['icon'], completeOnAdd?: boolean) => {
    const active = board.read().tags.filter((tag) => !tag.archived);
    // Свежая линия получает id сразу: имена у сепараторов повторяются —
    // правка «сохранить и остаться» должна найти именно её, а не старую.
    const nextName = uniqueTagName(active, name.trim() || t('tag.new'));
    const separator = isSeparatorName(nextName);
    const tag: ITag = {
      name: nextName,
      ...(separator ? { id: crypto.randomUUID() } : {}),
      ...(color ? { color } : {}),
      ...(icon ? { icon } : {}),
      ...(completeOnAdd ? { completeOnAdd: true } : {}),
    };
    board.execute(tagCommands.create(tag), 'createTag');
    if (separator) showToast(t('toast.separatorCreated'), { kind: 'created' });
    else showToast(t('toast.tagCreated', { name: tag.name }), { kind: 'created' });
    return tag;
  };
  const tagProps: ComponentProps<typeof TagModal> = {
    open: entity.kind === 'createTag', onClose: closeEntity,
    onSubmit: (...args) => { createTag(...args); closeEntity(); },
    onSaveKeepOpen: (name, color, icon, completeOnAdd) => {
      const tag = createTag(name, color, icon, completeOnAdd);
      setEntity({ kind: 'editTag', tagName: tag.name, tagId: tag.id });
    },
  };
  const tagEditProps: ComponentProps<typeof TagEditModal> = {
    open: entity.kind === 'editTag',
    // Правка по id для линий: имена у сепараторов могут повторяться.
    tag: entity.kind === 'editTag'
      ? board.state.tags.find((tag) => entity.tagId ? tag.id === entity.tagId : tag.name === entity.tagName)
      : undefined,
    onClose: closeEntity,
    onSave: (previous, name, color, icon, tagId) => {
      if (board.execute(tagCommands.update(previous, { name, color, icon }, tagId), 'updateTag')) {
        const savedName = tagId
          ? (board.state.tags.find((tag) => tag.id === tagId)?.name ?? name)
          : uniqueTagName(board.state.tags.filter((tag) => tag.name.toLowerCase() !== previous.toLowerCase() && !tag.archived), name.trim() || previous);
        showToast(t('toast.tagSaved', { name: savedName }), { kind: 'saved' });
        if (entity.kind === 'editTag') setEntity(entity.tagId
          ? { kind: 'editTag', tagName: name || previous, tagId: entity.tagId }
          : { kind: 'editTag', tagName: (name || previous).trim() || previous });
      }
    },
    onToggleCompleteOnAdd: (name, enabled, tagId) => {
      board.execute(tagCommands.update(name, { completeOnAdd: enabled || undefined }, tagId), 'updateTag');
    },
    onArchive: (name, tagId) => {
      // У линии trash удаляет сепаратор, у обычного тега — архивирует.
      if (tagId) deleteTagById(tagId);
      else if (board.execute(tagCommands.archive(name), 'archiveTag')) showToast(t('toast.tagArchived', { name }), { kind: 'archived' });
    },
  };
  const createType = (name: string, color: IType['color'], icon: IType['icon'], completeOnAdd?: boolean) => {
    const active = board.read().types.filter((type) => !type.archived);
    // Свежая линия получает id сразу: имена у сепараторов повторяются —
    // правка «сохранить и остаться» должна найти именно её, а не старую.
    const nextName = uniqueTypeName(active, name.trim() || t('type.new'));
    const separator = isSeparatorName(nextName);
    const type: IType = {
      name: nextName,
      ...(separator ? { id: crypto.randomUUID() } : {}),
      ...(color ? { color } : {}),
      ...(icon ? { icon } : {}),
      ...(completeOnAdd ? { completeOnAdd: true } : {}),
    };
    board.execute(typeCommands.create(type), 'createType');
    if (separator) showToast(t('toast.separatorCreated'), { kind: 'created' });
    else showToast(t('toast.typeCreated', { name: type.name }), { kind: 'created' });
    return type;
  };
  const typeProps: ComponentProps<typeof TypeModal> = {
    open: entity.kind === 'createType', onClose: closeEntity,
    onSubmit: (...args) => { createType(...args); closeEntity(); },
    onSaveKeepOpen: (name, color, icon, completeOnAdd) => {
      const type = createType(name, color, icon, completeOnAdd);
      setEntity({ kind: 'editType', typeName: type.name, typeId: type.id });
    },
  };
  const typeEditProps: ComponentProps<typeof TypeEditModal> = {
    open: entity.kind === 'editType',
    // Правка по id для линий: имена у сепараторов могут повторяться.
    type: entity.kind === 'editType'
      ? board.state.types.find((type) => entity.typeId ? type.id === entity.typeId : type.name === entity.typeName)
      : undefined,
    onClose: closeEntity,
    onSave: (previous, name, color, icon, typeId) => {
      if (board.execute(typeCommands.update(previous, { name, color, icon }, typeId), 'updateType')) {
        const savedName = typeId
          ? (board.state.types.find((type) => type.id === typeId)?.name ?? name)
          : uniqueTypeName(board.state.types.filter((type) => type.name.toLowerCase() !== previous.toLowerCase() && !type.archived), name.trim() || previous);
        showToast(t('toast.typeSaved', { name: savedName }), { kind: 'saved' });
        if (entity.kind === 'editType') setEntity(entity.typeId
          ? { kind: 'editType', typeName: name || previous, typeId: entity.typeId }
          : { kind: 'editType', typeName: (name || previous).trim() || previous });
      }
    },
    onToggleCompleteOnAdd: (name, enabled, typeId) => {
      board.execute(typeCommands.update(name, { completeOnAdd: enabled || undefined }, typeId), 'updateType');
    },
    onArchive: (name, typeId) => {
      // У линии trash удаляет сепаратор, у обычного типа — архивирует.
      if (typeId) deleteTypeById(typeId);
      else if (board.execute(typeCommands.archive(name), 'archiveType')) showToast(t('toast.typeArchived', { name }), { kind: 'archived' });
    },
  };
  const createAssignee = (name: string, color: IAssignee['color'], avatar?: string) => {
    // Идентичность исполнителя — id, имена могут повторяться:
    // уникализации и числителя нет.
    const assignee: IAssignee = {
      id: crypto.randomUUID(),
      name: name.trim() || t('assignee.new'),
      ...(color ? { color } : {}),
      ...(avatar ? { avatar } : {}),
    };
    board.execute(assigneeCommands.create(assignee), 'createAssignee');
    if (isSeparatorName(assignee.name)) showToast(t('toast.separatorCreated'), { kind: 'created' });
    else showToast(t('toast.assigneeCreated'), { kind: 'created' });
    return assignee;
  };
  const assigneeProps: ComponentProps<typeof AssigneeModal> = {
    open: entity.kind === 'createAssignee', onClose: closeEntity,
    onSubmit: (...args) => { createAssignee(...args); closeEntity(); },
    onSaveKeepOpen: (name, color, avatar) => {
      const assignee = createAssignee(name, color, avatar);
      setEntity({ kind: 'editAssignee', assigneeId: assignee.id });
    },
  };
  const assigneeEditProps: ComponentProps<typeof AssigneeEditModal> = {
    open: entity.kind === 'editAssignee',
    assignee: entity.kind === 'editAssignee'
      ? (board.state.assignees ?? []).find((item) => item.id === entity.assigneeId)
      : undefined,
    onClose: closeEntity,
    // Имя — произвольное: повтор не блокируется, задачи не переписываются.
    onSave: (id, name, color, avatar) => {
      if (board.execute(assigneeCommands.update(id, { name, color, avatar }), 'updateAssignee')) {
        showToast(t('toast.assigneeSaved'), { kind: 'saved' });
      }
    },
    onArchive: (id) => {
      // У линии trash удаляет сепаратор, у обычного исполнителя —
      // архивирует.
      const assignee = (board.read().assignees ?? []).find((item) => item.id === id);
      if (assignee?.separator) deleteAssigneeById(id);
      else if (board.execute(assigneeCommands.archive(id), 'archiveAssignee')) showToast(t('toast.assigneeArchived'), { kind: 'archived' });
    },
  };
  // Доски и выборки (реестр v5): диалоги меты с общим компонентом MetaDialog.
  const openCreateBoard = () => setEntity({ kind: 'createBoard' });
  const openEditBoard = (boardId: string) => setEntity({ kind: 'editBoard', boardId });
  const openCreateSelection = () => setEntity({ kind: 'createSelection' });
  const openEditSelection = (selectionId: string) => setEntity({ kind: 'editSelection', selectionId });

  const boardMetaProps = {
    open: entity.kind === 'createBoard' || entity.kind === 'editBoard',
    editing: entity.kind === 'editBoard'
      ? (() => {
          const entry = board.boards.find((item) => item.id === entity.boardId);
          return entry ? { id: entry.id, name: entry.name, icon: entry.icon, color: entry.color } : undefined;
        })()
      : undefined,
    titleKey: entity.kind === 'editBoard' ? 'board.titleEdit' : 'board.titleNew',
    placeholderKey: 'board.namePlaceholder',
    errorKey: 'board.nameError',
    // Создание доски — без обязательного имени: пустое поле даёт
    // «Новая доска» (эталон); правка остаётся строгой.
    allowEmptyName: entity.kind === 'createBoard',
    submitKey: 'board.create',
    confirmTitleKey: 'confirm.titleBoard',
    confirmTextKey: 'confirm.textBoard',
    deleteAriaKey: 'board.deleteBoard',
    deleteDisabled: entity.kind === 'editBoard' && board.boards.length <= 1,
    disabledDeleteTooltipKey: 'board.lastBoardTooltip',
    onSubmit: (value: MetaDialogValue) => {
      if (entity.kind === 'editBoard') {
        board.updateBoardMeta(entity.boardId, value);
        showToast(t('toast.boardSaved'), { kind: 'saved' });
      } else {
        board.createBoard(value.name || t('board.new'), value);
        showToast(t('toast.boardCreated'), { kind: 'created' });
      }
    },
    onDelete: entity.kind === 'editBoard'
      ? () => {
          board.deleteBoard(entity.boardId);
          showToast(t('toast.boardDeleted'), { kind: 'archived' });
        }
      : undefined,
    onClose: closeEntity,
  } as const;

  const selectionMetaProps = {
    open: entity.kind === 'createSelection' || entity.kind === 'editSelection',
    editing: entity.kind === 'editSelection'
      ? (() => {
          const selection = board.selections.find((item) => item.id === entity.selectionId);
          return selection ? { id: selection.id, name: selection.name, icon: selection.icon, color: selection.color } : undefined;
        })()
      : undefined,
    titleKey: entity.kind === 'editSelection' ? 'selection.titleEdit' : 'selection.titleNew',
    placeholderKey: 'selection.namePlaceholder',
    errorKey: 'selection.nameError',
    // Создание выборки — без обязательного имени: пустое поле даёт
    // «Новая выборка» (эталон); правка остаётся строгой.
    allowEmptyName: entity.kind === 'createSelection',
    submitKey: 'selection.create',
    confirmTitleKey: 'confirm.titleSelection',
    confirmTextKey: 'confirm.textSelection',
    deleteAriaKey: 'selection.deleteSelection',
    onSubmit: (value: MetaDialogValue) => {
      if (entity.kind === 'editSelection') {
        if (board.updateSelection(entity.selectionId, value)) {
          showToast(t('toast.selectionSaved'), { kind: 'saved' });
          // «Сохранить» в правке выборки сразу переключает на неё (эталон).
          onSelectionSaved?.(entity.selectionId);
        }
      } else {
        board.createSelection(value.name || t('selection.newName'), { icon: value.icon, color: value.color });
        showToast(t('toast.selectionCreated'), { kind: 'created' });
        onSelectionCreated?.();
      }
    },
    onDelete: entity.kind === 'editSelection'
      ? () => {
          board.deleteSelection(entity.selectionId);
          showToast(t('toast.selectionDeleted'), { kind: 'archived' });
        }
      : undefined,
    onClose: closeEntity,
  } as const;

  return { entity, utility, setUtility, closeUtility, isOpen: entity.kind !== 'closed' || utility !== null,
    openTask, openTaskInSection, openTaskFromRoute, closeTaskSilently,
    openTrack, editTask, editTrack, openTag, editTag, openType, editType,
    openAssignee, editAssignee, deleteTrack, deleteTagById, deleteTypeById, deleteAssigneeById,
    openCreateBoard, openEditBoard, openCreateSelection, openEditSelection,
    taskProps, trackProps, trackEditProps, tagProps, tagEditProps, typeProps, typeEditProps,
    assigneeProps, assigneeEditProps, boardMetaProps, selectionMetaProps };
}

export type BoardDialogsApi = ReturnType<typeof useBoardDialogs>;
