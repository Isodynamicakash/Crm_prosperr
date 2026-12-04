/**
 * Reads LinkedIn pages that a BDR saved with Ctrl+S ("Webpage, Complete") and uploaded.
 * Nothing is crawled: the file is read in the browser, and only the extracted values are saved.
 *
 *  - Company page (linkedin.com/company/<slug>/): name, website and employee range come from the
 *    data LinkedIn embeds in the page, picked by the slug in the link so "similar pages" are ignored.
 *  - Experience page (linkedin.com/in/<id>/details/experience/): the job marked "Present" gives the
 *    current title and company. Works for one title per company and for several titles (promotions).
 */

export interface CompanyData {
  kind: 'COMPANY';
  slug: string;
  name: string | null;
  website: string | null;
  employeeRange: { start: number | null; end: number | null } | null;
  employeesOnLinkedIn: number | null;
}

export interface Job { title: string; company: string | null; type: string | null; dates: string; current: boolean }

export interface ProfileData {
  kind: 'PROFILE';
  slug: string;
  fullName: string | null;
  title: string | null;
  company: string | null;
  employmentType: string | null;
  since: string | null;
  jobs: Job[];
}

export type LinkedInData = CompanyData | ProfileData;

/** What the server keeps for an account or stakeholder: the link, what LinkedIn said, and who uploaded it. */
export interface LinkedInSnap {
  url: string;
  data: Partial<Omit<CompanyData, 'kind'> & Omit<ProfileData, 'kind'>> & { kind?: 'COMPANY' | 'PROFILE' };
  uploadedBy?: string; uploadedAt?: string;
}

