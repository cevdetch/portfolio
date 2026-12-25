import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildContributions, discussionLine } from '../../src/data/contributions.ts';
import type { Portfolio } from '../../src/data/validate.ts';
import { fixturePortfolio, fixtureSnapshot } from '../helpers/portfolio-fixture.ts';

const build = (p: Portfolio, snapshot = fixtureSnapshot()) =>
  buildContributions(snapshot.contributions, p.contributions, p.profile.handle, snapshot.refreshedAt);

test('Upstreams: Story order first, then PR count, then name; hidden pulls stay listed, flagged', () => {
  const p = fixturePortfolio();
  const groups = build(p).groups;
  assert.deepEqual(
    groups.map((g) => [g.repo, g.pulls.length]),
    [
      ['withastro/astro', 2],
      ['sveltejs/svelte', 1],
    ],
  );
  assert.equal(groups[0]!.pulls.find((pull) => pull.number === 101)?.highlight, true);
  p.contributions.upstreams[0]!.pulls['102'] = { hidden: true, highlight: false };
  const flagged = build(p).groups;
  // /open-source/ lists every merged pull; hidden only keeps one off the home page.
  assert.deepEqual(
    flagged.map((g) => [g.repo, g.pulls.length]),
    [
      ['withastro/astro', 2],
      ['sveltejs/svelte', 1],
    ],
  );
  assert.deepEqual(
    flagged[0]!.pulls.map((pull) => [pull.number, pull.hidden]),
    [
      [102, true],
      [101, false],
    ],
  );
});

test('the listed counts take in every merged pull, hidden ones included, and each Upstream once', () => {
  const p = fixturePortfolio();
  assert.equal(build(p).listed.pulls, 3);
  assert.equal(build(p).listed.upstreams, 2);
  p.contributions.upstreams[1]!.pulls['7'] = { hidden: true, highlight: false };
  assert.equal(build(p).listed.pulls, 3);
  assert.equal(build(p).listed.upstreams, 2);
  assert.deepEqual(build(p, { ...fixtureSnapshot(), contributions: [] }).listed, {
    pulls: 0,
    upstreams: 0,
    span: undefined,
  });
});

test('the merge span runs from the first to the last merged pull, ongoing under 90 days after the refresh', () => {
  const p = fixturePortfolio();
  const at = (refreshedAt: string) => build(p, { ...fixtureSnapshot(), refreshedAt });
  assert.deepEqual(build(p).shownSpan, { from: '2026-06-24T12:35:44Z', to: '2026-07-01T08:22:12Z', ongoing: false });
  assert.equal(at('2026-09-28T08:22:12Z').shownSpan?.ongoing, true);
  assert.equal(at('2026-09-29T08:22:12Z').shownSpan?.ongoing, false);
  p.contributions.upstreams[0]!.pulls['101'] = { hidden: true, highlight: false };
  assert.equal(build(p).shownSpan?.from, '2026-06-30T10:00:00Z');
  // /open-source/ dates the same pulls it lists and counts, hidden ones included.
  assert.equal(build(p).listed.span?.from, '2026-06-24T12:35:44Z');
});

test("Contribution highlights follow their own pinned order, never the Upstream group's order", () => {
  const p = fixturePortfolio();
  p.contributions.upstreams[0]!.pulls['101'] = { hidden: false, highlight: true, order: 2 };
  p.contributions.upstreams.push({
    repo: 'sveltejs/svelte',
    order: undefined,
    techs: [],
    works: [],
    pulls: { '7': { hidden: false, highlight: true, order: 1 } },
  });
  // withastro/astro (Story order 1) would sort first by group order; the pinned highlight order puts svelte first instead.
  assert.deepEqual(
    build(p).highlights.map((h) => [h.group.repo, h.pull.number]),
    [
      ['sveltejs/svelte', 7],
      ['withastro/astro', 101],
    ],
  );
});

test("a Theme names each Upstream by its label, else its repo id, and links to the Handle's merged pulls there", () => {
  const p = fixturePortfolio();
  p.contributions.upstreams.pop();
  assert.deepEqual(build(p).themes, [
    {
      lead: 'HTML-head fixes merged into',
      note: 'including a sitemap_index fix in Astro',
      upstreams: [
        { label: 'Astro', url: 'https://github.com/withastro/astro/pulls?q=is%3Apr+is%3Amerged+author%3Acevdetch' },
        {
          label: 'sveltejs/svelte',
          url: 'https://github.com/sveltejs/svelte/pulls?q=is%3Apr+is%3Amerged+author%3Acevdetch',
        },
      ],
    },
  ]);
});

test('a highlight cites its review discussion only from three comments up', () => {
  assert.equal(discussionLine({ comments: 13 }), '13 comments in review');
  assert.equal(discussionLine({ comments: 3 }), '3 comments in review');
  assert.equal(discussionLine({ comments: 2 }), undefined);
  assert.equal(discussionLine(undefined), undefined);
});

