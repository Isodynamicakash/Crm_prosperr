import { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, Mail, Monitor } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/ui';

/**
 * Email a contact. A plain mailto: link does nothing on machines with no desktop mail app set up,
 * so this opens a compose window in the browser — Gmail as the signed-in CRM user's account by default.
 */
export function EmailButton({ to, className }: { to: string; className?: string }) {
  const me = useAuth().user?.email;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const addr = encodeURIComponent(to);
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${addr}${me ? `&authuser=${encodeURIComponent(me)}` : ''}`;
  const outlook = `https://outlook.office.com/mail/deeplink/compose?to=${addr}`;
  const go = (url: string) => { window.open(url, '_blank', 'noopener'); setOpen(false); };

  const item = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] hover:bg-canvas';
  return (
    <div ref={ref} className={cn('relative', className)}>
      <Button size="icon" variant="ghost" title={`Email ${to}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Mail className="h-4 w-4" />
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-72 rounded-2xl border border-line bg-white p-1.5 shadow-[0_18px_40px_-18px_rgba(0,0,0,.35)]">
          <p className="truncate px-3 pb-1.5 pt-1 text-2xs text-ink-muted">To: <b className="text-ink-soft">{to}</b></p>
          <button role="menuitem" className={item} onClick={() => go(gmail)}>
            <ExternalLink className="h-4 w-4 text-brand-forest" />
            <span className="min-w-0"><span className="block font-semibold">Gmail</span>{me && <span className="block truncate text-2xs text-ink-muted">from {me}</span>}</span>
          </button>
          <button role="menuitem" className={item} onClick={() => go(outlook)}>
            <ExternalLink className="h-4 w-4 text-brand-forest" /><span className="font-semibold">Outlook</span>
          </button>
          <a role="menuitem" className={item} href={`mailto:${to}`} onClick={() => setOpen(false)}>
            <Monitor className="h-4 w-4 text-ink-muted" /><span>Mail app on this computer</span>
          </a>
          <button role="menuitem" className={item} onClick={() => { void navigator.clipboard.writeText(to).then(() => toast.success('Email copied')); setOpen(false); }}>
            <Copy className="h-4 w-4 text-ink-muted" /><span>Copy address</span>
          </button>
        </div>
      )}
    </div>
  );
}