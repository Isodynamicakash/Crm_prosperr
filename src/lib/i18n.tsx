import { useCallback, type ReactNode } from 'react';
import en from '@/i18n/en.json';

/** The app is English only. Screens read their text from src/i18n/en.json through t(). */
type Dict = Record<string, string>;
const dict = en as Dict;

/** Kept so existing <I18nProvider> usage keeps working; it no longer does anything. */
export function I18nProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** t('myday.toCall', { n: 4 }) -> "4 to call". Unknown keys return the fallback, then the key. */
export function useT() {
  return useCallback((key: string, vars?: Record<string, string | number>, fallback?: string) => {
    let s = dict[key] ?? fallback ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }, []);
}