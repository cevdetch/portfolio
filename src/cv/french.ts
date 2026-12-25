import { fullName } from '../data/profile.ts';
import type { LoadedPortfolio } from '../data/resolve.ts';
import { fillCvLine } from '../data/views.ts';
import { dates, projectName, skills, socialNetworks, type RenderCvDocument } from './model.ts';

// RenderCV's French default capitalises months, and prints "présent" for an open end date.
const monthAbbreviations = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;
const monthNames = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

const capitalised = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** One line grouped by level: "**Turc, kurde** langues maternelles · **Allemand** B1". */
function languagesLine(languages: LoadedPortfolio['profile']['languages'], names: Record<string, string>): string {
  const byLevel = new Map<string, string[]>();
  for (const { name, level } of languages) byLevel.set(level, [...(byLevel.get(level) ?? []), names[name]!]);
  return [...byLevel]
    .map(([level, group]) => {
      const native = group.length > 1 ? 'langues maternelles' : 'langue maternelle';
      return `**${capitalised(group.join(', '))}** ${level === 'native' ? native : level}`;
    })
    .join(' · ');
}

/**
 * The French CV without its private fields. It is never published: the build leaves it in .astro/cv/ for
 * bun run cv:private fr, which adds those fields and renders it. Validation checked every id and token.
 */
export function buildFrenchCv(data: LoadedPortfolio, photo?: string): RenderCvDocument {
  const { profile, facts, frenchCv: fr } = data;
  return {
    cv: {
      name: fullName(profile),
      ...(photo ? { photo } : {}),
      headline: fr.headline,
      location: 'Suisse',
      website: profile.website,
      email: profile.email,
      social_networks: socialNetworks(profile.socials),
      sections: {
        profil: [fr.summary],
        formation: data.education.map((entry) => {
          const text = fr.education[entry.id]!;
          return {
            institution: entry.institution,
            degree: text.credential,
            ...(text.field ? { area: text.field } : {}),
            start_date: entry.start,
            end_date: entry.end,
            highlights: text.note ? [text.note] : [],
          };
        }),
        'Expérience professionnelle': data.experience.map((entry) => {
          const text = fr.experience[entry.id]!;
          return {
            company: entry.organisation,
            position: text.role,
            start_date: entry.start,
            end_date: entry.end ?? 'present',
            ...(entry.workplace === 'remote' ? { location: 'À distance' } : {}),
            highlights: text.highlights,
          };
        }),
        projets: fr.projects.map((project) => {
          const work = data.work(project.work);
          return {
            name: projectName(work),
            ...dates([work]),
            summary: project.summary,
            highlights: project.highlights.map((text) => fillCvLine(text, facts.works[work.id]).text),
          };
        }),
        compétences: skills(fr.skills, data.tech),
        langues: [languagesLine(profile.languages, fr.languages)],
        "Centres d'intérêt": fr.interests,
      },
    },
    locale: {
      language: 'french',
      present: 'à ce jour',
      month_abbreviations: monthAbbreviations,
      month_names: monthNames,
    },
    settings: {
      current_date: facts.refreshedAt.slice(0, 10),
      bold_keywords: [],
      pdf_title: `${fullName(profile)} - CV`,
    },
  };
}
