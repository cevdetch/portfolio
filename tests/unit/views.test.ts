import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  availabilityLine,
  fillBio,
  languageItem,
  languageLevels,
  otherWorkLine,
  pageTitle,
  placementLine,
  socialUsername,
  workPageTitle,
} from '../../src/data/profile.ts';
import { resolvePortfolio } from '../../src/data/resolve.ts';
import type { Portfolio } from '../../src/data/validate.ts';
import {
  featuredWorks,
  fillCvLine,
  firstCitations,
  homeMetrics,
  inSourceOrder,
  knowsAboutTechs,
  lighthouseMethod,
  lighthouseNumber,
  metricDisplay,
  newestFirst,
  recentlyShipped,
  skillGroups,
  splitOnTitles,
  workFactsView,
} from '../../src/data/views.ts';
import type { LighthouseFacts, Snapshot, WorkFacts } from '../../src/facts/schema.ts';
import { formatDay, formatDayRange, formatMonth, formatMonthRange, joinList } from '../../src/lib/format.ts';
import { techSchema } from '../../src/schemas/tech.ts';
import { statusMeanings, workStatuses } from '../../src/schemas/work.ts';
import { fixturePortfolio, fixtureSnapshot } from '../helpers/portfolio-fixture.ts';

const shippedFrom = (p: Portfolio, snapshot: Snapshot, limit: number) => {
  const { works, contributions } = resolvePortfolio(p, snapshot);
  return recentlyShipped(works, contributions.shipped, limit);
};

test('skills group by category in registry order, without apps, with evidence', () => {
  const p = fixturePortfolio();
  const groups = skillGroups(p.techs, p.works);
  assert.deepEqual(
    groups.map((g) => g.category),
    ['language', 'framework', 'desktop'],
  );
  assert.deepEqual(
    groups[0]!.techs.map((t) => [t.tech.id, t.works.map((w) => w.id)]),
    [['typescript', ['deadhead']]],
  );
  assert.deepEqual(groups[2]!.techs[0]!.works, []);
});

test('collection entries return to the order of the source file', () => {
  const sortedById = [{ id: 'bash' }, { id: 'css' }, { id: 'typescript' }];
  assert.deepEqual(
    inSourceOrder(sortedById, ['typescript', 'css', 'bash']).map((entry) => entry.id),
    ['typescript', 'css', 'bash'],
  );
  assert.deepEqual(
    inSourceOrder(sortedById, ['css']).map((entry) => entry.id),
    ['css', 'bash', 'typescript'],
  );
});

test('experience and education run newest start first', () => {
  const entries = [
    { id: 'a', start: '2019-09' },
    { id: 'b', start: '2024-08' },
    { id: 'c', start: '2022-03' },
  ];
  assert.deepEqual(
    newestFirst(entries).map((entry) => entry.id),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ['a', 'b', 'c'],
  );
});

test('splitting on titles keeps the text whole when there is nothing to split on', () => {
  assert.deepEqual(splitOnTitles('Creator of deadhead.', []), ['Creator of deadhead.']);
  assert.deepEqual(splitOnTitles('Creator of deadhead.', ['favseed']), ['Creator of deadhead.']);
});

test('splitting on titles alternates text and titles', () => {
  assert.deepEqual(splitOnTitles('Creator of deadhead and favseed.', ['deadhead', 'favseed']), [
    'Creator of ',
    'deadhead',
    ' and ',
    'favseed',
    '.',
  ]);
});

test('punctuation next to a title still splits on it', () => {
  assert.deepEqual(splitOnTitles('(deadhead), favseed.', ['deadhead', 'favseed']), [
    '(',
    'deadhead',
    '), ',
    'favseed',
    '.',
  ]);
});

test('regex characters in a title match only themselves', () => {
  assert.deepEqual(splitOnTitles('Runs on Node.js, not NodeXjs.', ['Node.js']), [
    'Runs on ',
    'Node.js',
    ', not NodeXjs.',
  ]);
});