test('Recently shipped collapses pulls to one Upstream merged within 7 days of each other, dated by the newest', () => {
  const p = fixturePortfolio();
  const snapshot = fixtureSnapshot();
  const pull = (number: number, mergedAt: string) => ({
    upstream: 'withastro/astro',
    number,
    title: `Fix ${number}`,
    url: `https://github.com/withastro/astro/pull/${number}`,
    mergedAt,
  });
  // astro#102 (1 July) chains to #103 (25 June) and #104 (19 June); #105 (11 June) is 8 days older and stands alone.
  snapshot.contributions.push(
    pull(103, '2026-06-25T09:00:00Z'),
    pull(104, '2026-06-19T09:00:00Z'),
    pull(105, '2026-06-11T08:00:00Z'),
  );
  const shipped = build(p, snapshot).shipped;
  assert.deepEqual(shipped, [
    {
      kind: 'pulls',
      at: '2026-07-01T08:22:12Z',
      from: '2026-06-19T09:00:00Z',
      repo: 'withastro/astro',
      label: 'Astro',
      count: 3,
      url: 'https://github.com/withastro/astro/pulls?q=is%3Apr+is%3Amerged+author%3Acevdetch',
    },
    {
      kind: 'contribution',
      at: '2026-06-30T10:00:00Z',
      repo: 'sveltejs/svelte',
      label: 'Svelte',
      number: 7,
      title: 'Fix a typo',
      url: 'https://github.com/sveltejs/svelte/pull/7',
    },
    {
      kind: 'contribution',
      at: '2026-06-11T08:00:00Z',
      repo: 'withastro/astro',
      label: 'Astro',
      number: 105,
      title: 'Fix 105',
      url: 'https://github.com/withastro/astro/pull/105',
    },
  ]);
});

test('a pull labelled by what it touched shows under its own label, and only pulls sharing a label collapse', () => {
  const p = fixturePortfolio();
  const snapshot = fixtureSnapshot();
  const pull = (number: number, mergedAt: string) => ({
    upstream: 'withastro/astro',
    number,
    title: `Fix ${number}`,
    url: `https://github.com/withastro/astro/pull/${number}`,
    mergedAt,
  });
  // #103 falls inside the burst of #102 and #104 by date, but touched only test fixtures.
  snapshot.contributions.push(pull(103, '2026-06-28T09:00:00Z'), pull(104, '2026-06-26T09:00:00Z'));
  p.contributions.upstreams[0]!.pulls['103'] = { hidden: false, highlight: false, label: 'Astro test fixtures' };
  const shipped = build(p, snapshot).shipped.flatMap((item) =>
    item.repo !== 'withastro/astro' ? [] : [[item.kind, item.label, item.kind === 'pulls' ? item.count : item.number]],
  );
  assert.deepEqual(shipped, [
    ['pulls', 'Astro', 2],
    ['contribution', 'Astro test fixtures', 103],
  ]);
  const groups = build(p, snapshot).groups;
  assert.deepEqual(
    groups[0]!.pulls.map((item) => [item.number, item.label]),
    [
      [102, 'Astro'],
      [101, 'Astro'],
      [103, 'Astro test fixtures'],
      [104, 'Astro'],
    ],
  );
});

test("a burst links to GitHub's search for its merge days, unless another pull merged on those days", () => {
  const p = fixturePortfolio();
  const snapshot = fixtureSnapshot();
  const pull = (number: number, mergedAt: string) => ({
    upstream: 'withastro/astro',
    number,
    title: `Fix ${number}`,
    url: `https://github.com/withastro/astro/pull/${number}`,
    mergedAt,
  });
  // Without the highlighted #101 (24 June), only the burst's own pulls merged between 19 June and 1 July.
  snapshot.contributions = snapshot.contributions.filter((item) => item.number !== 101);
  snapshot.contributions.push(pull(103, '2026-06-25T09:00:00Z'), pull(104, '2026-06-19T23:30:00Z'));
  const burstUrl = () => build(p, snapshot).shipped.flatMap((item) => (item.kind === 'pulls' ? [item.url] : []));
  assert.deepEqual(burstUrl(), [
    'https://github.com/withastro/astro/pulls?q=is%3Apr+is%3Amerged+author%3Acevdetch+merged%3A2026-06-19..2026-07-01',
  ]);
  // A pull under another label merged inside the range would show in the search, so the link drops the dates.
  snapshot.contributions.push(pull(105, '2026-06-22T09:00:00Z'));
  p.contributions.upstreams[0]!.pulls['105'] = { hidden: false, highlight: false, label: 'Astro test fixtures' };
  assert.deepEqual(burstUrl(), ['https://github.com/withastro/astro/pulls?q=is%3Apr+is%3Amerged+author%3Acevdetch']);
});

test('Contribution highlights skip hidden pulls', () => {
  const p = fixturePortfolio();
  p.contributions.upstreams[0]!.pulls['101'] = { hidden: true, highlight: true };
  assert.deepEqual(build(p).highlights, []);
});

test('Recently shipped excludes highlighted pulls, so the same PR never shows twice on home', () => {
  const p = fixturePortfolio();
  const snapshot = fixtureSnapshot();
  // The fixture marks astro#101 as a highlight; it must never also appear in Recently shipped.
  const shipped = build(p, snapshot).shipped;
  assert.ok(!shipped.some((item) => item.kind === 'contribution' && item.number === 101));
  assert.deepEqual(
    shipped.flatMap((item) => (item.kind === 'contribution' ? [item.number] : [])),
    [102, 7],
  );
});