// ------------------------------------------------------------------ links

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** "https://www.linkedin.com/company/prosperr-io/posts/?x=1" -> "prosperr-io" */
export function companySlug(url: string): string | null {
  const m = /linkedin\.com\/(?:company|school|showcase)\/([^/?#\s]+)/i.exec(url ?? '');
  return m ? decode(m[1]).toLowerCase() : null;
}

/** "linkedin.com/in/amitagrawal235/details/experience/" -> "amitagrawal235" */
export function profileSlug(url: string): string | null {
  const m = /linkedin\.com\/in\/([^/?#\s]+)/i.exec(url ?? '');
  return m ? decode(m[1]).toLowerCase() : null;
}

export const cleanCompanyUrl = (url: string) => { const s = companySlug(url); return s ? `https://www.linkedin.com/company/${s}/` : url.trim(); };
export const cleanProfileUrl = (url: string) => { const s = profileSlug(url); return s ? `https://www.linkedin.com/in/${s}/` : url.trim(); };
export const href = (url: string) => (url.startsWith('http') ? url : `https://${url}`);

// ------------------------------------------------------------------ reading a saved file

/** Every visible piece of text, one per line, in page order (scripts and styles dropped). */
export function visibleLines(doc: Document): string[] {
  doc.querySelectorAll('script, style, noscript, svg, code, template').forEach((n) => n.remove());
  const out: string[] = [];
  const walk = doc.createTreeWalker(doc.body ?? doc.documentElement, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (const part of (n.nodeValue ?? '').split('\n')) { const t = part.trim(); if (t) out.push(t); }
  }
  return out;
}

const TYPES = '(Full-time|Part-time|Internship|Contract|Self-employed|Freelance|Apprenticeship|Seasonal|Trainee)';
const DATE = /^[A-Z][a-z]{2} \d{4} [-–] (Present|[A-Z][a-z]{2} \d{4})/;
const SINGLE = new RegExp(`^(.+) · ${TYPES}$`);   // "Prosperr.io · Internship"
const GROUP = new RegExp(`^${TYPES} · \\d`);       // "Full-time · 8 mos" under a company header

/** Jobs from the experience page text. Exported on its own so it can be tested without a browser. */
export function readJobs(lines: string[]): Job[] {
  const start = lines.indexOf('Experience');
  const L = start >= 0 ? lines.slice(start) : lines;
  const jobs: Job[] = [];
  L.forEach((line, i) => {
    if (i < 2 || !DATE.test(line)) return;
    const single = SINGLE.exec(L[i - 1]);
    let title: string, company: string | null = null, type: string | null = null;
    if (single) { title = L[i - 2]; company = single[1]; type = single[2]; }
    else {
      title = L[i - 1];
      for (let j = i - 2; j > Math.max(i - 80, 0); j--) {
        if (GROUP.test(L[j])) { company = L[j - 1]; type = L[j].split(' · ')[0]; break; }
      }
    }
    jobs.push({ title, company, type, dates: line, current: /Present$/.test(line.split(' · ')[0]) });
  });
  return jobs;
}

/** The company record whose slug matches the link, from LinkedIn's embedded data blocks. */
export function readCompany(blocks: unknown[], slug: string): CompanyData | null {
  let hit: Record<string, unknown> | null = null;
  const walk = (o: unknown) => {
    if (hit || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const r = o as Record<string, unknown>;
    if (typeof r.universalName === 'string' && r.universalName.toLowerCase() === slug && r.employeeCountRange && typeof r.employeeCountRange === 'object') { hit = r; return; }
    Object.values(r).forEach(walk);
  };
  blocks.forEach(walk);
  if (!hit) return null;
  const h = hit as Record<string, unknown>;
  const range = h.employeeCountRange as { start?: number | null; end?: number | null };
  return {
    kind: 'COMPANY', slug,
    name: typeof h.name === 'string' ? h.name : null,
    website: typeof h.websiteUrl === 'string' ? h.websiteUrl : null,
    employeeRange: { start: range.start ?? null, end: range.end ?? null },
    employeesOnLinkedIn: typeof h.employeeCount === 'number' ? h.employeeCount : null,
  };
}

export class LinkedInFileError extends Error {}

/** Reads an uploaded .html file against the link the BDR gave. Throws LinkedInFileError with a plain message. */
export async function readLinkedInFile(file: File, url: string, kind: 'COMPANY' | 'PROFILE'): Promise<LinkedInData> {
  if (!/\.html?$/i.test(file.name)) throw new LinkedInFileError('Upload the .html file you saved with Ctrl+S (not a screenshot or PDF).');
  const raw = await file.text();
  if (!/linkedin/i.test(raw.slice(0, 200_000))) throw new LinkedInFileError("This file isn't a saved LinkedIn page.");
  const doc = new DOMParser().parseFromString(raw, 'text/html');

  if (kind === 'COMPANY') {
    const slug = companySlug(url);
    if (!slug) throw new LinkedInFileError('Paste the company link first, like linkedin.com/company/acme');
    const blocks: unknown[] = [];
    doc.querySelectorAll('code').forEach((c) => { try { blocks.push(JSON.parse(c.textContent ?? '')); } catch { /* not data */ } });
    const data = readCompany(blocks, slug);
    if (!data) throw new LinkedInFileError(`This file isn't the page for "${slug}". Open the link above, save that page and upload it.`);
    return data;
  }

  const slug = profileSlug(url);
  if (!slug) throw new LinkedInFileError('Paste the person’s link first, like linkedin.com/in/name');
  const pageSlug = /\/in\/([^/"'?#\s]+)\/details\/experience/i.exec(raw)?.[1];
  if (!pageSlug) throw new LinkedInFileError('Save the “Show all experiences” page (the link ending in /details/experience/), not the main profile.');
  if (decode(pageSlug).toLowerCase() !== slug) throw new LinkedInFileError('This file is a different person’s profile than the link above.');
  const fullName = (doc.title || '').replace(/\s*\|\s*LinkedIn\s*$/i, '').replace(/^\(\d+\)\s*/, '').trim() || null;
  const jobs = readJobs(visibleLines(doc));
  if (!jobs.length) throw new LinkedInFileError('No jobs were found. Scroll down the experience page until all jobs show, then save it again.');
  const now = jobs.find((j) => j.current) ?? null;
  return {
    kind: 'PROFILE', slug, fullName: fullName ? titleCase(fullName) : null, jobs,
    title: now?.title ?? null, company: now?.company ?? null, employmentType: now?.type ?? null,
    since: now ? now.dates.split(/ [-–] /)[0] : null,
  };
}

// ------------------------------------------------------------------ comparing

/** "AKASH SINHA" -> "Akash Sinha"; names already in mixed case are left alone. */
export function titleCase(s: string) {
  return s === s.toUpperCase() ? s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : s;
}

const plain = (s: string) => s.toLowerCase()
  .replace(/&/g, ' and ').replace(/https?:\/\/|www\./g, '')
  .replace(/\b(private|pvt|limited|ltd|llp|inc|llc|corp|corporation|co|company|technologies|technology|tech|solutions|services|india|the)\b/g, ' ')
  .replace(/\.(com|io|in|co|ai|net|org)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, '');

/** Loose company-name match: "Prosperr.io" = "Prosperr Technologies Pvt Ltd". */
export function sameCompany(a?: string | null, b?: string | null) {
  if (!a || !b) return true;
  const x = plain(a), y = plain(b);
  return !x || !y || x === y || x.includes(y) || y.includes(x);
}

export const host = (w?: string | null) => (w ?? '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
export const sameWebsite = (a?: string | null, b?: string | null) => !a || !b || host(a) === host(b);

const normTitle = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/\bsr\b/g, 'senior').replace(/\bvp\b/g, 'vice president')
  .replace(/\bhr\b/g, 'human resources').replace(/\bmgr\b/g, 'manager').replace(/[^a-z0-9]+/g, ' ').trim();
export const sameTitle = (a?: string | null, b?: string | null) => !a || !b || normTitle(a) === normTitle(b) || normTitle(a).includes(normTitle(b)) || normTitle(b).includes(normTitle(a));

export const rangeLabel = (r?: { start: number | null; end: number | null } | null) =>
  !r ? null : r.end ? `${r.start ?? 0}–${r.end} employees` : `${r.start ?? 0}+ employees`;

/** Whether an entered head-count sits inside LinkedIn's range. */
export const inRange = (n: number | null | undefined, r?: { start: number | null; end: number | null } | null) =>
  n == null || !r || ((r.start == null || n >= r.start) && (r.end == null || n <= r.end));

/** A sensible head-count to pre-fill: LinkedIn's member count when it fits the range, else the range start. */
export const suggestedCount = (d: CompanyData) =>
  d.employeesOnLinkedIn != null && inRange(d.employeesOnLinkedIn, d.employeeRange) ? d.employeesOnLinkedIn : d.employeeRange?.start ?? null;