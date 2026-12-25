import type { Contribution } from '../facts/schema.ts';
import type { ContributionOverrides } from '../schemas/contributions.ts';

// label: what the pull touched; its own override, else the Upstream's label, else the repo id.
interface UpstreamPull extends Contribution {
  hidden: boolean;
  highlight: boolean;
  label: string;
  note?: string;
  order?: number;
}
interface UpstreamGroup {
  repo: string;
  url: string;
  pulls: UpstreamPull[];
  techs: string[];
  works: string[];
}
interface ContributionSpan {
  from: string;
  to: string;
  ongoing: boolean;
}

/** One line of the home page's "Recently shipped": a single pull, or a burst of them to one Upstream. */
export type ShippedPulls =
  | { kind: 'contribution'; at: string; repo: string; label: string; number: number; title: string; url: string }
  | { kind: 'pulls'; at: string; from: string; repo: string; label: string; count: number; url: string };

/** Everything the site and the CV say about the Contributions, joined once from the Snapshot and the Story's overrides. */
export interface Contributions {
  /** Every merged pull by Upstream, hidden ones included and flagged: /open-source/ lists them all. */
  groups: readonly UpstreamGroup[];
  /** The counts behind "N merged pull requests to M upstream repositories", and the span of exactly those pulls. */
  listed: { pulls: number; upstreams: number; span: ContributionSpan | undefined };
  /** The span without the hidden pulls, for the CV's heading. */
  shownSpan: ContributionSpan | undefined;
  /** The highlighted pulls across every Upstream, in their pinned order, never the Upstream group's own order. */
  highlights: readonly { group: UpstreamGroup; pull: UpstreamPull }[];
  /** Each Theme with its Upstreams' labels and links to the Handle's merged pulls there, never a count. */
  themes: readonly { lead: string; note?: string | undefined; upstreams: readonly { label: string; url: string }[] }[];
  /** The shown pulls that are no highlight, in bursts, newest first: a highlight has its own place, so it never repeats here. */
  shipped: readonly ShippedPulls[];
}

function upstreamGroups(contributions: readonly Contribution[], overrides: ContributionOverrides): UpstreamGroup[] {
  const config = new Map(overrides.upstreams.map((upstream) => [upstream.repo, upstream]));
  const groups = new Map<string, UpstreamGroup>();
  for (const contribution of contributions) {
    const upstream = config.get(contribution.upstream);
    const pull = upstream?.pulls[String(contribution.number)];
    const group = groups.get(contribution.upstream) ?? {
      repo: contribution.upstream,
      url: `https://github.com/${contribution.upstream}`,
      pulls: [],
      techs: upstream?.techs ?? [],
      works: upstream?.works ?? [],
    };
    group.pulls.push({
      ...contribution,
      hidden: pull?.hidden ?? false,
      highlight: pull?.highlight ?? false,
      label: pull?.label ?? upstream?.label ?? contribution.upstream,
      ...(pull?.note ? { note: pull.note } : {}),
      ...(pull?.order !== undefined ? { order: pull.order } : {}),
    });
    groups.set(contribution.upstream, group);
  }
  const rank = (group: UpstreamGroup) => config.get(group.repo)?.order ?? Number.MAX_SAFE_INTEGER;
  return [...groups.values()].sort(
    (a, b) => rank(a) - rank(b) || b.pulls.length - a.pulls.length || a.repo.localeCompare(b.repo),
  );
}

const pinned = (order: number | undefined) => order ?? Number.MAX_SAFE_INTEGER;
const ongoingDays = 90;

/**
 * The first and last merge. Ongoing ("present") while the last merge is under 90 days older than `now`, the
 * Snapshot's refresh time, so the offline build stays deterministic. Limitation: refreshedAt moves only when some
 * Fact changes, so after a quiet stretch "present" can outlast the 90 days. A separate checkedAt bumped on every run
 * would fix that, but the weekly refresh would then commit a Snapshot change every week with no Fact behind it; any
 * new merge, commit or release moves refreshedAt anyway.
 */
function spanOf(pulls: readonly UpstreamPull[], now: string): ContributionSpan | undefined {
  const dates = pulls.map((pull) => pull.mergedAt).sort();
  const from = dates[0];
  const to = dates.at(-1);
  if (!from || !to) return undefined;
  return { from, to, ongoing: Date.parse(now) - Date.parse(to) < ongoingDays * 86_400_000 };
}

