import test from 'node:test';
import assert from 'node:assert/strict';
import contract from '../../tests/fixtures/mcp-ops.json';
import { taskCommands } from '../src/domain/board/taskCommands';
import { tagCommands } from '../src/domain/board/tagCommands';
import { boardCommands } from '../src/domain/board/trackCommands';
import { pruneSelections } from '../src/domain/board/selectionCommands';
import type { BoardState, TaskPosition } from '../src/domain/board/types';
import { TaskStatus, type ITask, type TaskDraft, type TaskPriority } from '../src/types/task';
import { normalizeTagList } from '../src/utils/tags';

// Контракт операций MCP («документ до → вызов инструмента → документ после»)
// общий для фронтенда и бэкенда: кейсы лежат в tests/fixtures/mcp-ops.json и
// прогоняются на обеих сторонах — PHP (backend/tests/Feature/McpOpsFixtureTest.php)
// гоняет реальные MCP-инструменты, здесь вызов инструмента зеркалится
// доменными командами. Результирующая доска должна совпасть с «документом
// после» в канонической форме (как canonicalBoard на бэкенде; порядок
// массивов — часть контракта).

interface FixtureTask {
  id?: string;
  title?: string;
  description?: string;
  status?: string;
  createdAt?: Date | string;
  trackId?: string;
  type?: string;
  priority?: string;
  tags?: string[];
  assignees?: string[];
  archived?: boolean;
}

interface FixtureColumn {
  id?: string;
  name?: string;
  archived?: boolean;
}

interface FixtureSelection {
  id?: string;
  name?: string;
  taskIds?: string[];
}

interface FixtureBoard {
  tracks?: FixtureColumn[];
  tasks?: FixtureTask[];
  tags?: FixtureColumn[];
  types?: FixtureColumn[];
  assignees?: FixtureColumn[];
  selections?: FixtureSelection[];
}

interface FixtureCase {
  name: string;
  board: FixtureBoard;
  tool: { name: string; arguments: Record<string, unknown> };
  after: FixtureBoard;
}

const asString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const asStringArray = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.map((item) => String(item)) : undefined;

const asStatus = (value: unknown): TaskStatus => (value === 'Closed' ? TaskStatus.Closed : TaskStatus.Open);

// Сборка BoardState из фикстурного «документа»: createdAt — датой, статус —
// доменным enum, остальные поля ITask проходят как есть.
function buildBoard(board: FixtureBoard): BoardState {
  return {
    tasks: (board.tasks ?? []).map((task) => ({
      id: task.id ?? '',
      title: task.title ?? '',
      description: task.description ?? '',
      status: asStatus(task.status),
      createdAt: new Date(task.createdAt ?? ''),
      trackId: task.trackId ?? '',
      type: task.type,
      priority: task.priority as TaskPriority | undefined,
      tags: [...(task.tags ?? [])],
      assignees: [...(task.assignees ?? [])],
      archived: task.archived,
    })),
    tracks: (board.tracks ?? []).map((track) => ({ id: track.id ?? '', name: track.name ?? '', archived: track.archived })),
    tags: (board.tags ?? []).map((tag) => ({ name: tag.name ?? '', archived: tag.archived })),
    types: (board.types ?? []).map((type) => ({ name: type.name ?? '', archived: type.archived })),
    assignees: (board.assignees ?? []).map((assignee) => ({ id: assignee.id ?? '', name: assignee.name ?? '', archived: assignee.archived })),
    selections: (board.selections ?? []).map((selection) => ({
      id: selection.id ?? '',
      name: selection.name ?? '',
      taskIds: [...(selection.taskIds ?? [])],
    })),
  };
}

// Черновик задачи: задача «до», слитая с аргументами вызова инструмента.
function draftFrom(before: ITask, args: Record<string, unknown>): TaskDraft {
  return {
    title: asString(args.title) ?? before.title,
    description: asString(args.description) ?? before.description,
    type: 'type' in args ? (asString(args.type) ?? undefined) : before.type,
    priority: (args.priority as TaskPriority | undefined) ?? before.priority,
    assignees: asStringArray(args.assignees) ?? before.assignees,
    tags: asStringArray(args.tags) ?? before.tags,
    trackId: asString(args.track) ?? before.trackId,
  };
}

function taskPosition(args: Record<string, unknown>): TaskPosition {
  if (args.position === 'start') return 0;
  // 'after' — за якорной задачей, 'end' и отсутствие позиции — в конец секции.
  if (args.position === 'after') return { anchorTaskId: String(args.after_task ?? ''), side: 'after' };
  return undefined;
}

