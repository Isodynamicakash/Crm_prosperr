import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Check, ClipboardCheck, Copy, ExternalLink, FileText, History, Mail, Monitor, Pencil, Plus, Search, Trash2, User } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { fmtDateTime, fullName } from '@/lib/format';
import type { StakeholderView } from '@/lib/types';
import { Badge, Button, Field, Input, Segmented, Textarea } from '@/components/ui/ui';
import { Confirm, Modal } from '@/components/ui/overlay';

// ---------------------------------------------------------------- types shared with the logs page

export interface EmailTemplateRow {
  id: string; code: string; name: string; subject: string; body: string; internal: boolean; active: boolean; version: number;
  ownerId?: string | null; ownerName?: string | null; updatedAt?: string; scope: 'ADMIN' | 'MINE';
}
export interface RenderedEmail { templateId: string; templateName: string; to?: string | null; subject: string; body: string; nextMailNo: number }
export type SentVia = 'GMAIL' | 'OUTLOOK' | 'MAIL_APP' | 'OTHER';
export interface EmailLogRow {
  id: string; source: 'MANUAL' | 'SEQUENCE'; accountId: string; accountName: string; stakeholderId: string; stakeholderName: string;
  designation?: string | null; toAddress?: string | null; subject: string; body?: string | null; templateId?: string | null;
  templateName?: string | null; sentVia: SentVia | 'SEQUENCE'; sentAt: string; loggedById?: string; loggedByName?: string;
  mailNo: number; mailsToStakeholder: number;
}

/** Merge fields BDRs can drop into their own templates (filled in by the backend when the template is used). */
export const MERGE_FIELDS = ['First Name', 'Company', 'Designation', 'Sender First Name', 'Sender Full Name', 'Sender Phone', 'Product Link', 'Signature'];

export const viaLabel: Record<string, string> = { GMAIL: 'Gmail', OUTLOOK: 'Outlook', MAIL_APP: 'Mail app', OTHER: 'Other', SEQUENCE: 'Auto sequence' };

const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

/** Highlights {{merge fields}} in template previews. */
function Rich({ text }: { text: string }) {
  return (
    <>{text.split(/(\{\{[^}]+\}\})/).map((part, i) => part.startsWith('{{')
      ? <span key={i} className="rounded-md bg-brand-mint/15 px-1 font-semibold text-brand-forest">{part.slice(2, -2)}</span>
      : <span key={i}>{part}</span>)}</>
  );
}

// ---------------------------------------------------------------- the composer

type View = { kind: 'pick' } | { kind: 'compose'; template?: EmailTemplateRow } | { kind: 'edit'; template?: EmailTemplateRow };

/**
 * Opened from the mail icon on a stakeholder row.
 * 1. Pick an admin template or one of your own (or create a new one, or start blank).
 * 2. It is filled in for this stakeholder; tweak the subject / body if needed.
 * 3. Open it in Gmail / Outlook / the mail app (as today) and send.
 * 4. "Log this mail" records it — it shows up on the account timeline and in Email logs, numbered per stakeholder.
 */
export function EmailComposer({ open, onClose, stakeholder, accountId, accountName }: {
  open: boolean; onClose: () => void; stakeholder: StakeholderView; accountId: string; accountName?: string;
}) {
  const [view, setView] = useState<View>({ kind: 'pick' });
  useEffect(() => { if (open) setView({ kind: 'pick' }); }, [open]);
  const name = fullName(stakeholder.firstName, stakeholder.lastName);

  const title = view.kind === 'pick' ? `Email ${name}` : view.kind === 'compose' ? (view.template?.name ?? 'Blank email') : view.template ? 'Edit template' : 'New template';
  return (
    <Modal open={open} onClose={onClose} width="max-w-5xl" title={title}
      subtitle={view.kind === 'edit' ? 'Saved to your templates. Merge fields fill in for each stakeholder.' : `${stakeholder.designation ?? 'Stakeholder'}${accountName ? ` · ${accountName}` : ''}`}>
      {view.kind === 'pick' && <TemplatePicker onPick={(t) => setView({ kind: 'compose', template: t })} onBlank={() => setView({ kind: 'compose' })}
        onNew={() => setView({ kind: 'edit' })} onEdit={(t) => setView({ kind: 'edit', template: t })} stakeholderId={stakeholder.id} />}
      {view.kind === 'compose' && <Compose template={view.template} stakeholder={stakeholder} accountId={accountId} onBack={() => setView({ kind: 'pick' })} onDone={onClose} />}
      {view.kind === 'edit' && <TemplateEditor template={view.template} onBack={() => setView({ kind: 'pick' })}
        onSaved={(t) => setView({ kind: 'compose', template: t })} />}
    </Modal>
  );
}

