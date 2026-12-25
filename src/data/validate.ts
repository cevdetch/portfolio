import type { Snapshot } from '../facts/schema.ts';
import type { Education, Experience } from '../schemas/background.ts';
import type { ContributionOverrides } from '../schemas/contributions.ts';
import type { CvChoices } from '../schemas/cv.ts';
import type { FrenchCv } from '../schemas/cv-french.ts';
import type { Profile } from '../schemas/profile.ts';
import type { Tech } from '../schemas/tech.ts';
import type { UsesSection } from '../schemas/uses.ts';
import type { Work } from '../schemas/work.ts';
import { fillBio, fullName } from './profile.ts';
import { caseStudyHeadings, caseStudySections, lintText } from './story-lint.ts';
import { escapeRegExp, fillCvLine } from './views.ts';

export interface WorkEntry {
  id: string;
  data: Work;
  body: string;
}
export interface Portfolio {
  profile: Profile;
  techs: readonly Tech[];
  works: readonly WorkEntry[];
  experience: readonly Experience[];
  education: readonly Education[];
  uses: readonly { id: string; data: UsesSection }[];
  contributions: ContributionOverrides;
  cv: CvChoices;
  frenchCv: FrenchCv;
}

function lintAll(
  where: string,
  fields: Record<string, string | readonly string[] | undefined>,
  pronounFree: boolean,
): string[] {
  return Object.entries(fields).flatMap(([name, value]) => {
    if (value === undefined) return [];
    if (typeof value === 'string') return lintText(`${where} ${name}`, value, pronounFree);
    return value.flatMap((text, index) => lintText(`${where} ${name}[${index}]`, text, pronounFree));
  });
}

/** The CV links the Work's site where the details name its host, so the host must appear in them. */
function interestLinkErrors(at: string, details: string, linked: WorkEntry | undefined, ref: string): string[] {
  if (!linked) return [`${at}: unknown Work "${ref}"`];
  if (!linked.data.site) return [`${at}: Work "${ref}" has no site to link`];
  const host = new URL(linked.data.site).host;
  return details.includes(host) ? [] : [`${at}: details must name ${host}, the site it links`];
}

/** The home page links each proofWorks entry by title, so that title must appear in the proof as a whole word. */
function proofLinkErrors(at: string, proof: string, linked: WorkEntry): string[] {
  const pattern = new RegExp(`\\b${escapeRegExp(linked.data.title)}\\b`);
  return pattern.test(proof) ? [] : [`${at}: proof must name "${linked.data.title}" as a whole word`];
}

const leadingNumber = (text: string) => Number(/^[\d,]+/.exec(text.trim())?.[0]?.replaceAll(',', '') ?? NaN);

/** A rule count typed into a Metric ("Sourced rules") or a highlight ("203 sourced rules") must match the fetched one. */
function ruleCountErrors(at: string, data: Work, total: number): string[] {
  const errors: string[] = [];
  data.metrics.forEach((metric, index) => {
    if (/\brules$/i.test(metric.label) && leadingNumber(metric.value) !== total) {
      errors.push(`${at} metrics[${index}]: ${metric.label} is ${metric.value}; the Snapshot counts ${total}`);
    }
  });
  data.highlights.forEach((text, index) => {
    for (const match of text.matchAll(/([\d,]+) sourced rules/g)) {
      if (leadingNumber(match[1]!) !== total)
        errors.push(`${at} highlights[${index}]: says ${match[1]} sourced rules; the Snapshot counts ${total}`);
    }
  });
  return errors;
}

function cvErrors(cv: CvChoices, works: ReadonlyMap<string, WorkEntry>, techIds: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  const placed = new Set<string>();
  cv.projects.forEach((entry, index) => {
    const at = `cv projects[${index}]`;
    errors.push(...lintAll(at, { title: entry.title }, true));
    if (!entry.title && entry.works.length !== 1) errors.push(`${at}: an entry without a title holds exactly one Work`);
    for (const ref of entry.works) {
      const linked = works.get(ref);
      if (!linked) errors.push(`${at}: unknown Work "${ref}"`);
      else if (entry.title && !linked.data.cvLine) errors.push(`${at}: Work "${ref}" has no cvLine to print`);
      if (placed.has(ref)) errors.push(`${at}: Work "${ref}" appears in more than one entry`);
      placed.add(ref);
    }
  });
  return [...errors, ...skillErrors('cv', cv.skills, techIds)];
}

