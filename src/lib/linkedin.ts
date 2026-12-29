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
  /** The link pasted didn't match the uploaded page, so it was replaced with the page's own link. */
  linkChanged?: boolean;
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

/**
 * The company a saved company page is about, from LinkedIn's embedded data blocks.
 *
 * The page also carries "similar pages" (other companies), so we don't trust any record with a matching name. The page's
 * own company is the one its tab links point at (/company/<slug>/about, /posts …) or, failing that, the company id that
 * appears most often in the file. The link the BDR pasted may use the company's number, an old name, or be for another
 * company; `linkMatches` says whether it agrees with the page.
 */
export function readCompany(blocks: unknown[], slug: string, raw = ''): (CompanyData & { linkMatches: boolean }) | null {
  type Rec = Record<string, unknown>;
  const recs: Rec[] = [];
  const walk = (o: unknown) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const r = o as Rec;
    if (typeof r.universalName === 'string' && (typeof r.entityUrn !== 'string' || /company/i.test(r.entityUrn))) recs.push(r);
    Object.values(r).forEach(walk);
  };
  blocks.forEach(walk);
  if (!recs.length) return null;

  const idOf = (r: Rec) => (typeof r.entityUrn === 'string' ? /(\d+)$/.exec(r.entityUrn)?.[1] ?? null : null);
  const nameOf = (r: Rec) => (r.universalName as string).toLowerCase();

  // The page's own company: most-linked tab slug, else most frequent company id in the file.
  const count = (re: RegExp) => {
    const n = new Map<string, number>();
    for (const m of raw.matchAll(re)) { const k = decodeURIComponent(m[1]).toLowerCase(); n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n.entries()].sort((x, y) => y[1] - x[1]);
  };
  const tabs = count(/\/company\/([^/"'?#\s&]+)\/(?:about|posts|jobs|people|life|insights|videos|events)\b/gi);
  const ids = count(/urn:li:fsd_company:(\d+)/g);
  let own: Rec[] = [];
  for (const [t] of tabs) { own = recs.filter((r) => nameOf(r) === t); if (own.length) break; }
  if (!own.length) for (const [id] of ids) { own = recs.filter((r) => idOf(r) === id); if (own.length) break; }
  if (!own.length) own = recs.filter((r) => nameOf(r) === slug || idOf(r) === slug);   // no clues in the file: go by the link
  if (!own.length) return null;

  // One company can be split over several records; take each field from whichever record has it.
  const pick = <T,>(f: (r: Rec) => T | null | undefined) => own.map(f).find((v) => v != null) ?? null;
  const range = pick((r) => (r.employeeCountRange && typeof r.employeeCountRange === 'object' ? r.employeeCountRange as { start?: number | null; end?: number | null } : null));
  const realSlug = nameOf(own[0]);
  return {
    kind: 'COMPANY', slug: realSlug,
    name: pick((r) => (typeof r.name === 'string' ? r.name : null)),
    website: pick((r) => (typeof r.websiteUrl === 'string' ? r.websiteUrl : null)),
    employeeRange: range ? { start: range.start ?? null, end: range.end ?? null } : null,
    employeesOnLinkedIn: pick((r) => (typeof r.employeeCount === 'number' ? r.employeeCount : null)),
    linkMatches: own.some((r) => nameOf(r) === slug || idOf(r) === slug),
  };
}

/** "5K-10K" -> 5000, "10,001+" -> 10001, "1.5M" -> 1500000 */
const num = (t: string) => {
  const m = /^([\d.,]+)\s*([KM])?/i.exec(t.trim());
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n * (m[2]?.toUpperCase() === 'M' ? 1e6 : m[2] ? 1e3 : 1)) : null;
};
const EMPLOYEES = /^([\d.,]+\s*[KM]?)\s*(?:[-–]\s*([\d.,]+\s*[KM]?))?\s*(\+)?\s+employees?$/i;

/** The page's own company slug, from the links to its tabs (/company/<slug>/about, /jobs …). */
export function ownCompanySlug(raw: string): string | null {
  const n = new Map<string, number>();
  for (const m of raw.matchAll(/\/company\/([^/"'?#\s&\\]+)\/(?:about|posts|jobs|people|life|insights|videos|events)\b/gi)) {
    let k = m[1]; try { k = decodeURIComponent(k); } catch { /* keep as is */ }
    k = k.toLowerCase(); n.set(k, (n.get(k) ?? 0) + 1);
  }
  return [...n.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
}

/**
 * LinkedIn's newer company pages carry no embedded data, only what's on screen. The header reads
 * "Apexon · IT Services · Santa Clara · 496K followers · 5K-10K employees", and "Visit website" links through
 * linkedin.com/safety/go/?url=<the site>.
 */
export function readCompanyText(lines: string[], raw: string, slug: string, title: string): (CompanyData & { linkMatches: boolean }) | null {
  const own = ownCompanySlug(raw);
  const name = title.replace(/^\(\d+\)\s*/, '').replace(/\s*\|\s*LinkedIn\s*$/i, '')
    .replace(/:\s*(Home|About|Posts|Jobs|People|Life|Insights|Overview|Videos|Events)\s*$/i, '').trim() || null;
  const sizeLine = lines.slice(0, 120).find((l) => EMPLOYEES.test(l));
  let employeeRange: CompanyData['employeeRange'] = null;
  if (sizeLine) {
    const m = EMPLOYEES.exec(sizeLine)!;
    employeeRange = { start: num(m[1]), end: m[2] ? num(m[2]) : null };
    if (!m[2] && !m[3]) employeeRange.end = employeeRange.start;   // "8 employees"
  }
  let website: string | null = null;
  const visit = raw.indexOf('Visit website');
  if (visit > 0) {
    const before = raw.slice(Math.max(0, visit - 6000), visit);
    const go = [...before.matchAll(/safety\/go\/?\?url=([^&"\\]+)/g)].pop();
    if (go) { try { website = decodeURIComponent(go[1]); } catch { website = null; } }
  }
  if (!name && !employeeRange && !own) return null;
  return {
    kind: 'COMPANY', slug: own ?? slug, name, website, employeeRange, employeesOnLinkedIn: null,
    linkMatches: !own || own === slug,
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
    const found = readCompany(blocks, slug, raw) ?? readCompanyText(visibleLines(doc), raw, slug, doc.title || '');
    if (!found) throw new LinkedInFileError('Couldn’t find the company in this file. Open the company’s LinkedIn page, wait for it to load fully, save it with Ctrl+S and upload it again.');
    const { linkMatches, ...data } = found;
    // The page is the truth: if the pasted link used the company's number or an old name, LinkedInPicker switches it.
    return { ...data, linkChanged: !linkMatches };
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
