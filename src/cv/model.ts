import type { LoadedPortfolio } from '../data/portfolio.ts';
import { fullName, languageItem, socialUsername } from '../data/profile.ts';
import { contributionSpan, fillCvLine, mergedPullsUrl, upstreamLabel } from '../data/views.ts';
import type { WorkEntry } from '../data/validate.ts';
import { publicRepo, type Snapshot } from '../facts/schema.ts';
import { joinList } from '../lib/format.ts';
import type { ContributionOverrides } from '../schemas/contributions.ts';
import type { CvChoices } from '../schemas/cv.ts';
import type { Profile } from '../schemas/profile.ts';
import type { Tech } from '../schemas/tech.ts';

export type Entry = Record<string, string | readonly string[]>;
type Sections = Record<string, readonly (string | Entry)[]>;
export interface RenderCvDocument<S extends Sections = Sections> {
  cv: {
    name: string; photo?: string; headline: string; location: string; website: string; email: string;
    social_networks: { network: 'LinkedIn' | 'GitHub'; username: string }[];
    sections: S;
  };
  locale: { language: 'english' | 'french'; month_abbreviations: readonly string[]; month_names?: readonly string[]; present?: string };
  settings: { current_date: string; bold_keywords: string[]; pdf_title: string };
}

/** Story is plain text; RenderCV reads inline Markdown, so escape it. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]]/g, match => `\\${match}`);
}

/** One item per language with its own level, e.g. "Turkish (Native) · English (C1)". */
export function languagesLine(languages: Profile['languages']): string {
  return languages.map(language => escapeMarkdown(languageItem(language))).join(' · ');
}

// RenderCV's own network names, in header order; it has no npm network, so npm stays off the CV.
const cvNetworks = [['github', 'GitHub'], ['linkedin', 'LinkedIn']] as const;

export function socialNetworks(socials: Profile['socials']): RenderCvDocument['cv']['social_networks'] {
  return cvNetworks.flatMap(([network, name]) => {
    const social = socials.find(item => item.network === network);
    return social ? [{ network: name, username: socialUsername(social.url) }] : [];
  });
}

/** Country and time zone only: the city stays in the locally rendered full CV. */
function location({ country, availability }: Profile): string {
  const timeZone = escapeMarkdown(availability.timeZone);
  const zone = availability.workplace.includes('remote') ? `Remote-friendly (${timeZone})` : timeZone;
  return `${escapeMarkdown(country)} · ${zone}`;
}

// RenderCV's English default follows a library style ("June", "July", "Sept"); a CV reads the standard three letters.
const monthAbbreviations = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const month = (iso: string) => iso.slice(0, 7);
const ongoing = (work: WorkEntry) => work.data.status === 'active' || work.data.status === 'maintained';
const host = (url: string) => new URL(url).host;

/** Links the public repository, else the site; a private repository is never linked. */
function linkedTitle({ id, data }: WorkEntry, facts: Snapshot): string {
  const title = escapeMarkdown(data.title);
  const link = data.repo && publicRepo(facts.works[id]) ? `https://github.com/${data.repo}` : data.site;
  return link ? `[${title}](${link})` : title;
}

/** From the earliest first commit to "present" while any Work is ongoing, else to the latest last commit. */
export function dates(works: readonly WorkEntry[], facts: Snapshot): Entry {
  const repos = works.flatMap(work => publicRepo(facts.works[work.id]) ?? []);
  if (!repos.length) return {};
  const start = repos.map(repo => repo.firstCommit).sort()[0]!;
  const end = repos.map(repo => repo.lastCommit).sort().at(-1)!;
  return { start_date: month(start), end_date: works.some(ongoing) ? 'present' : month(end) };
}

/** The linked title, then the site's host when the title already links the repository. */
export function projectName(work: WorkEntry, facts: Snapshot): string {
  const site = work.data.repo && publicRepo(facts.works[work.id]) && work.data.site ? ` · [${host(work.data.site)}](${work.data.site})` : '';
  return `${linkedTitle(work, facts)}${site}`;
}

function project(entry: CvChoices['projects'][number], works: ReadonlyMap<string, WorkEntry>, facts: Snapshot): Entry {
  const members = entry.works.map(id => works.get(id)!);
  if (!entry.title) {
    const [work] = members as [WorkEntry];
    return { name: projectName(work, facts), ...dates(members, facts), highlights: work.data.highlights.map(escapeMarkdown) };
  }
  // A clause about the whole entry, such as {lighthouse}, reads the Facts of every Work in it.
  const group = members.map(work => ({ kind: work.data.kind, facts: facts.works[work.id] }));
  return {
    name: escapeMarkdown(entry.title),
    ...dates(members, facts),
    highlights: members.map(work => `${linkedTitle(work, facts)}: ${fillCvLine(escapeMarkdown(work.data.cvLine!), facts.works[work.id], group).text}`),
  };
}

