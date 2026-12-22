import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frenchPrivateFields } from '../../scripts/cv-private.ts';
import { buildFrenchCv, withPrivateFields } from '../../src/cv/french.ts';
import { validatePortfolio } from '../../src/data/validate.ts';
import { fixturePortfolio, fixtureSnapshot } from '../helpers/portfolio-fixture.ts';

const data = () => ({ ...fixturePortfolio(), facts: fixtureSnapshot() });
const rules = { head: 92, total: 203 };

test('the French CV takes its dates, links and levels from the shared data and its text from the overlay', () => {
  const { cv, locale } = buildFrenchCv(data(), 'cevdet-haran.jpg');
  assert.equal(cv.photo, 'cevdet-haran.jpg');
  assert.equal(cv.location, 'Suisse');
  assert.equal(locale.language, 'french');
  assert.deepEqual(Object.keys(cv.sections),
    ['profil', 'formation', 'Expérience professionnelle', 'projets', 'compétences', 'langues', "Centres d'intérêt"]);
  assert.deepEqual(cv.sections['projets'], [{
    name: '[deadhead](https://github.com/cevdetch/deadhead) · [deadhead.cevdet.ch](https://deadhead.cevdet.ch/)',
    start_date: '2026-09', end_date: 'present', summary: 'Linter HTML.', highlights: ['Génère le linter et sa documentation.'],
  }]);
  assert.deepEqual(cv.sections['formation'], [{
    institution: 'Collège Sismondi', degree: 'Maturité gymnasiale', area: 'physique', start_date: '2024-08', end_date: '2028-06', highlights: [],
  }]);
  assert.deepEqual(cv.sections['langues'], ['**Turc, kurde** langues maternelles · **Anglais, français** C1 · **Allemand** B1']);
});

test('a {rules} token prints the fetched count', () => {
  const p = data();
  p.frenchCv.projects[0]!.highlights = ['{rules} règles sourcées.'];
  assert.deepEqual(validatePortfolio(p, p.facts), ['cv.fr projects[0] highlights[0]: {rules} has no Fact in the Snapshot']);
  p.facts.works['deadhead']!.rules = rules;
  assert.deepEqual(validatePortfolio(p, p.facts), []);
  assert.match(JSON.stringify(buildFrenchCv(p).cv.sections['projets']), /203 règles sourcées/);
});

test('the overlay covers the shared data and names nothing outside it', () => {
  const p = data();
  p.frenchCv.education = {};
  p.frenchCv.languages['Klingon'] = 'klingon';
  p.frenchCv.projects.push({ work: 'ghost', summary: 'Rien.', highlights: [] });
  p.frenchCv.skills[0]!.items.push({ techs: ['cobol'] });
  assert.deepEqual(validatePortfolio(p, p.facts), [
    'cv.fr education: "sismondi" has no French text',
    'cv.fr languages: unknown "Klingon"',
    'cv.fr projects[1]: unknown Work "ghost"',
    'cv.fr skills[0] items[1]: unknown Tech "cobol"',
  ]);
});

test('French Story is pronoun-free, matched on whole words', () => {
  const p = data();
  p.frenchCv.summary = 'Conçoit un schéma.';
  assert.deepEqual(validatePortfolio(p, p.facts), []);
  p.frenchCv.summary = "Quand j'écris du code.";
  assert.deepEqual(validatePortfolio(p, p.facts), ['cv.fr summary: Story is verb-led and pronoun-free']);
});

test('private fields join the model only when set', () => {
  const doc = buildFrenchCv(data());
  assert.deepEqual(withPrivateFields(doc, frenchPrivateFields({})), doc);
  const { cv } = withPrivateFields(doc, frenchPrivateFields({
    CV_PHONE: '+41791234567', CV_LOCATION: 'City', CV_FR_LOCATION: 'Ville', CV_EDUCATION_LOCATION: 'Ville',
    CV_FR_AVAILABILITY: 'Disponible.', CV_FR_PERSONAL: 'Exemple',
  }));
  assert.equal(cv.phone, '+41791234567');
  assert.equal(cv.location, 'Ville');
  assert.deepEqual(cv.sections['profil'], ['Conçoit **deadhead**. Disponible.']);
  assert.deepEqual(cv.sections['Informations personnelles'], ['Exemple']);
  assert.match(JSON.stringify(cv.sections['formation']), /"location":"Ville"/);
  assert.throws(() => frenchPrivateFields({ CV_PHONE: '079 123 45 67' }), /E\.164/);
});
