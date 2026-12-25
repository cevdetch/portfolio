import {
  publicRepo,
  shownLighthouse,
  type LighthouseFacts,
  type PackageFacts,
  type Snapshot,
  type WorkFacts,
} from '../facts/schema.ts';
import { analysisUrl, lighthouseRuns } from '../facts/sources/pagespeed.ts';
import type { Profile } from '../schemas/profile.ts';
import { techCategories, type Tech, type TechCategory } from '../schemas/tech.ts';
import type { UsesSection } from '../schemas/uses.ts';
import type { Metric, Work } from '../schemas/work.ts';
import type { ShippedPulls } from './contributions.ts';
import type { WorkEntry } from './validate.ts';

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits text on the whole-word occurrences of any title, for linking Work names that appear in prose. */
export function splitOnTitles(text: string, titles: readonly string[]): string[] {
  if (titles.length === 0) return [text];
  return text.split(new RegExp(`\\b(${titles.map(escapeRegExp).join('|')})\\b`));
}

/** Entries in the order of their ids in the source file; `getCollection` returns them sorted by id. */
export function inSourceOrder<T extends { id: string }>(entries: readonly T[], ids: readonly string[]): T[] {
  const index = new Map(ids.map((id, position) => [id, position]));
  const rank = (entry: T) => index.get(entry.id) ?? Number.MAX_SAFE_INTEGER;
  return [...entries].sort((a, b) => rank(a) - rank(b));
}

/** Experience and Education, most recent start first. */
export function newestFirst<T extends { start: string }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => b.start.localeCompare(a.start));
}

export function orderWorks<T extends WorkEntry>(works: readonly T[]): T[] {
  const rank = (work: WorkEntry) =>
    work.data.featured && work.data.order !== undefined ? work.data.order : Number.MAX_SAFE_INTEGER;
  return [...works].sort((a, b) => rank(a) - rank(b) || a.data.title.localeCompare(b.data.title));
}

export function featuredWorks<T extends WorkEntry>(works: readonly T[]): T[] {
  return orderWorks(works.filter((work) => work.data.featured));
}

export interface SkillGroup {
  category: TechCategory;
  label: string;
  techs: { tech: Tech; works: WorkEntry[] }[];
}

export function skillGroups(techs: readonly Tech[], works: readonly WorkEntry[]): SkillGroup[] {
  return (Object.keys(techCategories) as TechCategory[])
    .filter((category) => techCategories[category].skills)
    .map((category) => ({
      category,
      label: techCategories[category].label,
      techs: techs
        .filter((tech) => tech.category === category)
        .map((tech) => ({ tech, works: orderWorks(works.filter((work) => work.data.stack.includes(tech.id))) })),
    }))
    .filter((group) => group.techs.length > 0);
}

/**
 * The Techs the JSON-LD Person knowsAbout: the skills, except that an `evidenced` category keeps only the Techs a
 * Work's Stack or an Upstream names. Registry order.
 */
export function knowsAboutTechs(
  techs: readonly Tech[],
  works: readonly WorkEntry[],
  upstreams: readonly { techs: readonly string[] }[],
): Tech[] {
  const used = new Set([
    ...works.flatMap((work) => work.data.stack),
    ...upstreams.flatMap((upstream) => upstream.techs),
  ]);
  return techs.filter(
    (tech) => techCategories[tech.category].skills && (!techCategories[tech.category].evidenced || used.has(tech.id)),
  );
}

export interface WorkFactsView {
  packages: PackageFacts[];
  license?: string;
  active?: { from: string; to: string };
  commitCount?: number;
  release?: { tag: string; publishedAt: string };
  pkgbuildCount?: number;
  rules?: { total: number; head: number };
  icon?: string;
  // The one rule for linking a repository: the Story names it and the Snapshot found it public.
  repoUrl?: string;
  // The Snapshot found the Work's repository private: the page says so where the repository link would be.
  sourcePrivate?: true;
  // Measured on the Work's site only, linked to the live analysis so a reader can re-run it.
  lighthouse?: LighthouseFacts & { analysisUrl: string };
}