// ---------------------------------------------------------------- step 1: pick a template

function TemplatePicker({ onPick, onBlank, onNew, onEdit, stakeholderId }: {
  onPick: (t: EmailTemplateRow) => void; onBlank: () => void; onNew: () => void; onEdit: (t: EmailTemplateRow) => void; stakeholderId: string;
}) {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['email-templates'], queryFn: () => api.get<EmailTemplateRow[]>('/api/email-templates') });
  const history = useQuery({ queryKey: ['email-logs', 'stakeholder', stakeholderId], queryFn: () => api.get<EmailLogRow[]>('/api/email-logs', { stakeholderId }) });
  const [scope, setScope] = useState<'ALL' | 'ADMIN' | 'MINE'>('ALL');
  const [q, setQ] = useState('');
  const [del, setDel] = useState<EmailTemplateRow | null>(null);
  const remove = useAction((id: string) => api.del(`/api/email-templates/${id}`), { success: 'Template deleted', invalidate: [['email-templates']], onSuccess: () => setDel(null) });

  const list = useMemo(() => (data ?? [])
    .filter((t) => scope === 'ALL' || t.scope === scope)
    .filter((t) => !q || `${t.name} ${t.subject} ${t.body}`.toLowerCase().includes(q.toLowerCase())), [data, scope, q]);
  const admin = data?.filter((t) => t.scope === 'ADMIN').length ?? 0;
  const mine = data?.filter((t) => t.scope === 'MINE').length ?? 0;
  const sent = history.data ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segmented value={scope} onChange={setScope} options={[
            { value: 'ALL', label: `All · ${(data?.length ?? 0)}` }, { value: 'ADMIN', label: `Admin · ${admin}` }, { value: 'MINE', label: `Mine · ${mine}` },
          ]} />
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <Input className="pl-8" placeholder="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button size="sm" variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={onNew}>New template</Button>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <button onClick={onBlank} className="flex items-center gap-3 rounded-[18px] border border-dashed border-line bg-white p-4 text-left hover:border-brand-forest/40">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-canvas text-ink-muted"><Pencil className="h-4 w-4" /></span>
            <span><span className="block text-[14px] font-semibold">Blank email</span><span className="text-2xs text-ink-muted">Write it from scratch</span></span>
          </button>
          {isLoading && <p className="p-4 text-[13px] text-ink-muted">Loading templates…</p>}
          {list.map((t) => (
            <div key={t.id} className="group relative flex flex-col rounded-[18px] border border-line/80 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-brand-forest/30 hover:shadow-[0_14px_30px_-22px_rgba(5,63,26,.6)]">
              <button className="text-left" onClick={() => onPick(t)}>
                <div className="flex items-center gap-2">
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', t.scope === 'ADMIN' ? 'bg-brand-forest-50 text-brand-forest' : 'bg-brand-mint/15 text-brand-forest')}>
                    {t.scope === 'ADMIN' ? <FileText className="h-4 w-4" /> : <User className="h-4 w-4" />}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{t.name}</p>
                  <Badge tone={t.scope === 'ADMIN' ? 'accent' : 'success'}>{t.scope === 'ADMIN' ? 'Admin' : 'Mine'}</Badge>
                  {!t.active && <Badge>Off</Badge>}
                </div>
                <p className="mt-2.5 truncate text-[12.5px] font-medium"><Rich text={t.subject} /></p>
                <p className="mt-1 line-clamp-2 whitespace-pre-line text-[12px] leading-relaxed text-ink-muted"><Rich text={t.body} /></p>
              </button>
              {t.scope === 'MINE' && t.ownerId === user?.id && (
                <div className="absolute right-3 top-12 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                  <Button size="icon" variant="ghost" title="Edit" onClick={() => onEdit(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" title="Delete" onClick={() => setDel(t)}><Trash2 className="h-3.5 w-3.5 text-danger" /></Button>
                </div>
              )}
            </div>
          ))}
          {!isLoading && !list.length && (
            <p className="rounded-[18px] border border-line/60 bg-canvas p-4 text-[13px] text-ink-muted sm:col-span-2">
              {scope === 'MINE' ? 'You have no templates yet — create one with “New template”.' : 'No templates match.'}
            </p>
          )}
        </div>
      </div>

      <aside className="rounded-[20px] border border-line/70 bg-canvas p-3.5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted"><History className="h-3.5 w-3.5" />Mails sent so far</p>
        {history.isLoading ? <p className="mt-3 text-[12px] text-ink-muted">Loading…</p> : !sent.length ? (
          <p className="mt-3 text-[12.5px] text-ink-muted">No mails logged yet. The next one will be the <b>1st</b>.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {[...sent].sort((a, b) => a.mailNo - b.mailNo).map((m) => (
              <li key={m.id} className="rounded-xl bg-white p-2.5 text-[12px] shadow-[0_1px_2px_rgba(13,13,13,.05)]">
                <p className="flex items-center gap-1.5 font-semibold"><span className="rounded-full bg-brand-forest px-1.5 text-[10px] text-white">#{m.mailNo}</span><span className="truncate">{m.subject}</span></p>
                <p className="mt-0.5 truncate text-2xs text-ink-muted">{fmtDateTime(m.sentAt)} · {m.templateName ?? 'No template'} · {viaLabel[m.sentVia] ?? m.sentVia}</p>
              </li>
            ))}
          </ol>
        )}
        <Link to={`/email-logs?stakeholderId=${stakeholderId}`} className="mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-brand-forest hover:underline">Open email logs <ExternalLink className="h-3 w-3" /></Link>
      </aside>

      <Confirm open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} loading={remove.isPending} danger confirmLabel="Delete"
        title={`Delete “${del?.name ?? ''}”?`} body="Mails already logged with this template keep their history." />
    </div>
  );
}

