import type { ComponentType, RefObject, SVGProps } from 'react';
import { TASK_CUTS, TaskCut } from '../../types/task';
import { useTranslation } from '../../i18n/LangContext';
import type { TranslationKey } from '../../i18n/LangContext';
import { SegmentedControl, type SegmentActivation } from '../SegmentedControl/SegmentedControl';
import { Tooltip } from '../Tooltip/Tooltip';
import {
  IconBrand,
  IconConstructor,
  IconCourierBackpack,
  IconSaw,
  IconViewCarousel,
} from '../Icons';

interface CutSelectProps {
  value: TaskCut;
  onChange: (value: TaskCut, activation?: SegmentActivation) => void;
  /** Свитч «Скрыть выполненные»: фильтрует задачи с галочкой во всех разрезах. */
  hideCompleted: boolean;
  onHideCompletedChange: (next: boolean) => void;
  /** Пустая доска (нет треков): панель прозрачна и некликабельна. */
  empty?: boolean;
  /** Ref обёртки: шапка измеряет панель разрезов для смещения от вкладок выборки. */
  wrapperRef?: RefObject<HTMLDivElement>;
}

const CUT_LABELS: Record<TaskCut, TranslationKey> = {
  track: 'cut.tracks',
  assignee: 'cut.assignees',
  type: 'cut.types',
  tag: 'cut.tags',
};

const CUT_ICONS: Record<TaskCut, ComponentType<SVGProps<SVGSVGElement>>> = {
  track: IconViewCarousel,
  tag: IconBrand,
  type: IconConstructor,
  assignee: IconCourierBackpack,
};

// Переключатель разрезов списка задач — чипы-радио в группе-контейнере
// в шапке (по макету: иконка + подпись, активный чип выделен подложкой),
// справа — свитч «Скрыть выполненные» с пилой. Выбор применяется
// сразу и персистится вызовом onChange. На пустой доске (нет задач)
// панель не выводится содержимо: она прозрачна и некликабельна
// и появляется из прозрачности вместе с панелью выборок по первой задаче.
export function CutSelect({
  value,
  onChange,
  hideCompleted,
  onHideCompletedChange,
  empty = false,
  wrapperRef,
}: CutSelectProps) {
  const { t } = useTranslation();
  return (
    <div
      ref={wrapperRef}
      className={`main-header__cut-wrapper${
        empty ? ' main-header__cut-set--empty' : ''
      }`}
    >
      <SegmentedControl value={value} onChange={onChange} label={t('cut.legend')}
        className="main-header__cut-set" disabled={empty} options={TASK_CUTS.map((cut) => {
          const Icon = CUT_ICONS[cut];
          return { value: cut, label: t(CUT_LABELS[cut]), icon: <Icon /> };
        })} />
      {/* Подсказка под свитчем (хвост вверх) с кейкапами хоткея: кликабельна
          вся группа «пила + свитч», тултип центрируется по ней со сдвигом
          12px вправо. */}
      <Tooltip label={t('cut.hideCompleted')} keys={['shift', 'h']} placement="bottom" offsetX={12}>
        <button
          type="button"
          role="switch"
          aria-checked={hideCompleted}
          aria-label={t('cut.hideCompleted')}
          className={`cut-toggle${hideCompleted ? ' cut-toggle--on' : ''}`}
          onClick={() => onHideCompletedChange(!hideCompleted)}
        >
          <IconSaw className="cut-toggle__icon" />
          <span className="cut-toggle__track" aria-hidden="true">
            <span className="cut-toggle__thumb" />
          </span>
        </button>
      </Tooltip>
    </div>
  );
}
