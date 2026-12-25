import { z } from 'astro/zod';
import { httpsUrl, isoDateTime } from '../schemas/common.ts';

const registry = z.enum(['npm', 'aur']);

const publicRepoFactsSchema = z.strictObject({
  private: z.literal(false),
  license: z.string().nullable(),
  firstCommit: isoDateTime,
  lastCommit: isoDateTime,
  commitCount: z.number().int().positive(),
  latestRelease: z.strictObject({ tag: z.string(), publishedAt: isoDateTime }).nullable(),
});

// A private repository yields one Fact, that its source is private: no link, dates or counts.
const repoFactsSchema = z.discriminatedUnion('private', [
  publicRepoFactsSchema,
  z.strictObject({ private: z.literal(true) }),
]);

const packageFactsSchema = z.discriminatedUnion('published', [
  z.strictObject({ registry, name: z.string(), published: z.literal(false) }),
  z.strictObject({
    registry,
    name: z.string(),
    published: z.literal(true),
    version: z.string(),
    releasedAt: isoDateTime,
    url: httpsUrl,
  }),
]);

// Five mobile PageSpeed Insights runs on the Work's site: performance from the best run, the other categories from
// the median (see combineRuns). A Snapshot holds 100 in all four or no scores at all. measuredAt is the best run's
// fetch time, kept from the last refresh while the four scores stay the same. site is the URL measured, so scores
// never carry over to a Work whose site has moved; scores recorded before it have none.
const lighthouseFactsSchema = z.strictObject({
  performance: z.literal(100),
  accessibility: z.literal(100),
  bestPractices: z.literal(100),
  seo: z.literal(100),
  measuredAt: isoDateTime,
  site: httpsUrl.optional(),
});

// Held: the site measured under 100 and has no earlier 100s to keep, so its pages show no scores. Recorded, so the
// build can tell a held site from one no refresh has measured.
const heldLighthouseSchema = z.strictObject({ held: z.literal(true), site: httpsUrl });

const workFactsSchema = z.strictObject({
  repo: repoFactsSchema.optional(),
  packages: z.array(packageFactsSchema),
  pkgbuilds: z.array(z.string()).optional(),
  // The rule catalogue at the latest release: every rule file, and those scoped to the head.
  rules: z.strictObject({ total: z.number().int().positive(), head: z.number().int().nonnegative() }).optional(),
  // null: the site serves no /icon.svg, so the Work gets a monogram.
  icon: z
    .strictObject({ file: z.string().regex(/^icons\/[a-z0-9-]+\.svg$/), sha256: z.string().regex(/^[0-9a-f]{64}$/) })
    .nullable()
    .optional(),
  lighthouse: z.union([lighthouseFactsSchema, heldLighthouseSchema]).optional(),
});

const contributionSchema = z.strictObject({
  upstream: z.string().regex(/^[^/\s]+\/[^/\s]+$/),
  number: z.number().int().positive(),
  title: z.string(),
  url: httpsUrl,
  mergedAt: isoDateTime,
  // Highlighted pulls only: comments by people other than the author before the merge, bots excluded (see countDiscussion).
  discussion: z.strictObject({ comments: z.number().int().nonnegative() }).optional(),
});

export const snapshotSchema = z.strictObject({
  version: z.literal(1),
  refreshedAt: isoDateTime,
  works: z.record(z.string(), workFactsSchema),
  contributions: z.array(contributionSchema),
});

export type Snapshot = z.infer<typeof snapshotSchema>;
export type WorkFacts = z.infer<typeof workFactsSchema>;
export type RepoFacts = z.infer<typeof repoFactsSchema>;
export type PublicRepoFacts = z.infer<typeof publicRepoFactsSchema>;
export type LighthouseFacts = z.infer<typeof lighthouseFactsSchema>;
export type PackageFacts = z.infer<typeof packageFactsSchema>;
export type Contribution = z.infer<typeof contributionSchema>;

/** The repository Facts when the repository is public; undefined when it is private or absent. */
export function publicRepo(facts: WorkFacts | undefined): PublicRepoFacts | undefined {
  return facts?.repo && !facts.repo.private ? facts.repo : undefined;
}

/** The Lighthouse scores to show; undefined when the site is held or was never measured. */
export function shownLighthouse(facts: WorkFacts | undefined): LighthouseFacts | undefined {
  const lighthouse = facts?.lighthouse;
  return lighthouse && !('held' in lighthouse) ? lighthouse : undefined;
}
