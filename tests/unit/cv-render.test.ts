import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildFrenchCv } from '../../src/cv/french.ts';
import { buildCv } from '../../src/cv/model.ts';
import { placePhoto, renderCv, runRenderCv, typstPackages } from '../../src/cv/render.ts';
import { resolvePortfolio } from '../../src/data/resolve.ts';
import { fixturePortfolio, fixtureSnapshot } from '../helpers/portfolio-fixture.ts';

test('the vendored packages hold every Typst package the template downloads', async () => {
  await access(`${typstPackages}/preview/fontawesome/0.6.0/lib.typ`);
  await access(`${typstPackages}/preview/fontawesome/0.6.0/LICENSE`);
});

test('RenderCV runs against a Typst cache that holds only the vendored packages', async () => {
  const check =
    'test "$(readlink "$XDG_CACHE_HOME/typst/packages")" = "$1" && test -f "$XDG_CACHE_HOME/typst/packages/preview/fontawesome/0.6.0/typst.toml"';
  await runRenderCv(['-c', check, 'sh', typstPackages], process.cwd(), 'sh');
  await assert.rejects(runRenderCv(['-c', 'exit 3'], process.cwd(), 'sh'), /exited with 3/);
});

test('placePhoto copies the portrait next to the model and returns its name, or nothing when there is none', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cv-photo-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'source.jpg');
  await writeFile(source, 'jpeg');
  assert.equal(await placePhoto(source, join(dir, 'work')), 'source.jpg');
  assert.equal(await readFile(join(dir, 'work', 'source.jpg'), 'utf8'), 'jpeg');
  assert.equal(await placePhoto(join(dir, 'missing.jpg'), join(dir, 'work')), undefined);
});

test('every CV is held to one page, and a longer one leaves its draft', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cv-pages-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const data = resolvePortfolio(fixturePortfolio(), fixtureSnapshot());
  const calls: (readonly string[])[] = [];
  const printing = (pages: number) => async (args: readonly string[]) => {
    calls.push(args);
    await writeFile(args[args.indexOf('--pdf-path') + 1]!, `%PDF-1.7\n${'<</Type /Page>>\n'.repeat(pages)}`);
  };
  assert.equal(await renderCv(buildCv(data), dir, 'cv', printing(1)), join(dir, 'cv.pdf'));
  await assert.rejects(
    renderCv(buildFrenchCv(data), dir, 'cv-fr', printing(2)),
    /has 2 pages and must fit on one.*Draft: .*cv-fr\.pdf/,
  );
  assert.match(await readFile(join(dir, 'cv-fr.pdf'), 'latin1'), /^%PDF/);
  // Only French steps the type down.
  assert.deepEqual(
    calls.map((args) => args.includes('9.5pt')),
    [false, true],
  );
});