function skillErrors(owner: string, skills: CvChoices['skills'], techIds: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  const listed = new Set<string>();
  skills.forEach((group, index) => {
    errors.push(...lintAll(`${owner} skills[${index}]`, { label: group.label }, true));
    group.items.forEach((item, position) => {
      const at = `${owner} skills[${index}] items[${position}]`;
      errors.push(...lintAll(at, { display: item.display }, true));
      for (const ref of item.techs) {
        if (!techIds.has(ref)) errors.push(`${at}: unknown Tech "${ref}"`);
        if (listed.has(ref)) errors.push(`${at}: Tech "${ref}" appears more than once`);
        listed.add(ref);
      }
      if (item.techs.length > 1 && !item.display) errors.push(`${at}: several Techs need a display label`);
    });
  });
  return errors;
}

// Whole words, accents included, so "schéma" does not read as "ma".
const frenchPronoun =
  /(?<![\p{L}\p{N}])(?:j['’]|(?:je|moi|mon|ma|mes|nous|notre|nos|il|elle|ils|elles)(?![\p{L}\p{N}]))/iu;

/** Every id must exist, and every Education, Experience and language of the shared data must have its French text. */
function frenchCvErrors(p: Portfolio, facts: Snapshot, techIds: ReadonlySet<string>): string[] {
  const cv = p.frenchCv;
  const errors: string[] = [];
  const cover = (what: string, given: readonly string[], expected: readonly string[]) => {
    for (const key of given) if (!expected.includes(key)) errors.push(`cv.fr ${what}: unknown "${key}"`);
    for (const key of expected) if (!given.includes(key)) errors.push(`cv.fr ${what}: "${key}" has no French text`);
  };
  cover(
    'education',
    Object.keys(cv.education),
    p.education.map((entry) => entry.id),
  );
  cover(
    'experience',
    Object.keys(cv.experience),
    p.experience.map((entry) => entry.id),
  );
  cover(
    'languages',
    Object.keys(cv.languages),
    p.profile.languages.map((language) => language.name),
  );
  const workIds = new Set(p.works.map((work) => work.id));
  cv.projects.forEach((project, index) => {
    const at = `cv.fr projects[${index}]`;
    if (!workIds.has(project.work)) {
      errors.push(`${at}: unknown Work "${project.work}"`);
      return;
    }
    project.highlights.forEach((text, position) => {
      errors.push(
        ...fillCvLine(text, facts.works[project.work]).problems.map(
          (problem) => `${at} highlights[${position}]: ${problem}`,
        ),
      );
    });
  });
  errors.push(...skillErrors('cv.fr', cv.skills, techIds));
  const story: Record<string, readonly string[]> = {
    headline: [cv.headline],
    summary: [cv.summary],
    education: Object.values(cv.education).flatMap((entry) => entry.note ?? []),
    experience: Object.values(cv.experience).flatMap((entry) => [entry.role, ...entry.highlights]),
    projects: cv.projects.flatMap((project) => [project.summary, ...project.highlights]),
    interests: cv.interests.map((interest) => interest.details),
  };
  errors.push(...lintAll('cv.fr', story, false));
  for (const [name, texts] of Object.entries(story)) {
    if (texts.some((text) => frenchPronoun.test(text)))
      errors.push(`cv.fr ${name}: Story is verb-led and pronoun-free`);
  }
  return errors;
}

export function validatePortfolio(p: Portfolio, facts: Snapshot): string[] {
  const errors: string[] = [];
  const techIds = new Set(p.techs.map((tech) => tech.id));
  const workIds = new Set(p.works.map((work) => work.id));
  const tech = (where: string, ref: string) => {
    if (!techIds.has(ref)) errors.push(`${where}: unknown Tech "${ref}"`);
  };
  const work = (where: string, ref: string) => {
    if (!workIds.has(ref)) errors.push(`${where}: unknown Work "${ref}"`);
  };

  const labels = new Set<string>();
  for (const { label } of p.techs) {
    if (labels.has(label)) errors.push(`tech: duplicate label "${label}"`);
    labels.add(label);
  }

  for (const { id, data, body } of p.works) {
    const at = `work/${id}`;
    data.stack.forEach((ref) => tech(`${at} stack`, ref));
    if (data.repo && data.repo.split('/')[1] !== id) errors.push(`${at}: slug must equal the repo name (${data.repo})`);
    if (data.featured !== (data.order !== undefined)) errors.push(`${at}: featured and order go together`);
    const headings = caseStudyHeadings(body);
    if (headings.join() !== caseStudySections.join()) {
      errors.push(
        `${at}: Case study sections must be ${caseStudySections.join(', ')}; found ${headings.join(', ') || 'none'}`,
      );
    }
    errors.push(
      ...lintAll(
        at,
        { title: data.title, searchPhrase: data.searchPhrase, tagline: data.tagline, role: data.role },
        false,
      ),
    );
    errors.push(
      ...lintAll(
        at,
        { summary: data.summary, highlights: data.highlights, cvLine: data.cvLine, caveat: data.caveat },
        true,
      ),
    );
    if (data.cvLine)
      errors.push(...fillCvLine(data.cvLine, facts.works[id]).problems.map((problem) => `${at} cvLine: ${problem}`));
    errors.push(...lintAll(at, { body }, false).filter((problem) => problem.endsWith('placeholder text')));
    data.metrics.forEach((metric, index) => {
      errors.push(
        ...lintAll(`${at} metrics[${index}]`, { label: metric.label, 'headline label': metric.headline?.label }, false),
      );
    });
    // Every surface links a repo only once the Snapshot has found it public; a missing entry is an unrefreshed Story.
    if (data.repo && facts.works[id] && !facts.works[id].repo)
      errors.push(`${at}: no repository Facts in the Snapshot; run bun run fetch-facts`);
    const sourced = data.repo || data.site || data.packages.length > 0 || data.pkgbuilds;
    if (sourced && !facts.works[id]) errors.push(`${at}: no Facts in the Snapshot; run bun run fetch-facts`);
    // The Work page and the home Number show a site's scores; one no refresh has measured would quietly drop out of
    // both. A held site passes: the Snapshot says why it has none.
    if (data.site && facts.works[id] && !facts.works[id].lighthouse)
      errors.push(`${at}: no Lighthouse Facts in the Snapshot; run bun run fetch-facts with PSI_API_KEY set`);
    // Scores from a site the Work has moved away from would be published, and linked, as the new site's.
    const measured = facts.works[id]?.lighthouse?.site;
    if (data.site && measured && measured !== data.site) {
      errors.push(
        `${at}: Lighthouse Facts measured on ${measured}, not the site ${data.site}; run bun run fetch-facts with PSI_API_KEY set`,
      );
    }
    if (data.rules && !data.repo) errors.push(`${at}: rules are counted from a repo, and this Work has none`);
    else if (data.rules && facts.works[id] && !facts.works[id].rules)
      errors.push(`${at}: no rule counts in the Snapshot; run bun run fetch-facts`);
    const rules = facts.works[id]?.rules;
    if (rules) errors.push(...ruleCountErrors(at, data, rules.total));
  }
  const orders = p.works
    .flatMap(({ data }) => (data.featured && data.order !== undefined ? [data.order] : []))
    .sort((a, b) => a - b);
  if (orders.some((order, index) => order !== index + 1)) {
    errors.push(`work: Featured order must run 1..${orders.length} without gaps (found ${orders.join(', ')})`);
  }
  for (const id of Object.keys(facts.works)) {
    if (!workIds.has(id)) errors.push(`snapshot: Facts for unknown Work "${id}"; run bun run fetch-facts`);
  }

  for (const entry of p.experience) {
    entry.stack.forEach((ref) => tech(`experience/${entry.id} stack`, ref));
    errors.push(...lintAll(`experience/${entry.id}`, { highlights: entry.highlights }, true));
  }
  for (const entry of p.education) errors.push(...lintAll(`education/${entry.id}`, { note: entry.note }, true));

  for (const { id, data } of p.uses) {
    if (data.work) work(`uses/${id}`, data.work);
    data.entries.forEach((entry, index) => {
      tech(`uses/${id}`, entry.tech);
      if (entry.maintains) work(`uses/${id} maintains`, entry.maintains);
      errors.push(...lintAll(`uses/${id} entries[${index}]`, { note: entry.note }, false));
    });
  }

  p.profile.services.forEach((service) =>
    service.evidence.forEach((ref) => work(`profile service ${service.id}`, ref)),
  );
  work('profile writing', p.profile.writing);
  errors.push(
    ...lintAll(
      'profile',
      { headline: p.profile.headline, bio: p.profile.bio, proof: p.profile.proof, about: p.profile.about },
      true,
    ),
  );
  errors.push(...lintAll('profile introductions', p.profile.introductions, true));
  // Read alone in search results and link previews, the headline has to say who and where.
  for (const part of [fullName(p.profile), p.profile.jobTitle, p.profile.country]) {
    if (!p.profile.headline.toLowerCase().includes(part.toLowerCase()))
      errors.push(`profile headline: must name "${part}"`);
  }
  errors.push(...fillBio(p.profile.bio, p.education).problems.map((problem) => `profile bio: ${problem}`));
  p.profile.proofWorks.forEach((ref, index) => {
    const at = `profile proofWorks[${index}]`;
    work(at, ref);
    const linked = p.works.find((entry) => entry.id === ref);
    if (linked) errors.push(...proofLinkErrors(at, p.profile.proof, linked));
  });
  p.profile.homeMetrics.forEach((pin, index) => {
    const at = `profile homeMetrics[${index}]`;
    work(at, pin.work);
    const linked = p.works.find((entry) => entry.id === pin.work);
    if (linked && !linked.data.metrics.some((metric) => metric.label === pin.label)) {
      errors.push(`${at}: Work "${pin.work}" has no Metric "${pin.label}"`);
    }
  });
  // Process steps are Story, so they are pronoun-free.
  p.profile.process.forEach((step, index) => {
    const at = `profile process[${index}]`;
    errors.push(...lintAll(at, { title: step.title, detail: step.detail }, true));
  });
  for (const service of p.profile.services) {
    errors.push(...lintAll(`profile service ${service.id}`, { name: service.name, summary: service.summary }, false));
  }
  // Interests go on the CV, so they follow the CV-shared rules.
  p.profile.interests.forEach((interest, index) => {
    const at = `profile interests[${index}]`;
    errors.push(...lintAll(at, { label: interest.label, details: interest.details }, true));
    if (interest.work)
      errors.push(
        ...interestLinkErrors(
          at,
          interest.details,
          p.works.find((entry) => entry.id === interest.work),
          interest.work,
        ),
      );
  });

  const merged = new Map<string, Set<number>>();
  for (const c of facts.contributions) {
    const numbers = merged.get(c.upstream) ?? new Set<number>();
    numbers.add(c.number);
    merged.set(c.upstream, numbers);
  }
  for (const upstream of p.contributions.upstreams) {
    const at = `contributions/${upstream.repo}`;
    const numbers = merged.get(upstream.repo);
    if (!numbers) {
      errors.push(`${at}: no merged Contribution in the Snapshot`);
      continue;
    }
    upstream.techs.forEach((ref) => tech(at, ref));
    upstream.works.forEach((ref) => work(at, ref));
    for (const number of Object.keys(upstream.pulls)) {
      if (!numbers.has(Number(number))) errors.push(`${at}#${number}: not in the Snapshot`);
    }
    for (const [number, pull] of Object.entries(upstream.pulls)) {
      errors.push(...lintAll(`${at}#${number}`, { note: pull.note }, false));
      if (pull.hidden && pull.highlight) errors.push(`${at}#${number}: a hidden pull cannot be a highlight`);
    }
  }
  errors.push(...cvErrors(p.cv, new Map(p.works.map((entry) => [entry.id, entry])), techIds));
  errors.push(...frenchCvErrors(p, facts, techIds));

  // A refresh can surface a merged pull for an Upstream no one has labelled yet; without a base label it
  // would show its raw repository id in Contribution highlights or Recently shipped.
  const upstreamsByRepo = new Map(p.contributions.upstreams.map((upstream) => [upstream.repo, upstream] as const));
  for (const [repo, numbers] of merged) {
    const upstream = upstreamsByRepo.get(repo);
    const visible = [...numbers].some((number) => !upstream?.pulls[String(number)]?.hidden);
    if (visible && !upstream?.label)
      errors.push(`contributions/${repo}: a merged pull has no label in the base Upstreams`);
  }

  const upstreamLabels = new Map(p.contributions.upstreams.map((upstream) => [upstream.repo, upstream.label] as const));
  const themeIds = new Set<string>();
  // A repo's theme line only makes sense once: tracked by theme position, so two themes that happen to
  // share an (invalid, duplicate) id still count as two themes for this check.
  const seenInThemes = new Map<string, number>();
  p.contributions.themes.forEach((theme, themeIndex) => {
    const at = `contributions theme ${theme.id}`;
    errors.push(...lintAll(at, { lead: theme.lead, note: theme.note }, true));
    const seenInThisTheme = new Set<string>();
    for (const repo of theme.upstreams) {
      if (!merged.has(repo)) errors.push(`${at}: no merged Contribution to ${repo} in the Snapshot`);
      if (!upstreamLabels.get(repo)) errors.push(`${at}: ${repo} has no label in the base Upstreams`);
      if (seenInThisTheme.has(repo)) errors.push(`${at}: ${repo} appears twice`);
      seenInThisTheme.add(repo);
      const firstThemeIndex = seenInThemes.get(repo);
      if (firstThemeIndex !== undefined && firstThemeIndex !== themeIndex) {
        errors.push(`${at}: ${repo} already appears in theme ${p.contributions.themes[firstThemeIndex]!.id}`);
      } else if (firstThemeIndex === undefined) {
        seenInThemes.set(repo, themeIndex);
      }
    }
    if (themeIds.has(theme.id)) errors.push(`${at}: duplicate id`);
    themeIds.add(theme.id);
  });
  return errors;
}
