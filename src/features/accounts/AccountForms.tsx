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
import { AiAssist } from '@/features/calls/VoiceNote';
import { StakeholderCsv } from './StakeholderCsv';
import { CardScanButton } from './CardScan';
import { useT } from '@/lib/i18n';

interface StakeholderFill { transcript: string; fullName: string | null; designation: string | null; department: Department | null;
  emails: string[]; phones: string[]; linkedinUrl: string | null }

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

type AddMode = 'lead' | 'stakeholder';

/**
 * New lead (account) or new stakeholder, starting from LinkedIn: paste the link, upload the saved page, and the details
 * fill in from it. The BDR can still change any field; the difference from LinkedIn is shown to everyone afterwards.
 * If the company already exists (same domain), the BDR joins it and sees who is already being worked.
 */
export function AddAccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { word, Word } = useWord();
  const [mode, setMode] = useState<AddMode>('lead');
  useEffect(() => { if (open) setMode('lead'); }, [open]);
  return (
    <Modal open={open} onClose={onClose} width="max-w-xl"
      title={mode === 'lead' ? `New ${word}` : 'New stakeholder'}
      subtitle={mode === 'lead' ? 'Start with the company’s LinkedIn page. The details fill in from it.' : 'Start with the person’s LinkedIn page. The details fill in from it.'}>
      <div className="mb-4">
        <Segmented value={mode} onChange={setMode} options={[{ value: 'lead', label: Word }, { value: 'stakeholder', label: 'Stakeholder' }]} />
      </div>
      {mode === 'lead' ? <NewLeadForm onClose={onClose} /> : <NewStakeholderForm onClose={onClose} />}
    </Modal>
  );
}

function NewLeadForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { word, Word } = useWord();
  const cities = useCities();
  const industries = usePicklist('INDUSTRY');
  const sources = usePicklist('LEAD_SOURCE');
  const [f, setF] = useState({ name: '', website: '', cityId: '', industryId: '', leadSourceId: '', employeeCount: '', licensePotential: '' });
  const [liUrl, setLiUrl] = useState('');
  const [li, setLi] = useState<CompanyData | null>(null);
  const [manual, setManual] = useState(false);
  const [joined, setJoined] = useState<Resolution | null>(null);

  const onLi = (d: LinkedInData | null) => {
    const c = d?.kind === 'COMPANY' ? d : null;
    setLi(c);
    if (c) {
      const n = suggestedCount(c);
      setF((cur) => ({ ...cur, name: c.name ?? cur.name, website: c.website ? host(c.website) : cur.website, employeeCount: n != null ? String(n) : cur.employeeCount }));
    }
  };

  const save = useAction(async () => {
    const r = await api.post<Resolution>('/api/accounts', {
      name: f.name.trim(), website: f.website.trim() || null, cityId: f.cityId || null, industryId: f.industryId || null,
      leadSourceId: f.leadSourceId || null, employeeCount: f.employeeCount ? Number(f.employeeCount) : null,
      licensePotential: f.licensePotential ? Number(f.licensePotential) : null,
    });
    // A new lead keeps its LinkedIn link; joining an existing one only adds LinkedIn details if a page was uploaded.
    if (companySlug(liUrl) && (r.created || li)) await saveLinkedIn({ accountId: r.account.id }, liUrl, li);
    return r;
  }, {
    invalidate: [['accounts']],
    success: (r) => (r.created ? `${Word} created` : null),
    onSuccess: (r) => { if (r.created) { onClose(); navigate(`/accounts/${r.account.id}`); } else setJoined(r); },
  });

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const count = f.employeeCount ? Number(f.employeeCount) : null;

  if (joined) {
    return (
      <div className="space-y-3">
        <div className="flex gap-2.5 rounded-lg bg-warning-soft p-3 text-[13px] text-[#202E64]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p><b>{joined.account.name}</b> is already in the CRM. You’ve been added to it, so you can work new stakeholders there.</p>
        </div>
        {joined.alreadyTaken.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-soft">Already being worked — don’t call these people:</p>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {joined.alreadyTaken.map((t, i) => (
                <li key={i} className="flex justify-between px-3 py-2 text-[13px]"><span>{t.name} <span className="text-ink-muted">· {t.designation}</span></span><span className="text-ink-muted">{t.bdrName}</span></li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex justify-end"><Button variant="primary" onClick={() => { onClose(); navigate(`/accounts/${joined.account.id}`); }}>Open {joined.account.name}</Button></div>
      </div>
    );
  }

  const showForm = !!li || manual;
  return (
    <div className="space-y-4">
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
      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!showForm || !f.name.trim() || (!!liUrl.trim() && !companySlug(liUrl))} loading={save.isPending} onClick={() => save.mutate(undefined)}>Create {word}</Button>
      </div>
    </div>
  );
}

