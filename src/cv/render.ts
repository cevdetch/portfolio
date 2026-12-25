import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { stringify } from 'yaml';
import { pdfPageCount } from '../gates/pdf.ts';
import type { RenderCvDocument } from './model.ts';

// The Typst packages RenderCV's template imports, vendored so a render never downloads.
export const typstPackages = resolve('cv/typst-packages');

// Typst looks for packages it would download in $XDG_CACHE_HOME/typst/packages, so each
// render gets a throwaway cache whose packages directory is the vendored copy.
export async function runRenderCv(
  args: readonly string[],
  cwd: string,
  command = 'rendercv',
  packages = typstPackages,
): Promise<void> {
  const cache = await mkdtemp(join(tmpdir(), 'portfolio-typst-'));
  try {
    await mkdir(join(cache, 'typst'));
    await symlink(packages, join(cache, 'typst', 'packages'), 'dir');
    await spawnRenderCv(args, cwd, command, { ...process.env, XDG_CACHE_HOME: cache });
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
}

function spawnRenderCv(args: readonly string[], cwd: string, command: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((done, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (chunk) => {
      log += chunk;
    });
    child.stderr.on('data', (chunk) => {
      log += chunk;
    });
    child.once('error', (error) =>
      reject(
        (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? new Error('rendercv not found; run pip install -r requirements.txt')
          : error,
      ),
    );
    child.once('close', (code) => (code === 0 ? done() : reject(new Error(`rendercv exited with ${code}:\n${log}`))));
  });
}

/**
 * RenderCV resolves `cv.photo` against the model's folder, so the portrait is copied next to it. Returns the file
 * name to put in the model, or undefined when there is no portrait, and the CV prints without one.
 */
export async function placePhoto(source: string, workDir: string): Promise<string | undefined> {
  await mkdir(workDir, { recursive: true });
  try {
    await copyFile(source, join(workDir, basename(source)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  return basename(source);
}

// RenderCV's --design replaces the whole design, so a French design file would be a copy that drifts. French
// puts a non-breaking space before a colon and runs longer: 9.5pt holds the page where 10pt spills.
const designOverrides: Record<RenderCvDocument['locale']['language'], readonly string[]> = {
  english: [],
  french: [
    '--design.templates.one_line_entry.main_column',
    '**LABEL\u{a0}:** DETAILS',
    '--design.typography.font_size.body',
    '9.5pt',
  ],
};

/**
 * Renders a CV as <name>.pdf in "folder" and returns the PDF's path. Every CV is held to one page: a longer one
 * throws, and leaves its PDF there to show what spilled. Every file of the render, the model and the Typst source
 * included, stays in "folder", because a full CV's model holds private fields.
 */
export async function renderCv(
  doc: RenderCvDocument,
  folder: string,
  name: string,
  run: typeof runRenderCv = runRenderCv,
): Promise<string> {
  await mkdir(folder, { recursive: true });
  // RenderCV runs inside the folder, so every path it gets is absolute.
  const at = (extension: string) => resolve(folder, `${name}.${extension}`);
  await writeFile(at('yaml'), stringify(doc));
  await run(
    [
      'render',
      at('yaml'),
      '--design',
      resolve('cv/design.yaml'),
      '--output-folder',
      folder,
      '--typst-path',
      at('typ'),
      '--pdf-path',
      at('pdf'),
      '-nomd',
      '-nohtml',
      '-nopng',
      ...designOverrides[doc.locale.language],
    ],
    folder,
  );
  const pages = pdfPageCount(await readFile(at('pdf')));
  if (pages !== 1)
    throw new Error(`The CV has ${pages} pages and must fit on one; shorten its text. Draft: ${at('pdf')}`);
  return at('pdf');
}
