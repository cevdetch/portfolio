import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { portraitOutputs } from '../data/portrait.ts';
import type { BuildReceipt } from '../integrations/receipt.ts';
import { hrefs, jsonLdBlocks, metaContents, visibleText } from './html.ts';
import { checkJsonLd } from './jsonld.ts';
import { pdfPageCount } from './pdf.ts';
import { checkPortrait } from './portrait.ts';
import { findDenylistTerms, findPrivacyViolations, isScannedTextFile, splitCommitLog } from './privacy.ts';

export interface PortfolioReport {
  errors: string[];
  /** What the gate covered, for the line a passing run prints. */
  scanned: { pages: number; files: number; tracked: number; commits: number };
}

// Generated files outside the output directory that hold public data: both CV models and the Snapshot. The PDF's
// text is compressed, so the model it is rendered from stands for it.
const generated = ['.astro/cv/cv.yaml', '.astro/cv/cv.fr.yaml', 'src/facts/snapshot.json'];

async function textFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && /\.(?:html|xml|txt|json|webmanifest)$/.test(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`);
}

type Git = (...args: string[]) => Promise<string>;
const gitIn =
  (root: URL): Git =>
  async (...args) =>
    (await promisify(execFile)('git', args, { cwd: fileURLToPath(root), maxBuffer: 64 * 1024 * 1024 })).stdout;

// The branch's own commits; the whole history when the template's root commit is absent.
async function commitMessages(git: Git) {
  const base = 'c2e3c1c';
  const known = await git('cat-file', '-e', `${base}^{commit}`).then(
    () => true,
    () => false,
  );
  return splitCommitLog(await git('log', '-z', '--format=%h%n%B', ...(known ? [`${base}..HEAD`] : [])));
}

// Tracked files and commit messages get the deny list only: the tests hold phone and IP fixtures on purpose.
async function denylistHits(
  root: URL,
  git: Git,
  terms: readonly string[],
): Promise<{ hits: string[]; files: number; commits: number }> {
  if (terms.length === 0) return { hits: [], files: 0, commits: 0 };
  const hits: string[] = [];
  const tracked = (await git('ls-files', '-z')).split('\0').filter((path) => path && isScannedTextFile(path));
  for (const path of tracked) {
    const text = await readFile(new URL(encodeURI(path), root), 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    hits.push(...findDenylistTerms(text, terms).map((hit) => `${path}: privacy: ${hit}`));
  }
  const commits = await commitMessages(git);
  for (const { commit, message } of commits) {
    hits.push(...findDenylistTerms(message, terms).map((hit) => `commit ${commit} message: privacy: ${hit}`));
  }
  return { commits: commits.length, files: tracked.length, hits };
}

/**
 * Everything the built portfolio must satisfy before it is published, read from the project at `root` and the build
 * `receipt` describes: the brand colour, a one-page CV, JSON-LD that matches its page, the contact link, portraits
 * without metadata, and ADR 0007's privacy boundary over the output, the generated models, every tracked file and
 * every commit message. Returns every problem found instead of stopping at the first.
 */
export async function verifyPortfolio(
  root: URL,
  receipt: BuildReceipt,
  terms: readonly string[],
): Promise<PortfolioReport> {
  const git = gitIn(root);
  const errors: string[] = [];
  const brand = JSON.parse(await readFile(new URL('src/brand.json', root), 'utf8')) as {
    themeColor: string;
    primary: { hex: string };
  };
  const profile = await readFile(new URL('src/content/profile.yaml', root), 'utf8');
  const email = /^email:\s*(\S+)/m.exec(profile)?.[1];
  if (brand.themeColor !== brand.primary.hex) errors.push('brand.json themeColor differs from the palette primary');
  // The public CV is one page by design; RenderCV happily spills onto a second.
  const cvPages = pdfPageCount(await readFile(new URL('cv.pdf', receipt.outDir)));
  if (cvPages !== 1) errors.push(`cv.pdf: ${cvPages} pages; the CV must fit on one`);
  for (const page of receipt.pages) {
    if (!page.owned) continue;
    const html = await readFile(new URL(page.file), 'utf8');
    const where = new URL(page.url).pathname;
    const colours = metaContents(html, 'theme-color');
    if (colours.length !== 1 || colours[0] !== brand.primary.hex)
      errors.push(`${where}: theme-color must be ${brand.primary.hex}`);
    errors.push(
      ...checkJsonLd(jsonLdBlocks(html), visibleText(html), hrefs(html)).map((error) => `${where}: ${error}`),
    );
    if (where === '/hire/' && !hrefs(html).some((href) => href.startsWith(`mailto:${email}?subject=`)))
      errors.push('/hire/: no mailto link with a prefilled subject');
  }
  // Every committed portrait: no EXIF, XMP or IPTC, so no location or camera data is published with it.
  const portraits = (await git('ls-files', '-z', '--', ...portraitOutputs.map((output) => output.path)))
    .split('\0')
    .filter(Boolean);
  for (const path of portraits)
    errors.push(...(await checkPortrait(await readFile(new URL(path, root)))).map((error) => `${path}: ${error}`));
  const history = await denylistHits(root, git, terms);
  errors.push(...history.hits);
  const files = [...(await textFiles(fileURLToPath(receipt.outDir))), ...generated];
  for (const file of files) {
    const text = await readFile(file.startsWith('/') ? file : new URL(file, root), 'utf8');
    for (const hit of findPrivacyViolations(text, terms)) errors.push(`${file}: privacy: ${hit}`);
  }
  return {
    errors,
    scanned: { commits: history.commits, files: files.length, pages: receipt.pages.length, tracked: history.files },
  };
}
