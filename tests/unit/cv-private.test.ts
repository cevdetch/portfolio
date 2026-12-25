import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stringify } from 'yaml';
import { buildFrenchCv } from '../../src/cv/french.ts';
import { buildCv } from '../../src/cv/model.ts';
import { renderFullCv, withPrivateFields } from '../../src/cv/private.ts';
import { resolvePortfolio } from '../../src/data/resolve.ts';
import { fixturePortfolio, fixtureSnapshot } from '../helpers/portfolio-fixture.ts';

const data = () => resolvePortfolio(fixturePortfolio(), fixtureSnapshot());
const env = {
  CV_NAME: ' ',
  CV_PHONE: '+41791234567',
  CV_LOCATION: 'City',
  CV_FR_LOCATION: 'Ville',
  CV_EDUCATION_LOCATION: 'Campus',
  CV_FR_AVAILABILITY: 'Disponible.',
  CV_FR_PERSONAL: 'Exemple',
};

test('without private fields a model stays as built', () => {
  assert.deepEqual(withPrivateFields(buildCv(data()), {}), buildCv(data()));
  assert.deepEqual(withPrivateFields(buildFrenchCv(data()), { CV_PHONE: '' }), buildFrenchCv(data()));
});

test('the English CV takes the contact fields and never the French-only ones', () => {
  const built = buildCv(data());
  const { cv } = withPrivateFields(built, env);
  assert.equal(cv.name, built.cv.name);
  assert.equal(cv.phone, '+41791234567');
  assert.equal(cv.location, 'City');
  assert.match(JSON.stringify(cv.sections['education']), /"location":"Campus"/);
  assert.deepEqual(Object.keys(cv.sections), Object.keys(built.cv.sections));
  assert.doesNotMatch(JSON.stringify(cv), /Ville|Disponible|Exemple/);
});

test('the French CV closes its profile with the availability and ends with the personal line', () => {
  const { cv } = withPrivateFields(buildFrenchCv(data()), env);
  assert.equal(cv.phone, '+41791234567');
  assert.equal(cv.location, 'Ville');
  assert.deepEqual(cv.sections['profil'], ['Conçoit **deadhead**. Disponible.']);
  assert.match(JSON.stringify(cv.sections['formation']), /"location":"Campus"/);
  assert.equal(Object.keys(cv.sections)[0], 'profil');
  assert.equal(Object.keys(cv.sections).at(-1), 'Informations personnelles');
  assert.deepEqual(cv.sections['Informations personnelles'], ['Exemple']);
  assert.equal(withPrivateFields(buildFrenchCv(data()), { CV_LOCATION: 'City' }).cv.location, 'City');
});

test('the phone must be E.164', () => {
  assert.throws(() => withPrivateFields(buildCv(data()), { CV_PHONE: '079 123 45 67' }), /E\.164/);
  assert.throws(() => withPrivateFields(buildFrenchCv(data()), { CV_PHONE: '079 123 45 67' }), /E\.164/);
});

test('a full CV renders from the built model, with its portrait, under its own name', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cv-full-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'me.jpg'), 'jpeg');
  await writeFile(join(dir, 'cv.yaml'), stringify(buildCv(data(), 'me.jpg')));
  await writeFile(join(dir, 'cv.fr.yaml'), stringify(buildFrenchCv(data())));
  const rendered: [string | undefined, string][] = [];
  const render = async (doc: { cv: { phone?: string } }, _folder: string, name: string) => {
    rendered.push([doc.cv.phone, name]);
    return name;
  };
  await renderFullCv(join(dir, 'cv.yaml'), env, join(dir, 'private'), render);
  await renderFullCv(join(dir, 'cv.fr.yaml'), env, join(dir, 'private'), render);
  assert.deepEqual(rendered, [
    ['+41791234567', 'cv-full'],
    ['+41791234567', 'cv-fr'],
  ]);
  assert.equal(await readFile(join(dir, 'private', 'me.jpg'), 'utf8'), 'jpeg');
});
