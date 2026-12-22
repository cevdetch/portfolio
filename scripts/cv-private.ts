import { access, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { renderFrenchCv, type FrenchPrivateFields } from '../src/cv/french.ts';
import { runRenderCv } from '../src/cv/render.ts';

type Env = Record<string, string | undefined>;

function privatePhone(env: Env): string | undefined {
  const phone = env['CV_PHONE']?.trim();
  if (phone && !/^\+[1-9]\d{6,14}$/.test(phone)) throw new Error('CV_PHONE must be E.164, e.g. +41791234567.');
  return phone;
}

export function privateOverrides(env: Env): string[] {
  privatePhone(env);
  const fields: [string, string][] = [
    ['--cv.name', 'CV_NAME'], ['--cv.phone', 'CV_PHONE'], ['--cv.location', 'CV_LOCATION'],
    ['--cv.sections.education.0.location', 'CV_EDUCATION_LOCATION'],
  ];
  return fields.flatMap(([flag, key]) => {
    const value = env[key]?.trim();
    return value ? [flag, value] : [];
  });
}

export function frenchPrivateFields(env: Env): FrenchPrivateFields {
  const field = (key: string) => env[key]?.trim() || undefined;
  return {
    name: field('CV_NAME'), phone: privatePhone(env), location: field('CV_FR_LOCATION') ?? field('CV_LOCATION'),
    educationLocation: field('CV_EDUCATION_LOCATION'), availability: field('CV_FR_AVAILABILITY'), personal: field('CV_FR_PERSONAL'),
  };
}

async function renderEnglish(model: string, env: Env, folder: string): Promise<string> {
  const overrides = privateOverrides(env);
  await mkdir(folder, { recursive: true });
  const output = resolve(folder, 'cv-full.pdf');
  await runRenderCv(['render', model, '--design', resolve('cv/design.yaml'), '--output-folder', folder,
    '--typst-path', resolve(folder, 'cv-full.typ'), '--pdf-path', output, '-nomd', '-nohtml', '-nopng', ...overrides], resolve('.astro/cv'));
  return output;
}

async function renderFrench(model: string, env: Env, folder: string): Promise<string> {
  const { output, pages } = await renderFrenchCv(model, frenchPrivateFields(env), folder);
  if (pages !== 1) throw new Error(`The French CV has ${pages} pages and must fit on one; shorten src/content/cv.fr.yaml. Draft: ${output}`);
  return output;
}

// Usage: bun run cv:private [fr] [env file]
if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const french = args[0] === 'fr';
    if (french) args.shift();
    const model = resolve(french ? '.astro/cv/cv.fr.yaml' : '.astro/cv/cv.yaml');
    await access(model).catch(() => { throw new Error('No CV model; run bun run build first.'); });
    const env = parseEnv(await readFile(resolve(args[0] ?? 'cv.private.env'), 'utf8'));
    // Every output, the Typst source included, stays in the gitignored private/ folder.
    const output = await (french ? renderFrench : renderEnglish)(model, env, resolve('private'));
    console.log(`${french ? 'French' : 'Full'} CV written to ${output}; it is gitignored and never published.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
