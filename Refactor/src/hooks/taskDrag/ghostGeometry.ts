

// Позиция панельки от геометрии повёрнутого бокса госта: вектор (0,
// расстояние), повёрнутый на угол госта, плюс rotate на самой панели.
// Работает и без стопки (команд-пилюля «Добавить …» под гостом).
export function positionLabelUnderGhost(
  ghost: HTMLElement,
  label: HTMLElement,
): void {
  const match = /rotate\((-?[\d.]+)deg\)/.exec(ghost.style.transform);
  const angle = match ? (Number(match[1]) * Math.PI) / 180 : 0;
  // Расстояние от центра бокса госта до центра панели: половина высоты
  // госта + гэп 4px + половина высоты панели.
  const distance = ghost.offsetHeight / 2 + 4 + label.offsetHeight / 2;
  // Вектор (0, distance), повёрнутый на angle: (-d·sin, d·cos).
  const labelLeft =
    parseFloat(ghost.style.left) +
    ghost.offsetWidth / 2 -
    distance * Math.sin(angle) -
    label.offsetWidth / 2;
  const labelTop =
    parseFloat(ghost.style.top) +
    ghost.offsetHeight / 2 +
    distance * Math.cos(angle) -
    label.offsetHeight / 2;
  label.style.left = `${labelLeft}px`;
  label.style.top = `${labelTop}px`;
  label.style.transform = ghost.style.transform;
}


// Стопка шифт-слияния и панелька «Объединить с» рендерятся порталами
// в body — вне transform-предка: гост при драге получает rotate, а
// Chrome не включает backdrop-сэмпл страницы внутри transform-предка,
// поэтому блюр панельки «выключается». Обёртка стопки копирует бокс
// госта и его rotate — сборка (гост + цель) вращается как одна вокруг
// того же центра. Панелька живёт в неповёрнутом родителе: её позиция
// вычисляется геометрией повёрнутой сборки, а rotate висит на самой
// панели — transform на самом элементе блюр не ломает, ломает
// transform на предке.
export function syncMergeGhost(
  ghost: HTMLElement,
  mergeGhost: HTMLElement | null,
  mergeLabel: HTMLElement | null,
) {
  if (!mergeGhost && !mergeLabel) return;
  if (mergeGhost) {
    mergeGhost.style.left = ghost.style.left;
    mergeGhost.style.top = ghost.style.top;
    mergeGhost.style.transform = ghost.style.transform;
  }
  if (mergeLabel) {
    positionLabelUnderGhost(ghost, mergeLabel);
  }
  if (!mergeGhost) return;
  // Карточка цели висит под панелькой: гэп 4px под боксом госта,
  // панелька, гэп 4px — сборка «гост — панелька — цель» без наложений.
  // Высота панельки измеряется, а не зашита (CSS держит тот же расчёт
  // как фолбэк: calc(100% + 30px) = 4 + 22 + 4).
  const card = mergeGhost.firstElementChild as HTMLElement | null;
  if (card && mergeLabel) {
    card.style.top = `${ghost.offsetHeight + 4 + mergeLabel.offsetHeight + 4}px`;
  }
}