// Зеркало вызова MCP-инструмента доменными командами.
function applyTool(board: BoardState, tool: FixtureCase['tool']): BoardState {
  const args = tool.arguments;
  switch (tool.name) {
    case 'task_update': {
      const id = String(args.task ?? '');
      const before = board.tasks.find((task) => task.id === id);
      assert.ok(before, `задача ${id} есть в документе «до»`);
      return taskCommands.update(id, draftFrom(before, args))(board);
    }
    case 'task_merge': {
      // Слияние удаляет задачу-источник: членство выборок чистится так же,
      // как в истории (commitBoard заворачивает любую операцию в pruneSelections).
      return pruneSelections(taskCommands.merge(String(args.source ?? ''), String(args.target ?? ''))(board));
    }
    case 'task_append_description': {
      const id = String(args.task ?? '');
      const before = board.tasks.find((task) => task.id === id);
      assert.ok(before, `задача ${id} есть в документе «до»`);
      const existing = before.description.trim();
      const text = String(args.text ?? '').trim();
      const description = existing === '' ? text : existing + '\n\n' + text;
      return taskCommands.update(id, { ...draftFrom(before, {}), description })(board);
    }
    case 'task_create': {
      const task: ITask = {
        id: String(args.id ?? ''),
        title: String(args.title ?? ''),
        description: asString(args.description) ?? '',
        status: asStatus(args.status ?? 'Open'),
        createdAt: new Date(String(args.created_at ?? '')),
        trackId: String(args.track ?? ''),
        type: asString(args.type),
        priority: args.priority as TaskPriority | undefined,
        assignees: asStringArray(args.assignees),
        tags: normalizeTagList(asStringArray(args.tags) ?? []),
      };
      return taskCommands.insert(task, String(args.track ?? ''), taskPosition(args))(board);
    }
    case 'column_strip':
      // В контракте только разрез «по тегам».
      return tagCommands.strip(String(args.column ?? ''))(board);
    case 'column_archive':
      return tagCommands.archive(String(args.column ?? ''))(board);
    case 'board_delete_archive':
      // Удаление архива убирает задачи: членство выборок чистится тем же
      // pruneSelections, что и после слияния.
      return pruneSelections(boardCommands.deleteArchive()(board));
    default:
      throw new Error(`Неизвестный MCP-инструмент: ${String((tool as { name?: unknown }).name)}`);
  }
}

const epochSeconds = (value: Date | string | undefined): number => {
  const time = value instanceof Date ? value.getTime() : new Date(value ?? '').getTime();
  return Number.isNaN(time) ? 0 : time / 1000;
};

// Каноническая форма для сравнения «документа после» с результатом: без
// серверных ключей, даты — по секундам (зеркало canonicalBoard из
// backend/tests/Feature/McpOpsFixtureTest.php). Порядок массивов сохраняется.
function canonicalBoard(board: FixtureBoard) {
  const column = (item: FixtureColumn) => ({ name: item.name ?? '', archived: !!item.archived });
  return {
    tracks: (board.tracks ?? []).map(column),
    tasks: (board.tasks ?? []).map((task) => ({
      id: task.id ?? '',
      title: task.title ?? '',
      description: task.description ?? '',
      status: task.status ?? 'Open',
      createdAt: epochSeconds(task.createdAt),
      trackId: task.trackId ?? '',
      type: task.type ?? null,
      priority: task.priority ?? null,
      tags: [...(task.tags ?? [])],
      assignees: [...(task.assignees ?? [])],
      archived: !!task.archived,
    })),
    tags: (board.tags ?? []).map(column),
    types: (board.types ?? []).map(column),
    assignees: (board.assignees ?? []).map((item) => ({ name: item.name ?? '', archived: !!item.archived, id: item.id ?? '' })),
    selections: (board.selections ?? []).map((selection) => ({
      id: selection.id ?? '',
      name: selection.name ?? '',
      taskIds: [...(selection.taskIds ?? [])],
    })),
  };
}

const fixture = contract as unknown as { cases: FixtureCase[] };

for (const testCase of fixture.cases) {
  test(`контракт MCP: ${testCase.name}`, () => {
    const before = buildBoard(testCase.board);
    const result = applyTool(before, testCase.tool);
    assert.deepEqual(canonicalBoard(result), canonicalBoard(testCase.after), testCase.name);
  });
}