/** The Handle's merged pull requests to one Upstream, on GitHub. */
function mergedPullsUrl(repo: string, handle: string, days?: { from: string; to: string }): string {
  const range = days ? ` merged:${days.from.slice(0, 10)}..${days.to.slice(0, 10)}` : '';
  return `https://github.com/${repo}/pulls?q=${encodeURIComponent(`is:pr is:merged author:${handle}${range}`).replaceAll('%20', '+')}`;
}

const burstDays = 7;

/**
 * Pulls to one Upstream under one label, merged within 7 days of each other, show as one line, dated by the newest
 * merge and linked to the Handle's merged pulls there on those days, so one burst of fixes cannot fill the list.
 */
function shippedPulls(groups: readonly UpstreamGroup[], handle: string): ShippedPulls[] {
  const lines = groups.flatMap((group) => {
    const pulls = group.pulls
      .filter((pull) => !pull.highlight && !pull.hidden)
      .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt));
    // Only pulls under one label count together, so a line never says a pull touched what it did not.
    const byLabel = new Map<string, UpstreamPull[]>();
    for (const pull of pulls) byLabel.set(pull.label, [...(byLabel.get(pull.label) ?? []), pull]);
    return [...byLabel].flatMap(([label, labelled]) => {
      // Newest first, a pull joins the current burst when it was merged within 7 days of the burst's oldest merge so far.
      const bursts: UpstreamPull[][] = [];
      for (const pull of labelled) {
        const burst = bursts.at(-1);
        const oldest = burst?.at(-1);
        if (burst && oldest && Date.parse(oldest.mergedAt) - Date.parse(pull.mergedAt) <= burstDays * 86_400_000)
          burst.push(pull);
        else bursts.push([pull]);
      }
      return bursts.map((burst): ShippedPulls => {
        const [newest] = burst as [UpstreamPull];
        if (burst.length === 1) {
          return {
            kind: 'contribution',
            at: newest.mergedAt,
            repo: group.repo,
            label,
            number: newest.number,
            title: newest.title,
            url: newest.url,
          };
        }
        // GitHub's search for the burst's merge days (UTC) lists exactly its pulls, unless another of the Upstream's
        // pulls merged on those days too, such as one under another label; then the link lists them all.
        const days = { from: burst.at(-1)!.mergedAt, to: newest.mergedAt };
        const inDays = (pull: UpstreamPull) =>
          pull.mergedAt.slice(0, 10) >= days.from.slice(0, 10) && pull.mergedAt.slice(0, 10) <= days.to.slice(0, 10);
        const exact = !group.pulls.some((pull) => !burst.includes(pull) && inDays(pull));
        return {
          kind: 'pulls',
          at: newest.mergedAt,
          from: days.from,
          repo: group.repo,
          label,
          count: burst.length,
          url: mergedPullsUrl(group.repo, handle, exact ? days : undefined),
        };
      });
    });
  });
  return lines.sort((a, b) => b.at.localeCompare(a.at));
}

/** `now` is the Snapshot's refresh time. */
export function buildContributions(
  contributions: readonly Contribution[],
  overrides: ContributionOverrides,
  handle: string,
  now: string,
): Contributions {
  const groups = upstreamGroups(contributions, overrides);
  const pulls = groups.flatMap((group) => group.pulls);
  const labels = new Map(overrides.upstreams.map((upstream) => [upstream.repo, upstream.label]));
  return {
    groups,
    listed: { pulls: pulls.length, upstreams: groups.length, span: spanOf(pulls, now) },
    shownSpan: spanOf(
      pulls.filter((pull) => !pull.hidden),
      now,
    ),
    highlights: groups
      .flatMap((group) => group.pulls.filter((pull) => pull.highlight && !pull.hidden).map((pull) => ({ group, pull })))
      .sort((a, b) => pinned(a.pull.order) - pinned(b.pull.order)),
    themes: overrides.themes.map((theme) => ({
      lead: theme.lead,
      note: theme.note,
      upstreams: theme.upstreams.map((repo) => ({
        label: labels.get(repo) ?? repo,
        url: mergedPullsUrl(repo, handle),
      })),
    })),
    shipped: shippedPulls(groups, handle),
  };
}

const discussionFloor = 3;

/** A Contribution highlight's quiet review signal, "13 comments in review", from three comments up. */
export function discussionLine(discussion: Contribution['discussion']): string | undefined {
  return discussion && discussion.comments >= discussionFloor ? `${discussion.comments} comments in review` : undefined;
}
