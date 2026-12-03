import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Gauge } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, Empty, Input, PageHeader, Segmented, SkeletonRows } from '@/components/ui/ui';

interface AeRow { userId: string; name: string; l1Today: number; l1Mtd: number; l1Dropped: number; l2Mtd: number; l3Mtd: number; closures: number; licenses: number | null }
interface BdrRow { userId: string; name: string; l1Today: number; l1BookedToday: number; l1DoneWeek: number; l1DoneMonth: number; target: number | null; l1RescheduledMtd: number }
interface Metrics { month: string; current: boolean; ae: AeRow[]; bdr: BdrRow[] }

interface Col<R> { label: string; value: (r: R) => number | null | undefined; todayOnly?: boolean; noTotal?: boolean }

const AE_COLS: Col<AeRow>[] = [
  { label: 'L1 meetings conducted today', value: (r) => r.l1Today, todayOnly: true },
  { label: 'L1 meetings MTD', value: (r) => r.l1Mtd },
  { label: 'L1 dropped', value: (r) => r.l1Dropped },
  { label: 'L2 meetings MTD', value: (r) => r.l2Mtd },
  { label: 'L3 meetings MTD', value: (r) => r.l3Mtd },
  { label: 'Closures for the month', value: (r) => r.closures },
  { label: 'License count closed', value: (r) => r.licenses },
];

const BDR_COLS: Col<BdrRow>[] = [
  { label: 'L1 meetings conducted today', value: (r) => r.l1Today, todayOnly: true },
  { label: 'L1 booked today', value: (r) => r.l1BookedToday, todayOnly: true },
  { label: 'L1 done for week', value: (r) => r.l1DoneWeek, todayOnly: true },
  { label: 'L1 done for month', value: (r) => r.l1DoneMonth },
  { label: 'Targets', value: (r) => r.target },
  { label: 'L1 rescheduled MTD', value: (r) => r.l1RescheduledMtd },
];

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const num = (v: number | null | undefined) => (v == null ? '-' : Number(v).toLocaleString('en-IN'));

/** Monthly AE and BDR metrics for managers and admins, in the same layout as the team's tracker sheets. */
export default function MetricsPage() {
  const [month, setMonth] = useState(thisMonth());
  const [tab, setTab] = useState<'AE' | 'BDR'>('AE');
  const { data, isLoading } = useQuery({
    queryKey: ['metrics', month],
    queryFn: () => api.get<Metrics>('/api/metrics', { month }),
  });

  return (
    <div>
      <PageHeader eyebrow="Team" title="Metrics" icon={<Gauge />}
        subtitle="AE and BDR numbers for the month. MTD counts meetings completed this month."
        actions={<Input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" />} />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented value={tab} onChange={setTab} options={[{ value: 'AE', label: 'AE metrics' }, { value: 'BDR', label: 'BDR metrics' }]} />
        {data && !data.current && <p className="text-xs text-ink-muted">Today and week columns only apply to the current month.</p>}
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-3">
          <p className="text-xs uppercase tracking-wide text-ink-muted">{monthLabel(month)}</p>
          <p className="font-display text-lg font-semibold">{tab === 'AE' ? 'AE Metrics' : 'BDR Metrics'}</p>
        </div>
        {isLoading ? <SkeletonRows /> : !data ? <Empty title="Couldn't load metrics" /> : tab === 'AE'
          ? <MetricsTable rows={data.ae} cols={AE_COLS} current={data.current} />
          : <MetricsTable rows={data.bdr} cols={BDR_COLS} current={data.current} />}
      </Card>

      <div className="mt-3 space-y-1 text-xs text-ink-muted">
        {tab === 'AE' ? (
          <>
            <p><b>L1 dropped</b>: the AE's accounts that were marked inactive this month.</p>
            <p><b>Closures</b>: deals won this month. <b>License count</b>: licenses on those won deals.</p>
          </>
        ) : (
          <>
            <p>L1 meetings are run by the AE; a BDR is counted for the L1s they booked or got the SQL credit for.</p>
            <p><b>L1 rescheduled MTD</b>: this month's L1s that the AE rescheduled. <b>Targets</b>: the BDR's L1 done target for the month.</p>
          </>
        )}
      </div>
    </div>
  );
}

function MetricsTable<R extends { userId: string; name: string }>({ rows, cols, current }: { rows: R[]; cols: Col<R>[]; current: boolean }) {
  if (rows.length === 0) return <Empty title="No one in this role yet" />;
  const shown = (c: Col<R>, r: R) => (c.todayOnly && !current ? '-' : num(c.value(r)));
  const total = (c: Col<R>) => {
    if (c.todayOnly && !current) return '-';
    const vals = rows.map(c.value).filter((v): v is number => v != null);
    return vals.length ? num(vals.reduce((a, b) => a + Number(b), 0)) : '-';
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-center text-sm">
        <thead>
          <tr className="bg-brand-forest-50 text-[13px] font-semibold text-ink">
            <th className="px-4 py-3 text-left">Name</th>
            {cols.map((c) => <th key={c.label} className="px-3 py-3">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId} className="border-t border-line">
              <td className="px-4 py-2.5 text-left font-medium">{r.name}</td>
              {cols.map((c) => <td key={c.label} className="px-3 py-2.5 tabular-nums">{shown(c, r)}</td>)}
            </tr>
          ))}
          <tr className="border-t-2 border-line bg-paper font-semibold">
            <td className="px-4 py-2.5 text-left">Total</td>
            {cols.map((c) => <td key={c.label} className="px-3 py-2.5 tabular-nums">{total(c)}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}