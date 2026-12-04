import { useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, ExternalLink, FileUp, Linkedin, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { AccountView, StakeholderView } from '@/lib/types';
import { Button, Field, Input } from '@/components/ui/ui';
import {
  cleanCompanyUrl, cleanProfileUrl, companySlug, href, inRange, profileSlug, rangeLabel, readLinkedInFile, sameCompany, sameTitle, sameWebsite,
  type CompanyData, type LinkedInData, type LinkedInSnap, type ProfileData,
} from '@/lib/linkedin';

export interface AccountLinkedIn { account: LinkedInSnap | null; stakeholders: Record<string, LinkedInSnap> }

/** LinkedIn details for an account and its people. Lives under ['account', id] so saving the account refreshes it. */
export function useLinkedIn(accountId?: string) {
  return useQuery({
    queryKey: ['account', accountId, 'linkedin'],
    queryFn: () => api.get<AccountLinkedIn>(`/api/accounts/${accountId}/linkedin`),
    enabled: !!accountId,
    staleTime: 60_000,
  });
}

/** A LinkedIn link shown as a real link, so anyone can open it in one click. */
export function LinkedInLink({ url, label, className }: { url?: string | null; label?: ReactNode; className?: string }) {
  if (!url) return null;
  return (
    <a href={href(url)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
      className={cn('inline-flex min-w-0 items-center gap-1 text-[#0A66C2] hover:underline', className)}>
      <Linkedin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{label ?? url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</span>
      <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
    </a>
  );
}

/**
 * Step 1 + 2 of every LinkedIn check: paste the link (shown back as a clickable link), then upload the page saved
 * with Ctrl+S. The file is read here in the browser; onData gets what LinkedIn says.
 */
export function LinkedInPicker({ kind, url, onUrl, data, onData, required }: {
  kind: 'COMPANY' | 'PROFILE'; url: string; onUrl: (u: string) => void;
  data: LinkedInData | null; onData: (d: LinkedInData | null) => void; required?: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slug = kind === 'COMPANY' ? companySlug(url) : profileSlug(url);
  const clean = slug ? (kind === 'COMPANY' ? cleanCompanyUrl(url) : cleanProfileUrl(url)) : null;
  const saveFrom = clean && (kind === 'PROFILE' ? `${clean}details/experience/` : clean);

  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true); setError(null);
    try { onData(await readLinkedInFile(f, url, kind)); }
    catch (e) { onData(null); setError((e as Error).message || 'Couldn’t read that file'); }
    finally { setBusy(false); if (file.current) file.current.value = ''; }
  };

  return (
    <div className="space-y-2.5 rounded-2xl border border-[#0A66C2]/20 bg-[#0A66C2]/[0.04] p-3.5">
      <Field label={kind === 'COMPANY' ? 'Company LinkedIn link' : 'Person’s LinkedIn link'} required={required}
        error={url.trim() && !slug ? (kind === 'COMPANY' ? 'Use a company link, like linkedin.com/company/acme' : 'Use a profile link, like linkedin.com/in/name') : undefined}>
        <Input value={url} placeholder={kind === 'COMPANY' ? 'https://www.linkedin.com/company/…' : 'https://www.linkedin.com/in/…'}
          onChange={(e) => { onUrl(e.target.value); if (data) onData(null); setError(null); }} />
      </Field>
      {saveFrom && (
        <div className="space-y-2 text-[12.5px]">
          <p className="text-ink-soft">
            1. Open <LinkedInLink url={saveFrom} className="font-medium" />{kind === 'PROFILE' && <> (all of their experience)</>}<br />
            2. Press <b>Ctrl+S</b>, choose <b>Webpage, Complete</b>, then upload the <b>.html</b> file here.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={file} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
            <Button size="sm" variant={data ? 'secondary' : 'primary'} icon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
              onClick={() => file.current?.click()} disabled={busy}>{data ? 'Upload again' : 'Upload saved page'}</Button>
            {data && <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A7F36]"><BadgeCheck className="h-3.5 w-3.5" />Read from LinkedIn</span>}
          </div>
          {error && <p className="flex gap-1.5 text-xs text-danger"><AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />{error}</p>}
          {data?.kind === 'COMPANY' && <p className="text-xs text-ink-muted">{[data.name, rangeLabel(data.employeeRange), data.website].filter(Boolean).join(' · ')}</p>}
          {data?.kind === 'PROFILE' && <p className="text-xs text-ink-muted">{data.fullName} · {data.title ?? 'no current job'}{data.company && ` at ${data.company}`}{data.employmentType && ` · ${data.employmentType}`}{data.since && ` · since ${data.since}`}</p>}
        </div>
      )}
    </div>
  );
}

/** Under a form field: what LinkedIn says, highlighted when the value typed is different. */
export function FromLinkedIn({ value, differs }: { value?: ReactNode; differs: boolean }) {
  if (value == null || value === '') return null;
  return (
    <span className={cn('mt-1 flex items-center gap-1 text-2xs', differs ? 'font-semibold text-[#B45309]' : 'text-[#0A66C2]')}>
      <Linkedin className="h-3 w-3 shrink-0" />LinkedIn: {value}{differs && ' · yours is different'}
    </span>
  );
}

export interface Diff { field: string; entered: string; linkedin: string }

/** Where the account's details differ from its LinkedIn company page. */
export function accountDiffs(a: Pick<AccountView, 'name' | 'website' | 'employeeCount'>, snap?: LinkedInSnap | null): Diff[] {
  const d = snap?.data as Partial<CompanyData> | undefined;
  if (!d || !d.name) return [];
  const out: Diff[] = [];
  if (!sameCompany(a.name, d.name)) out.push({ field: 'Company name', entered: a.name, linkedin: d.name });
  if (d.website && a.website && !sameWebsite(a.website, d.website)) out.push({ field: 'Website', entered: a.website, linkedin: d.website });
  if (d.employeeRange && a.employeeCount != null && !inRange(a.employeeCount, d.employeeRange)) {
    out.push({ field: 'Employees', entered: String(a.employeeCount), linkedin: rangeLabel(d.employeeRange) ?? '' });
  }
  return out;
}

/** Where a stakeholder's details differ from their LinkedIn experience page. */
export function stakeholderDiffs(s: Pick<StakeholderView, 'designation'>, accountName: string | undefined, snap?: LinkedInSnap | null): Diff[] {
  const d = snap?.data as Partial<ProfileData> | undefined;
  if (!d || !d.jobs) return [];
  const out: Diff[] = [];
  if (!d.title) out.push({ field: 'Current job', entered: s.designation ?? '—', linkedin: 'No current job on LinkedIn' });
  else if (!sameTitle(s.designation, d.title)) out.push({ field: 'Designation', entered: s.designation ?? '—', linkedin: d.title });
  if (d.company && accountName && !sameCompany(accountName, d.company)) out.push({ field: 'Company', entered: accountName, linkedin: d.company });
  return out;
}

/** "Verified on LinkedIn" or "Changed from LinkedIn", with the differences listed so managers and AEs can see them. */
export function LinkedInStatus({ snap, diffs, compact, dark }: { snap?: LinkedInSnap | null; diffs: Diff[]; compact?: boolean; dark?: boolean }) {
  if (!snap) return compact ? null : <span className={cn('text-2xs', dark ? 'text-paper/45' : 'text-ink-muted')}>Not checked on LinkedIn</span>;
  const verified = !!(snap.data && Object.keys(snap.data).length);
  const by = snap.uploadedBy ? ` by ${snap.uploadedBy}` : '';
  if (!verified) return compact ? null : <span className={cn('text-2xs', dark ? 'text-paper/45' : 'text-ink-muted')}>LinkedIn link added, page not uploaded</span>;
  if (!diffs.length) {
    return <span title={`Checked${by}`} className="inline-flex items-center gap-1 rounded-full bg-[#E6F5EA] px-2 py-0.5 text-2xs font-semibold text-[#1A7F36]"><BadgeCheck className="h-3 w-3" />Matches LinkedIn</span>;
  }
  return (
    <span className="block">
      <span title={`Checked${by}`} className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-2xs font-semibold text-[#B45309]"><AlertTriangle className="h-3 w-3" />Changed from LinkedIn</span>
      {!compact && (
        <span className={cn('mt-1 block space-y-0.5 text-2xs', dark ? 'text-paper/70' : 'text-ink-soft')}>
          {diffs.map((x) => <span key={x.field} className="block">{x.field}: <b>{x.entered}</b> · LinkedIn: <b>{x.linkedin}</b></span>)}
        </span>
      )}
    </span>
  );
}

/** Saves a LinkedIn link (and what the page said, if uploaded) for an account or a stakeholder. */
export function saveLinkedIn(target: { accountId: string } | { stakeholderId: string }, url: string, data: LinkedInData | null) {
  const kind = 'accountId' in target ? 'COMPANY' : 'PROFILE';
  const clean = kind === 'COMPANY' ? cleanCompanyUrl(url) : cleanProfileUrl(url);
  const path = 'accountId' in target ? `/api/accounts/${target.accountId}/linkedin` : `/api/stakeholders/${target.stakeholderId}/linkedin`;
  return api.put(path, { url: clean, data: data ?? {} });
}