// ---------------------------------------------------------------- step 2: fill in, send, log

function Compose({ template, stakeholder, accountId, onBack, onDone }: {
  template?: EmailTemplateRow; stakeholder: StakeholderView; accountId: string; onBack: () => void; onDone: () => void;
}) {
  const { user } = useAuth();
  const emails = stakeholder.emails.filter((e) => e.valid !== false);
  const defaultTo = (emails.find((e) => e.primary) ?? emails[0] ?? stakeholder.emails[0])?.email ?? '';
  const rendered = useQuery({
    queryKey: ['email-render', stakeholder.id, template?.id],
    queryFn: () => api.get<RenderedEmail>(`/api/stakeholders/${stakeholder.id}/email-templates/${template!.id}/render`),
    enabled: !!template, staleTime: 0, gcTime: 0, retry: false,
  });
  const history = useQuery({ queryKey: ['email-logs', 'stakeholder', stakeholder.id], queryFn: () => api.get<EmailLogRow[]>('/api/email-logs', { stakeholderId: stakeholder.id }) });
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [via, setVia] = useState<SentVia | null>(null);
  const [logged, setLogged] = useState<number | null>(null);

  useEffect(() => {
    if (rendered.data) { setSubject(rendered.data.subject); setBody(rendered.data.body); if (rendered.data.to) setTo(rendered.data.to); }
  }, [rendered.data]);

  const nextNo = rendered.data?.nextMailNo ?? (history.data?.length ?? 0) + 1;
  const firstName = stakeholder.firstName;

  const log = useAction(() => api.post<{ id: string; mailNo: number }>('/api/email-logs', {
    stakeholderId: stakeholder.id, templateId: template?.id ?? null, toAddress: to, subject, body, sentVia: via ?? 'GMAIL',
  }), {
    success: (r) => `Logged as mail #${r.mailNo} to ${firstName}`,
    invalidate: [['email-logs'], ['account', accountId], ['my-day'], ['dashboard']],
    onSuccess: (r) => setLogged(r.mailNo),
  });

  const enc = encodeURIComponent;
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(to)}&su=${enc(subject)}&body=${enc(body)}${user?.email ? `&authuser=${enc(user.email)}` : ''}`;
  const outlook = `https://outlook.office.com/mail/deeplink/compose?to=${enc(to)}&subject=${enc(subject)}&body=${enc(body)}`;
  const mailto = `mailto:${to}?subject=${enc(subject)}&body=${enc(body)}`;
  const openIn = (v: SentVia, url: string) => {
    if (!to) { toast.error('Add the email address first'); return; }
    setVia(v);
    if (v === 'MAIL_APP') window.location.href = url; else window.open(url, '_blank', 'noopener');
  };
  const copy = () => { void navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`).then(() => toast.success('Subject and body copied')); setVia((v) => v ?? 'OTHER'); };

  const error = rendered.error as Error | null;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <div className="min-w-0 space-y-3">
        <button onClick={onBack} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-ink-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />All templates</button>
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger">{error.message}</p>}
        <Field label="To">
          {emails.length > 1
            ? <select className="h-9 w-full rounded-xl border border-line bg-white px-3 text-[13px]" value={to} onChange={(e) => setTo(e.target.value)}>{emails.map((e) => <option key={e.id} value={e.email}>{e.email}{e.primary ? ' (primary)' : ''}</option>)}</select>
            : <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@company.com" />}
        </Field>
        <Field label="Subject"><Input value={subject} disabled={rendered.isLoading} onChange={(e) => setSubject(e.target.value)} placeholder={rendered.isLoading ? 'Filling in…' : 'Subject'} /></Field>
        <Field label="Body"><Textarea rows={13} value={body} disabled={rendered.isLoading} onChange={(e) => setBody(e.target.value)} placeholder={rendered.isLoading ? 'Filling in…' : 'Write your email'} /></Field>
      </div>

      <aside className="space-y-3">
        <div className="rounded-[20px] border border-line/70 bg-canvas p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">1 · Send it</p>
          <div className="mt-2.5 space-y-1.5">
            <SendOption active={via === 'GMAIL'} icon={<ExternalLink className="h-4 w-4 text-brand-forest" />} label="Open in Gmail" hint={user?.email ? `from ${user.email}` : undefined} onClick={() => openIn('GMAIL', gmail)} />
            <SendOption active={via === 'OUTLOOK'} icon={<ExternalLink className="h-4 w-4 text-brand-forest" />} label="Open in Outlook" onClick={() => openIn('OUTLOOK', outlook)} />
            <SendOption active={via === 'MAIL_APP'} icon={<Monitor className="h-4 w-4 text-ink-muted" />} label="Mail app on this computer" onClick={() => openIn('MAIL_APP', mailto)} />
            <SendOption active={via === 'OTHER'} icon={<Copy className="h-4 w-4 text-ink-muted" />} label="Copy subject + body" onClick={copy} />
          </div>
        </div>
        <div className={cn('rounded-[20px] border p-3.5 transition-colors', logged ? 'border-brand-mint/40 bg-brand-mint/10' : 'border-line/70 bg-white')}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">2 · Log it</p>
          {logged ? (
            <>
              <p className="mt-2 flex items-center gap-1.5 text-[13.5px] font-semibold text-brand-forest"><Check className="h-4 w-4" />Logged as {ordinal(logged)} mail to {firstName}</p>
              <div className="mt-3 flex gap-2">
                <Link to={`/email-logs?accountId=${accountId}`}><Button size="sm">View logs</Button></Link>
                <Button size="sm" variant="primary" onClick={onDone}>Done</Button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-[12.5px] text-ink-muted">After you send, log it so it shows on the timeline and in Email logs. This will be the <b className="text-ink">{ordinal(nextNo)}</b> mail to {firstName}.</p>
              <Button className="mt-3 w-full" variant="primary" icon={<ClipboardCheck className="h-4 w-4" />} loading={log.isPending}
                disabled={!subject.trim() || rendered.isLoading} onClick={() => log.mutate(undefined)}>Log this mail</Button>
              {!via && <p className="mt-1.5 text-center text-2xs text-ink-muted">Tip: open it in Gmail first, then log.</p>}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function SendOption({ icon, label, hint, onClick, active }: { icon: ReactNode; label: string; hint?: string; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className={cn('flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-[13px] transition-colors', active ? 'border-brand-forest/40 bg-white' : 'border-transparent bg-white/70 hover:bg-white')}>
      {icon}
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span>{hint && <span className="block truncate text-2xs text-ink-muted">{hint}</span>}</span>
      {active && <Mail className="h-3.5 w-3.5 text-brand-forest" />}
    </button>
  );
}

// ---------------------------------------------------------------- create / edit a template

export function TemplateEditor({ template, onBack, onSaved, shared }: {
  template?: EmailTemplateRow; onBack: () => void; onSaved: (t: EmailTemplateRow) => void; shared?: boolean;
}) {
  const [f, setF] = useState({ name: template?.name ?? '', subject: template?.subject ?? '', body: template?.body ?? '', active: template?.active ?? true });
  const [focus, setFocus] = useState<'subject' | 'body'>('body');
  const save = useAction(() => template
    ? api.put<EmailTemplateRow>(`/api/email-templates/${template.id}`, f)
    : api.post<EmailTemplateRow>('/api/email-templates', { name: f.name, subject: f.subject, body: f.body, shared: shared ?? false }), {
    success: template ? 'Template saved' : 'Template created', invalidate: [['email-templates'], ['templates']], onSuccess: (t) => onSaved(t),
  });
  const insert = (field: string) => setF((x) => ({ ...x, [focus]: `${x[focus]}${x[focus] && !x[focus].endsWith(' ') && !x[focus].endsWith('\n') ? ' ' : ''}{{${field}}}` }));
  const submit = () => {
    if (!f.name.trim()) { toast.error('Give the template a name'); return; }
    if (!f.subject.trim()) { toast.error('Subject is required'); return; }
    if (!f.body.trim()) { toast.error('Body is required'); return; }
    save.mutate(undefined);
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <button onClick={onBack} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-ink-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />Back</button>
        <Field label="Template name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Follow-up after webinar" /></Field>
        <Field label="Subject" required><Input value={f.subject} onFocus={() => setFocus('subject')} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="Quick question, {{First Name}}" /></Field>
        <Field label="Body" required><Textarea rows={12} value={f.body} onFocus={() => setFocus('body')} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder={'Hi {{First Name}},\n\n…\n\n{{Signature}}'} /></Field>
        <div>
          <p className="mb-1.5 text-2xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Insert into {focus}</p>
          <div className="flex flex-wrap gap-1.5">
            {MERGE_FIELDS.map((m) => <button key={m} type="button" onClick={() => insert(m)} className="rounded-full bg-brand-mint/15 px-2.5 py-1 text-[11.5px] font-semibold text-brand-forest hover:bg-brand-mint/25">{m}</button>)}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onBack}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>{template ? 'Save template' : 'Create template'}</Button>
        </div>
      </div>
      <div className="rounded-[20px] border border-line bg-canvas p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Preview</p>
        <div className="mt-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(13,13,13,.05)]">
          <p className="border-b border-line pb-2 text-[14px] font-semibold"><Rich text={f.subject || 'Subject'} /></p>
          <p className="mt-3 whitespace-pre-line text-[13px] leading-relaxed text-ink-soft"><Rich text={f.body || 'Your email…'} /></p>
        </div>
        <p className="mt-3 text-2xs text-ink-muted">Green fields are filled in for each stakeholder when you use the template.</p>
      </div>
    </div>
  );
}