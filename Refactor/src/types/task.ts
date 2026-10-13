export enum TaskStatus {
  Open = 'Open',
  Closed = 'Closed',
}

export const statusLabels: Record<TaskStatus, string> = {
  [TaskStatus.Open]: 'Открытые',
  [TaskStatus.Closed]: 'Закрытые',
};

export interface ITask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  createdAt: Date;
  dueDate?: Date;
  trackId: string;
}

export interface TaskDraft {
  title: string;
  description: string;
  dueDate?: Date;
}

export function getTaskStatuses(): TaskStatus[] {
  return Object.values(TaskStatus);
}