export function workFactsView(
  id: string,
  snapshot: Snapshot,
  work?: Partial<Pick<Work, 'repo' | 'source' | 'site'>>,
): WorkFactsView {
  const facts = snapshot.works[id];
  const repo = publicRepo(facts);
  const lighthouse = shownLighthouse(facts);
  return {
    packages: facts?.packages ?? [],
    ...(repo?.license ? { license: repo.license } : {}),
    ...(repo ? { active: { from: repo.firstCommit, to: repo.lastCommit }, commitCount: repo.commitCount } : {}),
    ...(repo?.latestRelease ? { release: repo.latestRelease } : {}),
    ...(facts?.pkgbuilds ? { pkgbuildCount: facts.pkgbuilds.length } : {}),
    ...(facts?.rules ? { rules: facts.rules } : {}),
    ...(facts?.icon ? { icon: facts.icon.file } : {}),
    ...(work?.repo && repo ? { repoUrl: `https://github.com/${work.repo}` } : {}),
    // Either the Story names the source private outright, or the Snapshot found a once-public repo now 404ing.
    ...(work?.source === 'private' || facts?.repo?.private ? { sourcePrivate: true as const } : {}),
    ...(work?.site && lighthouse ? { lighthouse: { ...lighthouse, analysisUrl: analysisUrl(work.site) } } : {}),
  };
}

export interface CvLineWork {
  kind?: Work['kind'];
  facts: WorkFacts | undefined;
}

const pluralKinds: Partial<Record<Work['kind'], string>> = {
  app: 'apps',
  site: 'sites',
  package: 'packages',
  template: 'templates',
  tool: 'tools',
};

/**
 * ", its demo home page scoring 100 in all four mobile Lighthouse categories", said of every Work in the line's CV
 * entry ("both templates' demo home pages scoring…"), and only while each of them has scores to show, which are always
 * 100s: a held site or a Work never measured leaves the clause out. The scores are the home page's alone, and a template's site is its demo, so the clause says so.
 */
function perfectLighthouse(group: readonly CvLineWork[]): string {
  if (group.length === 0 || !group.every((work) => shownLighthouse(work.facts))) return '';
  const kinds = new Set(group.map((work) => work.kind));
  const [kind] = kinds;
  const noun = kinds.size === 1 && kind ? (pluralKinds[kind] ?? 'projects') : 'projects';
  const page = kinds.size === 1 && kind === 'template' ? 'demo home page' : 'home page';
  const subject =
    group.length === 1 ? `its ${page}` : `${group.length === 2 ? 'both' : `all ${group.length}`} ${noun}' ${page}s`;
  return `, ${subject} scoring 100 in all four mobile Lighthouse categories`;
}

const count = new Intl.NumberFormat('en');

// Tokens a cvLine may hold, each filled from the Work's Facts or, for a clause about the whole entry, from the Facts
// of every Work in its CV entry. undefined means the Fact is missing.
const cvLineTokens = new Map<
  string,
  (facts: WorkFacts | undefined, group: readonly CvLineWork[]) => string | undefined
>([
  ['pkgbuilds', (facts) => (facts?.pkgbuilds === undefined ? undefined : count.format(facts.pkgbuilds.length))],
  ['rules', (facts) => (facts?.rules === undefined ? undefined : count.format(facts.rules.total))],
  ['lighthouse', (_, group) => perfectLighthouse(group)],
]);

/**
 * Replaces each `{token}` in a cvLine with its Fact; `problems` lists what could not be filled. `group` is every Work
 * in the line's CV entry, the line's own included; a Work printed alone is its own group.
 */
export function fillCvLine(
  text: string,
  facts: WorkFacts | undefined,
  group?: readonly CvLineWork[],
): { text: string; problems: string[] } {
  const problems: string[] = [];
  const members = group ?? [{ facts }];
  const filled = text.replace(/\{(\w+)\}/g, (token, name: string) => {
    const fill = cvLineTokens.get(name);
    if (!fill) {
      problems.push(`unknown token ${token}`);
      return token;
    }
    const value = fill(facts, members);
    if (value === undefined) {
      problems.push(`${token} has no Fact in the Snapshot`);
      return token;
    }
    return value;
  });
  return { text: filled, problems };
}

export function usesSections<T extends { id: string; data: UsesSection }>(uses: readonly T[]): T[] {
  return [...uses].sort((a, b) => a.data.order - b.data.order);
}

/** Per Service, the evidence Works no earlier Service cited: /hire/ shows a Work's caveat at its first citation only. */
export function firstCitations(services: readonly { evidence: readonly string[] }[]): string[][] {
  const cited = new Set<string>();
  return services.map((service) => service.evidence.filter((id) => !cited.has(id) && cited.add(id)));
}

export interface HomeMetric {
  work: WorkEntry;
  metric: Metric;
}

/** The home page's numbers strip, resolved from profile.homeMetrics; validatePortfolio guarantees every pin resolves. */
export function homeMetrics(pins: Profile['homeMetrics'], works: readonly WorkEntry[]): HomeMetric[] {
  return pins.map((pin) => {
    const work = works.find((entry) => entry.id === pin.work)!;
    const metric = work.data.metrics.find((entry) => entry.label === pin.label)!;
    return { work, metric };
  });
}

