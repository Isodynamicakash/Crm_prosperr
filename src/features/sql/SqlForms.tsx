import { useEffect, useMemo, useState } from 'react';
import { LinkedInReview } from '@/features/linkedin/LinkedInReview';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { usePicklist } from '@/lib/queries';
import { cn } from '@/lib/cn';
import { fmtDateTime, humanize, isPastLocal, localToInstant, nowLocalInput } from '@/lib/format';
import type { AccountView, CapacityRow, StakeholderView } from '@/lib/types';
import { Modal } from '@/components/ui/overlay';
import { Badge, Button, Checkbox, Field, Input, Select, Textarea } from '@/components/ui/ui';
import { SqlBadge } from '@/components/ui/status';
import { BusyStrip } from '@/features/integrations/Google';
import { useAuth } from '@/lib/auth';

const criterionLabel: Record<string, string> = {
  LOCATION: 'Location', LICENSES: 'Licenses (taxable bracket)', RIGHT_STAKEHOLDER: 'Right stakeholder', BANT: 'BANT',
};

function CriterionIcon({ s }: { s: string }) {
  if (s === 'PASS') return <CheckCircle2 className="h-4 w-4 text-success" />;
  if (s === 'FAIL') return <XCircle className="h-4 w-4 text-danger" />;
  return <CircleAlert className="h-4 w-4 text-warning" />;
}

const RELEVANCE_LABEL: Record<string, string> = { FBP: 'FBP', PAYROLL: 'Payroll', REIMBURSEMENT: 'Reimbursement', BOTH: 'FBP + Payroll', ALL: 'FBP + Payroll + Reimbursement' };

/** Sent when the BDR leaves the comment empty (the server needs some text with every SQL). */
const NO_COMMENT = 'No comment from the BDR';

/**
 * Submit SQL + book L1. Step 1 books the L1; step 2 is only the qualifying stakeholder and an optional comment.
 * Everything else (BANT, ICP checks) is left to the manager, who reviews every SQL before it is approved.
 */
