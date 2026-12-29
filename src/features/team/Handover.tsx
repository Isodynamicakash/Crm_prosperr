import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, Scale, Search, Shuffle, User } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { humanize } from '@/lib/format';
import { Modal } from '@/components/ui/overlay';
import { Button, Checkbox, Input, Segmented, Select } from '@/components/ui/ui';

interface Move { accountId: string; name: string; stage: string; status: string; weight: number; toUserId: string }
interface Receiver { userId: string; name: string; loadBefore: number; accountsAdded: number; loadAfter: number }
interface Plan { from: { id: string; name: string; role: 'AE' | 'BDR'; active: boolean }; strategy: string; moves: Move[]; receivers: Receiver[]; activeSequences: number; openTasks: number }
type Strategy = 'BALANCED' | 'ROUND_ROBIN' | 'ONE';

/**
 * Hand a person's accounts to the rest of the team (someone leaves, or changes role). The plan spreads accounts by load
 * (or round-robin, or all to one person); every row can be changed before applying. Untick accounts to keep them where
 * they are, so a single company can be moved on its own. Each receiver gets a notification for every account they get.
 */
export function HandoverModal({ user, onClose }: { user: { id: string; fullName: string; role?: string; roles?: string[] } | null; onClose: () => void }) {
  const qc = useQueryClient();
  // a BDR + AE person owns two books: choose which one to hand over
  const books = (user?.roles ?? []).filter((r) => r === 'AE' || r === 'BDR');
  const [as, setAs] = useState<string>('');
  useEffect(() => { setAs(books.length > 1 ? (user?.role === 'AE' || user?.role === 'BDR' ? user.role : books[0]) : ''); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const asParam = as ? { as } : {};
  const [strategy, setStrategy] = useState<Strategy>('BALANCED');
  const [one, setOne] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // accounts left out of this handover (unticked); empty = move everything
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [find, setFind] = useState('');
  useEffect(() => { setStrategy('BALANCED'); setOne(''); setEdits({}); setSkip(new Set()); setFind(''); }, [user?.id]);
  const plan = useQuery({
    queryKey: ['handover', user?.id, as, strategy, one],
    queryFn: () => api.get<Plan>(`/api/assignment/handover/${user!.id}`, { strategy, ...asParam, ...(strategy === 'ONE' && one ? { toUserId: one } : {}) }),
    enabled: !!user && (strategy !== 'ONE' || !!one), retry: false,
  });
  // the receivers list for "all to one person" comes from a balanced plan
  const base = useQuery({ queryKey: ['handover', user?.id, as, 'BALANCED', ''], queryFn: () => api.get<Plan>(`/api/assignment/handover/${user!.id}`, asParam), enabled: !!user, retry: false });
  useEffect(() => { setEdits({}); }, [strategy, one, as]);
  const p = plan.data ?? (strategy === 'ONE' ? undefined : base.data);
  const people = base.data?.receivers ?? [];
  const all = (p?.moves ?? []).map((m) => ({ ...m, toUserId: edits[m.accountId] ?? m.toUserId }));
  const moves = all.filter((m) => !skip.has(m.accountId));
  const shown = all.filter((m) => !find.trim() || m.name.toLowerCase().includes(find.trim().toLowerCase()));
  const toggle = (id: string, on: boolean) => setSkip((cur) => { const n = new Set(cur); if (on) n.delete(id); else n.add(id); return n; });
  const onlyThis = (id: string) => setSkip(new Set(all.map((m) => m.accountId).filter((x) => x !== id)));
  const totals = useMemo(() => {
    const t: Record<string, { n: number; w: number }> = {};
    for (const m of moves) { t[m.toUserId] ??= { n: 0, w: 0 }; t[m.toUserId].n++; t[m.toUserId].w += Number(m.weight); }
    return t;
  }, [moves]);

  const apply = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const r = await api.post<{ moved: number; remaining: number }>(`/api/assignment/handover/${user.id}`, { moves: moves.map((m) => ({ accountId: m.accountId, toUserId: m.toUserId })), as: as || null });
      toast.success(`${r.moved} account${r.moved === 1 ? '' : 's'} handed over${r.remaining ? ` · ${r.remaining} still with ${user.fullName}` : ''}. The new owners have been notified.`);
      ['accounts', 'users', 'report', 'capacity', 'handover', 'dashboard', 'sequences'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal open={!!user} onClose={onClose} width="max-w-3xl" title={`Hand over ${user?.fullName}'s accounts`}
      subtitle={p ? `${p.moves.length} accounts as ${p.from.role}${p.openTasks ? ` · ${p.openTasks} open tasks` : ''}${p.activeSequences ? ` · ${p.activeSequences} email sequences` : ''} move with them` : 'Working out a fair split…'}
      footer={<>
        <span className="mr-auto text-xs text-ink-muted">Open tasks, upcoming meetings and SQL credit move too. Their email sequences pause and pass to the new owner.</span>
        <Button onClick={onClose}>Not now</Button>
        <Button variant="primary" disabled={!moves.length} loading={busy} onClick={apply}>{moves.length === 1 ? `Hand over ${moves[0].name}` : `Hand over ${moves.length}`}</Button>
      </>}>
      {(plan.error || base.error) && <p className="rounded-xl bg-canvas px-3 py-2 text-[13px] text-brand-navy">{((plan.error ?? base.error) as Error).message}</p>}
      {p && p.moves.length === 0 && <p className="py-6 text-center text-sm text-ink-muted">{user?.fullName} owns no accounts. Nothing to hand over.</p>}
      {base.data && base.data.moves.length > 0 && (
        <div className="space-y-4">
          {books.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="font-medium text-ink-soft">{user?.fullName} works as both. Hand over their</span>
              <Segmented value={as} onChange={setAs} options={books.map((r) => ({ value: r, label: r === 'AE' ? 'AE accounts' : 'BDR accounts' }))} />
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <Segmented value={strategy} onChange={setStrategy} options={[
              { value: 'BALANCED', label: <span className="flex items-center gap-1.5"><Scale className="h-3.5 w-3.5" />Balance by load</span> },
              { value: 'ROUND_ROBIN', label: <span className="flex items-center gap-1.5"><Shuffle className="h-3.5 w-3.5" />Round-robin</span> },
              { value: 'ONE', label: <span className="flex items-center gap-1.5"><User className="h-3.5 w-3.5" />All to one person</span> },
            ]} />
            {strategy === 'ONE' && (
              <Select value={one} onChange={(e) => setOne(e.target.value)} className="w-56">
                <option value="">Choose who takes everything…</option>
                {people.map((r) => <option key={r.userId} value={r.userId}>{r.name}</option>)}
              </Select>
            )}
          </div>
          <p className="text-xs text-ink-muted">
            {strategy === 'BALANCED' ? 'Biggest deals first, each to whoever has the lightest book at that moment. AEs: L2/L3/Negotiation count 1.5, other deals 1, inactive 0.2. BDRs: prospects 1, pipeline 0.5, inactive 0.2.'
              : strategy === 'ROUND_ROBIN' ? 'In turn, starting with whoever was handed work longest ago. Ignores current load.' : 'Everything goes to one person, for example the leaver’s replacement.'}
          </p>
          {p && (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                {people.map((r) => {
                  const t = totals[r.userId] ?? { n: 0, w: 0 };
                  return (
                    <div key={r.userId} className={cn('rounded-xl border p-3', t.n ? 'border-brand-forest/30 bg-brand-forest-50/50' : 'border-line/80')}>
                      <p className="truncate text-[13px] font-semibold">{r.name}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">+{t.n} account{t.n === 1 ? '' : 's'} · load {r.loadBefore} <ArrowRight className="inline h-3 w-3" /> {Math.round((Number(r.loadBefore) + t.w) * 10) / 10}</p>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <Input className="pl-8" placeholder="Find a company to move on its own…" value={find} onChange={(e) => setFind(e.target.value)} />
                </div>
                <span className="text-xs text-ink-muted">{moves.length} of {all.length} ticked</span>
                <Button size="sm" variant="ghost" onClick={() => setSkip(new Set())}>Tick all</Button>
                <Button size="sm" variant="ghost" onClick={() => setSkip(new Set(all.map((m) => m.accountId)))}>Untick all</Button>
              </div>
              <div className="max-h-[40vh] overflow-auto rounded-xl border border-line">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-white"><tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.08em] text-ink-muted">
                    <th className="w-8 px-3 py-2" /><th className="px-3 py-2 font-semibold">Account</th><th className="px-3 font-semibold">Stage</th><th className="w-56 px-3 font-semibold">Goes to</th>
                  </tr></thead>
                  <tbody>
                    {shown.map((m) => (
                      <tr key={m.accountId} className={cn('group border-b border-line/60 last:border-0', skip.has(m.accountId) && 'opacity-45')}>
                        <td className="px-3 py-1.5"><Checkbox checked={!skip.has(m.accountId)} onChange={(v) => toggle(m.accountId, v)} label="" /></td>
                        <td className="px-3 py-1.5">
                          <Link to={`/accounts/${m.accountId}`} className="font-medium hover:text-brand-forest">{m.name}</Link>
                          <button type="button" onClick={() => onlyThis(m.accountId)} className="ml-2 text-2xs font-semibold text-brand-forest opacity-0 hover:underline group-hover:opacity-100">Only this one</button>
                        </td>
                        <td className="px-3 text-xs text-ink-muted">{humanize(m.stage)}{m.status === 'INACTIVE' ? ' · inactive' : ''}</td>
                        <td className="px-3 py-1">
                          <Select value={m.toUserId} disabled={skip.has(m.accountId)} onChange={(e) => setEdits((x) => ({ ...x, [m.accountId]: e.target.value }))}
                            className={cn(edits[m.accountId] && 'border-brand-forest/40 font-medium')}>
                            {people.map((r) => <option key={r.userId} value={r.userId}>{r.name}</option>)}
                          </Select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