export interface MetricDisplay {
  value: string;
  label: string;
}

/** The numbers strip prefers a Metric's short headline; falls back to its full value and label when it has none. */
export function metricDisplay(metric: Metric): MetricDisplay {
  return metric.headline
    ? { value: metric.headline.value, label: metric.headline.label }
    : { value: metric.value, label: metric.label };
}

export interface HomeNumber extends MetricDisplay {
  source: Metric['source'];
  measuredAt?: string;
}

/** How the Lighthouse Facts are measured, for the line beside the scores: each site's home URL, as fetch-facts runs it. */
export function lighthouseMethod(): string {
  return `on the home page (mobile; performance the best of ${lighthouseRuns} runs, the rest the median)`;
}

/**
 * The numbers strip's Lighthouse Number, linked to the live analysis of the first measured site in Work order. Shown
 * scores are always 100s, so the lowest is 100; when a site is held, the label says how many sites it speaks for.
 * Dated by the oldest measurement among the sites, so the date never makes a score look newer than it is. Undefined
 * when no site has scores to show.
 */
export function lighthouseNumber(works: readonly WorkEntry[], snapshot: Snapshot): HomeNumber | undefined {
  const sites = orderWorks(works).flatMap(({ id, data }) =>
    data.site ? [{ site: data.site, lighthouse: shownLighthouse(snapshot.works[id]) }] : [],
  );
  const shown = sites.flatMap(({ site, lighthouse }) => (lighthouse ? [{ ...lighthouse, site }] : []));
  const [first] = shown;
  if (!first) return undefined;
  const label =
    shown.length < sites.length
      ? `mobile Lighthouse Performance score of ${shown.length} of the ${sites.length} live sites' home pages`
      : // One site has no lowest, so the label names the only one rather than counting it.
        shown.length === 1
        ? "mobile Lighthouse Performance score of the only live site's home page"
        : `lowest mobile Lighthouse Performance score of the ${shown.length} live sites' home pages`;
  return {
    value: String(first.performance),
    label,
    source: { label: 'PageSpeed Insights', url: analysisUrl(first.site) },
    measuredAt: shown.map((item) => item.measuredAt).sort((a, b) => Date.parse(a) - Date.parse(b))[0]!,
  };
}

/** Orders dotted release versions numerically, so 0.10.0 sorts above 0.9.0; a pre-release tag sorts below its release. */
function compareVersions(a: string, b: string): number {
  const parse = (version: string) => {
    const [core = '', pre] = version.replace(/^v/, '').split('-', 2);
    return { parts: core.split('.').map(Number), pre };
  };
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.parts.length, right.parts.length); i++) {
    const diff = (left.parts[i] ?? 0) - (right.parts[i] ?? 0);
    if (diff) return diff;
  }
  if (left.pre === right.pre) return 0;
  if (left.pre === undefined) return 1;
  if (right.pre === undefined) return -1;
  return left.pre.localeCompare(right.pre);
}

type Release = {
  kind: 'release';
  at: string;
  work: WorkEntry;
  registry: PackageFacts['registry'];
  package: string;
  version: string;
  url: string;
};

/**
 * Published package releases and the shipped Contributions, newest first, for the home page's "Recently shipped".
 * One Work's releases on the same UTC day, such as a CLI and its plugin, show as one line: the higher version; on a
 * tie, the package named after the Work, else the newer release.
 */
export function recentlyShipped(
  works: readonly (WorkEntry & { facts: Pick<WorkFactsView, 'packages'> })[],
  shipped: readonly ShippedPulls[],
  limit: number,
): (Release | ShippedPulls)[] {
  const releases = works.flatMap((work) => {
    const byDay = new Map<string, Release>();
    for (const pkg of work.facts.packages) {
      if (!pkg.published) continue;
      const item = {
        kind: 'release' as const,
        at: pkg.releasedAt,
        work,
        registry: pkg.registry,
        package: pkg.name,
        version: pkg.version,
        url: pkg.url,
      };
      const day = item.at.slice(0, 10);
      const kept = byDay.get(day);
      const named = (release: { package: string }) => Number(release.package === work.id);
      const order = kept
        ? compareVersions(item.version, kept.version) || named(item) - named(kept) || item.at.localeCompare(kept.at)
        : 1;
      if (order > 0) byDay.set(day, item);
    }
    return [...byDay.values()];
  });
  return [...releases, ...shipped].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
