import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, Building2, Linkedin, User } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDate } from '@/lib/format';
import type { AccountPage, StakeholderView } from '@/lib/types';
import { host, inRange, rangeLabel, sameCompany, sameTitle, sameWebsite, type LinkedInSnap } from '@/lib/linkedin';
import { LinkedInHover, LinkedInLink, LinkedInStatus, accountDiffs, stakeholderDiffs, useLinkedIn } from './LinkedIn';

type Check = 'same' | 'edited' | 'none';
interface Row { field: string; entered: ReactNode; linkedin: ReactNode; check: Check }

const CHECK: Record<Check, { label: string; cls: string }> = {
  same: { label: 'From LinkedIn', cls: 'bg-[#E6F5EA] text-[#1A7F36]' },
  edited: { label: 'Edited by BDR', cls: 'bg-[#FEF3C7] text-[#B45309]' },
  none: { label: 'Not on LinkedIn', cls: 'bg-canvas text-ink-muted' },
};

/** Entered value next to LinkedIn's, with a tag saying whether it came from LinkedIn or was changed. */
function CompareTable({ rows }: { rows: Row[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <table className="w-full text-left text-[12.5px]">
        <thead className="bg-canvas text-2xs uppercase tracking-wide text-ink-muted">
          <tr><th className="px-3 py-2 font-medium">Field</th><th className="px-3 py-2 font-medium">Entered by BDR</th><th className="px-3 py-2 font-medium">LinkedIn</th><th className="px-3 py-2" /></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field} className={cn('border-t border-line align-top', r.check === 'edited' && 'bg-[#FFFBEB]')}>
              <td className="px-3 py-2 text-ink-muted">{r.field}</td>
              <td className="px-3 py-2 font-medium">{r.entered ?? '—'}</td>
              <td className="px-3 py-2">{r.linkedin ?? '—'}</td>
              <td className="px-3 py-2 text-right"><span className={cn('whitespace-nowrap rounded-full px-2 py-0.5 text-2xs font-semibold', CHECK[r.check].cls)}>{CHECK[r.check].label}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const pick = (has: boolean, same: boolean): Check => (!has ? 'none' : same ? 'same' : 'edited');
const name = (s: StakeholderView) => `${s.firstName}${s.lastName ? ` ${s.lastName}` : ''}`;
const emailDomain = (e: string) => e.split('@')[1]?.toLowerCase() ?? '';

function CheckedBy({ snap }: { snap?: LinkedInSnap | null }) {
  if (!snap?.uploadedBy) return null;
  return <p className="text-2xs text-ink-muted">LinkedIn page uploaded by {snap.uploadedBy}{snap.uploadedAt && ` · ${fmtDate(snap.uploadedAt)}`}</p>;
}

function NotChecked({ what }: { what: string }) {
  return (
    <p className="flex items-center gap-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#B45309]">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />The BDR didn’t upload {what} LinkedIn page, so nothing here was checked.
    </p>
  );
}

/**
 * For the manager reviewing an SQL: the company and the stakeholder as the BDR entered them, next to what LinkedIn
 * says, with the LinkedIn links (hover for a preview). Anything the BDR changed is marked "Edited by BDR".
 */
export function LinkedInReview({ accountId, stakeholderId }: { accountId: string; stakeholderId?: string | null }) {
  const page = useQuery({ queryKey: ['account', accountId], queryFn: () => api.get<AccountPage>(`/api/accounts/${accountId}`) });
  const li = useLinkedIn(accountId);
  if (page.isLoading || li.isLoading) return <p className="text-xs text-ink-muted">Loading company and stakeholder details…</p>;
  if (!page.data) return null;

  const a = page.data.account;
  const people = Object.values(page.data.stakeholdersByDepartment).flat().filter(Boolean) as StakeholderView[];
  const s = people.find((p) => p.id === stakeholderId) ?? null;
  const others = people.filter((p) => p.id !== stakeholderId);
  const cSnap = li.data?.account ?? null;
  const c = cSnap?.data;
  const cRead = !!c?.name;
  const sSnap = s ? li.data?.stakeholders[s.id] ?? null : null;
  const p = sSnap?.data;
  const pRead = !!p?.jobs;
  const site = c?.website || a.website || null;

  const companyRows: Row[] = [
    { field: 'Company name', entered: a.name, linkedin: c?.name, check: pick(cRead, sameCompany(a.name, c?.name)) },
    { field: 'Website', entered: a.website ? host(a.website) : null, linkedin: c?.website ? host(c.website) : null, check: pick(cRead && !!c?.website && !!a.website, sameWebsite(a.website, c?.website)) },
    { field: 'Employees', entered: a.employeeCount?.toLocaleString('en-IN'), linkedin: rangeLabel(c?.employeeRange) ?? null,
      check: pick(cRead && !!c?.employeeRange && a.employeeCount != null, inRange(a.employeeCount, c?.employeeRange)) },
    { field: 'On LinkedIn', entered: null, linkedin: c?.employeesOnLinkedIn != null ? `${c.employeesOnLinkedIn.toLocaleString('en-IN')} people list it as employer` : null, check: cRead ? 'same' : 'none' },
  ];

  const emails = s?.emails.map((e) => e.email) ?? [];
  const badEmails = site ? emails.filter((e) => emailDomain(e) && !sameWebsite(emailDomain(e), site)) : [];
  const personRows: Row[] = s ? [
    { field: 'Name', entered: name(s), linkedin: p?.fullName, check: pick(pRead && !!p?.fullName, (p?.fullName ?? '').toLowerCase() === name(s).toLowerCase()) },
    { field: 'Designation', entered: s.designation ? `${s.designation}${s.level ? ` · L${s.level}` : ''}` : null, linkedin: pRead ? (p?.title ?? 'No current job') : null,
      check: pick(pRead, !!p?.title && sameTitle(s.designation, p.title)) },
    { field: 'Company', entered: a.name, linkedin: p?.company, check: pick(pRead && !!p?.company, sameCompany(a.name, p?.company)) },
    { field: 'Job type', entered: null, linkedin: p?.employmentType ? `${p.employmentType}${p.since ? ` · since ${p.since}` : ''}` : null,
      check: pRead && p?.employmentType ? (/intern|trainee|apprentice/i.test(p.employmentType) ? 'edited' : 'same') : 'none' },
    { field: 'Email', entered: emails.length ? emails.join(', ') : null, linkedin: site ? `Company site: ${host(site)}` : null,
      check: !emails.length || !site ? 'none' : badEmails.length ? 'edited' : 'same' },
    { field: 'Phone', entered: s.phones.length ? s.phones.map((x) => x.raw).join(', ') : null, linkedin: null, check: 'none' },
  ] : [];

  return (
    <div className="space-y-4">
      <section className="space-y-2.5 rounded-2xl border border-line p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[13.5px] font-semibold"><Building2 className="h-4 w-4 text-ink-muted" />{a.name}</p>
          <div className="flex items-center gap-2 text-xs">
            {cSnap?.url && <LinkedInLink url={cSnap.url} label="Company page" snap={cSnap} align="right" />}
            <LinkedInStatus snap={cSnap} diffs={accountDiffs(a, cSnap)} compact />
          </div>
        </div>
        {cRead ? <CompareTable rows={companyRows} /> : <NotChecked what="the company’s" />}
        <CheckedBy snap={cSnap} />
      </section>

      <section className="space-y-2.5 rounded-2xl border border-line p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[13.5px] font-semibold"><User className="h-4 w-4 text-ink-muted" />{s ? name(s) : 'No stakeholder on this SQL'}
            {s && <span className="font-normal text-ink-muted">· qualifying stakeholder</span>}</p>
          {s && (
            <div className="flex items-center gap-2 text-xs">
              {(sSnap?.url || s.linkedinUrl) && <LinkedInLink url={sSnap?.url ?? s.linkedinUrl} label="Profile" snap={sSnap} align="right" />}
              <LinkedInStatus snap={sSnap} diffs={stakeholderDiffs(s, a.name, sSnap)} compact />
            </div>
          )}
        </div>
        {s && (pRead ? <CompareTable rows={personRows} /> : (
          <>
            <NotChecked what="this person’s" />
            <CompareTable rows={personRows.filter((r) => r.field !== 'Job type' && r.field !== 'Company')} />
          </>
        ))}
        {badEmails.length > 0 && <p className="text-2xs text-[#B45309]">{badEmails.join(', ')} {badEmails.length > 1 ? 'aren’t' : 'isn’t'} on the company’s domain ({host(site)}).</p>}
        {pRead && p?.jobs && p.jobs.length > 1 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-ink-muted">Their LinkedIn job history ({p.jobs.length})</summary>
            <ul className="mt-1.5 space-y-1">
              {p.jobs.map((j, i) => <li key={i} className={cn(j.current && 'font-semibold')}>{j.title} · {j.company ?? '—'} <span className="text-ink-muted">· {j.dates}</span></li>)}
            </ul>
          </details>
        )}
        <CheckedBy snap={sSnap} />
      </section>

      {others.length > 0 && (
        <section className="space-y-1.5">
          <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Other stakeholders at {a.name}</p>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {others.map((o) => {
              const snap = li.data?.stakeholders[o.id] ?? null;
              const diffs = stakeholderDiffs(o, a.name, snap);
              const url = snap?.url ?? o.linkedinUrl;
              return (
                <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12.5px]">
                  <span className="font-medium">{name(o)}</span><span className="text-ink-muted">{o.designation ?? '—'}</span>
                  {diffs.length > 0 && <span className="text-2xs text-[#B45309]">{diffs.map((x) => `${x.field}: ${x.entered} · LinkedIn: ${x.linkedin}`).join(' | ')}</span>}
                  <span className="ml-auto flex items-center gap-2">
                    <LinkedInStatus snap={snap} diffs={diffs} compact />
                    {url ? (
                      <LinkedInHover url={url.startsWith('http') ? url : `https://${url}`} snap={snap} align="right">
                        <a href={url.startsWith('http') ? url : `https://${url}`} target="_blank" rel="noreferrer" className="text-[#0A66C2]"><Linkedin className="h-4 w-4" /></a>
                      </LinkedInHover>
                    ) : <span className="text-2xs text-ink-muted">No LinkedIn</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!cRead && !pRead && <p className="flex items-center gap-1 text-2xs text-ink-muted"><BadgeCheck className="h-3 w-3" />Ask the BDR to upload the LinkedIn pages from the lead’s page before approving.</p>}
    </div>
  );
}