export function SubmitSqlModal({ open, onClose, accountId, accountName, stakeholders }: {
  open: boolean; onClose: () => void; accountId: string; accountName: string; stakeholders: StakeholderView[]; account?: AccountView;
}) {
  const { user } = useAuth();
  const [step, setStep] = useState<'l1' | 'sql'>('l1');
  const init = { qualifyingStakeholderId: '', comment: '', start: '', durationMin: '30', meetingLink: '', alsoCompletesL2: false, attendees: [] as string[] };
  const [f, setF] = useState(init);
  useEffect(() => {
    if (!open) return;
    const best = [...stakeholders].sort((a, b) => a.priorityRank - b.priorityRank).find((s) => s.engagement === 'MEETING_SCHEDULED' || s.engagement === 'CONNECTED');
    setF({ ...init, qualifyingStakeholderId: best?.id ?? '', attendees: best ? [best.id] : [] });
    setStep('l1');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The server's "submit on high intent" path needs only the stakeholder, a relevance and the L1, so the SQL goes
  // through with just what the BDR gives here; the comment travels as the reason and the manager approves it.
  const body = useMemo(() => {
    const start = localToInstant(f.start);
    const end = start ? new Date(new Date(start).getTime() + Number(f.durationMin) * 60000).toISOString() : null;
    return {
      qualifyingStakeholderId: f.qualifyingStakeholderId || null,
      referringStakeholderId: null,
      businessRelevance: 'ALL',
      bant: null,
      smallExceptionReason: null,
      intentRating: null,
      intentReason: f.comment.trim() || NO_COMMENT,
      highIntentOverride: true,
      l1: start ? { scheduledStart: start, scheduledEnd: end, meetingLink: f.meetingLink || null, attendeeStakeholderIds: f.attendees, alsoCompletesL2: f.alsoCompletesL2 } : null,
    };
  }, [f]);

  const submit = useAction(() => api.post<{ submissionId: string; needsApproval: boolean }>(`/api/accounts/${accountId}/sql`, body), {
    success: 'SQL submitted and L1 booked. Your manager will review it.',
    invalidate: [['account', accountId], ['sql'], ['my-day'], ['dashboard'], ['accounts']],
    onSuccess: onClose,
  });

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const named = (s: StakeholderView) => `${s.firstName} ${s.lastName ?? ''} · ${s.designation ?? '—'}${s.level ? ` (L${s.level})` : ''}`;
  const canGo = !!f.qualifyingStakeholderId && !!f.start && !isPastLocal(f.start);

  return (
    <Modal open={open} onClose={onClose} width="max-w-2xl" title={step === 'l1' ? `Book L1 meeting · ${accountName}` : `Submit SQL · ${accountName}`}
      subtitle={step === 'l1' ? 'Step 1 of 2 · when, how long, and who attends' : 'Step 2 of 2 · who qualified it, and anything your manager should know'}
      footer={step === 'l1' ? <>
        <span className="mr-auto text-xs text-ink-muted">{!f.start ? 'Step 1 of 2 · pick the L1 date and time' : isPastLocal(f.start) ? 'That time is in the past' : 'Step 1 of 2 · next, the SQL details'}</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!f.start || isPastLocal(f.start)} onClick={() => setStep('sql')}>Next: SQL details <ArrowRight className="h-3.5 w-3.5" /></Button>
      </> : <>
        {!f.qualifyingStakeholderId && <span className="mr-auto text-xs text-ink-muted">Pick the qualifying stakeholder</span>}
        <Button onClick={() => setStep('l1')}><ArrowLeft className="h-3.5 w-3.5" /> Back to L1</Button>
        <Button variant="primary" disabled={!canGo} loading={submit.isPending} onClick={() => submit.mutate(undefined)}>Submit SQL & book L1</Button>
      </>}>
      {step === 'l1' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-brand-forest/15 bg-brand-forest-50/70 px-4 py-3 text-[13px] text-brand-forest">Book the L1 meeting first. It's confirmed together with the SQL in the next step.</div>
          <section>
            <p className="mb-2 text-[13px] font-semibold">L1 meeting</p>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Date & time (IST)" required className="col-span-2" error={isPastLocal(f.start) ? 'This time is in the past. Pick a future date and time.' : undefined}><Input type="datetime-local" min={nowLocalInput()} value={f.start} onChange={set('start')} /></Field>
              {f.start && <div className="col-span-2"><BusyStrip local={f.start} durationMin={Number(f.durationMin)} userIds={[user?.id]} /></div>}
              <Field label="Duration">
                <Select value={f.durationMin} onChange={set('durationMin')}>{[30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</Select>
              </Field>
              <Field label="Meeting link" className="col-span-3"><Input value={f.meetingLink} onChange={set('meetingLink')} placeholder="https://meet.google.com/…" /></Field>
            </div>
            <p className="mb-1.5 mt-3 text-xs font-medium text-ink-soft">Attendees</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {stakeholders.map((s) => (
                <Checkbox key={s.id} checked={f.attendees.includes(s.id)} label={`${s.firstName} ${s.lastName ?? ''}`}
                  onChange={(v) => setF({ ...f, attendees: v ? [...f.attendees, s.id] : f.attendees.filter((x) => x !== s.id) })} />
              ))}
            </div>
            <div className="mt-2"><Checkbox checked={f.alsoCompletesL2} onChange={(v) => setF({ ...f, alsoCompletesL2: v })} label="This meeting also covers L2" /></div>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Qualifying stakeholder" required>
            <Select value={f.qualifyingStakeholderId} onChange={set('qualifyingStakeholderId')}>
              <option value="">Who qualified this lead?</option>
              {stakeholders.map((s) => <option key={s.id} value={s.id}>{named(s)}</option>)}
            </Select>
          </Field>
          <Field label="Comment" hint="Optional · anything your manager or the AE should know">
            <Textarea rows={4} value={f.comment} onChange={set('comment')} placeholder="e.g. CFO keen on FBP, current payroll vendor contract ends in March" />
          </Field>
          <p className="text-xs text-ink-muted">Your manager reviews the SQL, including the LinkedIn details of the company and this stakeholder, before it goes ahead.</p>
        </div>
      )}
    </Modal>
  );
}

interface SqlDetail {
  id: string; accountId: string; accountName: string; attempt: number; status: string; submittedBy: string; submittedAt?: string;
  licensePotential?: number; sizeBucket?: string; city?: string; locationPriority?: string; businessRelevance?: string;
  intentRating?: string; intentReason?: string; smallException: boolean; smallExceptionReason?: string; connectionType?: string;
  qualifyingStakeholder?: string; qualifyingStakeholderId?: string; qualifyingLevel?: number; referredBy?: string; rejectionReason?: string; rejectionNote?: string;
  criteria: { code: string; passed: boolean | null; detail?: string }[];
  highIntentOverride?: boolean;
}

/** Manager review: approve or reject with a reason, then hand to an AE. */
export function ValidateSqlModal({ open, onClose, submissionId, onApproved }: {
  open: boolean; onClose: () => void; submissionId: string | null; onApproved?: (accountId: string, accountName: string) => void;
}) {
  const reasons = usePicklist('SQL_REJECTION_REASON');
  const { data: d } = useQuery({ queryKey: ['sql', submissionId], queryFn: () => api.get<SqlDetail>(`/api/sql/${submissionId}`), enabled: open && !!submissionId });
  const [mode, setMode] = useState<'approve' | 'reject'>('approve');
  const [reasonId, setReasonId] = useState('');
  const [note, setNote] = useState('');
  const [confirmIntent, setConfirmIntent] = useState(false);
  const [approveSmall, setApproveSmall] = useState(false);
  useEffect(() => { if (open) { setMode('approve'); setReasonId(''); setNote(''); setConfirmIntent(false); setApproveSmall(false); } }, [open]);

  const needsIntent = d?.locationPriority === 'P1';
  const go = useAction(() => api.post(`/api/sql/${submissionId}/validate`, {
    approve: mode === 'approve', rejectionReasonId: mode === 'reject' ? reasonId : null, note: note || null, confirmIntent, approveSmall,
  }), {
    success: mode === 'approve' ? 'SQL approved' : 'SQL rejected — the BDR has been told why',
    invalidate: [['sql'], ['queue'], ['dashboard'], ['accounts']],
    onSuccess: () => { onClose(); if (mode === 'approve' && d) onApproved?.(d.accountId, d.accountName); },
  });

  const blocked = mode === 'reject' ? !reasonId : (needsIntent && !confirmIntent) || (d?.smallException && !approveSmall);

  return (
    <Modal open={open} onClose={onClose} width="max-w-2xl" title={d ? `Review SQL · ${d.accountName}` : 'Review SQL'}
      subtitle={d ? `Submitted by ${d.submittedBy} · ${fmtDateTime(d.submittedAt)}${d.attempt > 1 ? ` · attempt ${d.attempt}` : ''}` : undefined}
      footer={<><Button onClick={onClose}>Cancel</Button>
        <Button variant={mode === 'approve' ? 'primary' : 'danger'} disabled={!d || !!blocked} loading={go.isPending} onClick={() => go.mutate(undefined)}>
          {mode === 'approve' ? 'Approve SQL' : 'Reject SQL'}
        </Button></>}>
      {!d ? <p className="text-xs text-ink-muted">Loading…</p> : (
        <div className="space-y-5">
          <div className="flex items-center gap-2"><SqlBadge status={d.status as never} />{d.smallException && <Badge tone="warning">Small-account exception</Badge>}</div>
          {d.highIntentOverride && (
            <div className="rounded-xl border border-brand-forest/15 bg-brand-forest-50/70 px-3 py-2 text-[13px] text-brand-forest">
              <p className="text-2xs font-semibold uppercase tracking-wide opacity-70">BDR’s comment</p>
              <p className="mt-0.5">{d.intentReason && d.intentReason !== NO_COMMENT ? d.intentReason : 'No comment'}</p>
            </div>
          )}
          <dl className="grid grid-cols-3 gap-x-4 gap-y-3 text-[13px]">
            {[['Stakeholder', `${d.qualifyingStakeholder ?? '—'}${d.qualifyingLevel ? ` (L${d.qualifyingLevel})` : ''}`],
              ['Referred by', d.referredBy ?? '—'], ['Connection', humanize(d.connectionType)],
              ['City', `${d.city ?? '—'} ${d.locationPriority && d.locationPriority !== 'NONE' ? `· ${d.locationPriority}` : ''}`],
              ['License potential', d.licensePotential ?? '—'], ['Size', humanize(d.sizeBucket)],
              // The short SQL form doesn't ask for relevance or intent, so they're only shown for older SQLs.
              ...(d.highIntentOverride ? [] : [['Relevance', d.businessRelevance ? (RELEVANCE_LABEL[d.businessRelevance] ?? d.businessRelevance) : '—'], ['Intent', d.intentRating ? `${humanize(d.intentRating)}${d.intentReason ? ` — ${d.intentReason}` : ''}` : '—']]),
            ].map(([k, v]) => <div key={k as string}><dt className="text-2xs text-ink-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
          {d.smallExceptionReason && <p className="rounded-lg bg-canvas p-2.5 text-xs"><b>Exception reason:</b> {d.smallExceptionReason}</p>}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink-soft">Company and stakeholder, checked against LinkedIn</p>
            <LinkedInReview accountId={d.accountId} stakeholderId={d.qualifyingStakeholderId} />
          </div>
          <ul className="grid grid-cols-2 gap-2">
            {d.criteria.map((x) => (
              <li key={x.code} className="flex gap-2 rounded-2xl border border-line p-2.5">
                <CriterionIcon s={x.passed === true ? 'PASS' : x.passed === false ? 'FAIL' : 'NEEDS_APPROVAL'} />
                <div><p className="text-xs font-medium">{criterionLabel[x.code] ?? humanize(x.code)}</p>{x.detail && <p className="text-2xs text-ink-muted">{x.detail}</p>}</div>
              </li>
            ))}
          </ul>

          <div className="flex gap-2">
            <Button variant={mode === 'approve' ? 'subtle' : 'ghost'} onClick={() => setMode('approve')}>Approve</Button>
            <Button variant={mode === 'reject' ? 'subtle' : 'ghost'} onClick={() => setMode('reject')}>Reject</Button>
          </div>
          {mode === 'approve' ? (
            <div className="space-y-2">
              {needsIntent && <Checkbox checked={confirmIntent} onChange={setConfirmIntent} label="I confirm the high intent for this P1-city account" />}
              {d.smallException && <Checkbox checked={approveSmall} onChange={setApproveSmall} label="Approve the small-account exception" />}
              <Field label="Note (optional)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Reason" required>
                <Select value={reasonId} onChange={(e) => setReasonId(e.target.value)}>
                  <option value="">Select…</option>
                  {reasons.data?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </Select>
              </Field>
              <Field label="Note for the BDR"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Pick the AE. The least-loaded AE is suggested; overriding it, or reassigning, asks for a reason. */
export function AssignModal({ open, onClose, accountId, accountName, currentAeId }: {
  open: boolean; onClose: () => void; accountId: string | null; accountName?: string; currentAeId?: string | null;
}) {
  const reasons = usePicklist('REASSIGNMENT_REASON');
  const { data } = useQuery({
    queryKey: ['capacity'], queryFn: () => api.get<{ aes: CapacityRow[]; recommended?: { aeId: string } }>('/api/assignment/capacity'), enabled: open,
  });
  const [aeId, setAeId] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => { if (open) { setAeId(''); setReasonId(''); setNote(''); } }, [open]);
  useEffect(() => { if (open && data?.recommended && !aeId) setAeId(data.recommended.aeId); }, [open, data, aeId]);

  const recommended = data?.recommended?.aeId;
  const reassigning = !!currentAeId;
  const go = useAction(() => api.post(`/api/accounts/${accountId}/assign`, {
    aeId, method: aeId === recommended ? 'CAPACITY' : 'MANUAL', reasonId: reasonId || null, note: note || null,
  }), { success: 'AE assigned — they’ve been notified', invalidate: [['queue'], ['account'], ['accounts'], ['capacity'], ['sql']], onSuccess: onClose });

  const rows = [...(data?.aes ?? [])].sort((a, b) => a.rank - b.rank);
  const wl = { LOW: 'success', BALANCED: 'neutral', HIGH: 'danger' } as const;

  return (
    <Modal open={open} onClose={onClose} width="max-w-2xl" title={`${reassigning ? 'Reassign' : 'Assign'} AE${accountName ? ` · ${accountName}` : ''}`}
      footer={<><Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!aeId || (reassigning && !reasonId)} loading={go.isPending} onClick={() => go.mutate(undefined)}>Assign</Button></>}>
      <div className="overflow-hidden rounded-lg border border-line">
        <table className="w-full text-[13px]">
          <thead className="bg-canvas text-2xs uppercase tracking-wide text-ink-muted">
            <tr><th className="px-3 py-2 text-left font-medium">AE</th><th className="px-2 text-right font-medium">Active</th><th className="px-2 text-right font-medium">L1 pending</th>
              <th className="px-2 text-right font-medium">L2/L3</th><th className="px-2 text-right font-medium">Negotiation</th><th className="px-3 text-right font-medium">Load</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.load.aeId} onClick={() => setAeId(r.load.aeId)}
                className={cn('cursor-pointer border-t border-line transition-colors hover:bg-canvas', aeId === r.load.aeId && 'bg-accent-soft/60 hover:bg-accent-soft/60')}>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2">
                    <input type="radio" readOnly checked={aeId === r.load.aeId} className="accent-accent" />
                    <span className="font-medium">{r.load.name}</span>
                    {r.load.aeId === recommended && <Badge tone="accent">Suggested</Badge>}
                    {r.load.aeId === currentAeId && <Badge>Current</Badge>}
                  </span>
                </td>
                <td className="px-2 text-right tabular-nums">{r.load.activeAccounts}</td>
                <td className="px-2 text-right tabular-nums">{r.load.l1Pending}</td>
                <td className="px-2 text-right tabular-nums">{r.load.l2 + r.load.l3}</td>
                <td className="px-2 text-right tabular-nums">{r.load.negotiation}</td>
                <td className="px-3 text-right"><Badge tone={wl[r.workload]}>{humanize(r.workload)}</Badge></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-xs text-ink-muted">No active AEs yet. Add one under Team.</td></tr>}
          </tbody>
        </table>
      </div>
      {(reassigning || (aeId && recommended && aeId !== recommended)) && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label="Reason" required={reassigning}>
            <Select value={reasonId} onChange={(e) => setReasonId(e.target.value)}>
              <option value="">Select…</option>
              {reasons.data?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </Field>
          <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      )}
    </Modal>
  );
}
