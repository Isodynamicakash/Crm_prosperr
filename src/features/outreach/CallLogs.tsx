import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChevronDown, ChevronRight, Phone, PhoneCall, Search, X } from 'lucide-react';
import { api } from '@/lib/api';
import { hasRole, isLeadership, useAuth } from '@/lib/auth';
import { useDebounced } from '@/lib/hooks';
import { useUsers } from '@/lib/queries';
import { cn } from '@/lib/cn';
import { fmtDateTime, relTime } from '@/lib/format';
import { Avatar, Badge, Button, Card, Empty, EntityTile, Input, Segmented, Select, SkeletonRows } from '@/components/ui/ui';

export interface CallLogRow {
  id: string; accountId: string; accountName: string; stakeholderId: string | null; stakeholderName: string; designation?: string | null;
  phone?: string | null; outcome?: string | null; outcomeCode?: string | null; remarks?: string | null; calledAt: string;
  loggedById: string; loggedByName?: string | null; callNo: number; callsToStakeholder: number;
}

/** Picked-up calls in green, everything else neutral. */
const picked = (c: CallLogRow) => /CONNECT|PICK(ED)?_UP|^PICKED|INTERESTED|MEETING|CALLBACK/i.test(c.outcomeCode ?? '') && !/NOT|DID_NOT|NO_/i.test(c.outcomeCode ?? '');

/** Every call logged on stakeholders, by account → person → call #1, #2 …, or as one list. */
export function CallLogs() {
  const { user } = useAuth();
  const leader = isLeadership(user?.role);
  const users = useUsers(leader);
  const [mode, setMode] = useState<'account' | 'all'>('account');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [owner, setOwner] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [accountId, setAccountId] = useState('');
  const [outcome, setOutcome] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['call-logs', owner, from, to, dq],
    queryFn: () => api.get<CallLogRow[]>('/api/call-logs', { ownerId: owner || undefined, from: from || undefined, to: to || undefined, q: dq || undefined }),
  });
  const all = data ?? [];
  const accounts = useMemo(() => [...new Map(all.map((c) => [c.accountId, c.accountName] as const)).entries()].sort((a, b) => a[1].localeCompare(b[1])), [all]);
  const outcomes = useMemo(() => [...new Set(all.map((c) => c.outcome).filter(Boolean) as string[])].sort(), [all]);
  const rows = useMemo(() => all.filter((c) => !accountId || c.accountId === accountId).filter((c) => !outcome || c.outcome === outcome), [all, accountId, outcome]);

  const filtered = !!(accountId || outcome || q || owner || from || to);
  const clear = () => { setQ(''); setOwner(''); setFrom(''); setTo(''); setAccountId(''); setOutcome(''); };
  const weekAgo = Date.now() - 7 * 864e5;

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Calls', rows.length, `${rows.filter(picked).length} picked up`],
          ['Accounts', new Set(rows.map((c) => c.accountId)).size, 'called at least once'],
          ['Stakeholders', new Set(rows.map((c) => c.stakeholderId).filter(Boolean)).size, 'called at least once'],
          ['Last 7 days', rows.filter((c) => new Date(c.calledAt).getTime() >= weekAgo).length, 'calls made'],
        ].map(([k, v, h]) => (
          <Card key={k as string} className="p-3.5">
            <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">{k}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{v}</p>
            <p className="text-2xs text-ink-muted">{h}</p>
          </Card>
        ))}
      </div>

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <Input className="pl-8" placeholder="Search account, person or what they said" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-auto min-w-[170px]" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">All accounts</option>
            {accounts.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Select className="w-auto min-w-[150px]" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="">Any outcome</option>
            {outcomes.map((o) => <option key={o} value={o}>{o}</option>)}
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
          <Segmented value={mode} onChange={setMode} options={[{ value: 'account', label: 'By account' }, { value: 'all', label: 'All calls' }]} />
          {filtered && <Button size="sm" variant="ghost" icon={<X className="h-3.5 w-3.5" />} onClick={clear}>Clear filters</Button>}
        </div>
      </Card>

      {isLoading ? <Card className="p-4"><SkeletonRows rows={6} /></Card>
        : !rows.length ? (
          <Card><Empty icon={<PhoneCall />} title={filtered ? 'No calls match these filters' : 'No calls logged yet'}
            body="Calls show up here once they're logged from a stakeholder with the Log button." /></Card>
        ) : mode === 'account' ? <ByAccount rows={rows} /> : (
          <Card className="p-3"><ol className="space-y-1.5">{rows.map((c) => <CallItem key={c.id} c={c} showWho />)}</ol></Card>
        )}
    </div>
  );
}

