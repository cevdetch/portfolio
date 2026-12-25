import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commitMessage, fastForward, gateCheck, parsePorcelain, refreshBranch } from '../../scripts/commit-facts.ts';

test('porcelain -z output splits into changed and deleted paths', () => {
  assert.deepEqual(
    parsePorcelain(' M src/facts/snapshot.json\0?? src/facts/icons/new.svg\0 D src/facts/icons/old.svg\0'),
    {
      changed: ['src/facts/snapshot.json', 'src/facts/icons/new.svg'],
      deleted: ['src/facts/icons/old.svg'],
    },
  );
});

test('the commit message is a Conventional Commit listing every Fact change', () => {
  assert.deepEqual(commitMessage(['deadhead: npm deadhead 0.3.1 → 0.4.0']), {
    headline: 'chore(facts): refresh the snapshot',
    body: 'deadhead: npm deadhead 0.3.1 → 0.4.0\n\nRefreshed by the weekly fetch-facts workflow after the gates passed.',
  });
});

test('a deletion plus an untracked addition (the --no-renames shape of a rename) parses correctly', () => {
  assert.deepEqual(parsePorcelain(' D src/facts/icons/old.svg\0?? src/facts/icons/new.svg\0'), {
    changed: ['src/facts/icons/new.svg'],
    deleted: ['src/facts/icons/old.svg'],
  });
});

test('a bare-path record throws Unexpected git status record error', () => {
  assert.throws(() => parsePorcelain('R  a.svg\0b.svg\0'), /Unexpected git status record/);
});

test('a refresh run commits on a branch of its own, named for the run', () => {
  assert.equal(refreshBranch('123456789'), 'facts/refresh-123456789');
});

test('the gate check the refresh posts is a completed success on its commit, linking the run that earned it', () => {
  const check = gateCheck('abc123', 'https://github.com/cevdetch/portfolio/actions/runs/42');
  assert.equal(check.name, 'gate');
  assert.equal(check.head_sha, 'abc123');
  assert.deepEqual([check.status, check.conclusion], ['completed', 'success']);
  assert.match(check.output.summary, /Lighthouse on this exact tree.*actions\/runs\/42$/);
});

const pending = new Error(
  'PATCH /git/refs/heads/main failed: 422 {"message":"Repository rule violations found\\n\\nRequired status check \\"gate\\" is expected.\\n\\n"}',
);

test('main moves once the gate check registers: a rule refusal that names the check as expected is retried', async () => {
  const waits: number[] = [];
  let calls = 0;
  await fastForward(
    async () => {
      if (++calls < 3) throw pending;
    },
    async (ms) => {
      waits.push(ms);
    },
    [1, 2, 3],
  );
  assert.equal(calls, 3);
  assert.deepEqual(waits, [1, 2]);
});

test('any other failure to move main is not retried', async () => {
  const waits: number[] = [];
  const diverged = new Error('PATCH /git/refs/heads/main failed: 422 {"message":"Update is not a fast forward"}');
  await assert.rejects(
    fastForward(
      async () => {
        throw diverged;
      },
      async (ms) => {
        waits.push(ms);
      },
      [1, 2],
    ),
    diverged,
  );
  assert.deepEqual(waits, []);
});

test('a gate check that never registers fails after the last wait', async () => {
  const waits: number[] = [];
  let calls = 0;
  await assert.rejects(
    fastForward(
      async () => {
        calls++;
        throw pending;
      },
      async (ms) => {
        waits.push(ms);
      },
      [1, 2],
    ),
    pending,
  );
  assert.equal(calls, 3);
  assert.deepEqual(waits, [1, 2]);
});