test('a title inside another word does not split', () => {
  assert.deepEqual(splitOnTitles('Undeadheaded deadheads.', ['deadhead']), ['Undeadheaded deadheads.']);
});

test('page titles credit the full name; the home page leads with it and the job title', () => {
  const { profile } = fixturePortfolio();
  assert.equal(pageTitle(profile, 'Hire'), 'Hire - Cevdet Haran');
  assert.equal(pageTitle(profile), 'Cevdet Haran - Software Developer');
});

test('a Work page title says what the Work is, once it has a search phrase', () => {
  const { profile } = fixturePortfolio();
  assert.equal(
    workPageTitle(profile, { title: 'deadhead', searchPhrase: 'HTML head linter' }),
    'deadhead: HTML head linter - Cevdet Haran',
  );
  assert.equal(workPageTitle(profile, { title: 'deadhead' }), 'deadhead - Cevdet Haran');
});

test('availability reads as one line, with the capacity on employment and the country in place of the time zone', () => {
  const profile = fixturePortfolio().profile;
  assert.equal(
    availabilityLine(profile.availability, profile.country),
    'Open to part-time employment, contract and freelance work, remote or on site in Switzerland.',
  );
});

test('availability still reads naturally with one workplace, or with no employment on offer', () => {
  const availability = fixturePortfolio().profile.availability;
  assert.equal(
    availabilityLine({ ...availability, workplace: ['remote'] }, 'Switzerland'),
    'Open to part-time employment, contract and freelance work, remote in Switzerland.',
  );
  assert.equal(
    availabilityLine({ ...availability, openTo: ['contract', 'freelance'] }, 'Switzerland'),
    'Open to contract and freelance work, remote or on site in Switzerland.',
  );
});

test('a weekly capacity leads the line and then covers every kind of work, never a schedule', () => {
  const availability = { ...fixturePortfolio().profile.availability, hoursPerWeek: 20 };
  assert.equal(
    availabilityLine(availability, 'Switzerland'),
    'Part-time, up to 20 hours a week. Open to employment, contract and freelance work, remote or on site in Switzerland.',
  );
  assert.equal(
    availabilityLine({ ...availability, capacity: 'full-time', hoursPerWeek: 40, openTo: ['contract'] }, 'Switzerland'),
    'Full-time, up to 40 hours a week. Open to contract work, remote or on site in Switzerland.',
  );
});

test('the placement line tells an employer the roles, the weekly capacity, the languages and the place', () => {
  const profile = fixturePortfolio().profile;
  const availability = { ...profile.availability, hoursPerWeek: 20, internships: true };
  assert.equal(
    placementLine({ ...profile, availability }),
    'Open to part-time roles and internships, up to 20 hours a week. Turkish and Kurdish (native), English and French (C1), German (B1). Switzerland, Europe/Zurich.',
  );
  assert.equal(
    placementLine({ ...profile, availability: { ...availability, internships: false, hoursPerWeek: undefined } }),
    'Open to part-time roles. Turkish and Kurdish (native), English and French (C1), German (B1). Switzerland, Europe/Zurich.',
  );
  assert.equal(
    placementLine({ ...profile, availability, languages: [] }),
    'Open to part-time roles and internships, up to 20 hours a week. Switzerland, Europe/Zurich.',
  );
  // No employment on offer, no placement line.
  assert.equal(
    placementLine({ ...profile, availability: { ...availability, openTo: ['contract', 'freelance'] } }),
    undefined,
  );
});