function ByAccount({ rows }: { rows: CallLogRow[] }) {
  const groups = useMemo(() => {
    const byAcc = new Map<string, { id: string; name: string; last: string; people: Map<string, { id: string; name: string; designation?: string | null; calls: CallLogRow[] }> }>();
    for (const c of rows) {
      const a = byAcc.get(c.accountId) ?? { id: c.accountId, name: c.accountName, last: c.calledAt, people: new Map() };
      if (c.calledAt > a.last) a.last = c.calledAt;
      const key = c.stakeholderId ?? 'none';
      const p = a.people.get(key) ?? { id: key, name: c.stakeholderName, designation: c.designation, calls: [] };
      p.calls.push(c);
      a.people.set(key, p);
      byAcc.set(c.accountId, a);
    }
    return [...byAcc.values()].sort((x, y) => y.last.localeCompare(x.last))
      .map((a) => ({ ...a, people: [...a.people.values()].map((p) => ({ ...p, calls: [...p.calls].sort((x, y) => x.callNo - y.callNo) })) }));
  }, [rows]);

  return (
    <div className="space-y-3">
      {groups.map((a) => (
        <Card key={a.id} className="overflow-hidden">
          <div className="flex items-center gap-3 border-b border-line/70 px-4 py-3">
            <EntityTile name={a.name} size="sm" />
            <div className="min-w-0 flex-1">
              <Link to={`/accounts/${a.id}`} className="truncate font-display text-[16px] font-medium tracking-[-0.01em] hover:underline">{a.name}</Link>
              <p className="text-2xs text-ink-muted">{a.people.reduce((n, p) => n + p.calls.length, 0)} calls · {a.people.length} stakeholder{a.people.length > 1 ? 's' : ''} · last {relTime(a.last)}</p>
            </div>
            <Building2 className="h-4 w-4 text-ink-muted" />
          </div>
          <div className="divide-y divide-line/60">
            {a.people.map((p) => (
              <div key={p.id} className="px-4 py-3">
                <div className="mb-2 flex items-center gap-2.5">
                  <Avatar name={p.name} />
                  <p className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{p.name}<span className="font-normal text-ink-muted">{p.designation ? ` · ${p.designation}` : ''}</span></p>
                  <Badge tone="accent">{p.calls.length} call{p.calls.length > 1 ? 's' : ''}</Badge>
                </div>
                <ol className="relative ml-3 space-y-1.5 border-l-2 border-brand-mint/30 pl-4">
                  {p.calls.map((c) => <CallItem key={c.id} c={c} />)}
                </ol>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

function CallItem({ c, showWho }: { c: CallLogRow; showWho?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="relative">
      {!showWho && <span className="absolute -left-[23px] top-3 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-forest" />}
      <button onClick={() => setOpen(!open)} className={cn('flex w-full items-start gap-3 rounded-xl border border-transparent px-3 py-2 text-left transition-colors hover:bg-canvas', open && 'border-line bg-canvas')}>
        <span className="mt-0.5 shrink-0 rounded-full bg-brand-forest px-2 py-0.5 text-[10.5px] font-bold text-white tabular-nums">#{c.callNo}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{c.remarks || <span className="font-normal italic text-ink-muted">No notes</span>}</span>
          <span className="block truncate text-2xs text-ink-muted">
            {showWho && <><b className="text-ink-soft">{c.stakeholderName}</b> · {c.accountName} · </>}
            {fmtDateTime(c.calledAt)}{c.phone ? ` · ${c.phone}` : ''}{c.loggedByName ? ` · by ${c.loggedByName}` : ''}
          </span>
        </span>
        <Badge tone={picked(c) ? 'success' : 'neutral'}>{c.outcome ?? 'Call'}</Badge>
        {open ? <ChevronDown className="mt-0.5 h-4 w-4 text-ink-muted" /> : <ChevronRight className="mt-0.5 h-4 w-4 text-ink-muted" />}
      </button>
      {open && (
        <div className="mx-3 mb-2 mt-1 rounded-xl border border-line bg-white p-3.5 text-[12.5px]">
          <p className="flex items-center gap-1.5 text-2xs text-ink-muted"><Phone className="h-3 w-3" />{c.phone ?? 'Number not recorded'} · call {c.callNo} of {c.callsToStakeholder} to this person</p>
          <p className="mt-2 font-semibold">{c.outcome ?? 'Call'}</p>
          <p className="mt-1 whitespace-pre-line leading-relaxed text-ink-soft">{c.remarks || <i className="text-ink-muted">No notes were written</i>}</p>
          <Link to={`/accounts/${c.accountId}${c.stakeholderId ? `?stakeholder=${c.stakeholderId}` : ''}`} className="mt-3 inline-block text-xs font-semibold text-brand-forest hover:underline">Open {c.accountName}</Link>
        </div>
      )}
    </li>
  );
}
