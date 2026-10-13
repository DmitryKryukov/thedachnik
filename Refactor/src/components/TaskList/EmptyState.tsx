import { ZeroStateBottom, ZeroStateTop } from '../Graphics';

interface EmptyStateProps {
  message?: string;
}

export function EmptyState({ message = 'Нет задач' }: EmptyStateProps) {
  return (
    <li className="task task--zero">
      <ZeroStateTop height={29} />
      <h2 className="task__title">{message}</h2>
      <ZeroStateBottom />
    </li>
  );
}