test('the languages group by level, natives first and the other levels in data order', () => {
  const { languages } = fixturePortfolio().profile;
  assert.equal(languageLevels(languages), 'Turkish and Kurdish (native), English and French (C1), German (B1)');
  assert.equal(languageLevels([{ name: 'English', level: 'C1' }]), 'English (C1)');
  assert.equal(languageLevels([{ name: 'Turkish', level: 'native' }]), 'Turkish (native)');
  // A native language listed after the others still leads.
  assert.equal(
    languageLevels([
      { name: 'German', level: 'B1' },
      { name: 'Turkish', level: 'native' },
      { name: 'English', level: 'C1' },
    ]),
    'Turkish (native), German (B1), English (C1)',
  );
  assert.equal(languageLevels([]), undefined);
});

test('beside the placement line, the other kinds of work follow on their own', () => {
  const availability = fixturePortfolio().profile.availability;
  assert.equal(
    otherWorkLine(availability, 'Switzerland'),
    'Also open to contract and freelance work, remote or on site in Switzerland.',
  );
  // The weekly hours on the placement line bound this work too.
  assert.equal(
    otherWorkLine({ ...availability, hoursPerWeek: 20 }, 'Switzerland'),
    'Also open to contract and freelance work within those hours, remote or on site in Switzerland.',
  );
  assert.equal(otherWorkLine({ ...availability, openTo: ['employment'] }, 'Switzerland'), undefined);
});

test('the bio takes its graduation year from the expected Education entry, never a typed date', () => {
  const { education } = fixturePortfolio();
  assert.deepEqual(fillBio('Studies alongside work (Matura {graduationYear}).', education), {
    text: 'Studies alongside work (Matura 2028).',
    problems: [],
  });
  assert.deepEqual(fillBio('Builds tools.', education), { text: 'Builds tools.', problems: [] });
  assert.deepEqual(fillBio('Since {startYear}.', education).problems, ['unknown token {startYear}']);
  const finished = education.map((entry) => ({ ...entry, expected: false }));
  assert.deepEqual(fillBio('Matura {graduationYear}.', finished).problems, [
    '{graduationYear} needs exactly one expected Education entry',
  ]);
});

test('each Work counts as first cited only under the first Service that names it, so its caveat shows once', () => {
  assert.deepEqual(
    firstCitations([
      { evidence: ['deadhead', 'astro-minimal-template'] },
      { evidence: ['astro-reels-template'] },
      { evidence: ['astro-minimal-template', 'deadhead', 'astro-reels-template', 'one'] },
    ]),
    [['deadhead', 'astro-minimal-template'], ['astro-reels-template'], ['one']],
  );
});

test('a language reads as its name and level, with native spelled out', () => {
  assert.equal(languageItem({ name: 'Turkish', level: 'native' }), 'Turkish (Native)');
  assert.equal(languageItem({ name: 'English', level: 'C1' }), 'English (C1)');
});

test('a social URL yields the handle in its path', () => {
  assert.equal(socialUsername('https://github.com/cevdetch'), 'cevdetch');
  assert.equal(socialUsername('https://www.linkedin.com/in/cevdetch/'), 'cevdetch');
  assert.equal(socialUsername('https://www.npmjs.com/~cevdetch'), 'cevdetch');
  assert.throws(() => socialUsername('https://github.com/'), /no username/);
});

test('workFactsView gives a repository link only for a repo the Snapshot found public', () => {
  const snapshot = fixtureSnapshot();
  assert.equal(
    workFactsView('deadhead', snapshot, { repo: 'cevdetch/deadhead' }).repoUrl,
    'https://github.com/cevdetch/deadhead',
  );
  assert.equal(workFactsView('private-tool', snapshot, { repo: 'cevdetch/private-tool' }).repoUrl, undefined);
  assert.equal(workFactsView('deadhead', snapshot).repoUrl, undefined);
  delete snapshot.works['deadhead']!.repo;
  assert.equal(workFactsView('deadhead', snapshot, { repo: 'cevdetch/deadhead' }).repoUrl, undefined);
});

test('workFactsView marks a Story-declared private source with no Facts and no repository named', () => {
  const snapshot = fixtureSnapshot();
  assert.deepEqual(workFactsView('branding', snapshot, { source: 'private' }), { packages: [], sourcePrivate: true });
});

