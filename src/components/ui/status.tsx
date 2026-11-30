import { Flame, Snowflake, Sun } from 'lucide-react';
import { humanize } from '@/lib/format';
import type { EngagementStatus, LifecycleStage, SqlStatus, Temperature } from '@/lib/types';
import { Badge, type Tone } from './ui';

export const STAGES: LifecycleStage[] = ['PROSPECT', 'SQL', 'L1', 'MULTITHREADING', 'L2', 'L3', 'NEGOTIATION', 'WON', 'LOST', 'IMPLEMENTATION'];
export const PIPELINE_STAGES: LifecycleStage[] = ['SQL', 'L1', 'MULTITHREADING', 'L2', 'L3', 'NEGOTIATION', 'WON', 'LOST'];

export const stageLabel: Record<LifecycleStage, string> = {
  PROSPECT: 'Prospect', SQL: 'SQL', L1: 'L1 done', MULTITHREADING: 'Multithreading', L2: 'L2', L3: 'L3',
  NEGOTIATION: 'Negotiation', WON: 'Won', LOST: 'Lost', IMPLEMENTATION: 'Implementation',
};

const stageTone: Record<LifecycleStage, Tone> = {
  PROSPECT: 'neutral', SQL: 'info', L1: 'accent', MULTITHREADING: 'accent', L2: 'accent', L3: 'accent',
  NEGOTIATION: 'warning', WON: 'success', LOST: 'danger', IMPLEMENTATION: 'success',
};

export function StageBadge({ stage }: { stage?: LifecycleStage | null }) {
  if (!stage) return null;
  return <Badge tone={stageTone[stage]}>{stageLabel[stage]}</Badge>;
}

const engagementTone: Record<EngagementStatus, Tone> = {
  NOT_CONTACTED: 'neutral', CONTACTED: 'info', CONNECTED: 'accent', MEETING_SCHEDULED: 'success', MEETING_COMPLETED: 'success',
  FOLLOW_UP_PENDING: 'warning', UNRESPONSIVE: 'danger', NOT_RELEVANT: 'neutral', REFERRED: 'info',
};

export function EngagementBadge({ status }: { status: EngagementStatus }) {
  return <Badge tone={engagementTone[status]} dot>{humanize(status)}</Badge>;
}

export function TemperatureBadge({ t }: { t?: Temperature | null }) {
  if (!t) return <span className="text-ink-muted">—</span>;
  const map = {
    HOT: { cls: 'bg-brand-forest text-white', icon: Flame },
    WARM: { cls: 'bg-[#E6F5EA] text-[#1A7F36] ring-1 ring-inset ring-[#1A7F36]/15', icon: Sun },
    COLD: { cls: 'bg-brand-navy-50 text-brand-navy ring-1 ring-inset ring-brand-navy/10', icon: Snowflake },
  } as const;
  const { cls, icon: Icon } = map[t];
  return <Badge className={cls}><Icon className="h-3 w-3" />{humanize(t)}</Badge>;
}

const sqlTone: Record<SqlStatus, Tone> = {
  PENDING_QUALIFICATION: 'warning', QUALIFIED_SQL: 'success', REJECTED_NOT_ICP: 'danger', PENDING_SENIOR_CONNECTION: 'warning',
  MEETING_BOOKED: 'accent', NO_SHOW: 'danger', DISQUALIFIED: 'neutral', RETURNED_TO_BDR: 'warning',
};
export function SqlBadge({ status }: { status: SqlStatus }) {
  return <Badge tone={sqlTone[status]}>{humanize(status)}</Badge>;
}

export function StatusBadge({ status }: { status: 'ACTIVE' | 'INACTIVE' }) {
  return <Badge tone={status === 'ACTIVE' ? 'success' : 'neutral'} dot>{humanize(status)}</Badge>;
}

const TRACK: LifecycleStage[] = ['PROSPECT', 'SQL', 'L1', 'L2', 'L3', 'NEGOTIATION', 'WON'];

/** Seven-step progress meter from Prospect to Won (Multithreading counts as L1, Lost / Implementation as the end). */
export function StageMeter({ stage }: { stage?: LifecycleStage | null }) {
  if (!stage) return null;
  const at = stage === 'MULTITHREADING' ? 2 : stage === 'IMPLEMENTATION' ? 6 : stage === 'LOST' ? -1 : TRACK.indexOf(stage);
  return (
    <span className="flex items-center gap-[3px]" title={stageLabel[stage]}>
      {TRACK.map((s, i) => (
        <span key={s} className={i <= at ? (stage === 'WON' || stage === 'IMPLEMENTATION' ? 'h-1.5 w-3 rounded-full bg-brand-mint' : 'h-1.5 w-3 rounded-full bg-brand-forest') : stage === 'LOST' ? 'h-1.5 w-3 rounded-full bg-black/10' : 'h-1.5 w-3 rounded-full bg-black/[0.07]'} />
      ))}
    </span>
  );
}

/** Labelled stage journey for dark headers: done steps solid green, the current one glowing. */
export function StageJourney({ stage }: { stage?: LifecycleStage | null }) {
  if (!stage) return null;
  const at = stage === 'MULTITHREADING' ? 2 : stage === 'IMPLEMENTATION' ? 6 : stage === 'LOST' ? -1 : TRACK.indexOf(stage);
  return (
    <div className="mt-6 grid grid-cols-7 gap-1.5">
      {TRACK.map((s, i) => (
        <div key={s} className="min-w-0">
          <div className={i < at ? 'h-1.5 rounded-full bg-brand-mint' : i === at ? 'h-1.5 rounded-full bg-brand-mint shadow-[0_0_14px_rgba(35,178,74,.9)]' : 'h-1.5 rounded-full bg-white/10'} />
          <p className={i === at ? 'mt-1.5 truncate text-[11px] font-semibold text-brand-mint' : i < at ? 'mt-1.5 truncate text-[11px] text-paper/70' : 'mt-1.5 truncate text-[11px] text-paper/35'}>{stageLabel[s]}</p>
        </div>
      ))}
      {stage === 'LOST' && <p className="col-span-7 text-[11px] font-semibold text-paper/60">This deal was lost.</p>}
    </div>
  );
}