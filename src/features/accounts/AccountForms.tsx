import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Plus, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction } from '@/lib/hooks';
import { useCities, usePicklist } from '@/lib/queries';
import type { AccountView, Department, StakeholderView } from '@/lib/types';
import { Modal } from '@/components/ui/overlay';
import { Button, Checkbox, Field, Input, Segmented, Select } from '@/components/ui/ui';
import { useAuth } from '@/lib/auth';
import { FromLinkedIn, LinkedInPicker, saveLinkedIn, useLinkedIn } from '@/features/linkedin/LinkedIn';
import {
  cleanProfileUrl, companySlug, host, inRange, profileSlug, rangeLabel, sameCompany, sameTitle, sameWebsite, suggestedCount,
  type CompanyData, type LinkedInData, type ProfileData,
} from '@/lib/linkedin';
import { useT } from '@/lib/i18n';

interface Resolution { account: AccountView; created: boolean; alreadyTaken: { name: string; designation?: string; bdrName: string }[] }

/** Edit company details (city, size, licences...). Needed before an SQL can be submitted; logged in the audit trail. */
export function EditAccountModal({ open, onClose, account, focus }: { open: boolean; onClose: () => void; account: AccountView; focus?: string[] }) {
  const { word } = useWord();
  const cities = useCities();
  const industries = usePicklist('INDUSTRY');
  const sources = usePicklist('LEAD_SOURCE');
  const from = (a: AccountView) => ({ name: a.name ?? '', website: a.website ?? '', cityId: a.cityId ?? '', industryId: a.industryId ?? '',
    leadSourceId: a.leadSourceId ?? '', employeeCount: a.employeeCount?.toString() ?? '', licensePotential: a.licensePotential?.toString() ?? '' });
  const [f, setF] = useState(() => from(account));
  const linkedin = useLinkedIn(open ? account.id : undefined);
  const snap = linkedin.data?.account ?? null;
  const [liUrl, setLiUrl] = useState('');
  const [upload, setUpload] = useState<CompanyData | null>(null);
  useEffect(() => { if (open) { setF(from(account)); setUpload(null); } }, [open, account]);
  useEffect(() => { if (open) setLiUrl(snap?.url ?? ''); }, [open, snap?.url]);
  // What LinkedIn says: a page uploaded just now, else the one saved before.
  const li = upload ?? (snap?.data?.name ? (snap.data as CompanyData) : null);
  const onLi = (d: LinkedInData | null) => {
    const c = d?.kind === 'COMPANY' ? d : null;
    setUpload(c);
    if (c) {
      const n = suggestedCount(c);
      setF((cur) => ({ ...cur, name: c.name ?? cur.name, website: c.website ? host(c.website) : cur.website,
        employeeCount: n != null && !inRange(Number(cur.employeeCount || NaN), c.employeeRange) ? String(n) : cur.employeeCount }));
    }
  };
  const liChanged = !!companySlug(liUrl) && (!!upload || companySlug(liUrl) !== companySlug(snap?.url ?? ''));
  const count = f.employeeCount ? Number(f.employeeCount) : null;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const want = (k: string) => focus?.includes(k);
  const save = useAction(async () => { await api.patch(`/api/accounts/${account.id}`, {
    name: f.name.trim() !== account.name ? f.name.trim() || null : null,
    website: f.website.trim() && f.website.trim() !== (account.website ?? '') ? f.website.trim() : null,
    cityId: f.cityId && f.cityId !== account.cityId ? f.cityId : null,
    industryId: f.industryId && f.industryId !== account.industryId ? f.industryId : null,
    leadSourceId: f.leadSourceId && f.leadSourceId !== account.leadSourceId ? f.leadSourceId : null,
    employeeCount: f.employeeCount !== '' && Number(f.employeeCount) !== account.employeeCount ? Number(f.employeeCount) : null,
    licensePotential: f.licensePotential !== '' && Number(f.licensePotential) !== account.licensePotential ? Number(f.licensePotential) : null,
    version: account.version,
  }); if (liChanged) await saveLinkedIn({ accountId: account.id }, liUrl, upload ?? (companySlug(liUrl) === companySlug(snap?.url ?? '') ? li : null)); },
  { success: 'Details updated', invalidate: [['account', account.id], ['accounts'], ['sql-checklist', account.id]], onSuccess: onClose });
  const ring = (k: string) => (want(k) && !f[k as keyof typeof f] ? 'ring-2 ring-brand-mint/60' : '');

  return (
    <Modal open={open} onClose={onClose} width="max-w-xl" title={`Edit ${word}`} subtitle={focus?.length ? 'Fill in the highlighted fields to submit the SQL.' : account.name}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.name.trim() || (!!liUrl.trim() && !companySlug(liUrl))} loading={save.isPending} onClick={() => save.mutate(undefined)}>Save</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><LinkedInPicker kind="COMPANY" url={liUrl} onUrl={setLiUrl} data={upload} onData={onLi} /></div>
        <Field label="Company name" required className="col-span-2"><Input value={f.name} onChange={set('name')} />
          <FromLinkedIn value={li?.name} differs={!!li?.name && !sameCompany(f.name, li.name)} /></Field>
        <Field label="Website" className="col-span-2"><Input value={f.website} onChange={set('website')} placeholder="acme.com" />
          <FromLinkedIn value={li?.website ? host(li.website) : null} differs={!!li?.website && !!f.website && !sameWebsite(f.website, li.website)} /></Field>
        <Field label="City" required={want('city')}>
          <Select value={f.cityId} onChange={set('cityId')} className={ring('cityId') || ring('city')}>
            <option value="">Select…</option>
            {cities.data?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.priority !== 'NONE' ? ` · ${c.priority}` : ''}</option>)}
          </Select>
        </Field>
        <Field label="Industry">
          <Select value={f.industryId} onChange={set('industryId')}>
            <option value="">Select…</option>
            {industries.data?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Field>
        <Field label="Employees"><Input type="number" min={0} value={f.employeeCount} onChange={set('employeeCount')} />
          <FromLinkedIn value={rangeLabel(li?.employeeRange)} differs={!!li && count != null && !inRange(count, li.employeeRange)} /></Field>
        <Field label="License potential" hint="Sets the size bucket" required={want('licensePotential')}>
          <Input type="number" min={0} value={f.licensePotential} onChange={set('licensePotential')} className={ring('licensePotential')} /></Field>
        <Field label="Lead source" className="col-span-2">
          <Select value={f.leadSourceId} onChange={set('leadSourceId')}>
            <option value="">Select…</option>
            {sources.data?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

/** "lead" for BDRs (their accounts are leads), "account" for everyone else. */
function useWord() {
  const { user } = useAuth();
  const lead = user?.role === 'BDR';
  return { word: lead ? 'lead' : 'account', Word: lead ? 'Lead' : 'Account' };
}

type AddTab = 'lead' | 'stakeholders';

/** One stakeholder being added from their LinkedIn experience page. */
interface Draft { key: number; liUrl: string; li: ProfileData | null; fullName: string; designation: string; department: Department | ''; emails: string[]; phones: string[] }
let draftKey = 0;
const newDraft = (): Draft => ({ key: ++draftKey, liUrl: '', li: null, fullName: '', designation: '', department: '', emails: [''], phones: [''] });
/** A draft the BDR started (pasted a link) — it must be read from LinkedIn and have a name before saving. */
const started = (d: Draft) => !!d.liUrl.trim();
const draftReady = (d: Draft) => !!d.li && !!d.fullName.trim();

/** Someone already on the account with the same LinkedIn profile (or, once read, the same name) — don't add them twice. */
function duplicateOf(d: Draft, existing: { firstName: string; lastName?: string; linkedinUrl?: string }[] = []) {
  const slug = profileSlug(d.liUrl);
  const nm = (d.li?.fullName ?? '').trim().toLowerCase();
  return existing.find((x) => (slug && x.linkedinUrl && profileSlug(x.linkedinUrl) === slug)
    || (nm && `${x.firstName}${x.lastName ? ` ${x.lastName}` : ''}`.trim().toLowerCase() === nm)) ?? null;
}
const draftBody = (d: Draft, extra: Record<string, unknown> = {}) => ({
  fullName: d.fullName.trim(), designation: d.designation.trim() || null, department: d.department || null,
  emails: d.emails.map((e) => e.trim()).filter(Boolean), phones: d.phones.map((p) => p.trim()).filter(Boolean),
  linkedinUrl: cleanProfileUrl(d.liUrl), referredById: null, primarySpoc: false, decisionMaker: false, ...extra,
});
/** Adds one stakeholder and keeps what LinkedIn said about them. */
async function createStakeholder(accountId: string, d: Draft, extra?: Record<string, unknown>) {
  const s = await api.post<StakeholderView>(`/api/accounts/${accountId}/stakeholders`, draftBody(d, extra));
  await saveLinkedIn({ stakeholderId: s.id }, d.liUrl, d.li);
  return s;
}

function useDesignations(enabled = true) {
  return useQuery({ queryKey: ['designations'], queryFn: () => api.get<DesignationOption[]>('/api/config/designations'), enabled, staleTime: 300_000 });
}

/**
 * The stakeholder form, LinkedIn first: paste their link, upload their saved experience page, then name and
 * designation fill in. The BDR can change them; what LinkedIn said is shown under each field.
 */
function StakeholderDraft({ d, onChange, onRemove, companyName, designations, index, existing }: {
  d: Draft; onChange: (d: Draft) => void; onRemove?: () => void; companyName?: string; designations?: DesignationOption[]; index?: number;
  existing?: { firstName: string; lastName?: string; linkedinUrl?: string }[];
}) {
  const dup = duplicateOf(d, existing);
  const t = useT();
  const set = (patch: Partial<Draft>) => onChange({ ...d, ...patch });
  const onLi = (data: LinkedInData | null) => {
    const p = data?.kind === 'PROFILE' ? data : null;
    if (!p) { set({ li: null }); return; }
    set({ li: p, fullName: p.fullName ?? d.fullName, designation: closestDesignation(p.title, designations) ?? p.title ?? d.designation, department: '' });
  };
  const matched = designations?.find((x) => x.designation === d.designation);
  const companyOff = !!(d.li?.company && companyName?.trim() && !sameCompany(companyName, d.li.company));
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-white p-3.5">
      {(index != null || onRemove) && (
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{index != null ? `Stakeholder ${index + 1}` : 'Stakeholder'}</p>
          {onRemove && <Button size="icon" variant="ghost" onClick={onRemove} aria-label="Remove stakeholder"><X className="h-3.5 w-3.5" /></Button>}
        </div>
      )}
      <LinkedInPicker kind="PROFILE" url={d.liUrl} onUrl={(u) => set({ liUrl: u })} data={d.li} onData={onLi} required />
      {companyOff && <FromLinkedIn value={`works at ${d.li!.company}, not ${companyName}`} differs />}
      {dup && (
        <p className="flex items-center gap-1.5 rounded-xl bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />{dup.firstName} {dup.lastName ?? ''} is already added here, so there’s no need to add them again.
        </p>
      )}
      {d.li && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('stakeholder.fullName')} required>
            <Input value={d.fullName} onChange={(e) => set({ fullName: e.target.value })} />
            <FromLinkedIn value={d.li.fullName} differs={!!d.li.fullName && d.li.fullName.toLowerCase() !== d.fullName.trim().toLowerCase()} />
          </Field>
          <Field label={t('stakeholder.designation')} hint={matched ? `L${matched.level} · ${matched.department.charAt(0) + matched.department.slice(1).toLowerCase()}` : undefined}>
            <Select value={d.designation} onChange={(e) => set({ designation: e.target.value, department: '' })}>
              <option value="">Select designation…</option>
              {d.designation && !matched && <option value={d.designation}>{d.designation} · not in the list yet</option>}
              {designations?.map((x) => <option key={x.id} value={x.designation}>{x.designation} · L{x.level} · {x.department}</option>)}
            </Select>
            <FromLinkedIn value={d.li.title ?? 'no current job'} differs={!d.li.title || !sameTitle(d.designation, d.li.title)} />
          </Field>
          <MultiInput label={t('stakeholder.emails')} values={d.emails} onChange={(v) => set({ emails: v })} placeholder="name@company.com" />
          <MultiInput label={t('stakeholder.phones')} values={d.phones} onChange={(v) => set({ phones: v })} placeholder="98xxxxxxxx" />
          <Field label="Department" hint="Leave empty to use the designation map">
            <Select value={d.department} onChange={(e) => set({ department: e.target.value as Department })}>
              <option value="">Auto</option>
              {DEPARTMENTS.map((x) => <option key={x} value={x}>{x.charAt(0) + x.slice(1).toLowerCase()}</option>)}
            </Select>
          </Field>
        </div>
      )}
    </div>
  );
}

