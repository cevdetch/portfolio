import { z } from 'astro/zod';
import { httpsUrl, id, line } from './common.ts';

const timeZone = z.string().refine((zone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}, 'Use an IANA time zone.');

// Employment leads wherever the kinds of work are listed, so the data order is the page order.
const kindsOfWork = ['employment', 'contract', 'freelance'] as const;

const availability = z.strictObject({
  capacity: z.enum(['part-time', 'full-time']),
  timeZone,
  openTo: z
    .array(z.enum(kindsOfWork))
    .min(1)
    .refine(
      (kinds) =>
        kinds.every((kind, index) => index === 0 || kindsOfWork.indexOf(kind) > kindsOfWork.indexOf(kinds[index - 1]!)),
      'List each kind of work once, employment first, then contract, then freelance.',
    ),
  // Employment includes internships; /hire/ says so beside the roles.
  internships: z.boolean().default(false),
  workplace: z.array(z.enum(['remote', 'local'])).min(1),
  // Privacy: a weekly capacity only, never the days or hours of a schedule.
  hoursPerWeek: z.number().int().positive().optional(),
});
export type Availability = z.infer<typeof availability>;

export const profileSchema = z.strictObject({
  // Privacy: the full name is published; the city, phone and street stay private.
  name: z.literal('Cevdet'),
  familyName: z.literal('Haran'),
  handle: z.literal('cevdetch'),
  jobTitle: line(60),
  // The line under the name on the CV and the site, e.g. "Web performance · Developer tooling · Open source".
  specialisation: line(70),
  // Privacy: the country only, never the city.
  country: line(40),
  // The home page's search and link-preview description. It stands alone there, so it names who and where.
  headline: line(165),
  // `{graduationYear}` is filled from the expected Education entry (see fillBio), so no date is typed.
  bio: line(400),
  // /about/'s own story, in place of the bio the home page and the CV already show. Story, linted.
  about: z.array(line(400)).min(2).max(4).optional(),
  // The opening lines of the pages that are otherwise lists, saying what each list holds. Story, linted.
  introductions: z.strictObject({ work: line(320), skills: line(320), uses: line(320) }),
  // The proof line under the pitch on the home page: creations plus upstream fixes, named exactly.
  proof: line(170),
  // The Works proof names by title, so the home page can link each one; validated against that title.
  proofWorks: z.array(id).min(1),
  // The home page's numbers strip: each pin resolves to one of the named Work's Metrics, never a copied value.
  homeMetrics: z.array(z.strictObject({ work: id, label: line(60) })).min(1),
  email: z.email(),
  website: z.literal('https://cevdet.ch/'),
  contactSubject: line(80),
  // The Work that hosts Writing (One).
  writing: id,
  socials: z.array(z.strictObject({ network: z.enum(['github', 'linkedin', 'npm']), url: httpsUrl })).min(1),
  availability,
  // How a project runs, in three steps for /hire/. Story, linted.
  process: z.array(z.strictObject({ title: line(60), detail: line(200) })).length(3),
  services: z
    .array(
      z.strictObject({
        id,
        name: line(60),
        summary: line(200),
        evidence: z.array(id).default([]),
      }),
    )
    .min(1),
  languages: z
    .array(
      z.strictObject({
        name: line(30),
        level: z.enum(['native', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1']),
      }),
    )
    .min(1),
  interests: z
    .array(
      z.strictObject({
        label: line(30),
        details: line(120),
        // The CV prints only the interests marked true; /about/ prints them all.
        cv: z.boolean(),
        // A Work whose site the details name, so the CV can link it.
        work: id.optional(),
      }),
    )
    .default([]),
});
export type Profile = z.infer<typeof profileSchema>;
