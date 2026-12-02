import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { defaultViewPath, type UserProfile } from '@swuniverse/shared';
import { api } from '../services/api';

const APPLIED_KEY = 'swu.defaultViewApplied';

/** Returns true when the start page was not applied in this browser session yet. */
function claimDefaultView(): boolean {
  try {
    if (sessionStorage.getItem(APPLIED_KEY)) return false;
    sessionStorage.setItem(APPLIED_KEY, '1');
    return true;
  } catch {
    // Without session storage the redirect could loop on every tick reload.
    return false;
  }
}

export function markDefaultViewApplied(): void {
  claimDefaultView();
}

/** STU evaluates `default_view` on every entry without a view; SWU does so once per session on `/`. */
export function useDefaultViewRedirect(user: UserProfile | null | undefined): void {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const userId = user?.onboardingCompleted ? user.id : undefined;
  useEffect(() => {
    if (pathname !== '/' || userId === undefined || !claimDefaultView()) return;
    void api
      .get<Record<string, string>>('/user/settings')
      .then((settings) => {
        const target = defaultViewPath(settings.default_view, userId);
        if (target !== '/') navigate(target, { replace: true });
      })
      .catch(() => undefined);
  }, [pathname, userId, navigate]);
}