interface CompanyForm { name: string; website: string; cityId: string; industryId: string; leadSourceId: string; employeeCount: string; licensePotential: string }
const emptyCompany: CompanyForm = { name: '', website: '', cityId: '', industryId: '', leadSourceId: '', employeeCount: '', licensePotential: '' };

/**
 * New lead (account), LinkedIn first, with its stakeholders in the same popup. Switching between the Lead and
 * Stakeholders tabs keeps everything typed. If the company already exists (same domain), the BDR joins it and the
 * stakeholders are added there.
 */
export function AddAccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { word, Word } = useWord();
  const cities = useCities();
  const industries = usePicklist('INDUSTRY');
  const sources = usePicklist('LEAD_SOURCE');
  const designations = useDesignations(open);
  const [tab, setTab] = useState<AddTab>('lead');
  const [f, setF] = useState<CompanyForm>(emptyCompany);
  const [liUrl, setLiUrl] = useState('');
  const [li, setLi] = useState<CompanyData | null>(null);
  const [manual, setManual] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>(() => [newDraft()]);
  const [joined, setJoined] = useState<{ r: Resolution; failed: string[] } | null>(null);
  useEffect(() => {
    if (open) { setTab('lead'); setF(emptyCompany); setLiUrl(''); setLi(null); setManual(false); setDrafts([newDraft()]); setJoined(null); }
  }, [open]);

  const onLi = (d: LinkedInData | null) => {
    const c = d?.kind === 'COMPANY' ? d : null;
    setLi(c);
    if (c) {
      const n = suggestedCount(c);
      setF((cur) => ({ ...cur, name: c.name ?? cur.name, website: c.website ? host(c.website) : cur.website, employeeCount: n != null ? String(n) : cur.employeeCount }));
    }
  };
  const set = (k: keyof CompanyForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const count = f.employeeCount ? Number(f.employeeCount) : null;
  const showForm = !!li || manual;
  const toAdd = drafts.filter(started);
  const leadOk = showForm && !!f.name.trim() && (!liUrl.trim() || !!companySlug(liUrl));
  const draftsOk = toAdd.every((d, i) => draftReady(d) && !duplicateOf(d, toAdd.slice(0, i).map((x) => ({ firstName: x.fullName, linkedinUrl: x.liUrl }))));

  const save = useAction(async () => {
    const r = await api.post<Resolution>('/api/accounts', {
      name: f.name.trim(), website: f.website.trim() || null, cityId: f.cityId || null, industryId: f.industryId || null,
      leadSourceId: f.leadSourceId || null, employeeCount: f.employeeCount ? Number(f.employeeCount) : null,
      licensePotential: f.licensePotential ? Number(f.licensePotential) : null,
    });
    // A new lead keeps its LinkedIn link; joining an existing one only adds LinkedIn details if a page was uploaded.
    if (companySlug(liUrl) && (r.created || li)) await saveLinkedIn({ accountId: r.account.id }, liUrl, li);
    const failed: string[] = [];
    for (const d of toAdd) {
      try { await createStakeholder(r.account.id, d); }
      catch (e) { failed.push(`${d.fullName}: ${(e as Error).message}`); }
    }
    return { r, failed };
  }, {
    invalidate: [['accounts'], ['my-day']],
    success: ({ r, failed }) => (r.created && !failed.length ? `${Word} created${toAdd.length ? ` with ${toAdd.length} stakeholder${toAdd.length > 1 ? 's' : ''}` : ''}` : null),
    onSuccess: (res) => { if (res.r.created && !res.failed.length) { onClose(); navigate(`/accounts/${res.r.account.id}`); } else setJoined(res); },
  });

  if (joined) {
    const { r, failed } = joined;
    return (
      <Modal open={open} onClose={onClose} width="max-w-xl" title={r.created ? `${Word} created` : `${r.account.name} is already in the CRM`}>
        <div className="space-y-3">
          {!r.created && (
            <div className="flex gap-2.5 rounded-lg bg-warning-soft p-3 text-[13px] text-[#202E64]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p><b>{r.account.name}</b> is already in the CRM. You’ve been added to it{toAdd.length ? ', and your stakeholders were added there' : ''}.</p>
            </div>
          )}
          {failed.length > 0 && (
            <div className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-[13px]">
              <p className="mb-1 font-semibold text-danger">These stakeholders weren’t added:</p>
              <ul className="list-disc space-y-0.5 pl-5">{failed.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          {r.alreadyTaken.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-soft">Already being worked — don’t call these people:</p>
              <ul className="divide-y divide-line rounded-lg border border-line">
                {r.alreadyTaken.map((x, i) => (
                  <li key={i} className="flex justify-between px-3 py-2 text-[13px]"><span>{x.name} <span className="text-ink-muted">· {x.designation}</span></span><span className="text-ink-muted">{x.bdrName}</span></li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex justify-end"><Button variant="primary" onClick={() => { onClose(); navigate(`/accounts/${r.account.id}`); }}>Open {r.account.name}</Button></div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} width="max-w-xl" title={`New ${word}`}
      subtitle="Start with LinkedIn: paste the link, upload the saved page, and the details fill in."
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!leadOk || !draftsOk} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Create {word}{toAdd.length ? ` + ${toAdd.length} stakeholder${toAdd.length > 1 ? 's' : ''}` : ''}
        </Button>
      </>}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Segmented value={tab} onChange={setTab} options={[
          { value: 'lead', label: Word },
          { value: 'stakeholders', label: `Stakeholders${toAdd.length ? ` (${toAdd.length})` : ''}` },
        ]} />
        {tab === 'lead' && !leadOk && toAdd.length > 0 && <span className="text-2xs text-ink-muted">Finish the {word} details to save.</span>}
        {tab === 'stakeholders' && !draftsOk && <span className="text-2xs text-[#B45309]">Upload each stakeholder’s page, or remove it.</span>}
      </div>

      {/* Both tabs stay mounted, so switching never loses what was typed. */}
      <div className={cn('space-y-4', tab !== 'lead' && 'hidden')}>
        <LinkedInPicker kind="COMPANY" url={liUrl} onUrl={setLiUrl} data={li} onData={onLi} required />
        {!showForm && (
          <p className="text-xs text-ink-muted">No LinkedIn page for this company? <button type="button" onClick={() => setManual(true)} className="font-semibold text-brand-forest hover:underline">Enter the details by hand</button> (it will show as not checked on LinkedIn).</p>
        )}
        {showForm && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Company name" required className="col-span-2">
              <Input value={f.name} onChange={set('name')} placeholder="Acme Technologies Pvt Ltd" />
              <FromLinkedIn value={li?.name} differs={!!li?.name && !sameCompany(f.name, li.name)} />
            </Field>
            <Field label="Website" hint={li ? undefined : 'Used to find duplicates'} className="col-span-2">
              <Input value={f.website} onChange={set('website')} placeholder="acme.com" />
              <FromLinkedIn value={li?.website ? host(li.website) : null} differs={!!li?.website && !!f.website && !sameWebsite(f.website, li.website)} />
            </Field>
            <Field label="Employees">
              <Input type="number" min={0} value={f.employeeCount} onChange={set('employeeCount')} />
              <FromLinkedIn value={rangeLabel(li?.employeeRange)} differs={!!li && count != null && !inRange(count, li.employeeRange)} />
            </Field>
            <Field label="License potential" hint="Sets the size bucket"><Input type="number" min={0} value={f.licensePotential} onChange={set('licensePotential')} /></Field>
            <Field label="City">
              <Select value={f.cityId} onChange={set('cityId')}>
                <option value="">Select…</option>
                {cities.data?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.priority !== 'NONE' ? ` · ${c.priority}` : ''}</option>)}
              </Select>
            </Field>
            <Field label="Industry">
              <Select value={f.industryId} onChange={set('industryId')}>
                <option value="">Select…</option>
                {industries.data?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </Select>
            </Field>
            <Field label="Lead source" className="col-span-2">
              <Select value={f.leadSourceId} onChange={set('leadSourceId')}>
                <option value="">Select…</option>
                {sources.data?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </div>

      <div className={cn('space-y-3', tab !== 'stakeholders' && 'hidden')}>
        {drafts.map((d, i) => (
          <StakeholderDraft key={d.key} d={d} index={i} companyName={f.name || li?.name || undefined} designations={designations.data}
            existing={drafts.slice(0, i).filter(started).map((x) => ({ firstName: x.fullName, linkedinUrl: x.liUrl }))}
            onChange={(nd) => setDrafts((cur) => cur.map((x) => (x.key === d.key ? nd : x)))}
            onRemove={drafts.length > 1 || started(d) ? () => setDrafts((cur) => { const rest = cur.filter((x) => x.key !== d.key); return rest.length ? rest : [newDraft()]; }) : undefined} />
        ))}
        <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setDrafts((cur) => [...cur, newDraft()])}>Add another stakeholder</Button>
      </div>
    </Modal>
  );
}

const DEPARTMENTS: Department[] = ['FINANCE', 'HR', 'PAYROLL', 'OTHER'];

/** Add a person at an account. Several emails/phones are allowed; duplicates elsewhere are blocked by the server. */
export function AddStakeholderModal({ open, onClose, accountId, accountName, stakeholders = [] }: {
  open: boolean; onClose: () => void; accountId: string; accountName?: string; stakeholders?: StakeholderView[];
}) {
  const designations = useDesignations(open);
  const [d, setD] = useState<Draft>(newDraft);
  const [x, setX] = useState({ referredById: '', primarySpoc: false, decisionMaker: false });
  const t = useT();
  useEffect(() => { if (open) { setD(newDraft()); setX({ referredById: '', primarySpoc: false, decisionMaker: false }); } }, [open]);

  const save = useAction(() => createStakeholder(accountId, d, { referredById: x.referredById || null, primarySpoc: x.primarySpoc, decisionMaker: x.decisionMaker }),
    { success: t('stakeholder.added'), invalidate: [['account', accountId], ['stakeholders', accountId], ['my-day']], onSuccess: onClose });

  return (
    <Modal open={open} onClose={onClose} width="max-w-xl" title={t('stakeholder.add')} subtitle="Paste their LinkedIn link and upload their saved experience page. The details fill in from it."
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!draftReady(d) || !!duplicateOf(d, stakeholders)} loading={save.isPending} onClick={() => save.mutate(undefined)}>{t('stakeholder.add')}</Button></>}>
      <div className="space-y-3">
        <StakeholderDraft d={d} onChange={setD} companyName={accountName} designations={designations.data} existing={stakeholders} />
        {d.li && (
          <>
            {stakeholders.length > 0 && (
              <Field label="Referred by">
                <Select value={x.referredById} onChange={(e) => setX({ ...x, referredById: e.target.value })}>
                  <option value="">Nobody</option>
                  {stakeholders.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName ?? ''} · {s.designation}</option>)}
                </Select>
              </Field>
            )}
            <div className="flex gap-5 pt-1">
              <Checkbox checked={x.primarySpoc} onChange={(v) => setX({ ...x, primarySpoc: v })} label="Primary SPOC" />
              <Checkbox checked={x.decisionMaker} onChange={(v) => setX({ ...x, decisionMaker: v })} label="Decision maker" />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function MultiInput({ label, values, onChange, placeholder }: { label: string; values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  return (
    <Field label={label}>
      <div className="space-y-1.5">
        {values.map((v, i) => (
          <div key={i} className="flex gap-1.5">
            <Input value={v} placeholder={placeholder} onChange={(e) => onChange(values.map((x, j) => (j === i ? e.target.value : x)))} />
            {values.length > 1 && <Button variant="ghost" size="icon" onClick={() => onChange(values.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></Button>}
          </div>
        ))}
        <button type="button" onClick={() => onChange([...values, ''])} className="flex items-center gap-1 text-xs font-medium text-accent hover:underline">
          <Plus className="h-3 w-3" />Add another
        </button>
      </div>
    </Field>
  );
}

interface DesignationOption { id: string; designation: string; level: number; department: Department }

/** Fix a stakeholder's details. A title from the designation list sets level and department automatically. */
export function EditStakeholderModal({ open, onClose, accountId, stakeholder }: {
  open: boolean; onClose: () => void; accountId: string; stakeholder: StakeholderView;
}) {
  const designations = useQuery({ queryKey: ['designations'], queryFn: () => api.get<DesignationOption[]>('/api/config/designations'), enabled: open, staleTime: 300_000 });
  const init = () => ({
    firstName: stakeholder.firstName, lastName: stakeholder.lastName ?? '', designation: stakeholder.designation ?? '',
    department: (stakeholder.department ?? '') as Department | '', linkedinUrl: stakeholder.linkedinUrl ?? '',
    primarySpoc: stakeholder.primarySpoc, decisionMaker: stakeholder.decisionMaker,
  });
  const [f, setF] = useState(init);
  const linkedin = useLinkedIn(open ? accountId : undefined);
  const snap = linkedin.data?.stakeholders[stakeholder.id] ?? null;
  const [upload, setUpload] = useState<ProfileData | null>(null);
  const li = upload ?? (snap?.data?.jobs ? (snap.data as ProfileData) : null);
  const onLi = (d: LinkedInData | null) => {
    const p = d?.kind === 'PROFILE' ? d : null;
    setUpload(p);
    if (p?.title) setF((cur) => ({ ...cur, designation: closestDesignation(p.title, designations.data) ?? p.title ?? cur.designation }));
  };
  const liChanged = !!profileSlug(f.linkedinUrl) && (!!upload || profileSlug(f.linkedinUrl) !== profileSlug(snap?.url ?? ''));
  const [newEmail, setNewEmail] = useState('');
  const [emailPrimary, setEmailPrimary] = useState(false);
  useEffect(() => { if (open) { setF(init()); setUpload(null); setNewEmail(''); setEmailPrimary(!stakeholder.emails.length); } }, [open, stakeholder.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const emailOk = !newEmail.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim());

  const norm = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();
  const match = designations.data?.find((d) => norm(d.designation) === norm(f.designation));
  const titleChanged = norm(f.designation) !== norm(stakeholder.designation ?? '');

  const save = useAction(async () => {
    const out = await api.patch<StakeholderView>(`/api/stakeholders/${stakeholder.id}`, {
      firstName: f.firstName.trim(), lastName: f.lastName.trim(),
      designation: titleChanged ? f.designation.trim() : null,
      department: f.department || null, linkedinUrl: f.linkedinUrl.trim() ? (profileSlug(f.linkedinUrl) ? cleanProfileUrl(f.linkedinUrl) : f.linkedinUrl.trim()) : null,
      primarySpoc: f.primarySpoc, decisionMaker: f.decisionMaker,
    });
    if (liChanged) await saveLinkedIn({ stakeholderId: stakeholder.id }, f.linkedinUrl, upload ?? (profileSlug(f.linkedinUrl) === profileSlug(snap?.url ?? '') ? li : null));
    if (newEmail.trim()) return api.post<StakeholderView>(`/api/stakeholders/${stakeholder.id}/emails`, { email: newEmail.trim(), primary: emailPrimary });
    return out;
  }, { success: 'Stakeholder updated', invalidate: [['account', accountId], ['stakeholders', accountId], ['my-day']], onSuccess: onClose });

  return (
    <Modal open={open} onClose={onClose} width="max-w-xl" title={`Edit ${stakeholder.firstName}`} subtitle="Pick a title from the list so level and department fill in."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.firstName.trim() || !emailOk} loading={save.isPending} onClick={() => save.mutate(undefined)}>Save</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" required><Input autoFocus value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
        <Field label="Last name"><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
        <Field label="Designation" className="col-span-2"
          hint={!f.designation.trim() ? 'Start typing to see known titles'
            : match ? `Mapped: L${match.level} · ${match.department.charAt(0) + match.department.slice(1).toLowerCase()}`
            : 'Not in the designation list yet, so it will have no level. An admin can map it in Settings → Designations.'}>
          <Input list="designation-options" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} placeholder="e.g. Head of Finance" />
          <FromLinkedIn value={li?.title} differs={!!li?.title && !sameTitle(f.designation, li.title)} />
          <datalist id="designation-options">
            {designations.data?.map((d) => <option key={d.id} value={d.designation}>L{d.level} · {d.department}</option>)}
          </datalist>
        </Field>
        <Field label="Department" hint="Auto uses the designation list">
          <Select value={f.department} onChange={(e) => setF({ ...f, department: e.target.value as Department })}>
            <option value="">Auto</option>
            {DEPARTMENTS.map((d) => <option key={d} value={d}>{d.charAt(0) + d.slice(1).toLowerCase()}</option>)}
          </Select>
        </Field>
        <div className="col-span-2"><LinkedInPicker kind="PROFILE" url={f.linkedinUrl} onUrl={(u) => setF({ ...f, linkedinUrl: u })} data={upload} onData={onLi} /></div>
        <Field label={stakeholder.emails.length ? 'Add another email' : 'Email'} className="col-span-2"
          hint={!emailOk ? "That doesn't look like an email address" : stakeholder.emails.length ? undefined : 'Optional'}>
          {stakeholder.emails.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {stakeholder.emails.map((em) => (
                <span key={em.id} className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs', em.valid ? 'border-line bg-canvas text-ink-soft' : 'border-line bg-canvas text-ink-muted line-through')}>
                  {em.email}{em.primary && <span className="font-semibold text-brand-forest">· primary</span>}
                </span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Input type="email" className="min-w-[220px] flex-1" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="name@company.com" />
            {newEmail.trim() && <Checkbox checked={emailPrimary} onChange={setEmailPrimary} label="Primary email" />}
          </div>
        </Field>
        <div className="col-span-2 flex gap-5 pt-1">
          <Checkbox checked={f.primarySpoc} onChange={(v) => setF({ ...f, primarySpoc: v })} label="Primary SPOC" />
          <Checkbox checked={f.decisionMaker} onChange={(v) => setF({ ...f, decisionMaker: v })} label="Decision maker" />
        </div>
      </div>
    </Modal>
  );
}

/**
 * Maps a title the AI read (e.g. "VP - Human Resources") onto the closest designation in the dropdown:
 * exact match ignoring case and punctuation first, then one containing the other. Null when nothing fits.
 */
export function closestDesignation(title: string | null | undefined, options?: { designation: string }[]): string | null {
  if (!title || !options?.length) return null;
  const norm = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const expand = (s: string) => norm(s).replace(/\bvp\b/g, 'vice president').replace(/\bhr\b/g, 'human resources')
    .replace(/\bsr\b/g, 'senior').replace(/\bmgr\b/g, 'manager').replace(/\bavp\b/g, 'assistant vice president');
  const t = expand(title);
  const exact = options.find((o) => expand(o.designation) === t);
  if (exact) return exact.designation;
  const partial = options
    .filter((o) => { const d = expand(o.designation); return d.length > 2 && (t.includes(d) || d.includes(t)); })
    .sort((x, y) => Math.abs(expand(x.designation).length - t.length) - Math.abs(expand(y.designation).length - t.length));
  return partial[0]?.designation ?? null;
}
