import { useLayoutEffect, useRef, type Ref } from 'react';
import { SearchBar } from './SearchBar';
import { StatusFilter } from './StatusFilter';
import { CutSelect } from './CutSelect';
import { UserMenu } from './UserMenu';
import { NotificationButton } from './NotificationButton';
import { BoardSelect } from './BoardSelect';
import { SelectionSelect } from './SelectionSelect';
import { TaskStatus, TaskCut } from '../../types/task';
import type { AvatarEmotion } from '../../types/uiColor';
import { Logo } from '../Graphics';
import { SegmentedControl, type SegmentActivation } from '../SegmentedControl/SegmentedControl';
import type { BoardApi } from '../../screens/TaskManager/model/useBoard';
import type { SelectionTab } from '../../utils/boardViewStorage';
import { useTranslation } from '../../i18n/LangContext';

interface HeaderProps {
  board: BoardApi;
  selectionTab: SelectionTab;
  userName: string;
  avatarEmotion: AvatarEmotion;
  searchValue: string;
  status: TaskStatus | '';
  cut: TaskCut;
  /** Свитч «Скрыть выполненные»: фильтрует задачи с галочкой во всех разрезах. */
  hideCompleted: boolean;
  /** Пустая доска (нет задач): панелька разрезов прозрачна и некликабельна. */
  cutPanelEmpty?: boolean;
  /** Пустая доска (нет задач): панель выборок прозрачна и некликабельна. */
  selectionPanelEmpty?: boolean;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: TaskStatus | '') => void;
  onCutChange: (value: TaskCut, activation?: SegmentActivation) => void;
  onHideCompletedChange: (next: boolean) => void;
  onSelectionTabChange: (tab: SelectionTab) => void;
  onCreateBoard: () => void;
  onEditBoard: (id: string) => void;
  onCreateSelection: () => void;
  onEditSelection: (id: string) => void;
  onPrepareSettings: () => void;
  onOpenSettings: () => void;
  onOpenSubscription: () => void;
  onOpenHotkeys: () => void;
  onOpenHelp: () => void;
  onLogout: () => void;
  onImportBoard: (file: File) => void;
  onExportBoard: () => void;
  searchInputRef?: Ref<HTMLInputElement>;
}

