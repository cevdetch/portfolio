import type { APIRoute } from 'astro';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { stringify } from 'yaml';
import { buildFrenchCv } from '../cv/french.ts';
import { buildCv } from '../cv/model.ts';
import { placePhoto, renderCvPdf } from '../cv/render.ts';
import { cvPortraitPath } from '../data/portrait.ts';
import { loadPortfolio } from '../data/portfolio.ts';

// The build also leaves cv.yaml and cv.fr.yaml in .astro/cv/, the models bun run cv:private renders with private
// fields. The French CV is never published.
export const GET: APIRoute = async () => {
  const workDir = resolve('.astro/cv');
  const photo = await placePhoto(resolve(cvPortraitPath), workDir);
  const data = await loadPortfolio();
  const pdf = await renderCvPdf(buildCv(data, photo), {
    workDir, design: resolve('cv/design.yaml'), output: resolve(workDir, 'cv.pdf'),
  });
  await writeFile(resolve(workDir, 'cv.fr.yaml'), stringify(buildFrenchCv(data, photo)));
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf' } });
};