test('Featured Works come in Featured order', () => {
  assert.deepEqual(
    featuredWorks(fixturePortfolio().works).map((w) => w.id),
    ['deadhead'],
  );
});

test('workFactsView exposes only the displayed Facts', () => {
  assert.deepEqual(workFactsView('deadhead', fixtureSnapshot()), {
    packages: fixtureSnapshot().works['deadhead']!.packages,
    license: 'MIT',
    active: { from: '2026-09-01T10:00:00Z', to: '2026-11-01T10:00:00Z' },
    commitCount: 412,
    release: { tag: 'v0.3.1', publishedAt: '2026-10-20T10:00:00Z' },
    icon: 'icons/deadhead.svg',
  });
  assert.deepEqual(workFactsView('private-tool', fixtureSnapshot()), { packages: [], sourcePrivate: true });
  const withRules = fixtureSnapshot();
  withRules.works['deadhead']!.rules = { total: 203, head: 92 };
  assert.deepEqual(workFactsView('deadhead', withRules).rules, { total: 203, head: 92 });
  assert.deepEqual(workFactsView('missing', fixtureSnapshot()), { packages: [] });
});

test('a cvLine fills {pkgbuilds} from the Snapshot and reports what it cannot fill', () => {
  const facts = fixtureSnapshot().works;
  assert.deepEqual(fillCvLine('{pkgbuilds} PKGBUILDs with audit tools.', facts['arch-waypure']), {
    text: '3 PKGBUILDs with audit tools.',
    problems: [],
  });
  assert.deepEqual(fillCvLine('No tokens here.', undefined), { text: 'No tokens here.', problems: [] });
  assert.deepEqual(fillCvLine('{pkgbuilds} recipes', facts['deadhead']), {
    text: '{pkgbuilds} recipes',
    problems: ['{pkgbuilds} has no Fact in the Snapshot'],
  });
  assert.deepEqual(fillCvLine('{stars} stars, {constructor}', facts['deadhead']).problems, [
    'unknown token {stars}',
    'unknown token {constructor}',
  ]);
});

test('{lighthouse} adds the perfect-score clause only when every Work in the entry scores 100 in all four categories', () => {
  const perfect: LighthouseFacts = {
    performance: 100,
    accessibility: 100,
    bestPractices: 100,
    seo: 100,
    measuredAt: '2026-11-21T00:30:00.000Z',
  };
  const scored = (lighthouse?: WorkFacts['lighthouse']) => ({ packages: [], ...(lighthouse ? { lighthouse } : {}) });
  const line = 'a reels-style feed in HTML and CSS alone{lighthouse}.';
  assert.deepEqual(fillCvLine(line, scored(perfect), [{ kind: 'template', facts: scored(perfect) }]), {
    text: 'a reels-style feed in HTML and CSS alone, its demo home page scoring 100 in all four mobile Lighthouse categories.',
    problems: [],
  });
  // Only a template's site is a demo.
  assert.equal(
    fillCvLine(line, scored(perfect)).text,
    'a reels-style feed in HTML and CSS alone, its home page scoring 100 in all four mobile Lighthouse categories.',
  );
  const both = [
    { kind: 'template' as const, facts: scored(perfect) },
    { kind: 'template' as const, facts: scored(perfect) },
  ];
  assert.equal(
    fillCvLine(line, both[1]!.facts, both).text,
    "a reels-style feed in HTML and CSS alone, both templates' demo home pages scoring 100 in all four mobile Lighthouse categories.",
  );
  const three = [...both, { kind: 'site' as const, facts: scored(perfect) }];
  assert.equal(
    fillCvLine(line, three[0]!.facts, three).text,
    "a reels-style feed in HTML and CSS alone, all 3 projects' home pages scoring 100 in all four mobile Lighthouse categories.",
  );
  // One held site anywhere in the entry, or a Work never measured, drops the clause.
  for (const other of [scored({ held: true, site: 'https://held.example/' }), scored()]) {
    assert.deepEqual(fillCvLine(line, both[0]!.facts, [both[0]!, { kind: 'template', facts: other }]), {
      text: 'a reels-style feed in HTML and CSS alone.',
      problems: [],
    });
  }
});

