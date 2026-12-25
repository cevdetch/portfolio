import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parse } from 'yaml';
import type { RenderCvDocument } from './model.ts';
import { placePhoto, renderCv } from './render.ts';

export type Env = Readonly<Record<string, string | undefined>>;
type Language = RenderCvDocument['locale']['language'];
type FullCv = RenderCvDocument & { cv: { phone?: string } };

/** What a full CV adds to its built model. ADR 0007 keeps these out of the repository and off the site. */
interface PrivateFields {
  name?: string | undefined;
  phone?: string | undefined;
  location?: string | undefined;
  educationLocation?: string | undefined;
  availability?: string | undefined;
  personal?: string | undefined;
}

// The section each language's model keeps Education in, and the name its PDF gets.
const layouts: Record<Language, { education: string; file: string }> = {
  english: { education: 'education', file: 'cv-full' },
  french: { education: 'formation', file: 'cv-fr' },
};

/** Availability and the personal line are for the French CV only. */
function privateFields(env: Env, language: Language): PrivateFields {
  const field = (key: string) => env[key]?.trim() || undefined;
  const phone = field('CV_PHONE');
  if (phone && !/^\+[1-9]\d{6,14}$/.test(phone)) throw new Error('CV_PHONE must be E.164, e.g. +41791234567.');
  const shared = {
    name: field('CV_NAME'),
    phone,
    location: field('CV_LOCATION'),
    educationLocation: field('CV_EDUCATION_LOCATION'),
  };
  return language === 'english'
    ? shared
    : {
        ...shared,
        location: field('CV_FR_LOCATION') ?? shared.location,
        availability: field('CV_FR_AVAILABILITY'),
        personal: field('CV_FR_PERSONAL'),
      };
}

/** The built model with the private fields that are set; without any, the model as it was. */
export function withPrivateFields(doc: RenderCvDocument, env: Env): FullCv {
  const language = doc.locale.language;
  const { name, phone, location, educationLocation, availability, personal } = privateFields(env, language);
  const layout = layouts[language];
  const sections = { ...doc.cv.sections };
  if (educationLocation) {
    sections[layout.education] = (sections[layout.education] ?? []).map((entry, index) =>
      index === 0 && typeof entry !== 'string' ? { ...entry, location: educationLocation } : entry,
    );
  }
  // Availability closes the summary paragraph: a section of its own would cost the page.
  if (availability)
    sections['profil'] = [
      [...(sections['profil'] ?? []).filter((line) => typeof line === 'string'), availability].join(' '),
    ];
  if (personal) sections['Informations personnelles'] = [personal];
  return {
    ...doc,
    cv: {
      ...doc.cv,
      ...(name ? { name } : {}),
      ...(phone ? { phone } : {}),
      ...(location ? { location } : {}),
      sections,
    },
  };
}

/** Renders a model the build left in .astro/cv/ with the private fields into "folder"; returns the PDF's path. */
export async function renderFullCv(
  model: string,
  env: Env,
  folder: string,
  render: (doc: FullCv, folder: string, name: string) => Promise<string> = renderCv,
): Promise<string> {
  const doc = parse(await readFile(model, 'utf8')) as RenderCvDocument;
  const full = withPrivateFields(doc, env);
  if (doc.cv.photo) await placePhoto(resolve(dirname(model), doc.cv.photo), folder);
  return render(full, folder, layouts[doc.locale.language].file);
}
