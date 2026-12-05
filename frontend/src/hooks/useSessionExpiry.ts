import { useEffect } from 'react';
import { onSessionExpired } from '../utils/api';
import { fetchSessionUser } from '../utils/authApi';
import { useToast } from '../components/Toast/ToastContext';
import { useTranslation } from '../i18n/LangContext';

// Минимальный интервал проактивных проверок сессии по возврату во вкладку.
const PROACTIVE_CHECK_MS = 30_000;

/**
 * Истёкшая сессия (401 из API) → экран входа с тостом «Сессия истекла».
 *
 * Хук живёт в TaskManager: он монтируется только в signedIn-состоянии, а
 * boot-проверка `GET /api/user` при 401 (просто не залогинен) не должна
 * сообщать «сессия истекла». Тост показывается здесь, а не в useAuth: тот
 * вызывается вне <LangProvider>, и перевода там нет. ToastProvider живёт
 * выше App — тост переживает смену экрана.
 *
 * Плюс проактивная проверка: фокус/возврат во вкладку шлёт `GET /api/user`
 * (не чаще раза в полминуты) — логин показывается сразу, не дожидаясь
 * правки; сам 401 прилетает в ту же подписку onSessionExpired.
 */
export function useSessionExpiry(expireSession: () => void): void {
  const { t } = useTranslation();
  const { showToast } = useToast();

  useEffect(() => {
    // fired — идемпотентность: несколько параллельных запросов дадут
    // несколько 401, но тост и сброс нужны один раз.
    let fired = false;
    return onSessionExpired(() => {
      if (fired) return;
      fired = true;
      expireSession();
      showToast(t('toast.sessionExpired'), { kind: 'error' });
    });
  }, [expireSession, showToast, t]);

  useEffect(() => {
    let lastCheckAt = 0;
    const probe = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastCheckAt < PROACTIVE_CHECK_MS) return;
      lastCheckAt = now;
      // 401 (если сессия истекла) обработает подписка выше; прочие ошибки
      // (нет сети) тихо игнорируем — офлайн не повод выкидывать на логин.
      void fetchSessionUser().catch(() => undefined);
    };
    window.addEventListener('focus', probe);
    document.addEventListener('visibilitychange', probe);
    return () => {
      window.removeEventListener('focus', probe);
      document.removeEventListener('visibilitychange', probe);
    };
  }, []);
}