test('the numbers strip prefers a short headline, falling back to the full value and label', () => {
  const metric = {
    label: 'Sourced rules',
    value: '203',
    measuredAt: '2026-10-26',
    source: { label: 'deadhead release notes' },
  };
  assert.deepEqual(metricDisplay(metric), { value: '203', label: 'Sourced rules' });
  assert.deepEqual(metricDisplay({ ...metric, headline: { value: '203', label: 'sourced lint rules in deadhead' } }), {
    value: '203',
    label: 'sourced lint rules in deadhead',
  });
});

test("homeMetrics resolves each pin to its Work's Metric, by label", () => {
  const p = fixturePortfolio();
  assert.deepEqual(homeMetrics(p.profile.homeMetrics, p.works), [
    { work: p.works[0], metric: p.works[0]!.data.metrics[0] },
  ]);
});

test('Recently shipped merges published releases and merged Contributions, newest first, limited', () => {
  const p = fixturePortfolio();
  const snapshot = fixtureSnapshot();
  const shipped = shippedFrom(p, snapshot, 3);
  assert.deepEqual(
    shipped.map((item) => item.kind),
    ['release', 'contribution', 'contribution'],
  );
  const [release] = shipped;
  assert.equal(release?.kind === 'release' && release.work.id, 'deadhead');
  assert.deepEqual(
    { ...release, work: undefined },
    {
      kind: 'release',
      at: '2026-10-20T10:00:00.000Z',
      work: undefined,
      registry: 'npm',
      package: 'deadhead',
      version: '0.3.1',
      url: 'https://www.npmjs.com/package/deadhead',
    },
  );
  assert.deepEqual(
    shipped.slice(1).map((item) => (item.kind === 'contribution' ? [item.at, item.number] : [])),
    [
      ['2026-07-01T08:22:12Z', 102],
      ['2026-06-30T10:00:00Z', 7],
    ],
  );
});

test('Recently shipped drops hidden Contributions and unpublished packages', () => {
  const p = fixturePortfolio();
  const snapshot = fixtureSnapshot();
  p.contributions.upstreams[0]!.pulls['102'] = { hidden: true, highlight: false };
  const shipped = shippedFrom(p, snapshot, 10);
  assert.ok(!shipped.some((item) => item.kind === 'contribution' && item.number === 102));
  assert.equal(shipped.filter((item) => item.kind === 'release').length, 1);
  // Only svelte#7 remains a Contribution: astro#101 is highlighted (excluded below) and astro#102 is hidden.
  assert.equal(shipped.length, 2);
});

