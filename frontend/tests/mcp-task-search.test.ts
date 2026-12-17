import test from 'node:test';
import assert from 'node:assert/strict';
import contract from '../../tests/fixtures/search.json';
import { matchesSearchQuery } from '../src/utils/taskSearch';
import { TaskStatus, type ITask, type TaskPriority } from '../src/types/task';
import type { IAssignee } from '../src/types/assignee';

// Контракт языка поиска задач («+» — И внутри группы, «|» — ИЛИ между
// группами, подстрока без учёта регистра) общий для фронтенда и бэкенда:
// кейсы лежат в tests/fixtures/search.json и прогоняются на обеих сторонах
// (backend/tests/Feature/TaskSearchContractTest.php). Ярлыки полей приходят
// из фикстуры, чтобы обе стороны считали одинаково.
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
}

interface FixtureCase {
  name: string;
  query: string;
  task: FixtureTask;
  assignees?: Array<{ id: string; name: string }>;
  matches: boolean;
}

const fixture = contract as unknown as { labels: Record<string, string>; cases: FixtureCase[] };

// Ярлыки из фикстуры: RU-ключи полей (cut.withoutType, priority.*) для обеих
// локалей, недостающие ключи возвращают себя.
const translate = (key: string) => fixture.labels[key] ?? String(key);

for (const testCase of fixture.cases) {
  test(`контракт поиска: ${testCase.name}`, () => {
    const raw = testCase.task;
    const task: ITask = {
      id: raw.id ?? '',
      title: raw.title ?? '',
      description: raw.description ?? '',
      status: raw.status === 'Closed' ? TaskStatus.Closed : TaskStatus.Open,
      createdAt: new Date(raw.createdAt ?? ''),
      trackId: raw.trackId ?? '',
      type: raw.type,
      priority: raw.priority as TaskPriority | undefined,
      tags: [...(raw.tags ?? [])],
      assignees: [...(raw.assignees ?? [])],
    };
    const assignees: IAssignee[] = (testCase.assignees ?? []).map((assignee) => ({ id: assignee.id, name: assignee.name }));
    assert.equal(matchesSearchQuery(task, testCase.query, translate, assignees), testCase.matches, testCase.name);
  });
}
