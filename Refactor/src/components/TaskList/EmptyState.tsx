import { ZeroStateTop } from '../Graphics';
import { useTranslation } from '../../i18n/LangContext';

interface EmptyStateProps {
  message?: string;
}

export function EmptyState({ message }: EmptyStateProps) {
  const { t } = useTranslation();
  return (
    <li className="task--zero">
      <ZeroStateTop height={29} />
      <h2 className="task__title">{message ?? t('empty.none')}</h2>
    </li>
  );
}