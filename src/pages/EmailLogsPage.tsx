import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChevronDown, ChevronRight, Mail, MailCheck, PhoneCall, Search, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { hasRole, isLeadership, useAuth } from '@/lib/auth';
import { useAction, useDebounced } from '@/lib/hooks';
import { useUsers } from '@/lib/queries';
import { cn } from '@/lib/cn';
import { fmtDateTime, relTime } from '@/lib/format';
import { Avatar, Badge, Button, Card, Empty, EntityTile, Input, PageHeader, Segmented, Select, SkeletonRows } from '@/components/ui/ui';
import { Confirm } from '@/components/ui/overlay';
import { viaLabel, type EmailLogRow } from '@/features/outreach/EmailComposer';
import { CallLogs } from '@/features/outreach/CallLogs';

type Mode = 'account' | 'all';

/**
 * Every mail sent to stakeholders — the ones logged with "Log this mail" from the stakeholder panel and the ones the
 * automatic sequence sent — so a BDR can see, per account and per stakeholder, which mails went out and in what order.
 */
export default function EmailLogsPage() {
  const { user } = useAuth();
  const leader = isLeadership(user?.role);
  const users = useUsers(leader);
  const [params, setParams] = useSearchParams();
  const kind = params.get('kind') === 'calls' ? 'calls' : 'emails';
  const setKind = (k: 'emails' | 'calls') => { const next = new URLSearchParams(); if (k === 'calls') next.set('kind', 'calls'); setParams(next, { replace: true }); };
  const accountId = params.get('accountId') ?? '';
  const stakeholderId = params.get('stakeholderId') ?? '';
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k === 'accountId') next.delete('stakeholderId');
    setParams(next, { replace: true });
  };

  const [mode, setMode] = useState<Mode>('account');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [owner, setOwner] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [source, setSource] = useState<'ALL' | 'MANUAL' | 'SEQUENCE'>('ALL');

  const { data, isLoading } = useQuery({
    queryKey: ['email-logs', 'page', owner, from, to, dq],
    queryFn: () => api.get<EmailLogRow[]>('/api/email-logs', { ownerId: owner || undefined, from: from || undefined, to: to || undefined, q: dq || undefined }),

    enabled: kind === 'emails',
  });
  const all = data ?? [];

  // Dropdown options come from the mails themselves, so only accounts / people that were actually mailed are listed.
  const accounts = useMemo(() => [...new Map(all.map((m) => [m.accountId, m.accountName] as const)).entries()].sort((a, b) => a[1].localeCompare(b[1])), [all]);
  const people = useMemo(() => [...new Map(all.filter((m) => !accountId || m.accountId === accountId).map((m) => [m.stakeholderId, m.stakeholderName] as const)).entries()]
    .sort((a, b) => a[1].localeCompare(b[1])), [all, accountId]);

  const rows = useMemo(() => all
    .filter((m) => !accountId || m.accountId === accountId)
    .filter((m) => !stakeholderId || m.stakeholderId === stakeholderId)
    .filter((m) => source === 'ALL' || m.source === source), [all, accountId, stakeholderId, source]);

  const weekAgo = Date.now() - 7 * 864e5;
  const stats = [
    { label: 'Mails', value: rows.length, hint: `${rows.filter((m) => m.source === 'MANUAL').length} logged by hand` },
    { label: 'Accounts', value: new Set(rows.map((m) => m.accountId)).size, hint: 'mailed at least once' },
    { label: 'Stakeholders', value: new Set(rows.map((m) => m.stakeholderId)).size, hint: 'mailed at least once' },
    { label: 'Last 7 days', value: rows.filter((m) => new Date(m.sentAt).getTime() >= weekAgo).length, hint: 'mails sent' },
  ];
  const filtered = !!(accountId || stakeholderId || q || owner || from || to || source !== 'ALL');
  const clear = () => { setQ(''); setOwner(''); setFrom(''); setTo(''); setSource('ALL'); setParams(new URLSearchParams(), { replace: true }); };

  const tabs = <Segmented value={kind} onChange={setKind} options={[{ value: 'emails', label: 'Emails' }, { value: 'calls', label: 'Calls' }]} />;
  if (kind === 'calls') {
    return (
      <div>
        <PageHeader eyebrow="Outreach" title="Logs" icon={<PhoneCall />}
          subtitle={leader ? 'Every call logged on stakeholders, by account and person, in the order it happened.' : 'Every call you logged, by account and stakeholder, in the order it happened.'} />
        <div className="mb-4">{tabs}</div>
        <CallLogs />
      </div>
    );
  }

  return (
    <div>
      <PageHeader eyebrow="Outreach" title="Logs" icon={<MailCheck />} stats={stats}
        subtitle={leader ? 'Every mail sent to stakeholders, by account and person, in the order it went out.' : 'Every mail you sent, by account and stakeholder, in the order it went out.'} />
      <div className="mb-4">{tabs}</div>

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <Input className="pl-8" placeholder="Search account, person or subject" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-auto min-w-[170px]" value={accountId} onChange={(e) => setParam('accountId', e.target.value)}>
            <option value="">All accounts</option>
            {accounts.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Select className="w-auto min-w-[170px]" value={stakeholderId} onChange={(e) => setParam('stakeholderId', e.target.value)}>
            <option value="">All stakeholders</option>
            {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          {leader && (
            <Select className="w-auto min-w-[150px]" value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Everyone</option>
              {(users.data ?? []).filter((u) => hasRole(u, 'BDR') || hasRole(u, 'AE')).map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
            </Select>
          )}
          <Input type="date" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} title="From" />
          <Input type="date" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} title="To" />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Segmented value={mode} onChange={setMode} options={[{ value: 'account', label: 'By account' }, { value: 'all', label: 'All mails' }]} />
          <Segmented value={source} onChange={setSource} options={[{ value: 'ALL', label: 'All' }, { value: 'MANUAL', label: 'Logged by hand' }, { value: 'SEQUENCE', label: 'Auto sequence' }]} />
          {filtered && <Button size="sm" variant="ghost" icon={<X className="h-3.5 w-3.5" />} onClick={clear}>Clear filters</Button>}
        </div>
      </Card>

      {isLoading ? <Card className="p-4"><SkeletonRows rows={6} /></Card>
        : !rows.length ? (
          <Card><Empty icon={<Mail />} title={filtered ? 'No mails match these filters' : 'No mails logged yet'}
            body="Open an account, click the mail icon next to a stakeholder, pick a template, send it, then press “Log this mail”." /></Card>
        ) : mode === 'account' ? <ByAccount rows={rows} /> : <AllMails rows={rows} />}
    </div>
  );
}

