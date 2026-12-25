import { z } from 'astro/zod';
import { id, line } from './common.ts';
import { cvSchema } from './cv.ts';

// The French CV's text (ADR 0002, ADR 0004). Entries point at the shared data by id; dates, links, levels and
// counts stay there, so a strict object rejects them here. The file feeds only the CV, so inline Markdown is allowed.
export const frenchCvSchema = z.strictObject({
  headline: line(80),
  summary: line(300),
  education: z.record(
    id,
    z.strictObject({ credential: line(80), field: line(80).optional(), note: line(160).optional() }),
  ),
  experience: z.record(id, z.strictObject({ role: line(80), highlights: z.array(line(240)).max(3) })),
  // In print order. A {rules} token in a highlight is filled from the Work's Facts.
  projects: z
    .array(
      z.strictObject({
        work: id,
        summary: line(200),
        highlights: z.array(line(240)).max(3).default([]),
      }),
    )
    .min(1),
  skills: cvSchema.shape.skills,
  // The French name of every language in the profile, by its English name.
  languages: z.record(z.string(), line(30)),
  interests: z.array(z.strictObject({ label: line(30), details: line(160) })),
});
export type FrenchCv = z.infer<typeof frenchCvSchema>;