// Шапка (эталон ноябрьской сборки): слева логотип, центр — поиск и разрезы,
// справа — меню досок, уведомления и аккаунт; под строкой — контрол выборок
// со вкладками «План»/«Задачи».
export function Header({
  board,
  selectionTab,
  userName,
  avatarEmotion,
  searchValue,
  status,
  cut,
  hideCompleted,
  cutPanelEmpty,
  selectionPanelEmpty,
  onSearchChange,
  onStatusChange,
  onCutChange,
  onHideCompletedChange,
  onSelectionTabChange,
  onCreateBoard,
  onEditBoard,
  onCreateSelection,
  onEditSelection,
  onPrepareSettings,
  onOpenSettings,
  onOpenSubscription,
  onOpenHotkeys,
  onOpenHelp,
  onLogout,
  onImportBoard,
  onExportBoard,
  searchInputRef,
}: HeaderProps) {
  const { t } = useTranslation();
  const headerRef = useRef<HTMLElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const cutRowRef = useRef<HTMLDivElement>(null);
  const cutWrapRef = useRef<HTMLDivElement>(null);
  // Память режима «покой ⇄ сдвиг» живёт в рефе: эффект перезапускается при
  // смене выборки (deps), а замыкание стирает локальные let — из-за этого
  // обратный сдвиг не считался сменой режима и «полёт» тумблера не
  // стартовал.
  const cutModeRef = useRef({ wasTight: false, lastFlipAt: 0 });

  // Геометрия панели разрезов: обычно она занимает колонку под поиском, но
  // когда сегментед выборки с вкладками «План»/«Задачи» подходит к ней ближе
  // 8px, панель смещается вправую часть и прижимается тумблером «Скрыть
  // выполненные» правым краем к линии аватара. Смещение и ширину измеряем
  // здесь (ширина выборки произвольна) и пишем в --cut-left/--cut-width
  // (координаты колонки фильтра); плавность в обе стороны задаёт transition
  // у единого --cut-progress (--ease-out-quint), из которого calc()-ом
  // выводятся геометрия панели и сдвиг чипов с тумблером.
  useLayoutEffect(() => {
    const header = headerRef.current;
    const filter = filterRef.current;
    const row = cutRowRef.current;
    const wrap = cutWrapRef.current;
    if (!header || !filter || !row || !wrap) return;

    // Флаг ресайза окна: гасит transition только для «плавающего»
    // дрожания позиции уехавшей вбок панели (см. apply). Смена режима
    // «покой ⇄ сдвиг» анимируется всегда — даже если её вызвал ресайз.
    let resizing = false;
    let resizeTimer = 0;
    let flightTimer = 0;

    // «Полёт» тумблера (keyframes на 320ms): класс намеренно снимается по
    // таймеру — иначе его повторное добавление не перезапускает анимацию,
    // и смена мест выглядит без провала прозрачности.
    const startToggleFlight = () => {
      header.classList.remove('main-header--cut-flight');
      void header.offsetWidth;
      header.classList.add('main-header--cut-flight');
      window.clearTimeout(flightTimer);
      flightTimer = window.setTimeout(
        () => header.classList.remove('main-header--cut-flight'),
        340,
      );
    };

    const apply = () => {
      const wide = window.matchMedia('(min-width: 1024px)').matches;
      let rowRight = 0;
      for (const child of Array.from(row.children)) {
        const el = child as HTMLElement;
        if (el.offsetParent === null) continue;
        rowRight = Math.max(rowRight, el.getBoundingClientRect().right);
      }
      const filterRect = filter.getBoundingClientRect();
      // Вкладки (или широкий сегментед) подходят к колонке разрезов ближе
      // 8px — только тогда разрезы смещаются; иначе панель в покое.
      // Гистерезис порога сдвига 8px: снятый режим включается при зазоре
      // меньше 8px, включенный снимается только при зазоре больше 12px —
      // подсчётная разница долей пикселя не мигает режимом (иначе панель
      // в пограничной раскладке редко дёргалась при переключении вида).
      const gap = filterRect.left - rowRight;
      const threshold = cutModeRef.current.wasTight ? 12 : 8;
      // Смена режима «покой ⇄ сдвиг» анимируется всегда — даже когда её
      // вызвал ресайз: места не осталось — панель плавно уезжает вправо,
      // места снова достаточно (ресайз или переход на «Вся доска») — плавно
      // возвращается под поиск.
      const tight = wide && !selectionPanelEmpty && rowRight > 0 && gap < threshold;
      const mode = cutModeRef.current;
      const flipped = tight !== mode.wasTight;
      if (flipped) {
        mode.wasTight = tight;
        mode.lastFlipAt = Date.now();
        startToggleFlight();
      }
      // Мгновенно — только «плавающее» дрожание уже уехавшей вбок панели
      // при ресайзе: пока resize идёт, --cut-left/--cut-width
      // пере-позиционируются без transition; сразу после смены режима
      // (320ms — длительность анимации плюс хвост) анимация не гасится,
      // чтобы переход успел доиграть.
      header.classList.toggle('main-header--cut-instant',
        resizing && !flipped && Date.now() - mode.lastFlipAt > 320);
      if (!tight) {
        // Не снимаем --cut-left/--cut-width/--cut-shift: они умножены на
        // --cut-progress, а он сейчас уезжает к 0. Если удалить px-цели в
        // полёте, calc() потеряет их и панель с чипами дёрнется. Достаточно
        // перевести прогресс в 0 — при нём вклад целей нулевой.
        header.style.setProperty('--cut-progress', '0');
        return;
      }
      // Система координат — колонка фильтра: слева сразу за рядом выборки
      // (+8px зазора), справа — линия правого края аватара (минус 12px
      // отступа шапки).
      const headerRight = header.getBoundingClientRect().right;
      const left = rowRight - filterRect.left + 8;
      const width = headerRight - 12 - filterRect.left - left;
      header.style.setProperty('--cut-left', `${Math.round(left)}px`);
      header.style.setProperty('--cut-width', `${Math.round(Math.max(width, 160))}px`);
      // Сегментед разрезов едет вправо вслед за тумблером: правый край чипов
      // отступает на 8px от тумблера (тумблер прижат к правому краю панели
      // самой раскладкой). Раскладка при этом не меняется — чипы смещаются
      // transform'ом на --cut-shift, умноженным на общий --cut-progress.
      // Ширина чипов берётся по содержимому (scrollWidth): панель в этот
      // момент анимирует свою ширину, и offsetWidth дал бы промежуточное
      // значение. scrollWidth при nowrap-контенте от ширины панели не зависит.
      const set = wrap.querySelector<HTMLElement>('.main-header__cut-set');
      const setWidth = set ? Math.max(set.scrollWidth, 0) : 0;
      // Обмен местами: в сдвинутом режиме сегментед занимает правый край
      // панели (линия аватара), а тумблер «Скрыть выполненные» проезжает под
      // плашкой сегментеда и встаёт левее её на 8px.
      // Чипы едут к правому краю панели:
      const shift = setWidth ? Math.max(width, 160) - setWidth : 0;
      // Тумблер смещается влево ровно на ширину чипов + зазор (его слот и так
      // правый: раскладка в обоих режимах одинакова) — траектория пересекает
      // чипы, поэтому он идёт под их плашкой.
      const toggleShift = setWidth ? -(setWidth + 8) : 0;
      header.style.setProperty('--cut-shift', `${Math.round(Math.max(shift, 0))}px`);
      header.style.setProperty('--toggle-shift', `${Math.round(toggleShift)}px`);
      // Единый скаляр: 1 — панель сдвинута, чипы у линии аватара. Из него
      // calc()-ом выводятся left/width панели и transform чипов с тумблером,
      // поэтому вся группа едет синхронно (никаких раздельных transition).
      header.style.setProperty('--cut-progress', '1');
    };

    // Один замер на кадр: после переключения вида раскладка приходит
    // каскадом (табы выборки, ResizeObserver по элементам панели, у её
    // же анимируемой ширины), и двойные записи прерывали начатую анимацию —
    // панель дёргалась. Пересчёт планируется в кадр и выполняется один раз.
    let applyFrame = 0;
    const scheduleApply = () => {
      if (applyFrame) return;
      applyFrame = requestAnimationFrame(() => {
        applyFrame = 0;
        apply();
      });
    };

    apply();
    const observer = new ResizeObserver(scheduleApply);
    observer.observe(filter);
    observer.observe(row);
    observer.observe(wrap);
    for (const child of Array.from(row.children)) observer.observe(child);
    // Ресайз окна: значения должны пере-позиционировать панель мгновенно —
    // transition здесь только мешает (панель с задержкой «едет» за окном).
    // Гасим его на всё время ресайза плюс короткий хвост после последнего
    // события, чтобы пересчёт от ResizeObserver тоже шёл мгновенно.
    const onResize = () => {
      resizing = true;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizing = false;
        header.classList.remove('main-header--cut-instant');
      }, 150);
      scheduleApply();
    };
    window.addEventListener('resize', onResize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      window.clearTimeout(resizeTimer);
      window.clearTimeout(flightTimer);
      window.cancelAnimationFrame(applyFrame);
      header.classList.remove('main-header--cut-flight');
    };
  }, [board.activeSelectionId, selectionPanelEmpty]);
  return (
    <header ref={headerRef} className="main-header">
      <Logo className="main-header__logotype" />
      <div ref={filterRef} className="main-header__filter-wrapper">
        <SearchBar
          value={searchValue}
          onChange={onSearchChange}
          inputRef={searchInputRef}
        />
        <CutSelect
          value={cut}
          onChange={onCutChange}
          hideCompleted={hideCompleted}
          onHideCompletedChange={onHideCompletedChange}
          empty={cutPanelEmpty}
          wrapperRef={cutWrapRef}
        />
        <StatusFilter value={status} onChange={onStatusChange} />
      </div>
      <div className="main-header__aside">
        <BoardSelect
          boards={board.boards}
          activeBoardId={board.activeBoardId}
          onSwitchBoard={board.switchBoard}
          onEditBoard={onEditBoard}
          onCreateBoard={onCreateBoard}
        />
        <NotificationButton />
        <UserMenu userName={userName} avatarEmotion={avatarEmotion} onPrepareSettings={onPrepareSettings} onOpenSettings={onOpenSettings} onOpenSubscription={onOpenSubscription} onOpenHotkeys={onOpenHotkeys} onOpenHelp={onOpenHelp} onLogout={onLogout} onImportBoard={onImportBoard} onExportBoard={onExportBoard} />
      </div>
      <div
        ref={cutRowRef}
        className={`main-header__cut-row${
          selectionPanelEmpty ? ' main-header__cut-row--empty' : ''
        }`}
      >
        <SelectionSelect
          selections={board.selections}
          selectionId={board.activeSelectionId}
          onSwitchWholeBoard={() => board.setActiveSelectionId('')}
          onSelect={board.setActiveSelectionId}
          onEdit={onEditSelection}
          onCreate={onCreateSelection}
        />
        {board.activeSelectionId && (
          <SegmentedControl
            value={selectionTab}
            options={[
              { value: 'scope', label: t('selection.tabScope') },
              { value: 'tasks', label: t('selection.tabTasks') },
            ]}
            onChange={(value) => onSelectionTabChange(value as SelectionTab)}
            label={t('selection.tabsLabel')}
            className="main-header__selection-tabs"
          />
        )}
      </div>
    </header>
  );
}
