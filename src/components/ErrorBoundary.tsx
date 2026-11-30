import { Component, type ReactNode } from 'react';

const RELOAD_FLAG = 'prosperr.reloaded-for-update';

/** After a new deploy, an open tab still asks for the old page files, which no longer exist. */
export function isStaleBuildError(e: unknown) {
  const msg = String((e as Error)?.message ?? e);
  return /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch.*\.js|error loading dynamically/i.test(msg);
}

/** Reload once to pick up the new version (guarded so a real failure can't loop). */
export function reloadForNewVersion() {
  try {
    if (sessionStorage.getItem(RELOAD_FLAG)) return false;
    sessionStorage.setItem(RELOAD_FLAG, '1');
  } catch { /* storage unavailable: still reload once */ }
  window.location.reload();
  return true;
}

/** Clears the guard once a page has loaded fine, so the next deploy can reload again. */
export function clearReloadFlag() {
  try { sessionStorage.removeItem(RELOAD_FLAG); } catch { /* ignore */ }
}

/** Shows a message and a Reload button instead of a blank screen when a page crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) { return { error }; }

  componentDidCatch(error: Error) {
    if (isStaleBuildError(error)) reloadForNewVersion();
    else console.error(error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = isStaleBuildError(error);
    return (
      <div className="mx-auto my-16 max-w-md rounded-[22px] border border-line bg-white p-6 text-center">
        <p className="font-display text-[17px] font-medium">{stale ? 'A new version is available' : 'Something went wrong on this page'}</p>
        <p className="mt-1.5 text-[13px] text-ink-muted">{stale ? 'Reload to get the latest version of the CRM.' : error.message}</p>
        <button onClick={() => window.location.reload()}
          className="mt-4 rounded-full bg-brand-forest px-5 py-2 text-[13px] font-semibold text-white hover:opacity-90">Reload</button>
      </div>
    );
  }
}