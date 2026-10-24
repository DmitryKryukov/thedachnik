import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Track } from '../../../components/Track/Track';
import { TaskCard } from '../../../components/TaskList/TaskCard';
import { TaskSection } from '../../../components/TaskList/TaskSection';
import { syncMergeGhost } from '../../../hooks/useTaskDrag';
import type { Assignee } from '../../../types/task';
import { assigneeSectionColor } from '../../../utils/assigneeAvatars';
import { CUT_NONE_KEY, tagSectionKey } from '../../../utils/taskCuts';
import { useTranslation } from '../../../i18n/LangContext';
import type { BoardState } from '../../../domain/board/types';
import type { BoardView } from '../model/useBoardView';
import type { BoardDragApi } from '../model/useBoardDrag';

interface Props { state: BoardState; view: BoardView; dragApi: BoardDragApi }

export function BoardDragLayer({ state, view, dragApi }: Props) {
  const { t } = useTranslation();
  const { tasks, tracks } = state;
  const { cut, cutSections, cutInstances, cutTotals, tasksByTrack, totalTasksByTrack, emptyMessage } = view;
  const { mergeGhostRef, mergeLabelRef } = dragApi;
  const { drag, targetTrackId, targetSectionId, mergeTargetId, ghostRef,
    cmdAddSectionId: cmdAddSectionIdRaw } = dragApi.taskDrag;
  const { drag: trackDrag, ghostRef: trackGhostRef } = dragApi.trackDrag;
  const { drag: tagDrag, ghostRef: tagGhostRef } = dragApi.tagDrag;
  const taskSourceTrack = drag
    ? tracks.find((track) => track.id === drag.task.trackId)
    : undefined;
  const taskTargetTrack = drag
    ? tracks.find((track) => track.id === targetTrackId)
    : undefined;
  // Тинт госта повторяет оттенок колонки под курсором — как в разрезе
  // «по трекам» (цвет трека-цели с фолбэком на трек-источник), так и в
  // альтернативных: цветной считается секция под курсором (именованные
  // секции исполнителей), вне её гост красится цветом секции-источника
  // инстанса; нейтральные значения остаются на базовом фоне.
  const taskGhostTrackId =
    cut === 'track'
      ? taskTargetTrack
        ? taskTargetTrack.color
        : taskSourceTrack?.color
      : undefined;
  const taskGhostSectionColor =
    cut === 'assignee' && drag
      ? (targetSectionId && targetSectionId in assigneeSectionColor
          ? assigneeSectionColor[targetSectionId as Assignee]
          : drag.sourceSectionKey && drag.sourceSectionKey in assigneeSectionColor
            ? assigneeSectionColor[drag.sourceSectionKey as Assignee]
            : undefined)
      : undefined;
  const taskGhostColor = taskGhostTrackId ?? taskGhostSectionColor;

  // Задача под курсором в режиме шифт-слияния: появляется стопкой
  // под гостом. Драгаемую саму на себя не объединяют.
  const mergeTargetTask =
    drag && mergeTargetId && mergeTargetId !== drag.task.id
      ? tasks.find((task) => task.id === mergeTargetId)
      : undefined;

  // Команд-пилюля «Добавить …»: секция под курсором в команд-режиме.
  // Над секцией «Без …» пилюля скрыта (дроп там — no-op). Стопка слияния
  // и пилюля взаимоисключающи (приоритет модификаторов в useTaskDrag),
  // поэтому общий mergeLabelRef безопасен.
  const cmdAddSectionId =
    drag && cmdAddSectionIdRaw && cmdAddSectionIdRaw !== CUT_NONE_KEY
      ? cmdAddSectionIdRaw
      : null;
  const cmdAddSection = cmdAddSectionId
    ? cutSections.find((section) => section.key === cmdAddSectionId)
    : undefined;

  // Плавный приезд карточки цели — только при первом наведении внутри
  // трека: трек текущей цели сравнивается с треком предыдущей (реф
  // держит трек из последнего закоммиченного рендера). Подмена внутри
  // того же трека — мгновенная, с покачиванием.
  const prevMergeTrackIdRef = useRef<string | null>(null);
  const mergeTrackId = mergeTargetTask?.trackId ?? null;

  useEffect(() => {
    if (!drag) {
      // Драг закончился: память трека сбрасывается, чтобы первое наведение
      // нового драга снова сыграло приезд.
      prevMergeTrackIdRef.current = null;
    } else if (mergeTargetId === drag.task.id) {
      // Наведение на саму себя (id драгаемой карточки от findMergeTarget):
      // стопка скрыта, память подмены сбрасывается — следующее наведение
      // на любую задачу снова сыграет приезд (поднятие + блюр), а не
      // мгновенную подмену с покачиванием.
      prevMergeTrackIdRef.current = null;
    } else if (mergeTrackId !== null) {
      // Проход через гэп 4px между карточками во время драга (нет цели)
      // не сбрасывает трек — иначе подмена в том же треке сыграла бы приезд.
      prevMergeTrackIdRef.current = mergeTrackId;
    }
  }, [drag, mergeTargetId, mergeTrackId]);

  // Решение об анимации замораживается на ключ цели и живёт в рефе:
  // на ререндах с той же целью класс не пересчитывается, иначе смена
  // класса на живом элементе перезапустила бы анимацию (Shift посреди
  // драга включает граб-режим и ререндерит TaskManager с той же целью).
  const mergeStackRef = useRef<{ key: string | null; cls: string }>({
    key: null,
    cls: 'drag-task-backdrop--stack-in',
  });
  const targetKey = mergeTargetTask?.id ?? null;
  if (targetKey !== mergeStackRef.current.key) {
    mergeStackRef.current = {
      key: targetKey,
      cls:
        targetKey === null ||
        mergeTargetTask!.trackId !== prevMergeTrackIdRef.current
          ? 'drag-task-backdrop--stack-in'
          : 'drag-task-backdrop--stack-sway',
    };
  }
  const mergeStackClass = targetKey === null ? '' : mergeStackRef.current.cls;

  // Синхронизация порталов стопки с гостом при появлении цели (и при
  // подмене): left/top госта уже переехали инлайном от pointermove, а
  // React-стиль обёртки держит стартовые координаты драга; высота бокса
  // госта нужна, чтобы панелька считалась от его центра.
  useLayoutEffect(() => {
    const ghost = ghostRef.current;
    const float = mergeGhostRef.current;
    if (targetKey === null || !ghost || !float) return;
    float.style.height = `${ghost.offsetHeight}px`;
    syncMergeGhost(ghost, float, mergeLabelRef.current);
  }, [targetKey]);

  // Начальная позиция команд-пилюли при появлении/подмене секции: гост
  // уже стоит на координатах драга, syncMergeGhost без стопки ставит
  // только метку (left/top инлайном ставит pointermove, rotate — тоже).
  useLayoutEffect(() => {
    const ghost = ghostRef.current;
    const label = mergeLabelRef.current;
    if (cmdAddSectionId === null || !ghost || !label) return;
    syncMergeGhost(ghost, null, label);
  }, [cmdAddSectionId]);

  return <>
      {drag && (
        <div
          ref={ghostRef}
          className="drag-ghost"
          style={{
            width: drag.width,
            left: drag.x - drag.offsetX,
            top: drag.y - drag.offsetY,
          }}
        >
          <div
            className="drag-task-backdrop"
            style={
              taskGhostColor
                ? {
                    ['--track-color' as string]: `var(--track-${taskGhostColor})`,
                  }
                : undefined
            }
          >
            <div className="task task--drag-source">
              <TaskCard task={drag.task} track={cut !== 'track' ? taskSourceTrack : undefined} tags={view.tags} />
            </div>
          </div>
        </div>
      )}
      {drag && mergeTargetTask && (
        <>
          {/* Стопка-цель: портал в body — бокс-копия госта с его rotate.
              Внутри transform-предка Chrome не сэмплирует страницу за
              панелькой (см. syncMergeGhost в useTaskDrag). */}
          {createPortal(
            <div
              ref={mergeGhostRef}
              className="drag-ghost__merge-float"
              style={{
                width: drag.width,
                left: drag.x - drag.offsetX,
                top: drag.y - drag.offsetY,
              }}
            >
              <div
                key={mergeTargetTask.id}
                className={`drag-task-backdrop ${mergeStackClass}`}
                style={
                  taskGhostColor
                    ? {
                        ['--track-color' as string]: `var(--track-${taskGhostColor})`,
                      }
                    : undefined
                }
              >
                <div className="task">
                  <TaskCard task={mergeTargetTask}
                    track={cut !== 'track' ? tracks.find((track) => track.id === mergeTargetTask.trackId) : undefined}
                    tags={view.tags} />
                </div>
              </div>
            </div>,
            document.body,
          )}
          {/* Панелька «Объединить с»: неповёрнутый родитель, позиция
              вычисляется геометрией повёрнутой сборки; rotate висит на
              самой панели — transform на элементе блюр не ломает. */}
          {createPortal(
            <p ref={mergeLabelRef} className="drag-ghost__merge-label">
              {t('drag.mergeLabel')}
            </p>,
            document.body,
          )}
        </>
      )}
      {drag && cmdAddSection && !mergeTargetTask && (
        // Пилюля «Добавить …» команд-режима: тот же класс панельки, та же
        // геометрия под гостом (positionLabelUnderGhost). Над секцией
        // «Без …» не рендерится (cmdAddSectionId уже null), дроп — no-op.
        createPortal(
          <p ref={mergeLabelRef} className="drag-ghost__merge-label">
            {t(
              cut === 'assignee' ? 'drag.addAssignee' : 'drag.addTag',
              { name: cmdAddSection.title },
            )}
          </p>,
          document.body,
        )
      )}
    {trackDrag && (
        <div
          ref={trackGhostRef}
          className="drag-ghost drag-ghost--track"
          style={{
            width: trackDrag.width,
            left: trackDrag.x - trackDrag.offsetX,
            top: trackDrag.y - trackDrag.offsetY,
            ['--track-ghost-max-height' as string]:
              trackDrag.maxHeight != null
                ? `${trackDrag.maxHeight}px`
                : undefined,
          }}
        >
          <Track
            track={trackDrag.entity}
            tasks={tasksByTrack.get(trackDrag.entity.id) ?? []}
            taskCount={totalTasksByTrack.get(trackDrag.entity.id) ?? 0}
            emptyMessage={emptyMessage}
            isDropTarget={false}
            isDragSource={false}
            draggingTaskId={null}
            onAddTask={() => {}}
            onEdit={() => {}}
            onToggleStatus={() => {}}
            onCardPointerDown={() => {}}
            onTaskContextMenu={() => {}}
            onHeaderPointerDown={() => {}}
            onEditTrack={() => {}}
            onDuplicateTrack={() => {}}
            onCutTrackTasks={() => {}}
            onCopyTrackTasks={() => {}}
            onPasteTrackTasks={() => {}}
            onSortTrack={() => {}}
            onArchiveTrack={() => {}}
            onArchiveTasks={() => {}}
          />
        </div>
      )}
      {tagDrag && (() => {
        // Гост колонки тега — бокс-копия секции: те же задачи и счётчик,
        // никакой интерактивности. Ключ секции кодирует имя тега.
        const key = tagSectionKey(tagDrag.entity.name);
        const section = cutSections.find((item) => item.key === key);
        if (!section) return null;
        return (
          <div
            ref={tagGhostRef}
            className="drag-ghost drag-ghost--track"
            style={{
              width: tagDrag.width,
              left: tagDrag.x - tagDrag.offsetX,
              top: tagDrag.y - tagDrag.offsetY,
              ['--track-ghost-max-height' as string]:
                tagDrag.maxHeight != null
                  ? `${tagDrag.maxHeight}px`
                  : undefined,
            }}
          >
            <TaskSection
              cut="tag"
              section={section}
              tag={tagDrag.entity}
              tracks={view.activeTracks}
              tasks={cutInstances.get(key) ?? []}
              taskCount={cutTotals.get(key) ?? 0}
              emptyMessage={emptyMessage}
              isDropTarget={false}
              draggingTaskId={null}
              onAddTask={() => {}}
              onSortSection={() => {}}
              onEdit={() => {}}
              onToggleStatus={() => {}}
              onCardPointerDown={() => {}}
              onTaskContextMenu={() => {}}
            />
          </div>
        );
      })()}

  </>;
}
