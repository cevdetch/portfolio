import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { parse, stringify } from 'yaml';
import type { LoadedPortfolio } from '../data/portfolio.ts';
import { fullName } from '../data/profile.ts';
import { fillCvLine } from '../data/views.ts';
import { pdfPageCount } from '../gates/pdf.ts';
import { dates, projectName, skills, socialNetworks, type RenderCvDocument } from './model.ts';
import { runRenderCv } from './render.ts';

// RenderCV's French default capitalises months, and prints "présent" for an open end date.
const monthAbbreviations = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'] as const;
const monthNames = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'] as const;

const capitalised = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** One line grouped by level: "**Turc, kurde** langues maternelles · **Allemand** B1". */
function languagesLine(languages: LoadedPortfolio['profile']['languages'], names: Record<string, string>): string {
  const byLevel = new Map<string, string[]>();
  for (const { name, level } of languages) byLevel.set(level, [...byLevel.get(level) ?? [], names[name]!]);
  return [...byLevel].map(([level, group]) => {
    const native = group.length > 1 ? 'langues maternelles' : 'langue maternelle';
    return `**${capitalised(group.join(', '))}** ${level === 'native' ? native : level}`;
  }).join(' · ');
}

/**
 * The French CV without its private fields. It is never published: the build leaves it in .astro/cv/ for
 * bun run cv:private fr, which adds those fields and renders it. Validation checked every id and token.
 */
export function buildFrenchCv(data: LoadedPortfolio, photo?: string): RenderCvDocument {
  const { profile, facts, frenchCv: fr } = data;
  const works = new Map(data.works.map(work => [work.id, work]));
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
        formation: data.education.map(entry => {
          const text = fr.education[entry.id]!;
          return {
            institution: entry.institution, degree: text.credential, ...(text.field ? { area: text.field } : {}),
            start_date: entry.start, end_date: entry.end, highlights: text.note ? [text.note] : [],
          };
        }),
        'Expérience professionnelle': data.experience.map(entry => {
          const text = fr.experience[entry.id]!;
          return {
            company: entry.organisation, position: text.role, start_date: entry.start, end_date: entry.end ?? 'present',
            ...(entry.workplace === 'remote' ? { location: 'À distance' } : {}), highlights: text.highlights,
          };
        }),
        projets: fr.projects.map(project => {
          const work = works.get(project.work)!;
          return {
            name: projectName(work, facts), ...dates([work], facts), summary: project.summary,
            highlights: project.highlights.map(text => fillCvLine(text, facts.works[work.id]).text),
          };
        }),
        compétences: skills(fr.skills, data.techs),
        langues: [languagesLine(profile.languages, fr.languages)],
        "Centres d'intérêt": fr.interests,
      },
    },
    locale: { language: 'french', present: 'à ce jour', month_abbreviations: monthAbbreviations, month_names: monthNames },
    settings: { current_date: facts.refreshedAt.slice(0, 10), bold_keywords: [], pdf_title: `${fullName(profile)} - CV` },
  };
}

export type FrenchPrivateFields = Partial<Record<'name' | 'phone' | 'location' | 'educationLocation' | 'availability' | 'personal', string | undefined>>;

/** Availability closes the profile paragraph: a section of its own would cost the page. */
export function withPrivateFields(doc: RenderCvDocument, fields: FrenchPrivateFields) {
  const { profil = [], formation = [], ...sections } = doc.cv.sections;
  return {
    ...doc,
    cv: {
      ...doc.cv,
      ...(fields.name ? { name: fields.name } : {}),
      ...(fields.phone ? { phone: fields.phone } : {}),
      ...(fields.location ? { location: fields.location } : {}),
      sections: {
        profil: [[...profil, fields.availability].filter(Boolean).join(' ')],
        formation: formation.map((entry, index) => index === 0 && fields.educationLocation && typeof entry !== 'string'
          ? { ...entry, location: fields.educationLocation } : entry),
        ...sections,
        ...(fields.personal ? { 'Informations personnelles': [fields.personal] } : {}),
      },
    },
  };
}

// RenderCV's --design replaces the whole design, so a French design file would be a copy that drifts. French
// puts a non-breaking space before a colon and runs longer: 9.5pt holds the page where 10pt spills.
const frenchDesign = [
  '--design.templates.one_line_entry.main_column', '**LABEL\u{a0}:** DETAILS',
  '--design.typography.font_size.body', '9.5pt',
];

/** Renders the built model with the private fields into "folder"; returns the PDF's path and page count. */
export async function renderFrenchCv(model: string, fields: FrenchPrivateFields, folder: string): Promise<{ output: string; pages: number }> {
  const doc = parse(await readFile(model, 'utf8')) as RenderCvDocument;
  await mkdir(folder, { recursive: true });
  // RenderCV resolves the photo against the model's folder.
  if (doc.cv.photo) await copyFile(resolve(dirname(model), doc.cv.photo), resolve(folder, basename(doc.cv.photo)));
  const input = resolve(folder, 'cv-fr.yaml');
  const output = resolve(folder, 'cv-fr.pdf');
  await writeFile(input, stringify(withPrivateFields(doc, fields)));
  await runRenderCv(['render', input, '--design', resolve('cv/design.yaml'), '--output-folder', folder,
    '--typst-path', resolve(folder, 'cv-fr.typ'), '--pdf-path', output, '-nomd', '-nohtml', '-nopng', ...frenchDesign], folder);
  return { output, pages: pdfPageCount(await readFile(output)) };
}