interface SearchHit { id: string; name: string; domain?: string }

/** New stakeholder from their LinkedIn experience page, added to one of the BDR's leads. */
function NewStakeholderForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { word, Word } = useWord();
  const t = useT();
  const designations = useQuery({ queryKey: ['designations'], queryFn: () => api.get<DesignationOption[]>('/api/config/designations'), staleTime: 300_000 });
  const [liUrl, setLiUrl] = useState('');
  const [li, setLi] = useState<ProfileData | null>(null);
  const [lead, setLead] = useState<SearchHit | null>(null);
  const [q, setQ] = useState('');
  const term = q.trim();
  const found = useQuery({ queryKey: ['search', term], queryFn: () => api.get<{ accounts: SearchHit[] }>('/api/search', { q: term }), enabled: term.length >= 2 && !lead });
  const [f, setF] = useState({ fullName: '', designation: '', department: '' as Department | '' });
  const [emails, setEmails] = useState(['']);
  const [phones, setPhones] = useState(['']);

  const onLi = async (d: LinkedInData | null) => {
    const p = d?.kind === 'PROFILE' ? d : null;
    setLi(p);
    if (!p) return;
    setF((cur) => ({ ...cur, fullName: p.fullName ?? cur.fullName,
      designation: closestDesignation(p.title, designations.data) ?? p.title ?? cur.designation, department: '' }));
    // Suggest the lead that matches their current company.
    if (p.company && !lead) {
      setQ(p.company);
      try {
        const r = await api.get<{ accounts: SearchHit[] }>('/api/search', { q: p.company });
        const hit = r.accounts.find((a) => sameCompany(a.name, p.company));
        if (hit) setLead(hit);
      } catch { /* the BDR can still pick by hand */ }
    }
  };

  const matched = designations.data?.find((d) => d.designation === f.designation);
  const companyOff = !!(li?.company && lead && !sameCompany(lead.name, li.company));

  const save = useAction(async () => {
    const s = await api.post<StakeholderView>(`/api/accounts/${lead!.id}/stakeholders`, {
      fullName: f.fullName.trim(), designation: f.designation.trim() || null, department: f.department || null,
      emails: emails.map((e) => e.trim()).filter(Boolean), phones: phones.map((p) => p.trim()).filter(Boolean),
      linkedinUrl: cleanProfileUrl(liUrl), referredById: null, primarySpoc: false, decisionMaker: false,
    });
    await saveLinkedIn({ stakeholderId: s.id }, liUrl, li);
    return s;
  }, {
    success: t('stakeholder.added'), invalidate: [['account', lead?.id], ['stakeholders', lead?.id], ['my-day'], ['accounts']],
    onSuccess: (s) => { onClose(); navigate(`/accounts/${lead!.id}?stakeholder=${s.id}`); },
  });

  return (
    <div className="space-y-4">
      <LinkedInPicker kind="PROFILE" url={liUrl} onUrl={setLiUrl} data={li} onData={(d) => void onLi(d)} required />
      {li && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={Word} required className="col-span-2">
            {lead ? (
              <div className="flex items-center justify-between rounded-xl border border-line bg-white px-3 py-2 text-[13px]">
                <span className="font-semibold">{lead.name}{lead.domain && <span className="font-normal text-ink-muted"> · {lead.domain}</span>}</span>
                <button type="button" onClick={() => setLead(null)} className="text-xs font-semibold text-brand-forest hover:underline">Change</button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search your ${word}s…`} />
                {(found.data?.accounts ?? []).length > 0 && (
                  <ul className="max-h-40 overflow-y-auto rounded-xl border border-line bg-white">
                    {found.data!.accounts.map((a) => (
                      <li key={a.id}><button type="button" onClick={() => setLead(a)} className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-canvas">{a.name}{a.domain && <span className="text-ink-muted"> · {a.domain}</span>}</button></li>
                    ))}
                  </ul>
                )}
                {term.length >= 2 && found.data && !found.data.accounts.length && <p className="text-2xs text-ink-muted">No {word} found. Add the {word} first with the {Word} tab.</p>}
              </div>
            )}
            {companyOff && <FromLinkedIn value={`works at ${li.company}`} differs />}
          </Field>
          <Field label={t('stakeholder.fullName')} required>
            <Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
            <FromLinkedIn value={li.fullName} differs={!!li.fullName && li.fullName.toLowerCase() !== f.fullName.trim().toLowerCase()} />
          </Field>
          <Field label={t('stakeholder.designation')}>
            <Select value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value, department: '' })}>
              <option value="">Select designation…</option>
              {f.designation && !matched && <option value={f.designation}>{f.designation} · not in the list yet</option>}
              {designations.data?.map((d) => <option key={d.id} value={d.designation}>{d.designation} · L{d.level} · {d.department}</option>)}
            </Select>
            <FromLinkedIn value={li.title} differs={!!li.title && !sameTitle(f.designation, li.title)} />
          </Field>
          <MultiInput label={t('stakeholder.emails')} values={emails} onChange={setEmails} placeholder="name@company.com" />
          <MultiInput label={t('stakeholder.phones')} values={phones} onChange={setPhones} placeholder="98xxxxxxxx" />
          <Field label="Department" hint="Leave empty to use the designation map">
            <Select value={f.department} onChange={(e) => setF({ ...f, department: e.target.value as Department })}>
              <option value="">Auto</option>
              {DEPARTMENTS.map((d) => <option key={d} value={d}>{d.charAt(0) + d.slice(1).toLowerCase()}</option>)}
            </Select>
          </Field>
        </div>
      )}
      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={!li || !lead || !f.fullName.trim()} loading={save.isPending} onClick={() => save.mutate(undefined)}>{t('stakeholder.add')}</Button>
      </div>
    </div>
  );
}

const DEPARTMENTS: Department[] = ['FINANCE', 'HR', 'PAYROLL', 'OTHER'];

/** Add a person at an account. Several emails/phones are allowed; duplicates elsewhere are blocked by the server. */
export function AddStakeholderModal({ open, onClose, accountId, stakeholders = [] }: {
  open: boolean; onClose: () => void; accountId: string; stakeholders?: StakeholderView[];
}) {
  const designations = useQuery({
    queryKey: ['designations'],
    queryFn: () => api.get<DesignationOption[]>('/api/config/designations'),
    enabled: open,
    staleTime: 300_000,
  });
  const empty = { fullName: '', designation: '', department: '' as Department | '', linkedinUrl: '', referredById: '', primarySpoc: false, decisionMaker: false };
  const [f, setF] = useState(empty);
  const [emails, setEmails] = useState(['']);
  const [phones, setPhones] = useState(['']);
  const [aiFilled, setAiFilled] = useState(false);
  const t = useT();
  useEffect(() => { if (open) { setF(empty); setEmails(['']); setPhones(['']); setAiFilled(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only fills empty fields, so a half-typed form isn't overwritten.
  const applyAi = (r: StakeholderFill) => {
    setF((cur) => ({ ...cur,
      fullName: cur.fullName || r.fullName || '', designation: cur.designation || closestDesignation(r.designation, designations.data) || r.designation || '',
      department: cur.department || r.department || '', linkedinUrl: cur.linkedinUrl || r.linkedinUrl || '' }));
    if (r.emails.length) setEmails((cur) => [...cur.filter(Boolean), ...r.emails.filter((e) => !cur.includes(e))]);
    if (r.phones.length) setPhones((cur) => [...cur.filter(Boolean), ...r.phones.filter((p) => !cur.includes(p))]);
    setAiFilled(true);
  };

  const matchedDesignation = designations.data?.find((d) => d.designation === f.designation);

  const save = useAction(() => api.post<StakeholderView>(`/api/accounts/${accountId}/stakeholders`, {
    fullName: f.fullName.trim(), designation: f.designation.trim() || null, department: f.department || null,
    emails: emails.map((e) => e.trim()).filter(Boolean), phones: phones.map((p) => p.trim()).filter(Boolean),
    linkedinUrl: f.linkedinUrl.trim() || null, referredById: f.referredById || null,
    primarySpoc: f.primarySpoc, decisionMaker: f.decisionMaker,
  }), { success: t('stakeholder.added'), invalidate: [['account', accountId], ['stakeholders', accountId], ['my-day']], onSuccess: onClose });

  return (
    <Modal open={open} onClose={onClose} title={t('stakeholder.add')} subtitle={t('stakeholder.subtitle')}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!f.fullName.trim()} loading={save.isPending} onClick={() => save.mutate(undefined)}>{t('stakeholder.add')}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <AiAssist<StakeholderFill> endpoint="/api/ai/fill/STAKEHOLDER" onResult={applyAi} title={t('ai.stakeholderTitle')}
            example={t('ai.stakeholderExample')} pastePlaceholder={t('ai.stakeholderPaste')} />
          <div className="mt-2"><CardScanButton onResult={(c) => applyAi({ transcript: '', fullName: c.fullName, designation: c.designation,
            department: (c.department as Department | null) ?? null, emails: c.emails, phones: c.phones, linkedinUrl: c.linkedin })} /></div>
          {aiFilled && <p className="mt-1.5 text-xs text-ink-muted">{t('ai.filledCheck')}</p>}
          <StakeholderCsv accountId={accountId} designations={designations.data} onDone={onClose} />
        </div>
        <Field label={t('stakeholder.fullName')} required><Input autoFocus value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label={t('stakeholder.designation')}
          hint={matchedDesignation
            ? `Mapped automatically: L${matchedDesignation.level} · ${matchedDesignation.department.charAt(0) + matchedDesignation.department.slice(1).toLowerCase()}`
            : f.designation ? 'This title isn’t in the list, so level and department stay blank. Pick the closest one if it fits.'
            : 'Choose a designation to fill level and department.'}>
          <Select value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value, department: '' })}>
            <option value="">Select designation…</option>
            {f.designation && !matchedDesignation && <option value={f.designation}>{f.designation} · not in the list yet</option>}
            {designations.data?.map((d) => (
              <option key={d.id} value={d.designation}>
                {d.designation} · L{d.level} · {d.department}
              </option>
            ))}
          </Select>
        </Field>
        <MultiInput label={t('stakeholder.emails')} values={emails} onChange={setEmails} placeholder="name@company.com" />
        <MultiInput label={t('stakeholder.phones')} values={phones} onChange={setPhones} placeholder="98xxxxxxxx" />
        <Field label="Department" hint="Leave empty to use the designation map">
          <Select value={f.department} onChange={(e) => setF({ ...f, department: e.target.value as Department })}>
            <option value="">Auto</option>
            {DEPARTMENTS.map((d) => <option key={d} value={d}>{d.charAt(0) + d.slice(1).toLowerCase()}</option>)}
          </Select>
        </Field>
        <Field label="LinkedIn"><Input value={f.linkedinUrl} onChange={(e) => setF({ ...f, linkedinUrl: e.target.value })} placeholder="linkedin.com/in/…" /></Field>
        {stakeholders.length > 0 && (
          <Field label="Referred by" className="col-span-2">
            <Select value={f.referredById} onChange={(e) => setF({ ...f, referredById: e.target.value })}>
              <option value="">Nobody</option>
              {stakeholders.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName ?? ''} · {s.designation}</option>)}
            </Select>
          </Field>
        )}
        <div className="col-span-2 flex gap-5 pt-1">
          <Checkbox checked={f.primarySpoc} onChange={(v) => setF({ ...f, primarySpoc: v })} label="Primary SPOC" />
          <Checkbox checked={f.decisionMaker} onChange={(v) => setF({ ...f, decisionMaker: v })} label="Decision maker" />
        </div>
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