test('Recently shipped shows two same-day releases of one Work as one line, with the higher version', () => {
  const p = fixturePortfolio();
  const snapshot = fixtureSnapshot();
  const npm = (name: string, version: string, releasedAt: string) => ({
    registry: 'npm' as const,
    name,
    published: true as const,
    version,
    releasedAt,
    url: `https://www.npmjs.com/package/${name}`,
  });
  snapshot.works['deadhead']!.packages = [
    npm('deadhead', '0.3.1', '2026-10-20T19:37:08.506Z'),
    npm('eslint-plugin-deadhead', '0.10.0', '2026-10-20T19:35:35.071Z'),
    npm('deadhead-old', '0.9.0', '2026-10-19T23:59:00.000Z'),
  ];
  const releases = shippedFrom(p, snapshot, 10).flatMap((item) =>
    item.kind === 'release' ? [[item.package, item.version, item.at]] : [],
  );
  assert.deepEqual(releases, [
    ['eslint-plugin-deadhead', '0.10.0', '2026-10-20T19:35:35.071Z'],
    ['deadhead-old', '0.9.0', '2026-10-19T23:59:00.000Z'],
  ]);
  // Equal versions keep the package named after the Work, even when the plugin was published later.
  snapshot.works['deadhead']!.packages[1] = npm('eslint-plugin-deadhead', '0.3.1', '2026-10-20T19:39:35.071Z');
  const named = () => shippedFrom(p, snapshot, 10).flatMap((item) => (item.kind === 'release' ? [item.package] : []));
  assert.deepEqual(named(), ['deadhead', 'deadhead-old']);
  // With neither named after the Work, equal versions keep the newer release.
  snapshot.works['deadhead']!.packages[0] = npm('deadhead-cli', '0.3.1', '2026-10-20T19:37:08.506Z');
  assert.deepEqual(named(), ['eslint-plugin-deadhead', 'deadhead-old']);
});

test('a day range names the shared month and year once', () => {
  assert.equal(formatDayRange('2026-06-23T22:31:47Z', '2026-07-01T08:22:12Z'), '23 June – 1 July 2026');
  assert.equal(formatDayRange('2026-06-23T22:31:47Z', '2026-06-30T08:22:12Z'), '23–30 June 2026');
  assert.equal(formatDayRange('2025-12-30T00:00:00Z', '2026-01-02T00:00:00Z'), '30 December 2025 – 2 January 2026');
  assert.equal(formatDayRange('2026-06-30T01:00:00Z', '2026-06-30T20:00:00Z'), '30 June 2026');
});

test('formatting', () => {
  assert.equal(formatMonth('2022-03'), 'March 2022');
  assert.equal(formatMonth('2026-09-01T10:00:00Z'), 'September 2026');
  assert.equal(formatDay('2026-10-20T10:00:00Z'), '20 October 2026');
  assert.equal(joinList(['a'], 'and'), 'a');
  assert.equal(joinList(['a', 'b', 'c'], 'or'), 'a, b or c');
});

test('workFactsView gives the Lighthouse scores of a Work with a site, linked to the live mobile analysis', () => {
  assert.deepEqual(workFactsView('deadhead', fixtureSnapshot(), { site: 'https://deadhead.cevdet.ch/' }).lighthouse, {
    performance: 100,
    accessibility: 100,
    bestPractices: 100,
    seo: 100,
    measuredAt: '2026-11-07T05:20:00.000Z',
    analysisUrl: 'https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fdeadhead.cevdet.ch%2F&form_factor=mobile',
  });
  assert.equal(workFactsView('deadhead', fixtureSnapshot(), { repo: 'cevdetch/deadhead' }).lighthouse, undefined);
  const held = fixtureSnapshot();
  held.works['deadhead']!.lighthouse = { held: true, site: 'https://deadhead.cevdet.ch/' };
  assert.equal(workFactsView('deadhead', held, { site: 'https://deadhead.cevdet.ch/' }).lighthouse, undefined);
  assert.equal(
    workFactsView('astro-minimal-template', fixtureSnapshot(), { site: 'https://astro-minimal-template.pages.dev/' })
      .lighthouse,
    undefined,
  );
});

