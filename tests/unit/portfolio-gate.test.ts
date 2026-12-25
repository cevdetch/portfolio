import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { verifyPortfolio } from '../../src/gates/portfolio.ts';
import type { BuildReceipt } from '../../src/integrations/receipt.ts';

const colour = '#123456';
const html = (body = '', head = `<meta name="theme-color" content="${colour}">`) =>
  `<!doctype html><html lang="en"><head><title>Page</title>${head}</head><body>${body}</body></html>`;
const mail = '<a href="mailto:hello@cevdet.ch?subject=Hi">mail</a>';
const pdf = (pages: number) => `%PDF-1.7\n${'<</Type /Page>>\n'.repeat(pages)}`;
const term = 'secretplace';

/** A committed project whose build passes the gate; each test breaks one thing. */
async function project(t: { after(fn: () => Promise<void>): void }) {
  const root = pathToFileURL(`${await mkdtemp(join(tmpdir(), 'portfolio-gate-'))}/`);
  t.after(() => rm(root, { force: true, recursive: true }));
  const put = async (path: string, content: string | Uint8Array) => {
    const file = fileURLToPath(new URL(path, root));
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  };
  const git = (...args: string[]) =>
    promisify(execFile)(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.test',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      { cwd: fileURLToPath(root) },
    );
  const commit = async (message: string) => {
    await git('add', 'src', 'public');
    await git('commit', '--allow-empty', '-m', message);
  };
  await put('src/brand.json', JSON.stringify({ primary: { hex: colour }, themeColor: colour }));
  await put('src/content/profile.yaml', 'email: hello@cevdet.ch\n');
  await put('src/facts/snapshot.json', '{}');
  await put(
    'public/cevdet-haran.jpg',
    await sharp({ create: { background: colour, channels: 3, height: 400, width: 400 } })
      .jpeg()
      .toBuffer(),
  );
  await put('.astro/cv/cv.yaml', 'cv: {}\n');
  await put('.astro/cv/cv.fr.yaml', 'cv: {}\n');
  await put('dist/cv.pdf', pdf(1));
  await put('dist/index.html', html());
  await put('dist/hire/index.html', html(mail));
  await git('init', '-q');
  await commit('feat: start');
  const outDir = new URL('dist/', root).href;
  const page = (path: string) => ({
    file: `${outDir}${path}index.html`,
    owned: true,
    url: `https://cevdet.ch/${path}`,
  });
  const receipt: BuildReceipt = {
    base: '/',
    format: 'directory',
    outDir,
    pages: [page(''), page('hire/')],
    site: 'https://cevdet.ch/',
    sitemapUrls: [],
    version: 2,
  };
  return {
    commit,
    errors: async (terms: string[] = []) => (await verifyPortfolio(root, receipt, terms)).errors,
    put,
    report: (terms: string[]) => verifyPortfolio(root, receipt, terms),
  };
}

test('a clean build passes, and the report counts what was covered', async (t) => {
  const { report } = await project(t);
  assert.deepEqual(await report([term]), { errors: [], scanned: { commits: 1, files: 5, pages: 2, tracked: 4 } });
});

for (const [name, path, content, expected] of [
  ['a second CV page', 'dist/cv.pdf', pdf(2), 'cv.pdf: 2 pages; the CV must fit on one'],
  [
    'a page in another theme colour',
    'dist/index.html',
    html('', '<meta name="theme-color" content="#000000">'),
    `/: theme-color must be ${colour}`,
  ],
  [
    'JSON-LD the page does not show',
    'dist/index.html',
    html(
      '',
      `<meta name="theme-color" content="${colour}"><script type="application/ld+json">{"@type":"Person","@id":"x","name":"Hidden"}</script>`,
    ),
    '/: x name is not visible: "Hidden"',
  ],
  [
    'a hire page without the prefilled mailto',
    'dist/hire/index.html',
    html('<a href="mailto:hello@cevdet.ch">mail</a>'),
    '/hire/: no mailto link with a prefilled subject',
  ],
  [
    'a palette the theme colour has left',
    'src/brand.json',
    JSON.stringify({ primary: { hex: colour }, themeColor: '#000000' }),
    'brand.json themeColor differs from the palette primary',
  ],
] as const) {
  test(`the gate reports ${name}`, async (t) => {
    const { put, errors } = await project(t);
    await put(path, content);
    assert.deepEqual(await errors(), [expected]);
  });
}

test('the gate reports metadata on a committed portrait', async (t) => {
  const { put, commit, errors } = await project(t);
  const image = sharp({ create: { background: colour, channels: 3, height: 400, width: 400 } });
  await put(
    'public/cevdet-haran.jpg',
    await image
      .jpeg()
      .withExif({ IFD0: { Artist: 'Someone' } })
      .toBuffer(),
  );
  await commit('feat: portrait');
  assert.deepEqual(await errors(), ['public/cevdet-haran.jpg: carries EXIF metadata']);
});

// Every place private data could leave through: the pages, other text output, both CV models and the Snapshot.
for (const path of [
  'dist/index.html',
  'dist/feed.xml',
  '.astro/cv/cv.yaml',
  '.astro/cv/cv.fr.yaml',
  'src/facts/snapshot.json',
]) {
  test(`the privacy rules cover ${path}`, async (t) => {
    const { put, errors } = await project(t);
    await put(path, path.endsWith('index.html') ? html('box.ts.net') : 'box.ts.net');
    const found = await errors();
    assert.equal(found.length, 1);
    assert.ok(found[0]!.endsWith(`${path}: privacy: tailnet hostname`), found[0]);
  });
}

test('the deny list also covers tracked files and commit messages, and never prints the term', async (t) => {
  const { put, commit, errors } = await project(t);
  await put('src/note.ts', `// ${term}\n`);
  await commit(`docs: name ${term}`);
  const found = await errors([term]);
  assert.equal(found.length, 2);
  assert.equal(found[0], 'src/note.ts: privacy: deny-list term #1');
  assert.match(found[1]!, /^commit [0-9a-f]+ message: privacy: deny-list term #1$/);
});
