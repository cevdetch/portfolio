import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvePortfolio } from '../../src/data/resolve.ts';
import { fixturePortfolio, fixtureSnapshot } from '../helpers/portfolio-fixture.ts';

test('a Work arrives with its Facts and the Techs of its Stack, in Stack order', () => {
  const p = fixturePortfolio();
  p.works[0]!.data.stack = ['molly', 'typescript'];
  const deadhead = resolvePortfolio(p, fixtureSnapshot()).work('deadhead');
  assert.deepEqual(
    deadhead.techs.map((tech) => tech.label),
    ['Molly', 'TypeScript'],
  );
  assert.equal(deadhead.facts.repoUrl, 'https://github.com/cevdetch/deadhead');
  assert.equal(deadhead.facts.commitCount, 412);
});

test('a skill links to its row on /skills/, any other Tech to its own site', () => {
  const { tech } = resolvePortfolio(fixturePortfolio(), fixtureSnapshot());
  assert.equal(tech('typescript').href, '/skills/#typescript');
  assert.equal(tech('molly').href, 'https://molly.im/');
});

test('a private repository gets no link', () => {
  const { facts } = resolvePortfolio(fixturePortfolio(), fixtureSnapshot()).work('private-tool');
  assert.equal(facts.repoUrl, undefined);
  assert.equal(facts.sourcePrivate, true);
});

test('an id validation let through by mistake throws instead of printing nothing', () => {
  const data = resolvePortfolio(fixturePortfolio(), fixtureSnapshot());
  assert.throws(() => data.work('ghost'), /unknown Work "ghost"/);
  assert.throws(() => data.tech('cobol'), /unknown Tech "cobol"/);
});