test('the Lighthouse Number speaks for every site with scores to show, linked to the first in Work order', () => {
  const p = fixturePortfolio();
  assert.deepEqual(lighthouseNumber(p.works, fixtureSnapshot()), {
    value: '100',
    label: "lowest mobile Lighthouse Performance score of the 2 live sites' home pages",
    source: {
      label: 'PageSpeed Insights',
      url: 'https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fdeadhead.cevdet.ch%2F&form_factor=mobile',
    },
    // The oldest measurement among the sites, so the date never claims a site was measured later than it was.
    measuredAt: '2026-11-07T05:20:00.000Z',
  });
  const one = fixtureSnapshot();
  one.works['deadhead']!.lighthouse = { held: true, site: 'https://deadhead.cevdet.ch/' };
  // A held site is not spoken for, so the label counts it out in the open.
  assert.equal(
    lighthouseNumber(p.works, one)?.label,
    "mobile Lighthouse Performance score of 1 of the 2 live sites' home pages",
  );
  assert.equal(lighthouseNumber(p.works, one)?.measuredAt, '2026-11-07T05:21:00.000Z');
  // One site has no lowest: the label names the only one instead of counting it.
  const only = p.works.filter((work) => work.id === 'one');
  assert.equal(
    lighthouseNumber(only, one)?.label,
    "mobile Lighthouse Performance score of the only live site's home page",
  );
  one.works['one']!.lighthouse = { held: true, site: 'https://one.cevdet.ch/' };
  assert.equal(lighthouseNumber(p.works, one), undefined);
});

test('the Lighthouse method names the page, the device, the runs and how they combine', () => {
  assert.equal(lighthouseMethod(), 'on the home page (mobile; performance the best of 5 runs, the rest the median)');
});

test('a month range names one month when it starts and ends in it', () => {
  assert.equal(formatMonthRange('2026-11-08T10:00:00Z', '2026-11-21T10:00:00Z'), 'November 2026');
  assert.equal(formatMonthRange('2026-09-09T10:00:00Z', '2026-11-21T10:00:00Z'), 'September 2026 to November 2026');
  assert.equal(formatMonthRange('2025-11-30T10:00:00Z', '2026-11-01T10:00:00Z'), 'November 2025 to November 2026');
});

test('every status has a meaning a reader can see', () => {
  for (const status of workStatuses) assert.ok(statusMeanings[status].length > 0, status);
});

test('AI skills show on /skills/, but reach knowsAbout only where a Work uses them', () => {
  const p = fixturePortfolio();
  const techs = [
    ...p.techs,
    ...[
      { id: 'llms-txt', label: 'AI-ready documentation', category: 'ai', url: 'https://llmstxt.org/' },
      {
        id: 'llm-integration',
        label: 'AI integration (LLM APIs, agent tooling)',
        category: 'ai',
        url: 'https://en.wikipedia.org/wiki/Large_language_model',
      },
    ].map((tech) => techSchema.parse(tech)),
  ];
  p.works[0]!.data.stack.push('llms-txt');
  const ai = skillGroups(techs, p.works).find((group) => group.category === 'ai');
  assert.deepEqual(
    ai?.techs.map((t) => [t.tech.id, t.works.map((w) => w.id)]),
    [
      ['llms-txt', ['deadhead']],
      ['llm-integration', []],
    ],
  );
  assert.deepEqual(
    knowsAboutTechs(techs, p.works, p.contributions.upstreams).map((tech) => tech.id),
    ['typescript', 'astro', 'llms-txt'],
  );
});

test('knowsAbout keeps the skills, but desktop entries only where a Work or a Contribution uses them', () => {
  const p = fixturePortfolio();
  // Sway is a desktop entry no fixture Work uses, so it stays on /skills/ and /uses/ but leaves knowsAbout.
  assert.deepEqual(
    knowsAboutTechs(p.techs, p.works, p.contributions.upstreams).map((tech) => tech.id),
    ['typescript', 'astro'],
  );
  p.works[0]!.data.stack.push('sway');
  assert.deepEqual(
    knowsAboutTechs(p.techs, p.works, p.contributions.upstreams).map((tech) => tech.id),
    ['typescript', 'astro', 'sway'],
  );
  p.works[0]!.data.stack.pop();
  p.contributions.upstreams[1]!.techs.push('sway');
  assert.deepEqual(
    knowsAboutTechs(p.techs, p.works, p.contributions.upstreams).map((tech) => tech.id),
    ['typescript', 'astro', 'sway'],
  );
});
