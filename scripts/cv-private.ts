import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { renderFullCv } from '../src/cv/private.ts';

// Usage: bun run cv:private [fr] [env file]
try {
  const args = process.argv.slice(2);
  const french = args[0] === 'fr';
  if (french) args.shift();
  const model = resolve(french ? '.astro/cv/cv.fr.yaml' : '.astro/cv/cv.yaml');
  await access(model).catch(() => {
    throw new Error('No CV model; run bun run build first.');
  });
  const env = parseEnv(await readFile(resolve(args[0] ?? 'cv.private.env'), 'utf8'));
  // Every output, the Typst source included, stays in the gitignored private/ folder.
  const output = await renderFullCv(model, env, resolve('private'));
  console.log(`${french ? 'French' : 'Full'} CV written to ${output}; it is gitignored and never published.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
