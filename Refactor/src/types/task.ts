export enum TaskStatus {
  Open = 'Open',
  Closed = 'Closed',
}

export const TASK_TYPES = [
  'new-component',
  'improvement',
  'tokens',
  'docs',
  'epic',
  'other',
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const DEFAULT_TASK_TYPE: TaskType = 'new-component';

export const TASK_PRIORITIES = ['minor', 'normal', 'major'] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const DEFAULT_TASK_PRIORITY: TaskPriority = 'normal';

export const ASSIGNEES = ['Ася', 'Влад', 'Дима', 'Оля'] as const;

export type Assignee = (typeof ASSIGNEES)[number];

export interface ITask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  createdAt: Date;
  trackId: string;
  type?: TaskType;
  priority?: TaskPriority;
  assignees?: string[];
  tags?: string[];
  archived?: boolean;
}

export interface TaskDraft {
  title: string;
  description: string;
  type?: TaskType;
  priority?: TaskPriority;
  assignees?: string[];
  tags?: string[];
}

export function getTaskStatuses(): TaskStatus[] {
  return Object.values(TaskStatus);
}