// ---------------------------------------------------------------- account → stakeholder → mail #1, #2, …

function ByAccount({ rows }: { rows: EmailLogRow[] }) {
  const groups = useMemo(() => {
    const byAcc = new Map<string, { id: string; name: string; last: string; people: Map<string, { id: string; name: string; designation?: string | null; mails: EmailLogRow[] }> }>();
    for (const m of rows) {
      const a = byAcc.get(m.accountId) ?? { id: m.accountId, name: m.accountName, last: m.sentAt, people: new Map() };
      if (m.sentAt > a.last) a.last = m.sentAt;
      const p = a.people.get(m.stakeholderId) ?? { id: m.stakeholderId, name: m.stakeholderName, designation: m.designation, mails: [] };
      p.mails.push(m);
      a.people.set(m.stakeholderId, p);
      byAcc.set(m.accountId, a);
    }
    return [...byAcc.values()].sort((x, y) => y.last.localeCompare(x.last))
      .map((a) => ({ ...a, people: [...a.people.values()].map((p) => ({ ...p, mails: [...p.mails].sort((x, y) => x.mailNo - y.mailNo) })) }));
  }, [rows]);

  return (
    <div className="space-y-3">
      {groups.map((a) => (
        <Card key={a.id} className="overflow-hidden">
          <div className="flex items-center gap-3 border-b border-line/70 px-4 py-3">
            <EntityTile name={a.name} size="sm" />
            <div className="min-w-0 flex-1">
              <Link to={`/accounts/${a.id}`} className="truncate font-display text-[16px] font-medium tracking-[-0.01em] hover:underline">{a.name}</Link>
              <p className="text-2xs text-ink-muted">{a.people.reduce((n, p) => n + p.mails.length, 0)} mails · {a.people.length} stakeholder{a.people.length > 1 ? 's' : ''} · last {relTime(a.last)}</p>
            </div>
            <Building2 className="h-4 w-4 text-ink-muted" />
          </div>
          <div className="divide-y divide-line/60">
            {a.people.map((p) => (
              <div key={p.id} className="px-4 py-3">
                <div className="mb-2 flex items-center gap-2.5">
                  <Avatar name={p.name} />
                  <p className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{p.name}<span className="font-normal text-ink-muted">{p.designation ? ` · ${p.designation}` : ''}</span></p>
                  <Badge tone="accent">{p.mails.length} mail{p.mails.length > 1 ? 's' : ''}</Badge>
                </div>
                <ol className="relative ml-3 space-y-1.5 border-l-2 border-brand-mint/30 pl-4">
                  {p.mails.map((m) => <MailItem key={m.id} m={m} />)}
                </ol>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- flat list

function AllMails({ rows }: { rows: EmailLogRow[] }) {
  return (
    <Card className="p-3">
      <ol className="space-y-1.5">
        {rows.map((m) => <MailItem key={m.id} m={m} showWho />)}
      </ol>
    </Card>
  );
}

function MailItem({ m, showWho }: { m: EmailLogRow; showWho?: boolean }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState(false);
  const remove = useAction(() => api.del(`/api/email-logs/${m.id}`), { success: 'Log removed', invalidate: [['email-logs'], ['account', m.accountId]], onSuccess: () => setDel(false) });
  const canDelete = m.source === 'MANUAL' && (m.loggedById === user?.id || isLeadership(user?.role));
  return (
    <li className="relative">
      {!showWho && <span className="absolute -left-[23px] top-3 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-forest" />}
      <button onClick={() => setOpen(!open)} className={cn('flex w-full items-start gap-3 rounded-xl border border-transparent px-3 py-2 text-left transition-colors hover:bg-canvas', open && 'border-line bg-canvas')}>
        <span className="mt-0.5 shrink-0 rounded-full bg-brand-forest px-2 py-0.5 text-[10.5px] font-bold text-white tabular-nums">#{m.mailNo}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{m.subject}</span>
          <span className="block truncate text-2xs text-ink-muted">
            {showWho && <><b className="text-ink-soft">{m.stakeholderName}</b> · {m.accountName} · </>}
            {fmtDateTime(m.sentAt)} · {m.templateName ?? 'No template'}{m.loggedByName ? ` · by ${m.loggedByName}` : ''}
          </span>
        </span>
        <Badge tone={m.source === 'SEQUENCE' ? 'info' : 'success'}>{viaLabel[m.sentVia] ?? m.sentVia}</Badge>
        {open ? <ChevronDown className="mt-0.5 h-4 w-4 text-ink-muted" /> : <ChevronRight className="mt-0.5 h-4 w-4 text-ink-muted" />}
      </button>
      {open && (
        <div className="mx-3 mb-2 mt-1 rounded-xl border border-line bg-white p-3.5">
          <p className="text-2xs text-ink-muted">To: <b className="text-ink-soft">{m.toAddress ?? '—'}</b> · {m.mailNo} of {m.mailsToStakeholder} to this person</p>
          <p className="mt-2 text-[13px] font-semibold">{m.subject}</p>
          <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-ink-soft">{m.body || <i className="text-ink-muted">No body saved</i>}</p>
          <div className="mt-3 flex items-center gap-2">
            <Link to={`/accounts/${m.accountId}#s-${m.stakeholderId}`}><Button size="sm">Open account</Button></Link>
            {canDelete && <Button size="sm" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5 text-danger" />} onClick={() => setDel(true)}>Remove log</Button>}
          </div>
        </div>
      )}
      <Confirm open={del} onClose={() => setDel(false)} onConfirm={() => remove.mutate(undefined)} loading={remove.isPending} danger confirmLabel="Remove"
        title="Remove this log?" body="The mail itself isn't affected — only the CRM record (and its timeline entry) is removed. Later mails to this person are renumbered." />
    </li>
  );
}