function openSource(overrides: ContributionOverrides, handle: string): Entry[] {
  return overrides.themes.map(theme => {
    const links = theme.upstreams.map(repo => `[${escapeMarkdown(upstreamLabel(repo, overrides))}](${mergedPullsUrl(repo, handle)})`);
    return { bullet: `${escapeMarkdown(theme.lead)} ${joinList(links, 'and')}${theme.note ? `, ${escapeMarkdown(theme.note)}` : ''}.` };
  });
}

const cvMonth = (iso: string) => `${monthAbbreviations[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/**
 * The page has no line to spare, so the merge span rides on the section heading, "Open Source · Jul 2024 – present",
 * in the date style of the entries; a key with capitals reaches RenderCV's heading as written.
 */
function openSourceTitle(facts: Snapshot, overrides: ContributionOverrides): string {
  const span = contributionSpan(facts.contributions, overrides, facts.refreshedAt);
  return span ? `Open Source · ${cvMonth(span.from)} – ${span.ongoing ? 'present' : cvMonth(span.to)}` : 'open_source';
}

export function skills(groups: CvChoices['skills'], techs: readonly Tech[]): Entry[] {
  const label = new Map(techs.map(tech => [tech.id, tech.label]));
  return groups.map(group => ({
    label: escapeMarkdown(group.label),
    details: group.items.map(item => escapeMarkdown(item.display ?? item.techs.map(id => label.get(id)!).join(', '))).join(', '),
  }));
}

/** The details name the linked Work's host (validated), so that host becomes the link. */
function interests(profile: Profile, works: ReadonlyMap<string, WorkEntry>): Entry[] {
  return profile.interests.filter(interest => interest.cv).map(interest => {
    const site = interest.work ? works.get(interest.work)?.data.site : undefined;
    const details = escapeMarkdown(interest.details);
    return { label: escapeMarkdown(interest.label), details: site ? details.replace(host(site), `[${host(site)}](${site})`) : details };
  });
}

/** `photo` is the portrait's file name next to the model (see placePhoto); without one the header has no photo. */
export function buildCv(data: LoadedPortfolio, photo?: string): RenderCvDocument<Sections & { projects: Entry[]; education: Entry[]; skills: Entry[] }> {
  const { profile, facts } = data;
  const works = new Map(data.works.map(work => [work.id, work]));
  const cvInterests = interests(profile, works);
  const languages = { label: 'Languages', details: languagesLine(profile.languages) };
  return {
    cv: {
      name: fullName(profile),
      ...(photo ? { photo } : {}),
      headline: `${escapeMarkdown(profile.jobTitle)} · ${escapeMarkdown(profile.specialisation)}`,
      location: location(profile),
      // RenderCV prints the contact items in key order: the portfolio is the first link, ahead of email and socials.
      website: profile.website,
      email: profile.email,
      social_networks: socialNetworks(profile.socials),
      sections: {
        summary: [escapeMarkdown(profile.bio)],
        // A student profile: education sits above experience.
        education: data.education.map(e => ({
          institution: escapeMarkdown(e.institution), degree: escapeMarkdown(e.credential),
          ...(e.field ? { area: escapeMarkdown(e.field) } : {}),
          // An expected end date prints alone as "Expected Jun 2028": `expected` fills the
          // EXPECTED placeholder in cv/design.yaml, and RenderCV formats the date.
          ...(e.expected ? { date: e.end, expected: 'Expected' } : { start_date: e.start, end_date: e.end }),
          highlights: e.note ? [escapeMarkdown(e.note)] : [],
        })),
        projects: data.cv.projects.filter(entry => !entry.optional).map(entry => project(entry, works, facts)),
        [openSourceTitle(facts, data.contributions)]: openSource(data.contributions, profile.handle),
        experience: data.experience.map(x => ({
          company: escapeMarkdown(x.organisation), position: escapeMarkdown(x.role),
          start_date: x.start, end_date: x.end ?? 'present',
          ...(x.workplace === 'remote' ? { location: 'Remote' } : {}),
          highlights: x.highlights.map(escapeMarkdown),
        })),
        skills: skills(data.cv.skills, data.techs),
        // One closing section, "Languages & Writing", so the CV holds one page; RenderCV
        // title-cases the key like every other section title.
        ...(cvInterests.length ? { 'languages_&_writing': [languages, ...cvInterests] } : { languages: [languages] }),
      },
    },
    locale: { language: 'english', month_abbreviations: monthAbbreviations },
    settings: { current_date: facts.refreshedAt.slice(0, 10), bold_keywords: [], pdf_title: `${fullName(profile)} - CV` },
  };
}
