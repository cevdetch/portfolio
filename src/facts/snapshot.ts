import { publicRepo, type LighthouseFacts, type Snapshot, type WorkFacts } from './schema.ts';

type Payload = Pick<Snapshot, 'works' | 'contributions'>;

/** Sorted keys, two-space indent, trailing newline: one stable file, one reviewable diff. */
export function stableJson(value: unknown): string {
  return `${JSON.stringify(
    value,
    (_key, item: unknown) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
        : item,
    2,
  )}\n`;
}

function normalise(payload: Payload): Payload {
  return {
    works: Object.fromEntries(
      Object.entries(payload.works)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, facts]) => [
          id,
          {
            ...facts,
            packages: [...facts.packages].sort((a, b) =>
              `${a.registry}:${a.name}`.localeCompare(`${b.registry}:${b.name}`),
            ),
          },
        ]),
    ),
    contributions: [...payload.contributions].sort(
      (a, b) => b.mergedAt.localeCompare(a.mergedAt) || a.upstream.localeCompare(b.upstream) || a.number - b.number,
    ),
  };
}

export function mergeSnapshot(
  previous: Snapshot | undefined,
  next: Payload,
  now: Date,
): { snapshot: Snapshot; changed: boolean } {
  const payload = normalise(next);
  const changed = !previous || stableJson(normalise(previous)) !== stableJson(payload);
  const refreshedAt = changed || !previous ? now.toISOString() : previous.refreshedAt;
  return { changed, snapshot: { version: 1, refreshedAt, ...payload } };
}

export const lighthouseLabels: [keyof Omit<LighthouseFacts, 'measuredAt' | 'site'>, string][] = [
  ['performance', 'performance'],
  ['accessibility', 'accessibility'],
  ['bestPractices', 'best practices'],
  ['seo', 'SEO'],
];

function lighthouseLines(id: string, before: WorkFacts['lighthouse'], after: WorkFacts['lighthouse']): string[] {
  if (!after) return before ? [`${id}: Lighthouse scores removed`] : [];
  // Shown scores are always 100s, so on one site the only news is moving in or out of held.
  if (before && before.site === after.site && 'held' in before === 'held' in after) return [];
  const where = after.site ? ` on ${new URL(after.site).host}` : '';
  return [
    'held' in after
      ? `${id}: Lighthouse held${where}, under 100 with no earlier scores to show`
      : `${id}: Lighthouse measured${where}, 100 in all four categories`,
  ];
}

export function describeChanges(previous: Snapshot | undefined, next: Snapshot): string[] {
  if (!previous) return ['first Snapshot'];
  const lines: string[] = [];
  const ids = [...new Set([...Object.keys(previous.works), ...Object.keys(next.works)])].sort();
  for (const id of ids) {
    const before = previous.works[id];
    const after = next.works[id];
    if (!before) {
      lines.push(`${id}: Facts added`);
      continue;
    }
    if (!after) {
      lines.push(`${id}: Facts removed`);
      continue;
    }
    const emitted = lines.length;
    for (const pkg of after.packages) {
      const old = before.packages.find((item) => item.registry === pkg.registry && item.name === pkg.name);
      const from = old?.published ? old.version : 'unpublished';
      const to = pkg.published ? pkg.version : 'unpublished';
      if (from !== to) lines.push(`${id}: ${pkg.registry} ${pkg.name} ${from} → ${to}`);
    }
    const was = before.repo?.private;
    const is = after.repo?.private;
    if (was !== undefined && is !== undefined && was !== is) {
      // One line for the flip; the public side's licence, release and commits appearing or vanishing follow from it.
      lines.push(`${id}: source ${was ? 'private' : 'public'} → ${is ? 'private' : 'public'}`);
    } else {
      const from = publicRepo(before);
      const to = publicRepo(after);
      if (from?.license !== to?.license)
        lines.push(`${id}: licence ${from?.license ?? 'none'} → ${to?.license ?? 'none'}`);
      if (from?.latestRelease?.tag !== to?.latestRelease?.tag) {
        lines.push(`${id}: release ${from?.latestRelease?.tag ?? 'none'} → ${to?.latestRelease?.tag ?? 'none'}`);
      }
      if (from?.commitCount !== to?.commitCount)
        lines.push(`${id}: ${from?.commitCount ?? 0} → ${to?.commitCount ?? 0} commits`);
    }
    if (before.pkgbuilds?.join() !== after.pkgbuilds?.join())
      lines.push(`${id}: ${before.pkgbuilds?.length ?? 0} → ${after.pkgbuilds?.length ?? 0} PKGBUILDs`);
    if (before.rules?.total !== after.rules?.total || before.rules?.head !== after.rules?.head) {
      // A count that held still is named once, so the line shows only what moved.
      const [total, head] = [
        [before.rules?.total ?? 0, after.rules?.total ?? 0],
        [before.rules?.head ?? 0, after.rules?.head ?? 0],
      ] as const;
      const totalPart = total[0] === total[1] ? `${total[0]} rules` : `${total[0]} → ${total[1]} rules`;
      const headPart = head[0] === head[1] ? `still ${head[0]} for the head` : `${head[0]} → ${head[1]} for the head`;
      lines.push(`${id}: ${totalPart}, ${headPart}`);
    }
    if (before.icon?.sha256 !== after.icon?.sha256) lines.push(`${id}: icon ${after.icon ? 'changed' : 'removed'}`);
    lines.push(...lighthouseLines(id, before.lighthouse, after.lighthouse));
    // A change with no line of its own (lastCommit, a release date) still gets one.
    if (lines.length === emitted && stableJson(before) !== stableJson(after)) lines.push(`${id}: Facts updated`);
  }
  const workLines = lines.length;
  const had = new Set(previous.contributions.map((c) => c.url));
  const has = new Set(next.contributions.map((c) => c.url));
  for (const c of next.contributions) if (!had.has(c.url)) lines.push(`contribution: ${c.upstream}#${c.number} merged`);
  for (const c of previous.contributions)
    if (!has.has(c.url)) lines.push(`contribution: ${c.upstream}#${c.number} no longer listed`);
  const before = new Map(previous.contributions.map((c) => [c.url, c.discussion?.comments ?? 0]));
  for (const c of next.contributions) {
    const from = before.get(c.url) ?? 0;
    const to = c.discussion?.comments ?? 0;
    if (from !== to)
      lines.push(
        `contribution: ${c.upstream}#${c.number} discussion ${from} → ${to} ${to === 1 ? 'comment' : 'comments'}`,
      );
  }
  if (lines.length === workLines && stableJson(previous.contributions) !== stableJson(next.contributions))
    lines.push('contributions updated');
  return lines;
}
