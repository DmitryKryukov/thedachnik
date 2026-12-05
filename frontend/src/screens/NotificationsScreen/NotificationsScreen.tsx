import { ru, type TranslationKey } from '../../i18n/ru';
import { useTranslation } from '../../i18n/LangContext';
import { ToastCard } from '../../components/Toast/ToastCard';
import type { ToastKind } from '../../components/Toast/ToastContext';

// Опасные уведомления — дизайн Figma (заголовок + подпись).
const DANGER: Array<{ sort: TranslationKey; kind: ToastKind; title: TranslationKey; detail?: TranslationKey }> = [
  { sort: 'toast.importError', kind: 'error', title: 'toast.importError' },
  { sort: 'toast.importError', kind: 'error', title: 'toast.importError', detail: 'toast.importVersionError' },
  { sort: 'toast.importError', kind: 'error', title: 'toast.importError', detail: 'toast.importDuplicateError' },
  { sort: 'toast.importError', kind: 'error', title: 'toast.importError', detail: 'toast.importReferenceError' },
  { sort: 'toast.somethingWentWrong', kind: 'error', title: 'toast.somethingWentWrong', detail: 'toast.changesMayBeLost' },
];

// Ключи, для которых выводится не отдельный тост, а часть структурного опасного
// уведомления (title/detail) или служебный шаблон.
const EXCLUDED = new Set<TranslationKey>([
  'toast.copySuffix',
  'toast.importError',
  'toast.importVersionError',
  'toast.importDuplicateError',
  'toast.importReferenceError',
  'toast.somethingWentWrong',
  'toast.changesMayBeLost',
  'toast.storageError',
]);

function kindFor(key: string): ToastKind {
  if (key === 'toast.boardImported' || key === 'toast.taskImported' || key === 'toast.columnImported') return 'imported';
  if (key === 'toast.archiveDeleted') return 'info';
  if (key === 'toast.tagShortcutsCreated' || key === 'toast.assigneeShortcutsCreated') return 'shortcut';
  if (/error|failed|goneWrong|noTasks/i.test(key)) return 'error';
  if (/Created|Imported|Duplicated/i.test(key)) return 'created';
  if (/Archiv|archive/i.test(key)) return 'archived';
  if (/Saved/i.test(key)) return 'saved';
  if (/Copied/i.test(key)) return 'copied';
  if (/Stripped/i.test(key)) return 'stripped';
  if (/Merged/i.test(key)) return 'merged';
  if (/Moved/i.test(key)) return 'moved';
  if (/Pasted/i.test(key)) return 'pasted';
  if (/Cut/i.test(key)) return 'cut';
  return 'info';
}

type Entry = { sort: TranslationKey; kind: ToastKind; title: TranslationKey; detail?: TranslationKey };

const ENTRIES: Entry[] = [
  ...DANGER,
  ...(Object.keys(ru) as TranslationKey[])
    .filter((key) => key.startsWith('toast.') && !EXCLUDED.has(key))
    .map((key) => ({ sort: key, kind: kindFor(key), title: key })),
].sort((a, b) => a.sort.localeCompare(b.sort));

/** Справочная страница «/notifications»: все тосты приложения в дизайне Figma. */
export function NotificationsScreen() {
  const { t } = useTranslation();
  return (
    <main className="notifications">
      <h1 className="notifications__title">{t('notifications.title')}</h1>
      <ol className="notifications__list">
        {ENTRIES.map((item, index) => (
          <li key={item.title + (item.detail ?? '')} className="notifications__item">
            <span className="notifications__num">{index + 1}</span>
            <ToastCard
              kind={item.kind}
              message={t(item.title)}
              detail={item.detail ? t(item.detail) : undefined}
              isStatic
              onClose={() => {}}
            />
          </li>
        ))}
      </ol>
    </main>
  );
}