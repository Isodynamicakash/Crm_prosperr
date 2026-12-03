import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, Briefcase, Loader2, PhoneCall, Settings2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import type { Role } from '@/lib/types';

export const ROLE_INFO: Record<Role, { title: string; sub: string; icon: JSX.Element }> = {
  BDR: { title: 'BDR', sub: 'Prospect accounts, calls, SQLs and L1 booking', icon: <PhoneCall className="h-5 w-5" /> },
  AE: { title: 'Account Executive', sub: 'Your pipeline: meetings, stages and deals', icon: <Briefcase className="h-5 w-5" /> },
  MANAGER: { title: 'Sales manager', sub: 'Validate SQLs, assign AEs, see the whole team', icon: <ShieldCheck className="h-5 w-5" /> },
  ADMIN: { title: 'Admin', sub: 'Users, roles and settings', icon: <Settings2 className="h-5 w-5" /> },
};

/** After Google sign-in, someone with several roles (e.g. BDR + AE) chooses which one to work as. */
export default function ChooseRolePage() {
  const { user, switchRole, signOut } = useAuth();
  const [busy, setBusy] = useState<Role | null>(null);
  const roles = user?.roles ?? [];
  const go = async (r: Role) => {
    setBusy(r);
    try { await switchRole(r); window.history.replaceState(null, '', '/'); }
    catch (e) { toast.error((e as Error).message); setBusy(null); }
  };
  return (
    <div className="flex min-h-full items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-forest">Prosperr CRM</p>
        <h1 className="mt-2 font-display text-[30px] font-medium leading-tight tracking-[-0.02em]">Hi {user?.fullName?.split(' ')[0]}, how are you working today?</h1>
        <p className="mt-2 text-[14px] text-ink-muted">You have more than one role. Pick one; you can switch any time from the sidebar.</p>
        <div className="mt-6 space-y-2.5">
          {roles.map((r) => (
            <button key={r} disabled={!!busy} onClick={() => go(r)}
              className={cn('group flex w-full items-center gap-4 rounded-[20px] border bg-white p-4 text-left transition-all',
                'border-line/80 hover:-translate-y-0.5 hover:border-brand-forest/40 hover:shadow-[0_18px_36px_-24px_rgba(5,63,26,.6)] disabled:opacity-60')}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-forest-50 text-brand-forest group-hover:bg-brand-forest group-hover:text-white">
                {ROLE_INFO[r].icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">Continue as {ROLE_INFO[r].title}</span>
                <span className="block text-[12.5px] text-ink-muted">{ROLE_INFO[r].sub}</span>
              </span>
              {busy === r ? <Loader2 className="h-4 w-4 animate-spin text-brand-forest" /> : <ArrowRight className="h-4 w-4 text-ink-muted group-hover:text-brand-forest" />}
            </button>
          ))}
        </div>
        <button onClick={signOut} className="mt-6 text-[13px] font-semibold text-ink-muted hover:text-ink">Not you? Sign out</button>
      </div>
    </div>
  );
}